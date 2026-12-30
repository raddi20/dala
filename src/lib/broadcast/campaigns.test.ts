import { withTeamSignatureText } from "@/lib/email/signature";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import type { MailDelivery, TipEmail } from "@/lib/email/zeptomail";

// Own throwaway SQLite database, set before the Prisma client is loaded.
const dir = mkdtempSync(join(tmpdir(), "rangach-broadcast-"));
const dbUrl = `file:${join(dir, "broadcast.db")}`;
process.env.DATABASE_URL = dbUrl;
execFileSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], {
  env: { ...process.env, DATABASE_URL: dbUrl },
  stdio: "ignore",
});

// Loaded after DATABASE_URL points at the throwaway database (no top-level await: tests compile as CJS).
const load = createRequire(import.meta.url);
const { prisma } = load("@/lib/prisma") as typeof import("@/lib/prisma");
const campaigns = load("@/lib/broadcast/campaigns") as typeof import("@/lib/broadcast/campaigns");

test.after(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

const ok = (): MailDelivery => ({ result: "sent", endpoint: "", status: 201, body: "", problems: [] });
const bad = (): MailDelivery => ({ result: "failed", endpoint: "", status: 422, body: "bad recipient", problems: [] });

async function seedUsers() {
  await prisma.broadcastRecipient.deleteMany();
  await prisma.broadcastCampaign.deleteMany();
  await prisma.storefront.deleteMany();
  await prisma.user.deleteMany();
  const mk = (email: string, name: string, extra: { suspended?: boolean; followDigestOptOut?: boolean } = {}) =>
    prisma.user.create({ data: { email, name, passwordHash: "x", ...extra } });
  const users = [];
  for (let i = 0; i < 60; i++) users.push(await mk(`user${String(i).padStart(2, "0")}@gmail.com`, i === 0 ? "" : `User ${i}`));
  await mk("gone@gmail.com", "Suspended", { suspended: true });
  await mk("digest@gmail.com", "Digest out", { followDigestOptOut: true });
  await mk("demo@dala.local", "Demo");
  await mk("typo@gmil.com", "Typo");
  const vis = await mk("vis@gmail.com", "Visibility out");
  await prisma.storefront.create({ data: { userId: vis.id, slug: "vis-shop", visibilityEmailOptOut: true } });
  const shop = await mk("shop@yahoo.com", "Shop ok");
  await prisma.storefront.create({ data: { userId: shop.id, slug: "ok-shop", visibilityEmailOptOut: false } });
  return users;
}

async function newCampaign(expectedCount: number, clientKey?: string) {
  const result = await campaigns.createBroadcastCampaign({
    subject: "Merry Christmas from Rangach",
    bodyText: "Hi {Name},\n\nMerry Christmas!",
    expectedCount,
    clientKey,
    admin: { id: "admin", email: "admin@example.org" },
  });
  assert.ok(result.ok, JSON.stringify(result));
  return result.campaign;
}

test("selection from the database applies every filter", async () => {
  await seedUsers();
  const selection = await campaigns.loadBroadcastSelection();
  assert.equal(selection.scanned, 66);
  assert.equal(selection.recipients.length, 61);
  assert.equal(selection.recipients.some((r) => r.email === "shop@yahoo.com"), true);
  for (const email of ["gone@gmail.com", "digest@gmail.com", "demo@dala.local", "typo@gmil.com", "vis@gmail.com"]) {
    assert.equal(selection.recipients.some((r) => r.email === email), false, email);
  }
});

test("creating a campaign snapshots recipients and refuses a stale confirmed count", async () => {
  await seedUsers();
  const stale = await campaigns.createBroadcastCampaign({
    subject: "S",
    bodyText: "B",
    expectedCount: 60,
    admin: { id: "admin", email: "a@example.org" },
  });
  assert.equal(stale.ok, false);
  const campaign = await newCampaign(61, "key-1");
  assert.equal(campaign.total, 61);
  assert.equal(campaign.pending, 61);
  assert.equal(campaign.status, "READY");
  const again = await campaigns.createBroadcastCampaign({
    subject: "S",
    bodyText: "B",
    expectedCount: 61,
    clientKey: "key-1",
    admin: { id: "admin", email: "a@example.org" },
  });
  assert.ok(again.ok && again.reused && again.campaign.id === campaign.id);
  assert.equal(await prisma.broadcastCampaign.count(), 1);
});

test("batches send each recipient once, personalize, and resume without double-sending", async () => {
  await seedUsers();
  const campaign = await newCampaign(61);
  const sentTo: string[] = [];
  const deliver = async (message: TipEmail) => {
    sentTo.push(message.to);
    return ok();
  };
  const first = await campaigns.sendBroadcastBatch(campaign.id, { deliver });
  assert.equal(first?.processed, 25);
  assert.equal(first?.campaign.sent, 25);
  assert.equal(first?.campaign.pending, 36);

  // Simulate a crash after one claimed row was sent but before it was recorded.
  const stuck = await prisma.broadcastRecipient.findFirst({ where: { campaignId: campaign.id, status: "PENDING" } });
  await prisma.broadcastRecipient.update({
    where: { id: stuck!.id },
    data: { status: "SENDING", claimedAt: new Date(Date.now() - 10 * 60 * 1000) },
  });

  let guard = 0;
  for (;;) {
    const batch = await campaigns.sendBroadcastBatch(campaign.id, { deliver });
    if (!batch || batch.campaign.pending === 0) break;
    assert.ok(++guard < 10);
  }
  const summary = await campaigns.summarizeCampaign(campaign.id);
  assert.equal(summary?.sent, 60);
  assert.equal(summary?.unconfirmed, 1);
  assert.equal(summary?.pending, 0);
  // Resume again: nothing pending, nothing sent again.
  const extra = await campaigns.sendBroadcastBatch(campaign.id, { deliver });
  assert.equal(extra?.processed, 0);
  assert.equal(sentTo.length, 60);
  assert.equal(new Set(sentTo).size, 60);
  assert.equal(sentTo.includes(stuck!.email), false);
  assert.equal(sentTo.includes("typo@gmil.com"), false);

  // Blank name falls back to "there".
  const blank = await prisma.broadcastRecipient.findFirst({ where: { campaignId: campaign.id, name: "" } });
  assert.ok(blank);
});

test("overlapping batch requests never send the same recipient twice", async () => {
  await seedUsers();
  const campaign = await newCampaign(61);
  const sentTo: string[] = [];
  const deliver = async (message: TipEmail) => {
    sentTo.push(message.to);
    await new Promise((resolve) => setTimeout(resolve, 2));
    return ok();
  };
  await Promise.all([
    campaigns.sendBroadcastBatch(campaign.id, { deliver }),
    campaigns.sendBroadcastBatch(campaign.id, { deliver }),
    campaigns.sendBroadcastBatch(campaign.id, { deliver }),
  ]);
  assert.equal(new Set(sentTo).size, sentTo.length);
  const rows = await prisma.broadcastRecipient.findMany({ where: { campaignId: campaign.id, status: "SENT" } });
  assert.deepEqual(rows.map((r) => r.email).sort(), [...sentTo].sort());
});

test("failed sends are recorded and retried without touching sent rows", async () => {
  await seedUsers();
  const campaign = await newCampaign(61);
  const attempts = new Map<string, number>();
  const flaky = async (message: TipEmail) => {
    const n = (attempts.get(message.to) ?? 0) + 1;
    attempts.set(message.to, n);
    return message.to.endsWith("3@gmail.com") && n === 1 ? bad() : ok();
  };
  for (let i = 0; i < 3; i++) await campaigns.sendBroadcastBatch(campaign.id, { deliver: flaky });
  let summary = await campaigns.summarizeCampaign(campaign.id);
  assert.equal(summary?.failed, 6);
  assert.equal(summary?.sent, 55);
  assert.equal(summary?.status, "COMPLETED");

  const moved = await campaigns.retryFailedRecipients(campaign.id);
  assert.equal(moved, 6);
  for (let i = 0; i < 2; i++) await campaigns.sendBroadcastBatch(campaign.id, { deliver: flaky });
  summary = await campaigns.summarizeCampaign(campaign.id);
  assert.equal(summary?.sent, 61);
  assert.equal(summary?.failed, 0);
  for (const [email, n] of attempts) {
    assert.equal(n, email.endsWith("3@gmail.com") ? 2 : 1, email);
  }
});

test("personalization reaches the mail sender", async () => {
  await seedUsers();
  const campaign = await newCampaign(61);
  const messages: TipEmail[] = [];
  await campaigns.sendBroadcastBatch(campaign.id, {
    batchSize: 30,
    deliver: async (m) => {
      messages.push(m);
      return ok();
    },
  });
  assert.equal(messages.length, 30);
  const blank = messages.find((m) => m.to === "user00@gmail.com");
  assert.equal(blank?.text, withTeamSignatureText("Hi there,\n\nMerry Christmas!") + "\n\nUnsubscribe from Rangach broadcasts and announcements: " + blank?.headers?.["List-Unsubscribe"].slice(1, -1));
  const named = messages.find((m) => m.to === "user01@gmail.com");
  assert.equal(named?.text, withTeamSignatureText("Hi User 1,\n\nMerry Christmas!") + "\n\nUnsubscribe from Rangach broadcasts and announcements: " + named?.headers?.["List-Unsubscribe"].slice(1, -1));
  assert.ok(named?.html?.includes("<!-- Rangach email signature"));
  assert.match(named?.html ?? "", /Hi User 1,/);
});

test("unconfirmed rows are resolved only by an explicit admin choice", async () => {
  await seedUsers();
  const campaign = await newCampaign(61);
  const row = await prisma.broadcastRecipient.findFirst({ where: { campaignId: campaign.id } });
  await prisma.broadcastRecipient.update({
    where: { id: row!.id },
    data: { status: "SENDING", claimedAt: new Date(Date.now() - 10 * 60 * 1000) },
  });
  assert.equal((await campaigns.summarizeCampaign(campaign.id))?.unconfirmed, 1);
  assert.equal(await campaigns.resolveUnconfirmed(campaign.id, "retry"), 1);
  assert.equal((await prisma.broadcastRecipient.findUnique({ where: { id: row!.id } }))?.status, "PENDING");
});
