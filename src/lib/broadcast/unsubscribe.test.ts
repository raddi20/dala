import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import type { MailDelivery, TipEmail } from "@/lib/email/zeptomail";

const dir = mkdtempSync(join(tmpdir(), "rangach-broadcast-unsub-"));
const dbUrl = "file:" + join(dir, "broadcast.db");
process.env.DATABASE_URL = dbUrl;
process.env.CRON_SECRET = "test-cron-secret-for-broadcasts";
process.env.ZEPTOMAIL_TOKEN = "test-zepto-token";
process.env.EMAIL_FROM = "Rangach <noreply@rangach.example>";
execFileSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], {
  env: { ...process.env, DATABASE_URL: dbUrl },
  stdio: "ignore",
});

type Payload = {
  to: { email_address: { address: string } }[];
  subject: string;
  textbody: string;
  htmlbody?: string;
  mime_headers?: Record<string, string>;
};
const payloads: Payload[] = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
  payloads.push(JSON.parse(String(init?.body)) as Payload);
  return new Response(JSON.stringify({ message: "OK" }), { status: 201 });
}) as typeof fetch;

const load = createRequire(import.meta.url);
const { prisma } = load("@/lib/prisma") as typeof import("@/lib/prisma");
const campaigns = load("@/lib/broadcast/campaigns") as typeof import("@/lib/broadcast/campaigns");
const cron = load("@/lib/broadcast/scheduled-cron") as typeof import("@/lib/broadcast/scheduled-cron");
const unsub = load("@/lib/broadcast/unsubscribe") as typeof import("@/lib/broadcast/unsubscribe");
const route = load("@/app/api/broadcast/unsubscribe/route") as typeof import("@/app/api/broadcast/unsubscribe/route");
const mail = load("@/lib/email/zeptomail") as typeof import("@/lib/email/zeptomail");
const signature = load("@/lib/email/signature") as typeof import("@/lib/email/signature");
const { digestUnsubscribeToken } = load("@/lib/community/unsubscribe") as typeof import("@/lib/community/unsubscribe");
const { visibilityUnsubscribeToken } = load("@/lib/seller-mail/unsubscribe") as typeof import("@/lib/seller-mail/unsubscribe");
const { deleteUserAccount } = load("@/lib/account-deletion") as typeof import("@/lib/account-deletion");
const { rateBucketKey } = load("@/lib/rate-limit") as typeof import("@/lib/rate-limit");

type User = Awaited<ReturnType<typeof prisma.user.create>>;
let admin: User;

