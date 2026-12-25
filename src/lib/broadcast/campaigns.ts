import { deliverMail, type MailDelivery, type TipEmail } from "@/lib/email/zeptomail";
import { prisma } from "@/lib/prisma";
import { selectBroadcastRecipients, type BroadcastSelection } from "@/lib/broadcast/recipients";
import { greetingName, renderBroadcast } from "@/lib/broadcast/template";

/** Recipients claimed per batch request. Small enough to finish well inside the Vercel function limit. */
export const BROADCAST_BATCH_SIZE = 25;
export const BROADCAST_BATCH_MAX = 30;
/** A row claimed (SENDING) longer ago than this was left behind by a request that died. */
export const BROADCAST_STALE_CLAIM_MS = 5 * 60 * 1000;

export type Deliver = (message: TipEmail) => Promise<MailDelivery>;

export type CampaignSummary = {
  id: string;
  subject: string;
  status: string;
  total: number;
  sent: number;
  failed: number;
  pending: number;
  /** Claimed by a batch request that is still running. */
  inFlight: number;
  /** Claimed by a batch request that stopped before recording the result. Never resent automatically. */
  unconfirmed: number;
  createdByEmail: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

export type CampaignDetail = CampaignSummary & {
  bodyText: string;
  failures: { email: string; name: string; error: string }[];
  unconfirmedRows: { email: string; name: string; claimedAt: string | null }[];
};

/** Loads every account with the fields the broadcast filter needs. */
export async function loadBroadcastSelection(): Promise<BroadcastSelection> {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      suspended: true,
      followDigestOptOut: true,
      storefront: { select: { visibilityEmailOptOut: true } },
    },
  });
  return selectBroadcastRecipients(
    users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      suspended: user.suspended,
      followDigestOptOut: user.followDigestOptOut,
      visibilityEmailOptOut: user.storefront?.visibilityEmailOptOut ?? null,
    })),
  );
}

async function refreshCounts(campaignId: string, now = new Date()): Promise<void> {
  const grouped = await prisma.broadcastRecipient.groupBy({
    by: ["status"],
    where: { campaignId },
    _count: { _all: true },
  });
  const count = (status: string) => grouped.find((row) => row.status === status)?._count._all ?? 0;
  const pending = count("PENDING");
  const sending = count("SENDING");
  const sent = count("SENT");
  const failed = count("FAILED");
  const total = pending + sending + sent + failed;
  const done = pending === 0 && sending === 0;
  const campaign = await prisma.broadcastCampaign.findUnique({ where: { id: campaignId }, select: { startedAt: true, status: true } });
  if (!campaign) return;
  let status = campaign.status;
  if (done && campaign.startedAt) status = "COMPLETED";
  else if (campaign.startedAt) status = "SENDING";
  await prisma.broadcastCampaign.update({
    where: { id: campaignId },
    data: {
      totalRecipients: total,
      sentCount: sent,
      failedCount: failed,
      status,
      completedAt: status === "COMPLETED" ? now : null,
    },
  });
}

export async function summarizeCampaign(campaignId: string, now = new Date()): Promise<CampaignSummary | null> {
  const campaign = await prisma.broadcastCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return null;
  const rows = await prisma.broadcastRecipient.findMany({
    where: { campaignId },
    select: { status: true, claimedAt: true },
  });
  const staleBefore = now.getTime() - BROADCAST_STALE_CLAIM_MS;
  let sent = 0;
  let failed = 0;
  let pending = 0;
  let inFlight = 0;
  let unconfirmed = 0;
  for (const row of rows) {
    if (row.status === "SENT") sent++;
    else if (row.status === "FAILED") failed++;
    else if (row.status === "PENDING") pending++;
    else if (row.status === "SENDING") {
      if (row.claimedAt && row.claimedAt.getTime() < staleBefore) unconfirmed++;
      else inFlight++;
    }
  }
  return {
    id: campaign.id,
    subject: campaign.subject,
    status: campaign.status,
    total: rows.length,
    sent,
    failed,
    pending,
    inFlight,
    unconfirmed,
    createdByEmail: campaign.createdByEmail,
    createdAt: campaign.createdAt.toISOString(),
    startedAt: campaign.startedAt?.toISOString() ?? null,
    completedAt: campaign.completedAt?.toISOString() ?? null,
  };
}

