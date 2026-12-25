import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import type { MailDelivery, TipEmail } from "@/lib/email/zeptomail";

const dir = mkdtempSync(join(tmpdir(), "rangach-broadcast-sched-"));
const dbUrl = `file:${join(dir, "broadcast.db")}`;
process.env.DATABASE_URL = dbUrl;
execFileSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], {
  env: { ...process.env, DATABASE_URL: dbUrl },
  stdio: "ignore",
});

const load = createRequire(import.meta.url);
const { prisma } = load("@/lib/prisma") as typeof import("@/lib/prisma");
const campaigns = load("@/lib/broadcast/campaigns") as typeof import("@/lib/broadcast/campaigns");
const cron = load("@/lib/broadcast/scheduled-cron") as typeof import("@/lib/broadcast/scheduled-cron");
const cronRoute = load("@/app/api/admin/broadcast/cron/route") as typeof import("@/app/api/admin/broadcast/cron/route");
const rich = load("@/lib/broadcast/rich-templates") as typeof import("@/lib/broadcast/rich-templates");

test.after(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

const ok = (): MailDelivery => ({ result: "sent", endpoint: "", status: 201, body: "", problems: [] });

type Sent = { to: string; html: string; text: string; subject: string };

function recorder(sent: Sent[], onSend?: () => void) {
  return async (message: TipEmail): Promise<MailDelivery> => {
    sent.push({ to: message.to, html: message.html ?? "", text: message.text ?? "", subject: message.subject });
    onSend?.();
    return ok();
  };
}

const ELIGIBLE = 40;

async function seedUsers() {
  await prisma.broadcastRecipient.deleteMany();
  await prisma.broadcastCampaign.deleteMany();
  await prisma.storefront.deleteMany();
  await prisma.user.deleteMany();
  for (let i = 0; i < ELIGIBLE; i++) {
    await prisma.user.create({
      data: { email: `user${String(i).padStart(2, "0")}@gmail.com`, name: i === 0 ? "" : `User ${i}`, passwordHash: "x" },
    });
  }
  await prisma.user.create({ data: { email: "demo@dala.local", name: "Demo", passwordHash: "x" } });
}

async function schedule(at: Date, templateKey = "new_year_2027", clientKey?: string) {
  const result = await campaigns.createBroadcastCampaign({
    subject: rich.NEW_YEAR_2027_SUBJECT,
    bodyText: rich.NEW_YEAR_2027_BODY,
    expectedCount: ELIGIBLE,
    clientKey,
    templateKey,
    scheduledFor: at,
    admin: { id: "admin", email: "admin@example.org" },
  });
  assert.ok(result.ok, JSON.stringify(result));
  return result.campaign;
}

async function manual() {
  const result = await campaigns.createBroadcastCampaign({
    subject: "Manual",
    bodyText: "Hi {Name}",
    expectedCount: ELIGIBLE,
    admin: { id: "admin", email: "admin@example.org" },
  });
  assert.ok(result.ok);
  return result.campaign;
}

async function statuses(campaignId: string) {
  const rows = await prisma.broadcastRecipient.groupBy({ by: ["status"], where: { campaignId }, _count: { _all: true } });
  return Object.fromEntries(rows.map((r) => [r.status, r._count._all])) as Record<string, number>;
}

const T0 = new Date("2026-12-26T10:00:00Z");
const DUE = new Date("2027-01-01T06:00:00Z");
const AFTER_DUE = new Date("2027-01-01T06:05:00Z");

test("scheduling snapshots recipients as PENDING with status SCHEDULED and keeps the template key", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  assert.equal(c.status, "SCHEDULED");
  assert.equal(c.scheduledFor, DUE.toISOString());
  assert.equal(c.templateKey, "new_year_2027");
  assert.equal(c.total, ELIGIBLE);
  assert.equal(c.pending, ELIGIBLE);
  assert.equal(c.startedAt, null);
  assert.deepEqual(await statuses(c.id), { PENDING: ELIGIBLE });
  const list = await campaigns.scheduledCampaigns();
  assert.equal(list.length, 1);
  const plain = await manual();
  assert.equal(plain.status, "READY");
  assert.equal(plain.templateKey, "plain");
  assert.equal(plain.scheduledFor, null);
});