test.after(async () => {
  globalThis.fetch = originalFetch;
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

async function reset() {
  payloads.length = 0;
  process.env.CRON_SECRET = "test-cron-secret-for-broadcasts";
  await prisma.broadcastRecipient.deleteMany();
  await prisma.broadcastCampaign.deleteMany();
  await prisma.broadcastOptOut.deleteMany();
  await prisma.sellerTip.deleteMany();
  await prisma.sellerAiPrefs.deleteMany();
  await prisma.diasporaWaitlist.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  await prisma.aiListingDraft.deleteMany();
  await prisma.shopBadgeEvent.deleteMany();
  await prisma.user.deleteMany();
  admin = await prisma.user.create({
    data: { email: "owner@rangach.co.ke", name: "Admin", passwordHash: "x", role: "admin" },
  });
}

const mk = (name: string) =>
  prisma.user.create({ data: { email: name + "@gmail.com", name, passwordHash: "x" } });

async function create(templateKey = "plain", scheduled = false) {
  const selection = await campaigns.loadBroadcastSelection();
  const result = await campaigns.createBroadcastCampaign({
    subject: "News",
    bodyText: "Hi {Name},\n\nNews from Rangach.",
    expectedCount: selection.recipients.length,
    templateKey,
    scheduledFor: scheduled ? new Date(Date.now() + 60 * 60 * 1000) : null,
    admin: { id: admin.id, email: admin.email },
  });
  assert.ok(result.ok, JSON.stringify(result));
  return result.campaign;
}

const later = () => new Date(Date.now() + 2 * 60 * 60 * 1000);

function assertUnsubscribable(p: Payload): string {
  const headers = p.mime_headers;
  assert.ok(headers, "mime headers present");
  assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  const match = /^<(.+)>$/.exec(headers["List-Unsubscribe"]);
  assert.ok(match);
  const url = match[1];
  assert.ok(p.textbody.includes("Unsubscribe from Rangach broadcasts and announcements: " + url));
  assert.ok(p.htmlbody?.includes('href="' + url.replace(/&/g, "&amp;") + '"'));
  assert.equal(p.textbody.split(signature.TEAM_SIGNATURE_TEXT).length, 2);
  assert.equal(p.htmlbody?.split(signature.TEAM_SIGNATURE_HTML).length, 2);
  assert.ok(p.textbody.indexOf(url) > p.textbody.indexOf(signature.TEAM_SIGNATURE_TEXT));
  return url;
}

test("broadcast tokens are signed, specific to broadcasts and recipients, and reject tampering", async () => {
  await reset();
  const a = await mk("a");
  const b = await mk("b");
  const secret = process.env.CRON_SECRET!;
  const url = unsub.broadcastUnsubscribeUrl({ userId: a.id });
  assert.deepEqual(unsub.verifyBroadcastUnsubscribe(new URL(url)), { userId: a.id });

  const badUrls: string[] = [];
  const swap = new URL(url);
  swap.searchParams.set("user", b.id);
  badUrls.push(swap.toString());
  const tamper = new URL(url);
  const token = tamper.searchParams.get("token")!;
  tamper.searchParams.set("token", (token[0] === "0" ? "1" : "0") + token.slice(1));
  badUrls.push(tamper.toString());
  badUrls.push(url.split("&token=")[0]);
  badUrls.push("https://www.rangach.co.ke/api/broadcast/unsubscribe");
  for (const other of [digestUnsubscribeToken(a.id, secret), visibilityUnsubscribeToken(a.id, secret)]) {
    const u = new URL(url);
    u.searchParams.set("token", other);
    badUrls.push(u.toString());
  }
  for (const bad of badUrls) {
    assert.equal((await route.GET(new Request(bad))).status, 400);
    assert.equal((await route.POST(new Request(bad, { method: "POST" }))).status, 400);
  }
  assert.equal(unsub.verifyBroadcastUnsubscribe(new URL(url), "different-secret"), null);
  assert.equal(unsub.verifyBroadcastUnsubscribe(new URL(url), ""), null);
  assert.equal(await prisma.broadcastOptOut.count(), 0);

  await prisma.storefront.create({ data: { userId: a.id, slug: "a-shop" } });
  const response = await route.GET(new Request(url));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.match(text, /You have unsubscribed from Rangach broadcasts and announcements/);
  assert.match(text, /Monday note about shops you follow and your seller-tip emails are unchanged/);
  const post = await route.POST(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    }),
  );
  assert.equal(post.status, 200);
  assert.equal(await prisma.broadcastOptOut.count(), 1);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).followDigestOptOut, false);
  assert.equal((await prisma.storefront.findUniqueOrThrow({ where: { userId: a.id } })).visibilityEmailOptOut, false);
  assert.equal(await prisma.sellerAiPrefs.count({ where: { userId: a.id } }), 0);

  const second = await route.POST(
    new Request(unsub.broadcastUnsubscribeUrl({ userId: b.id }), { method: "POST", body: "List-Unsubscribe=One-Click" }),
  );
  assert.equal(second.status, 200);
  assert.equal(await prisma.broadcastOptOut.count(), 2);
});

test("new immediate and scheduled recipient lists exclude broadcast opt-outs", async () => {
  await reset();
  const a = await mk("a");
  await mk("b");
  const c = await mk("c");
  await prisma.sellerAiPrefs.create({ data: { userId: c.id, tipsEmailOptOut: true } });
  await unsub.recordBroadcastOptOut({ userId: a.id });

  const selection = await campaigns.loadBroadcastSelection();
  assert.deepEqual(selection.recipients.map((r) => r.email), ["b@gmail.com", "c@gmail.com"]);
  assert.equal(selection.excludedByReason["broadcast opt-out"], 1);
  for (const scheduled of [false, true]) {
    const campaign = await create("plain", scheduled);
    const rows = await prisma.broadcastRecipient.findMany({ where: { campaignId: campaign.id } });
    assert.equal(rows.length, 2);
    assert.equal(rows.some((r) => r.userId === a.id), false);
  }
});

