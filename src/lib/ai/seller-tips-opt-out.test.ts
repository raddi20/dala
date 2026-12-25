import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { BAD_EMAIL_DOMAINS, blockedSellerEmailReason } from "@/lib/seller-mail/blocked-domains";

// Runs against a throwaway SQLite database, never the dev or production database.
const dir = mkdtempSync(join(tmpdir(), "rangach-tips-opt-out-"));
const dbFile = join(dir, "tips.db");
process.env.DATABASE_URL = `file:${dbFile}`;

type Tips = typeof import("@/lib/ai/seller-tips");
type Db = typeof import("@/lib/prisma");
type Unsub = typeof import("@/app/api/ai/tips-unsubscribe/route");

let tips: Tips;
let db: Db;
let unsub: Unsub;

// Last slot of the week (Sunday 23:05 UTC), when the dynamic batch covers everyone still left.
const NOW = new Date("2026-12-27T23:05:00Z");
const SECRET = "tips-test-secret";

async function addShop(input: {
  id: string;
  email: string;
  name?: string;
  published?: boolean;
  adminHidden?: boolean;
  suspended?: boolean;
  prefs?: { tipsEmailOptIn?: boolean; tipsEmailOptOut?: boolean } | null;
  stats?: boolean;
}) {
  await db.prisma.user.create({
    data: {
      id: input.id,
      email: input.email,
      name: input.name ?? `Seller ${input.id}`,
      passwordHash: "hash",
      suspended: input.suspended ?? false,
      storefront: {
        create: {
          id: `shop_${input.id}`,
          slug: `shop-${input.id}`,
          published: input.published ?? true,
          ...{ ["hidden"]: input.adminHidden ?? false },
        },
      },
    },
  });
  if (input.prefs) {
    await db.prisma.sellerAiPrefs.create({ data: { userId: input.id, ...input.prefs } });
  }
  if (input.stats !== false) {
    await db.prisma.statEvent.create({
      data: { kind: "shop_view", storefrontId: `shop_${input.id}`, sessionHash: "s", createdAt: new Date("2026-12-26T10:00:00Z") },
    });
  }
}

before(async () => {
  execFileSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe",
  });
  db = await import("@/lib/prisma");
  tips = await import("@/lib/ai/seller-tips");
  unsub = await import("@/app/api/ai/tips-unsubscribe/route");
});