export async function campaignDetail(campaignId: string): Promise<CampaignDetail | null> {
  const summary = await summarizeCampaign(campaignId);
  if (!summary) return null;
  const campaign = await prisma.broadcastCampaign.findUnique({ where: { id: campaignId }, select: { bodyText: true } });
  const failures = await prisma.broadcastRecipient.findMany({
    where: { campaignId, status: "FAILED" },
    orderBy: { email: "asc" },
    take: 200,
    select: { email: true, name: true, error: true },
  });
  const staleBefore = new Date(Date.now() - BROADCAST_STALE_CLAIM_MS);
  const unconfirmedRows = await prisma.broadcastRecipient.findMany({
    where: { campaignId, status: "SENDING", claimedAt: { lt: staleBefore } },
    orderBy: { email: "asc" },
    take: 200,
    select: { email: true, name: true, claimedAt: true },
  });
  return {
    ...summary,
    bodyText: campaign?.bodyText ?? "",
    failures,
    unconfirmedRows: unconfirmedRows.map((row) => ({ ...row, claimedAt: row.claimedAt?.toISOString() ?? null })),
  };
}

export async function recentCampaigns(limit = 10): Promise<CampaignSummary[]> {
  const rows = await prisma.broadcastCampaign.findMany({ orderBy: { createdAt: "desc" }, take: limit, select: { id: true } });
  const out: CampaignSummary[] = [];
  for (const row of rows) {
    const summary = await summarizeCampaign(row.id);
    if (summary) out.push(summary);
  }
  return out;
}

export type CreateResult =
  | { ok: true; campaign: CampaignSummary; reused: boolean }
  | { ok: false; status: number; error: string; currentCount?: number };

/**
 * Snapshots the eligible recipients into PENDING rows so the target list is fixed and resumable.
 * expectedCount must equal the current eligible count, so the admin only sends to the number they confirmed.
 */
export async function createBroadcastCampaign(input: {
  subject: string;
  bodyText: string;
  expectedCount: number;
  clientKey?: string | null;
  admin: { id: string; email: string };
}): Promise<CreateResult> {
  const clientKey = input.clientKey?.trim() || null;
  if (clientKey) {
    const existing = await prisma.broadcastCampaign.findUnique({ where: { clientKey }, select: { id: true } });
    if (existing) {
      const campaign = await summarizeCampaign(existing.id);
      if (campaign) return { ok: true, campaign, reused: true };
    }
  }
  const selection = await loadBroadcastSelection();
  if (selection.recipients.length === 0) return { ok: false, status: 409, error: "There are no eligible recipients." };
  if (selection.recipients.length !== input.expectedCount) {
    return {
      ok: false,
      status: 409,
      error: `The recipient count changed to ${selection.recipients.length}. Refresh the count and confirm again.`,
      currentCount: selection.recipients.length,
    };
  }
  try {
    const created = await prisma.broadcastCampaign.create({
      data: {
        clientKey,
        subject: input.subject.trim(),
        bodyText: input.bodyText.replace(/\r\n?/g, "\n"),
        status: "READY",
        totalRecipients: selection.recipients.length,
        createdById: input.admin.id,
        createdByEmail: input.admin.email,
        recipients: {
          create: selection.recipients.map((row) => ({ userId: row.userId, email: row.email, name: row.name })),
        },
      },
      select: { id: true },
    });
    const campaign = await summarizeCampaign(created.id);
    return { ok: true, campaign: campaign!, reused: false };
  } catch (error) {
    // Same client key raced in twice: return the campaign that won.
    if (clientKey && typeof error === "object" && error && "code" in error && (error as { code?: string }).code === "P2002") {
      const existing = await prisma.broadcastCampaign.findUnique({ where: { clientKey }, select: { id: true } });
      const campaign = existing ? await summarizeCampaign(existing.id) : null;
      if (campaign) return { ok: true, campaign, reused: true };
    }
    throw error;
  }
}

export type BatchResult = {
  processed: number;
  sentNow: number;
  failedNow: number;
  campaign: CampaignDetail;
};

/**
 * Claims up to batchSize PENDING rows, one conditional update each, so two overlapping
 * requests never claim the same row. Each claimed row is sent once and marked SENT or FAILED
 * straight away. SENT rows are never selected again.
 */