for (const scheduled of [false, true]) {
  test((scheduled ? "scheduled cron" : "manual batch") + " rechecks recipients, skips ineligible ones, and never sends twice", async () => {
    await reset();
    const keep = await mk("keep");
    const out = await mk("out");
    const suspended = await mk("suspended");
    const deleted = await mk("deleted");
    const legacyDeleted = await mk("legacy");
    const digest = await mk("digest");
    const visibility = await mk("visibility");
    const changed = await mk("changed");
    await prisma.storefront.create({ data: { userId: visibility.id, slug: "visibility-shop" } });
    const campaign = await create(scheduled ? "new_year_2027" : "plain", scheduled);

    await route.GET(new Request(unsub.broadcastUnsubscribeUrl({ userId: out.id })));
    await prisma.user.update({ where: { id: suspended.id }, data: { suspended: true } });
    await deleteUserAccount(deleted.id);
    await prisma.user.delete({ where: { id: legacyDeleted.id } });
    await prisma.user.update({ where: { id: digest.id }, data: { followDigestOptOut: true } });
    await prisma.storefront.update({ where: { userId: visibility.id }, data: { visibilityEmailOptOut: true } });
    await prisma.user.update({ where: { id: changed.id }, data: { email: "newaddress@gmail.com" } });

    if (scheduled) {
      await Promise.all([
        cron.runScheduledBroadcasts({ now: later }),
        cron.runScheduledBroadcasts({ now: later }),
      ]);
    } else {
      await Promise.all([
        campaigns.sendBroadcastBatch(campaign.id),
        campaigns.sendBroadcastBatch(campaign.id),
      ]);
    }
    assert.deepEqual(payloads.map((p) => p.to[0].email_address.address), [keep.email]);
    assert.deepEqual(unsub.verifyBroadcastUnsubscribe(new URL(assertUnsubscribable(payloads[0]))), { userId: keep.id });

    const rows = await prisma.broadcastRecipient.findMany({ where: { campaignId: campaign.id } });
    const byUser = new Map(rows.map((r) => [r.userId, r]));
    assert.equal(byUser.has(deleted.id), false);
    assert.equal(byUser.get(keep.id)?.status, "SENT");
    const expected: [string, RegExp][] = [
      [out.id, /unsubscribed from broadcasts/],
      [suspended.id, /suspended/],
      [legacyDeleted.id, /account deleted/],
      [digest.id, /Monday note/],
      [visibility.id, /visibility/],
      [changed.id, /email address changed/],
    ];
    for (const [id, reason] of expected) {
      assert.equal(byUser.get(id)?.status, "SKIPPED");
      assert.match(byUser.get(id)?.error ?? "", reason);
      assert.equal(byUser.get(id)?.attempts, 0);
    }
    assert.equal(byUser.get(legacyDeleted.id)?.email.includes("legacy@"), false);

    assert.equal(await campaigns.retryFailedRecipients(campaign.id), 0);
    await campaigns.sendBroadcastBatch(campaign.id);
    await cron.runScheduledBroadcasts({ now: later });
    assert.equal(payloads.length, 1);
    const summary = await campaigns.summarizeCampaign(campaign.id);
    assert.equal(summary?.status, "COMPLETED");
    assert.equal(summary?.skipped, 6);
    assert.equal(summary?.pending, 0);
    assert.equal(summary?.total, 7);
    assert.equal(summary?.failed, 0);
  });
}

test("an unsubscribe during a batch stops that recipient later in the same batch, including retries", async () => {
  await reset();
  await mk("a");
  await mk("b");
  const campaign = await create();
  const sent: string[] = [];
  const deliver = async (m: TipEmail): Promise<MailDelivery> => {
    sent.push(m.to);
    const other = sent.length === 1
      ? await prisma.user.findFirstOrThrow({ where: { email: m.to === "a@gmail.com" ? "b@gmail.com" : "a@gmail.com" } })
      : null;
    if (other) await unsub.recordBroadcastOptOut({ userId: other.id });
    return { result: "failed", endpoint: "", status: 422, body: "failed", problems: [] };
  };
  await campaigns.sendBroadcastBatch(campaign.id, { deliver });
  assert.equal(sent.length, 1);

  const first = await prisma.user.findUniqueOrThrow({ where: { email: sent[0] } });
  await unsub.recordBroadcastOptOut({ userId: first.id });
  assert.equal(await campaigns.retryFailedRecipients(campaign.id), 1);
  await campaigns.sendBroadcastBatch(campaign.id, { deliver });
  assert.equal(sent.length, 1);
  assert.equal((await campaigns.summarizeCampaign(campaign.id))?.skipped, 2);
});