test("a manual send-batch cannot start a scheduled campaign early or a canceled one", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  const sent: Sent[] = [];
  const early = await campaigns.sendBroadcastBatch(c.id, { deliver: recorder(sent), now: () => T0 });
  assert.ok(early?.blocked);
  assert.equal(sent.length, 0);
  assert.equal((await campaigns.summarizeCampaign(c.id))?.status, "SCHEDULED");
  assert.ok((await campaigns.cancelScheduledCampaign(c.id)).ok);
  const afterCancel = await campaigns.sendBroadcastBatch(c.id, { deliver: recorder(sent), now: () => AFTER_DUE });
  assert.ok(afterCancel?.blocked);
  assert.equal(sent.length, 0);
});

test("cancel only works while SCHEDULED, and canceling twice is harmless", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  const first = await campaigns.cancelScheduledCampaign(c.id);
  assert.ok(first.ok && first.campaign.status === "CANCELED" && first.campaign.canceledAt);
  const again = await campaigns.cancelScheduledCampaign(c.id);
  assert.ok(again.ok && again.campaign.status === "CANCELED");
  const m = await manual();
  const refused = await campaigns.cancelScheduledCampaign(m.id);
  assert.equal(refused.ok, false);
  const missing = await campaigns.cancelScheduledCampaign("nope");
  assert.equal(missing.ok, false);
});

test("cron ignores future SCHEDULED, CANCELED, and manual campaigns", async () => {
  await seedUsers();
  const future = await schedule(DUE);
  const canceled = await schedule(new Date("2026-12-26T09:00:00Z"));
  await prisma.broadcastCampaign.update({ where: { id: canceled.id }, data: { status: "CANCELED", canceledAt: T0 } });
  const paused = await manual();
  // Manual campaign started and paused by the admin with recipients still waiting.
  await campaigns.sendBroadcastBatch(paused.id, { batchSize: 5, deliver: recorder([]) });
  const ready = await manual();
  const sent: Sent[] = [];
  const report = await cron.runScheduledBroadcasts({ deliver: recorder(sent), now: () => T0 });
  assert.equal(sent.length, 0);
  assert.deepEqual(report.started, []);
  assert.equal((await campaigns.summarizeCampaign(future.id))?.status, "SCHEDULED");
  assert.equal((await campaigns.summarizeCampaign(canceled.id))?.status, "CANCELED");
  assert.deepEqual(await statuses(canceled.id), { PENDING: ELIGIBLE });
  assert.deepEqual(await statuses(paused.id), { PENDING: ELIGIBLE - 5, SENT: 5 });
  assert.equal((await campaigns.summarizeCampaign(ready.id))?.status, "READY");
});

test("a canceled scheduled campaign is never sent by the cron after its time passes", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  assert.ok((await campaigns.cancelScheduledCampaign(c.id)).ok);
  const sent: Sent[] = [];
  await cron.runScheduledBroadcasts({ deliver: recorder(sent), now: () => AFTER_DUE });
  assert.equal(sent.length, 0);
  assert.equal((await campaigns.summarizeCampaign(c.id))?.status, "CANCELED");
});

test("cron sends a due scheduled campaign with the rich layout and marks it COMPLETED", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  const sent: Sent[] = [];
  const report = await cron.runScheduledBroadcasts({ deliver: recorder(sent), now: () => DUE });
  assert.deepEqual(report.started, [c.id]);
  assert.equal(sent.length, ELIGIBLE);
  assert.equal(new Set(sent.map((s) => s.to)).size, ELIGIBLE);
  assert.ok(sent.every((s) => s.html.includes("https://www.rangach.co.ke/email/ny2027-banner.png")));
  assert.ok(sent.some((s) => s.html.includes("Hi there,</p>") && s.text.startsWith("Hi there,")));
  assert.ok(sent.some((s) => s.html.includes("Hi User 5,</p>")));
  const summary = await campaigns.summarizeCampaign(c.id);
  assert.equal(summary?.status, "COMPLETED");
  assert.equal(summary?.sent, ELIGIBLE);
  assert.deepEqual(report.completed, [c.id]);
  // Later runs do nothing more.
  const again: Sent[] = [];
  await cron.runScheduledBroadcasts({ deliver: recorder(again), now: () => AFTER_DUE });
  assert.equal(again.length, 0);
});

