import { createHmac } from "node:crypto";
import { isAiFeatureOn } from "@/lib/ai/flags";
import { sellerTipsPrompt, type SellerTipsResult } from "@/lib/ai/prompts/seller-tips";
import { runAi } from "@/lib/ai/run";
import { statRetentionCutoff } from "@/lib/stats/retention";
import { signOutgoingMail } from "@/lib/email/signature";
import { canSendTips, sendTipEmail, type TipEmail } from "@/lib/email/zeptomail";
import { paymentsLive } from "@/lib/payments/live";
import { defaultSiteUrl } from "@/lib/brand";
import type { AiActor, RunResult } from "@/lib/ai/types";
import { blockedSellerEmailReason } from "@/lib/seller-mail/blocked-domains";
import {
  computeDynamicWeeklyBatchSize,
  remainingRunsThisWeek,
  RUN_TIME_BUDGET_MS,
  WEEKLY_TIPS_SCHEDULE,
} from "@/lib/seller-mail/weekly-batch";
import { prisma } from "@/lib/prisma";
import { lockAccount } from "@/lib/account-lock";

export type WeekCounts = {
  listingViews: number;
  shopViews: number;
  whatsappTaps: number;
  callTaps: number;
};

export type ListingHygiene = {
  missingPhoto: number;
  noPrice: number;
  shortDescription: number;
  noOfferings: number;
  noOccasion: number;
  listings: number;
};

export type TipSeller = {
  userId: string;
  email: string;
  name: string;
  storefrontId: string;
  /** SellerAiPrefs.tipsEmailOptOut. False when the seller has no SellerAiPrefs row. */
  tipsEmailOptOut: boolean;
  alreadySent: boolean;
  statsJson: string;
};

export type TipRow = {
  userId: string;
  storefrontId: string;
  weekStart: Date;
  statsJson: string;
  tipsJson: string;
  source: "ai" | "rules";
  emailedAt: Date | null;
  createdAt: Date;
};

export type TipsRunner = (
  spec: typeof sellerTipsPrompt,
  input: { statsJson: string },
  actor?: AiActor,
  deps?: { env?: NodeJS.ProcessEnv },
) => Promise<RunResult<SellerTipsResult>>;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * Most sellers one run handles, even when the dynamic batch is larger. One seller can take up to
 * about 30 seconds of AI time in the worst case, so the time budget below is the real guard.
 */
export const WEEKLY_TIPS_PER_RUN_CEILING = 60;
/** Most published shops read per run. Well above the number of Rangach shops. */
const SHOP_SCAN_LIMIT = 5000;
const SHORT_DESCRIPTION = 40;

export function weekStartUtc(now: Date): Date {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return date;
}

export function sellerStatsJson(current: WeekCounts, previous: WeekCounts, hygiene: ListingHygiene): string {
  return JSON.stringify({ current, previous, hygiene });
}

export function ruleTips(hygiene: ListingHygiene): SellerTipsResult {
  const tips: SellerTipsResult["tips"] = [];
  if (hygiene.missingPhoto > 0) {
    tips.push({
      title: "Add a photo",
      body: `${hygiene.missingPhoto} listings have no photo.`,
      action: "add_photo",
    });
  }
  if (hygiene.noPrice > 0) {
    tips.push({
      title: "Add a price",
      body: `${hygiene.noPrice} listings have no price.`,
      action: "set_price",
    });
  }
  if (hygiene.shortDescription > 0 && tips.length < 3) {
    tips.push({
      title: "Say a bit more",
      body: `${hygiene.shortDescription} listings have a very short description.`,
      action: "improve_title",
    });
  }
  if (hygiene.noOfferings > 0 && tips.length < 3) {
    tips.push({
      title: "Add an offering",
      body: `${hygiene.noOfferings} shops have no offering.`,
      action: "add_offering",
    });
  }
  if (hygiene.noOccasion > 0 && tips.length < 3) {
    tips.push({
      title: "Tag an occasion",
      body: `${hygiene.noOccasion} listings are not tagged to an occasion.`,
      action: "join_occasion",
    });
  }
  return {
    summary: tips.length > 0 ? "A few things would help buyers find you." : "No change to suggest from the checklist.",
    tips: tips.slice(0, 3),
  };
}