after(async () => {
  await db?.prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

test("the bad/typo list has the 17 domains from 25 Dec 2026", () => {
  assert.equal(BAD_EMAIL_DOMAINS.length, 17);
  assert.equal(new Set(BAD_EMAIL_DOMAINS).size, 17);
});

test("internal, demo, bad/typo, and invalid addresses are blocked; normal ones are not", () => {
  assert.equal(blockedSellerEmailReason({ email: "akinyi@dala.local" }), "internal/test domain");
  assert.equal(blockedSellerEmailReason({ email: "admin@rangach.co.ke" }), "internal/test domain");
  assert.equal(blockedSellerEmailReason({ email: "someone@example.com" }), "internal/test domain");
  assert.equal(blockedSellerEmailReason({ email: "someone@shop.test" }), "internal/test domain");
  for (const domain of BAD_EMAIL_DOMAINS) {
    assert.equal(blockedSellerEmailReason({ email: `seller@${domain}` }), "bad/typo domain", domain);
    assert.equal(blockedSellerEmailReason({ email: `Seller@${domain.toUpperCase()}` }), "bad/typo domain", domain);
  }
  for (const bad of ["", "no-at-sign", "a@@gmail.com", "a@gmail", "a b@gmail.com", "a..b@gmail.com", "a@gmail..com"]) {
    assert.equal(blockedSellerEmailReason({ email: bad }), "invalid email", bad);
  }
  assert.equal(blockedSellerEmailReason({ email: "amina@gmail.com", shopName: "Mama Atieno" }), "demo shop");
  assert.equal(blockedSellerEmailReason({ email: "amina@gmail.com", shopName: "Amina Fabrics" }), null);
  assert.equal(blockedSellerEmailReason({ email: "  Amina@Gmail.com " }), null);
});

test("weekly loader: opt-out model, suspended/unpublished/hidden excluded, bad domains excluded", async () => {
  await addShop({ id: "no_prefs", email: "noprefs@gmail.com" });
  await addShop({ id: "old_default", email: "olddefault@gmail.com", prefs: { tipsEmailOptIn: false } });
  await addShop({ id: "old_opt_in", email: "oldoptin@gmail.com", prefs: { tipsEmailOptIn: true } });
  await addShop({ id: "opted_out", email: "optedout@gmail.com", prefs: { tipsEmailOptOut: true } });
  await addShop({ id: "suspended", email: "suspended@gmail.com", suspended: true });
  await addShop({ id: "unpublished", email: "draft@gmail.com", published: false });
  await addShop({ id: "admin_hidden", email: "hidden@gmail.com", adminHidden: true });
  await addShop({ id: "demo", email: "atieno@dala.local" });
  await addShop({ id: "internal", email: "admin@rangach.co.ke" });
  await addShop({ id: "demo_name", email: "demo-name@gmail.com", name: "Okello & Co" });
  await addShop({ id: "invalid", email: "not-an-email" });
  let i = 0;
  for (const domain of BAD_EMAIL_DOMAINS) {
    i += 1;
    await addShop({ id: `bad_${i}`, email: `bad${i}@${domain}` });
  }
  await addShop({ id: "bad_gmil_2", email: "second@gmil.com" });

  const sellers = await tips.loadTipSellers(NOW);
  const byId = new Map(sellers.map((seller) => [seller.userId, seller]));

  assert.equal(byId.get("no_prefs")?.tipsEmailOptOut, false, "no SellerAiPrefs row is not opted out");
  assert.equal(byId.get("old_default")?.tipsEmailOptOut, false, "old default tipsEmailOptIn=false is not opted out");
  assert.equal(byId.get("old_opt_in")?.tipsEmailOptOut, false);
  assert.equal(byId.get("opted_out")?.tipsEmailOptOut, true);

  for (const id of ["suspended", "unpublished", "admin_hidden", "demo", "internal", "demo_name", "invalid"]) {
    assert.equal(byId.has(id), false, `${id} must be excluded`);
  }
  for (let n = 1; n <= BAD_EMAIL_DOMAINS.length; n += 1) {
    assert.equal(byId.has(`bad_${n}`), false, `bad_${n} must be excluded`);
  }
  assert.equal(byId.has("bad_gmil_2"), false);
  assert.deepEqual([...byId.keys()].sort(), ["no_prefs", "old_default", "old_opt_in", "opted_out"]);
});

test("weekly run emails sellers who have not opted out, and skips the one who opted out", async () => {
  const mailed: string[] = [];
  const result = await tips.runWeeklySellerTips({
    now: NOW,
    env: {
      NODE_ENV: "test",
      TIPS_EMAIL: "1",
      ZEPTOMAIL_TOKEN: "zoho-token",
      EMAIL_FROM: "Rangach <hello@rangach.co.ke>",
      CRON_SECRET: SECRET,
    } as unknown as NodeJS.ProcessEnv,
    origin: "https://www.rangach.co.ke",
    featureOn: async () => true,
    purge: async () => 0,
    run: async () => ({
      ok: true,
      data: { summary: "A quiet week.", tips: [{ title: "Add a photo", body: "1 listing has no photo.", action: "add_photo" }] },
      provider: "mock",
      model: "mock",
      costMicroUsd: 0,
      latencyMs: 1,
    }),
    send: async (message) => {
      mailed.push(message.to);
      assert.match(message.text, /Unsubscribe: https:\/\/www\.rangach\.co\.ke\/api\/ai\/tips-unsubscribe\?user=/);
      return "sent";
    },
  });
  assert.deepEqual(mailed.sort(), ["noprefs@gmail.com", "olddefault@gmail.com", "oldoptin@gmail.com"]);
  assert.equal(result.emailed, 3);
});

test("one-click unsubscribe works end to end, including when no SellerAiPrefs row exists", async () => {
  const previousCron = process.env.CRON_SECRET;
  process.env.CRON_SECRET = SECRET;
  try {
    const link = tips.unsubscribeUrl("https://www.rangach.co.ke", "no_prefs", SECRET);
    const ok = await unsub.GET(new Request(link));
    assert.equal(ok.status, 200);
    assert.equal(await ok.text(), "You will not get the weekly Rangach note by email.");
    const created = await db.prisma.sellerAiPrefs.findUnique({ where: { userId: "no_prefs" } });
    assert.equal(created?.tipsEmailOptOut, true, "unsubscribe creates the row and opts out");

    const again = await unsub.GET(new Request(tips.unsubscribeUrl("https://www.rangach.co.ke", "old_default", SECRET)));
    assert.equal(again.status, 200);
    const updated = await db.prisma.sellerAiPrefs.findUnique({ where: { userId: "old_default" } });
    assert.equal(updated?.tipsEmailOptOut, true);

    const forged = await unsub.GET(
      new Request(`https://www.rangach.co.ke/api/ai/tips-unsubscribe?user=old_opt_in&token=${tips.unsubscribeToken("no_prefs", SECRET)}`),
    );
    assert.equal(forged.status, 400);
    const untouched = await db.prisma.sellerAiPrefs.findUnique({ where: { userId: "old_opt_in" } });
    assert.equal(untouched?.tipsEmailOptOut, false);
  } finally {
    if (previousCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousCron;
  }

  const sellers = await tips.loadTipSellers(NOW);
  const byId = new Map(sellers.map((seller) => [seller.userId, seller]));
  assert.equal(byId.get("no_prefs")?.tipsEmailOptOut, true);
  assert.equal(byId.get("old_default")?.tipsEmailOptOut, true);
  assert.equal(byId.get("old_opt_in")?.tipsEmailOptOut, false);

  // The settings toggle turns the weekly email back on.
  await tips.setTipsEmailOptOut("no_prefs", false);
  const back = await db.prisma.sellerAiPrefs.findUnique({ where: { userId: "no_prefs" } });
  assert.equal(back?.tipsEmailOptOut, false);
});