export async function sendBroadcastBatch(
  campaignId: string,
  options: { batchSize?: number; deliver?: Deliver; now?: () => Date } = {},
): Promise<BatchResult | null> {
  const deliver = options.deliver ?? ((message: TipEmail) => deliverMail(message));
  const clock = options.now ?? (() => new Date());
  const batchSize = Math.min(BROADCAST_BATCH_MAX, Math.max(1, Math.floor(options.batchSize ?? BROADCAST_BATCH_SIZE)));
  const campaign = await prisma.broadcastCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return null;

  if (!campaign.startedAt) {
    await prisma.broadcastCampaign.updateMany({
      where: { id: campaignId, startedAt: null },
      data: { startedAt: clock(), status: "SENDING" },
    });
  }

  const candidates = await prisma.broadcastRecipient.findMany({
    where: { campaignId, status: "PENDING" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: batchSize,
    select: { id: true, email: true, name: true },
  });

  let processed = 0;
  let sentNow = 0;
  let failedNow = 0;
  for (const row of candidates) {
    const claimed = await prisma.broadcastRecipient.updateMany({
      where: { id: row.id, status: "PENDING" },
      data: { status: "SENDING", claimedAt: clock(), attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) continue;
    processed++;
    const rendered = renderBroadcast({ subject: campaign.subject, bodyText: campaign.bodyText, name: row.name });
    let outcome: MailDelivery;
    try {
      outcome = await deliver({
        to: row.email,
        name: greetingName(row.name),
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });
    } catch (error) {
      outcome = {
        result: "failed",
        endpoint: "",
        status: null,
        body: error instanceof Error ? error.message.slice(0, 300) : "send failed",
        problems: [],
      };
    }
    if (outcome.result === "sent") {
      await prisma.broadcastRecipient.updateMany({
        where: { id: row.id, status: "SENDING" },
        data: { status: "SENT", sentAt: clock(), error: "" },
      });
      sentNow++;
    } else {
      const reason =
        outcome.result === "skipped"
          ? `Mail not configured: ${outcome.problems.join("; ") || "settings missing"}`
          : `ZeptoMail ${outcome.status ?? "no response"}${outcome.body ? `: ${outcome.body}` : ""}`.slice(0, 500);
      await prisma.broadcastRecipient.updateMany({
        where: { id: row.id, status: "SENDING" },
        data: { status: "FAILED", error: reason },
      });
      failedNow++;
    }
  }
  await refreshCounts(campaignId, clock());
  const detail = await campaignDetail(campaignId);
  return { processed, sentNow, failedNow, campaign: detail! };
}

/** Moves FAILED rows back to PENDING so the next batches retry only those. SENT rows are untouched. */
export async function retryFailedRecipients(campaignId: string): Promise<number> {
  const result = await prisma.broadcastRecipient.updateMany({
    where: { campaignId, status: "FAILED" },
    data: { status: "PENDING", error: "", claimedAt: null },
  });
  if (result.count > 0) {
    await prisma.broadcastCampaign.update({ where: { id: campaignId }, data: { status: "SENDING", completedAt: null } });
  }
  await refreshCounts(campaignId);
  return result.count;
}

/**
 * Admin decision for rows left SENDING by a request that died.
 * "sent": the admin checked and the message arrived, so mark SENT (never resent).
 * "retry": the admin checked and it did not arrive, so move back to PENDING.
 */
export async function resolveUnconfirmed(campaignId: string, decision: "sent" | "retry", now = new Date()): Promise<number> {
  const staleBefore = new Date(now.getTime() - BROADCAST_STALE_CLAIM_MS);
  const where = { campaignId, status: "SENDING", claimedAt: { lt: staleBefore } };
  const result =
    decision === "sent"
      ? await prisma.broadcastRecipient.updateMany({ where, data: { status: "SENT", sentAt: now, error: "" } })
      : await prisma.broadcastRecipient.updateMany({
          where,
          data: { status: "PENDING", claimedAt: null, error: "" },
        });
  if (decision === "retry" && result.count > 0) {
    await prisma.broadcastCampaign.update({ where: { id: campaignId }, data: { status: "SENDING", completedAt: null } });
  }
  await refreshCounts(campaignId, now);
  return result.count;
}