test("plain and New Year broadcasts, and admin test sends, carry unsubscribe links and headers", async () => {
  await reset();
  const a = await mk("a");
  for (const template of ["plain", "new_year_2027"]) {
    const campaign = await create(template);
    await campaigns.sendBroadcastBatch(campaign.id);
  }
  assert.equal(payloads.length, 2);
  for (const p of payloads) assertUnsubscribable(p);

  // Supply a signed-in admin to the real route handlers, only within this test process.
  const sessionPath = load.resolve("@/lib/session");
  const moduleCache = load.cache as Record<string, NodeModule>;
  const originalSession = moduleCache[sessionPath];
  moduleCache[sessionPath] = {
    id: sessionPath,
    filename: sessionPath,
    loaded: true,
    exports: { getSessionUser: async () => admin, requireAdmin: async () => admin },
    children: [],
    paths: [],
  } as unknown as NodeModule;
  try {
    const testRoute = load("@/app/api/admin/broadcast/test/route") as typeof import("@/app/api/admin/broadcast/test/route");
    const sendTest = (body: Record<string, unknown>) =>
      testRoute.POST(
        new Request("https://www.rangach.co.ke/api/admin/broadcast/test", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ subject: "Test", bodyText: "Hi {Name}", ...body }),
        }),
      );
    payloads.length = 0;
    for (const templateKey of ["plain", "new_year_2027"]) {
      assert.equal((await sendTest({ templateKey })).status, 200);
      assert.equal((await sendTest({ templateKey, to: a.email })).status, 200);
      assert.equal((await sendTest({ templateKey, to: "external@yahoo.com" })).status, 200);
    }
    const adminMail = load("@/lib/actions/admin-mail") as typeof import("@/lib/actions/admin-mail");
    await adminMail.sendAdminTestEmail(null, new FormData());
    assert.equal(payloads.length, 7);
    const targets = payloads.map((p) => unsub.verifyBroadcastUnsubscribe(new URL(assertUnsubscribable(p))));
    assert.deepEqual(targets[0], { userId: admin.id });
    assert.deepEqual(targets[1], { userId: a.id });
    assert.deepEqual(targets[2], { email: "external@yahoo.com" });
    assert.deepEqual(targets[6], { userId: admin.id });

    assert.equal((await route.GET(new Request(assertUnsubscribable(payloads[1])))).status, 200);
    assert.equal((await route.GET(new Request(assertUnsubscribable(payloads[2])))).status, 200);
    assert.equal(await prisma.broadcastOptOut.count({ where: { userId: admin.id } }), 0);
    await prisma.user.create({ data: { email: "external@yahoo.com", name: "External", passwordHash: "x" } });
    assert.equal((await campaigns.loadBroadcastSelection()).recipients.length, 0);

    // The manual route goes through the same recheck.
    const b = await mk("b");
    await mk("c");
    const campaign = await create();
    await unsub.recordBroadcastOptOut({ userId: b.id });
    payloads.length = 0;
    const manual = load("@/app/api/admin/broadcast/[id]/send-batch/route") as typeof import("@/app/api/admin/broadcast/[id]/send-batch/route");
    const response = await manual.POST(
      new Request("https://www.rangach.co.ke/api/admin/broadcast/x/send-batch", { method: "POST" }),
      { params: Promise.resolve({ id: campaign.id }) },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(payloads.map((p) => p.to[0].email_address.address), ["c@gmail.com"]);
  } finally {
    if (originalSession) moduleCache[sessionPath] = originalSession;
    else delete moduleCache[sessionPath];
  }

  payloads.length = 0;
  await mail.deliverMail({ to: a.email, name: a.name, subject: "Password reset", text: "Reset your password." });
  assert.equal(payloads[0].mime_headers, undefined);
  assert.equal(payloads[0].textbody.includes("Unsubscribe"), false);
});

test("broadcasts are not sent without a signing secret and remain pending", async () => {
  await reset();
  await mk("a");
  const campaign = await create();
  const auth = process.env.AUTH_SECRET;
  delete process.env.CRON_SECRET;
  delete process.env.AUTH_SECRET;
  try {
    const result = await campaigns.sendBroadcastBatch(campaign.id);
    assert.match(result?.blocked ?? "", /signed unsubscribe links/);
    assert.equal(payloads.length, 0);
    assert.equal(result?.campaign.pending, 1);
  } finally {
    process.env.CRON_SECRET = "test-cron-secret-for-broadcasts";
    if (auth !== undefined) process.env.AUTH_SECRET = auth;
  }
});