export function unsubscribeToken(userId: string, secret: string): string {
  return createHmac("sha256", secret).update(userId).digest("hex");
}

export function unsubscribeUrl(origin: string, userId: string, secret: string): string {
  const token = unsubscribeToken(userId, secret);
  return `${origin.replace(/\/$/, "")}/api/ai/tips-unsubscribe?user=${encodeURIComponent(userId)}&token=${token}`;
}

/** Drop upgrade suggestions while checkout is off. Flag on returns the list unchanged. */
export function presentSellerTips(result: SellerTipsResult, env: NodeJS.ProcessEnv = process.env): SellerTipsResult {
  if (paymentsLive(env)) return result;
  return { ...result, tips: result.tips.filter((tip) => tip.action !== "upgrade_featured") };
}

function tipsPromptFor(env: NodeJS.ProcessEnv) {
  if (paymentsLive(env)) return sellerTipsPrompt;
  return {
    ...sellerTipsPrompt,
    system: sellerTipsPrompt.system.replace(
      "Mention Featured or Pro at most once and only if stats show high views but low taps.",
      "Do not mention Featured, Verified Pro, paying, upgrades, M-Pesa, or card.",
    ),
  };
}

export function tipEmailText(name: string, result: SellerTipsResult, unsubscribe: string): string {
  const hello = name.trim() ? `Hello ${name.trim()},` : "Hello,";
  const lines = [hello, "", result.summary.trim()];
  for (const tip of result.tips) lines.push("", `${tip.title}: ${tip.body}`);
  lines.push("", "This note is about your own Rangach page. It does not contact buyers for you.");
  lines.push("", `Unsubscribe: ${unsubscribe}`);
  return lines.join("\n");
}

/**
 * Sellers the weekly run may handle.
 *
 * Included: published shops that an admin has not hidden, owned by an account that is not suspended.
 * Weekly tips are opt-out: a seller is mailed unless SellerAiPrefs.tipsEmailOptOut is true.
 * No SellerAiPrefs row, or an old row whose tipsEmailOptIn is false, counts as not opted out.
 * Internal/demo addresses, known bad/typo domains, and invalid addresses are left out entirely.
 */