test("the 45s cutoff stops new sends and the next run resumes with zero double-sends", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  const sent: Sent[] = [];
  let fakeNow = 0;
  // Each send takes 4 seconds of fake time.
  const deliver = recorder(sent, () => {
    fakeNow += 4000;
  });
  const first = await cron.runScheduledBroadcasts({ deliver, now: () => AFTER_DUE, clockMs: () => fakeNow });
  assert.equal(first.timedOut, true);
  assert.ok(sent.length > 0 && sent.length < ELIGIBLE, `sent ${sent.length}`);
  const mid = await statuses(c.id);
  assert.equal(mid.SENDING ?? 0, 0);
  assert.equal((await campaigns.summarizeCampaign(c.id))?.status, "SENDING");
  const second = await cron.runScheduledBroadcasts({ deliver: recorder(sent), now: () => AFTER_DUE });
  assert.equal(second.timedOut, false);
  assert.equal(sent.length, ELIGIBLE);
  assert.equal(new Set(sent.map((s) => s.to)).size, ELIGIBLE);
  assert.equal((await campaigns.summarizeCampaign(c.id))?.status, "COMPLETED");
});

test("overlapping cron runs never double-send", async () => {
  await seedUsers();
  const c = await schedule(DUE);
  const sent: Sent[] = [];
  const slow = async (message: TipEmail) => {
    await new Promise((resolve) => setTimeout(resolve, 2));
    sent.push({ to: message.to, html: message.html ?? "", text: message.text ?? "", subject: message.subject });
    return ok();
  };
  await Promise.all([
    cron.runScheduledBroadcasts({ deliver: slow, now: () => AFTER_DUE }),
    cron.runScheduledBroadcasts({ deliver: slow, now: () => AFTER_DUE }),
    cron.runScheduledBroadcasts({ deliver: slow, now: () => AFTER_DUE }),
  ]);
  // Anything left by a race is picked up by a later run.
  await cron.runScheduledBroadcasts({ deliver: slow, now: () => AFTER_DUE });
  assert.equal(sent.length, ELIGIBLE);
  assert.equal(new Set(sent.map((s) => s.to)).size, ELIGIBLE);
  assert.equal((await campaigns.summarizeCampaign(c.id))?.status, "COMPLETED");
});

test("a scheduled plain campaign sends the plain layout", async () => {
  await seedUsers();
  const c = await schedule(DUE, "plain");
  const sent: Sent[] = [];
  await cron.runScheduledBroadcasts({ deliver: recorder(sent), now: () => AFTER_DUE });
  assert.equal(sent.length, ELIGIBLE);
  assert.ok(sent.every((s) => !s.html.includes("ny2027-banner")));
  assert.equal((await campaigns.summarizeCampaign(c.id))?.status, "COMPLETED");
});

test("cron route rejects missing or wrong CRON_SECRET and runs with the right one", async () => {
  const env = { CRON_SECRET: "test-secret" } as unknown as NodeJS.ProcessEnv;
  let runs = 0;
  const run = (async () => {
    runs++;
    return { started: [], processedCampaigns: [], completed: [], sentNow: 0, failedNow: 0, timedOut: false };
  }) as unknown as typeof cron.runScheduledBroadcasts;
  const deps = { env, run, mailReady: () => true };
  const url = "https://www.rangach.co.ke/api/admin/broadcast/cron";
  assert.equal((await cronRoute.handleBroadcastCron(new Request(url), deps)).status, 401);
  assert.equal(
    (await cronRoute.handleBroadcastCron(new Request(url, { headers: { authorization: "Bearer wrong" } }), deps)).status,
    401,
  );
  assert.equal(
    (await cronRoute.handleBroadcastCron(new Request(url, { headers: { authorization: "Bearer test-secret" } }), { ...deps, env: {} as NodeJS.ProcessEnv })).status,
    401,
  );
  assert.equal(runs, 0);
  const good = await cronRoute.handleBroadcastCron(new Request(url, { headers: { authorization: "Bearer test-secret" } }), deps);
  assert.equal(good.status, 200);
  assert.equal(runs, 1);
  const noMail = await cronRoute.handleBroadcastCron(new Request(url, { headers: { authorization: "Bearer test-secret" } }), {
    ...deps,
    mailReady: () => false,
  });
  assert.equal(noMail.status, 200);
  assert.equal(runs, 1);
});