async function addRecords(user: User, campaignId: string) {
  for (let week = 0; week < 2; week++) {
    await prisma.sellerTip.create({
      data: { userId: user.id, weekStart: new Date(Date.UTC(2026, 11, 7 + week * 7)), statsJson: "{}" },
    });
  }
  const shop = await prisma.storefront.create({
    data: { userId: user.id, slug: "shop-" + user.id, visibilityEmailOptOut: true, lastVisibilityEmailAt: new Date(), thankYouEmailSentAt: new Date() },
  });
  await prisma.sellerAiPrefs.create({ data: { userId: user.id, tipsEmailOptOut: true } });
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: "token-" + user.id, expiresAt: new Date(Date.now() + 60000) },
  });
  await unsub.recordBroadcastOptOut({ userId: user.id });
  await prisma.diasporaWaitlist.create({
    data: { name: user.name, email: user.email, country: "UK", homeArea: "", baskets: "", consentAt: new Date() },
  });
  await prisma.rateLimitBucket.create({
    data: { key: rateBucketKey("password_reset_email", user.email, 0), count: 1, windowStart: new Date() },
  });
  const exists = await prisma.broadcastRecipient.findUnique({
    where: { campaignId_userId: { campaignId, userId: user.id } },
  });
  if (!exists) {
    await prisma.broadcastRecipient.create({ data: { campaignId, userId: user.id, email: user.email, name: user.name, status: "SENT" } });
  }
  return shop;
}

test("deleting an account removes all of its email records and leaves other accounts untouched", async () => {
  await reset();
  const a = await mk("a");
  const b = await mk("b");
  const campaign = await create("plain", true);
  await addRecords(admin, campaign.id);
  await addRecords(b, campaign.id);
  // Restore a pending recipient for the user being deleted, and add an email-only opt-out.
  await create();
  await addRecords(a, campaign.id);
  const hash = unsub.broadcastEmailHash(a.email);
  await prisma.broadcastOptOut.create({ data: { key: "email:" + hash, emailHash: hash } });
  await prisma.aiListingDraft.create({ data: { userId: a.id, inputText: "", suggestionJson: "{}" } });
  await prisma.aiListingDraft.create({ data: { userId: b.id, inputText: "", suggestionJson: "{}" } });

  const result = await deleteUserAccount(a.id);
  assert.equal(result.deleted, true);
  assert.equal(await prisma.user.count({ where: { id: a.id } }), 0);
  for (const delegate of [
    prisma.sellerTip,
    prisma.broadcastRecipient,
    prisma.sellerAiPrefs,
    prisma.broadcastOptOut,
    prisma.passwordResetToken,
    prisma.storefront,
  ] as unknown as { count: (args: { where: { userId: string } }) => Promise<number> }[]) {
    assert.equal(await delegate.count({ where: { userId: a.id } }), 0);
    assert.ok(await delegate.count({ where: { userId: b.id } }) > 0);
  }
  assert.equal(await prisma.broadcastOptOut.count({ where: { emailHash: hash } }), 0);
  assert.deepEqual((await prisma.diasporaWaitlist.findMany()).map((r) => r.email).sort(), [admin.email, b.email].sort());
  assert.equal(
    await prisma.rateLimitBucket.count({ where: { key: rateBucketKey("password_reset_email", a.email, 0) } }),
    0,
  );
  assert.deepEqual((await prisma.aiListingDraft.findMany()).map((r) => r.userId), [b.id]);

  // An old unsubscribe link must not recreate data for a deleted account.
  const old = await route.GET(new Request(unsub.broadcastUnsubscribeUrl({ userId: a.id })));
  assert.equal(old.status, 200);
  assert.match(await old.text(), /account has been deleted/);
  assert.equal(await prisma.broadcastOptOut.count({ where: { userId: a.id } }), 0);
  assert.deepEqual(await deleteUserAccount(a.id), { deleted: false });

  // Deleting the admin keeps shared broadcasts for other recipients without the admin's identity.
  await deleteUserAccount(admin.id);
  const shared = await prisma.broadcastCampaign.findUniqueOrThrow({ where: { id: campaign.id } });
  assert.equal(shared.createdById, "");
  assert.equal(shared.createdByEmail, "");
  assert.equal(await prisma.broadcastRecipient.count({ where: { campaignId: campaign.id, userId: b.id } }), 1);
});

test("failed account deletion rolls back and deletes nothing", async () => {
  await reset();
  const a = await mk("a");
  const campaign = await create();
  const shop = await addRecords(a, campaign.id);
  await prisma.shopBadgeEvent.create({
    data: { storefrontId: shop.id, badge: "phone", action: "grant", adminId: admin.id },
  });
  await prisma.sellerTip.create({ data: { userId: admin.id, weekStart: new Date(), statsJson: "{}" } });
  await assert.rejects(deleteUserAccount(admin.id));
  assert.equal(await prisma.user.count({ where: { id: admin.id } }), 1);
  assert.equal(await prisma.sellerTip.count({ where: { userId: admin.id } }), 1);
  const after = await prisma.broadcastCampaign.findUniqueOrThrow({ where: { id: campaign.id } });
  assert.equal(after.createdById, admin.id);
});