export async function loadTipSellers(now: Date): Promise<TipSeller[]> {
  const weekStart = weekStartUtc(now);
  const currentSince = new Date(now.getTime() - WEEK_MS);
  const previousSince = new Date(now.getTime() - 2 * WEEK_MS);
  const [users, sent, events] = await Promise.all([
    prisma.user.findMany({
      where: {
        suspended: false,
        storefront: { is: { published: true, ...{ ["hidden"]: false as const } } },
      },
      select: {
        id: true,
        email: true,
        name: true,
        storefront: { select: { id: true, offerings: { where: { archived: false }, select: { id: true } } } },
        listings: {
          select: {
            id: true,
            photoUrl: true,
            priceLabel: true,
            description: true,
            occasions: { select: { id: true } },
            ...{ ["hidden"]: true as const },
          },
        },
      },
      orderBy: { id: "asc" },
      take: SHOP_SCAN_LIMIT,
    }),
    prisma.sellerTip.findMany({ where: { weekStart }, select: { userId: true } }),
    prisma.statEvent.findMany({
      where: { createdAt: { gte: previousSince } },
      select: { kind: true, listingId: true, storefrontId: true, createdAt: true },
    }),
  ]);
  const prefsRows = await prisma.sellerAiPrefs.findMany({
    where: { userId: { in: users.map((user) => user.id) } },
    select: { userId: true, tipsEmailOptOut: true },
  });
  const optedOut = new Map(prefsRows.map((row) => [row.userId, row.tipsEmailOptOut]));
  const sentIds = new Set(sent.map((row) => row.userId));
  const sellers: TipSeller[] = [];
  for (const user of users) {
    if (!user.storefront) continue;
    if (blockedSellerEmailReason({ email: user.email, shopName: user.name })) continue;
    const listingIds = new Set(user.listings.map((listing) => listing.id));
    const shopId = user.storefront.id;
    const current = emptyCounts();
    const previous = emptyCounts();
    let seen = 0;
    for (const event of events) {
      const mine =
        (event.listingId && listingIds.has(event.listingId)) || (event.storefrontId && event.storefrontId === shopId);
      if (!mine) continue;
      seen += 1;
      const bucket = event.createdAt.getTime() >= currentSince.getTime() ? current : previous;
      addEvent(bucket, event.kind, Boolean(event.listingId && listingIds.has(event.listingId)));
    }
    if (seen === 0) continue;
    const visible = user.listings.filter((listing) => (listing as { hidden?: boolean }).hidden !== true);
    sellers.push({
      userId: user.id,
      email: user.email.trim(),
      name: user.name,
      storefrontId: shopId,
      tipsEmailOptOut: optedOut.get(user.id) === true,
      alreadySent: sentIds.has(user.id),
      statsJson: sellerStatsJson(current, previous, hygieneFor(visible, user.storefront.offerings.length)),
    });
  }
  return sellers;
}

function emptyCounts(): WeekCounts {
  return { listingViews: 0, shopViews: 0, whatsappTaps: 0, callTaps: 0 };
}

function addEvent(bucket: WeekCounts, kind: string, onListing: boolean) {
  if (onListing && kind === "listing_view") bucket.listingViews += 1;
  if (!onListing && kind === "shop_view") bucket.shopViews += 1;
  if (kind === "whatsapp_tap") bucket.whatsappTaps += 1;
  if (kind === "call_tap") bucket.callTaps += 1;
}

function hygieneFor(
  listings: { photoUrl: string; priceLabel: string; description: string; occasions: { id: string }[] }[],
  offerings: number,
): ListingHygiene {
  return {
    listings: listings.length,
    missingPhoto: listings.filter((listing) => !listing.photoUrl.trim()).length,
    noPrice: listings.filter((listing) => !listing.priceLabel.trim()).length,
    shortDescription: listings.filter((listing) => listing.description.trim().length < SHORT_DESCRIPTION).length,
    noOfferings: offerings === 0 ? 1 : 0,
    noOccasion: listings.filter((listing) => listing.occasions.length === 0).length,
  };
}

export async function runWeeklySellerTips(
  deps: {
    now?: Date;
    env?: NodeJS.ProcessEnv;
    origin?: string;
    featureOn?: () => Promise<boolean>;
    sellers?: TipSeller[];
    run?: TipsRunner;
    send?: (message: TipEmail) => Promise<"sent" | "skipped" | "failed">;
    save?: (row: TipRow) => Promise<void>;
    markEmailed?: (userId: string, weekStart: Date, at: Date) => Promise<void>;
    purge?: (cutoff: Date) => Promise<number>;
    /** Wall clock in ms, for the time budget. */
    clock?: () => number;
    timeBudgetMs?: number;
  } = {},
): Promise<{ emailed: number; drafted: number; reason: "off" | "ran"; deferred: number }> {
  const now = deps.now ?? new Date();
  const env = deps.env ?? process.env;
  try {
    await (deps.purge ?? (async (cutoff) => {
      const { purgeStatEventsBefore } = await import("@/lib/stats/retention");
      return purgeStatEventsBefore(cutoff);
    }))(statRetentionCutoff(now));
  } catch {
    // A failed cleanup does not block tips, and it does not send mail.
  }

  const featureOn = deps.featureOn ?? (() => isAiFeatureOn("seller_tips", { env }));
  if (!(await featureOn())) return { emailed: 0, drafted: 0, reason: "off", deferred: 0 };

  // Opted-out sellers and sellers already handled this week are left out before the batch is sized.
  const remaining = (deps.sellers ?? (await loadTipSellers(now))).filter(
    (seller) => !seller.alreadySent && !seller.tipsEmailOptOut,
  );
  const batchSize = computeDynamicWeeklyBatchSize({
    remainingEligible: remaining.length,
    remainingRunsThisWeek: remainingRunsThisWeek(now, WEEKLY_TIPS_SCHEDULE),
    perRunCeiling: WEEKLY_TIPS_PER_RUN_CEILING,
  });
  const sellers = remaining.slice(0, batchSize);
  const clock = deps.clock ?? Date.now;
  const startedAt = clock();
  const timeBudgetMs = deps.timeBudgetMs ?? RUN_TIME_BUDGET_MS;
  const run = deps.run ?? runAi;
  const send = deps.send ?? ((message: TipEmail) => sendTipEmail(message, { env }));
  const save =
    deps.save ??
    (async (row: TipRow) => {
      await prisma.$transaction(async (tx) => {
        await lockAccount(tx, row.userId);
        const user = await tx.user.findUnique({ where: { id: row.userId }, select: { id: true } });
        if (!user) throw new Error("Account no longer exists.");
        await tx.sellerTip.create({ data: row });
      });
    });
  const markEmailed =
    deps.markEmailed ??
    (async (userId: string, weekStart: Date, at: Date) => {
      await prisma.sellerTip.updateMany({ where: { userId, weekStart }, data: { emailedAt: at } });
    });
  const origin = deps.origin ?? defaultSiteUrl();
  const secret = env.CRON_SECRET?.trim() || env.AUTH_SECRET?.trim() || "";

  let emailed = 0;
  let drafted = 0;
  let handled = 0;
  for (const seller of sellers) {
    // Stop cleanly before the function limit. Sellers not reached have no row yet, so a later run this week picks them up.
    if (clock() - startedAt >= timeBudgetMs) break;
    handled += 1;
    const result = await run(tipsPromptFor(env), { statsJson: seller.statsJson }, { userId: seller.userId }, { env });
    if (!result.ok) continue;
    const data = presentSellerTips(result.data, env);
    if (data.tips.length === 0) continue;
    const weekStart = weekStartUtc(now);
    try {
      await save({
        userId: seller.userId,
        storefrontId: seller.storefrontId,
        weekStart,
        statsJson: seller.statsJson,
        tipsJson: JSON.stringify(data),
        source: "ai",
        emailedAt: null,
        createdAt: now,
      });
    } catch {
      continue;
    }
    drafted += 1;
    if (seller.tipsEmailOptOut || !canSendTips(env) || !secret) continue;
    const delivery = await send(signOutgoingMail({
      to: seller.email,
      name: seller.name,
      subject: "Your week on Rangach",
      text: tipEmailText(seller.name, data, unsubscribeUrl(origin, seller.userId, secret)),
    }));
    if (delivery !== "sent") continue;
    try {
      await markEmailed(seller.userId, weekStart, now);
      emailed += 1;
    } catch {
      // The row already blocks a second send this week.
    }
  }
  return { emailed, drafted, reason: "ran", deferred: remaining.length - handled };
}

/**
 * Records the seller's weekly tips email choice. Upserts, so it works when the seller has no
 * SellerAiPrefs row yet. tipsEmailOptIn is written as the opposite so the old column stays consistent.
 */
export async function setTipsEmailOptOut(userId: string, optedOut: boolean): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockAccount(tx, userId);
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return;
    await tx.sellerAiPrefs.upsert({
      where: { userId },
      create: { userId, tipsEmailOptOut: optedOut, tipsEmailOptIn: !optedOut },
      update: { tipsEmailOptOut: optedOut, tipsEmailOptIn: !optedOut },
    });
  });
}
