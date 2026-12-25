import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runWeeklySellerTips, type TipSeller } from "@/lib/ai/seller-tips";
import { runVisibilityTips, type VisibilitySeller } from "@/lib/seller-mail/visibility";
import { computeShopGaps } from "@/lib/seller-mail/gaps";
import {
  computeDynamicWeeklyBatchSize,
  remainingRunsThisWeek,
  VISIBILITY_TIPS_SCHEDULE,
  WEEKLY_TIPS_SCHEDULE,
} from "@/lib/seller-mail/weekly-batch";

// Week of Monday 21 Dec 2026 (UTC).
test("remaining runs counts the current run and every later slot up to Sunday 23:59 UTC", () => {
  const s = WEEKLY_TIPS_SCHEDULE;
  assert.equal(remainingRunsThisWeek(new Date("2026-12-21T00:00:00Z"), s), 84, "Monday before the first slot");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-21T01:05:00Z"), s), 84, "Monday first slot");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-21T01:05:40Z"), s), 84, "a run that starts late still counts itself");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-21T03:05:00Z"), s), 83);
  assert.equal(remainingRunsThisWeek(new Date("2026-12-21T23:05:00Z"), s), 73, "Monday last slot");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-24T01:05:00Z"), s), 48, "Thursday first slot");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-27T21:05:00Z"), s), 2, "Sunday second to last slot");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-27T23:05:00Z"), s), 1, "Sunday last slot");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-27T23:50:00Z"), s), 1, "after the last slot, never below 1");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-28T01:05:00Z"), s), 84, "next Monday starts again");
  assert.equal(remainingRunsThisWeek(new Date("2026-12-21T01:35:00Z"), VISIBILITY_TIPS_SCHEDULE), 84);
  assert.equal(remainingRunsThisWeek(new Date("2026-12-27T23:35:00Z"), VISIBILITY_TIPS_SCHEDULE), 1);
});

test("batch size is ceil(remainingEligible / remainingRunsThisWeek)", () => {
  const size = (remainingEligible: number, runs: number, perRunCeiling = 1000) =>
    computeDynamicWeeklyBatchSize({ remainingEligible, remainingRunsThisWeek: runs, perRunCeiling });
  assert.equal(size(0, 84), 0);
  assert.equal(size(569, 84), 7);
  assert.equal(size(569, 7), 82);
  assert.equal(size(1000, 84), 12);
  assert.equal(size(1200, 84), 15);
  assert.equal(size(10, 1), 10, "last run takes everything left");
  assert.equal(size(5, 0), 5, "runs never treated as less than 1");
  assert.equal(size(1000, 84, 10), 10, "clamped to the per-run ceiling");
  assert.equal(size(5000, 1, 60), 60, "ceiling holds on the last run");
});

test("simulated week covers every shop by the last run, past 569 and 1,000 shops", () => {
  for (const total of [569, 1000, 1500]) {
    let left = total;
    let runsUsed = 0;
    const start = Date.UTC(2026, 11, 21, 1, 5);
    for (let i = 0; i < 84 && left > 0; i += 1) {
      const now = new Date(start + i * 2 * 60 * 60 * 1000);
      const batch = computeDynamicWeeklyBatchSize({
        remainingEligible: left,
        remainingRunsThisWeek: remainingRunsThisWeek(now, WEEKLY_TIPS_SCHEDULE),
        perRunCeiling: 60,
      });
      left -= batch;
      runsUsed += 1;
    }
    assert.equal(left, 0, `${total} shops all handled`);
    assert.ok(runsUsed <= 84);
  }
});

test("vercel.json runs both seller crons every two hours, staggered, with valid Pro cron syntax", () => {
  const config = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as {
    crons: { path: string; schedule: string }[];
  };
  const tips = config.crons.find((cron) => cron.path === "/api/ai/cron/weekly-tips");
  const visibility = config.crons.find((cron) => cron.path === "/api/seller/cron/visibility-tips");
  assert.equal(tips?.schedule, "5 1-23/2 * * *");
  assert.equal(visibility?.schedule, "35 1-23/2 * * *");
  const minutes = config.crons.map((cron) => cron.schedule);
  assert.equal(new Set(minutes).size, minutes.length, "no two crons share a schedule");
});

function tipSeller(i: number, overrides: Partial<TipSeller> = {}): TipSeller {
  return {
    userId: `user_${i}`,
    email: `seller${i}@gmail.com`,
    name: `Seller ${i}`,
    storefrontId: `shop_${i}`,
    tipsEmailOptOut: false,
    alreadySent: false,
    statsJson: "{}",
    ...overrides,
  };
}

const tipsEnv = {
  NODE_ENV: "test",
  TIPS_EMAIL: "1",
  ZEPTOMAIL_TOKEN: "zoho-token",
  EMAIL_FROM: "Rangach <hello@rangach.co.ke>",
  CRON_SECRET: "long-secret",
} as unknown as NodeJS.ProcessEnv;

const okRun = async () => ({
  ok: true as const,
  data: { summary: "A quiet week.", tips: [{ title: "Add a photo", body: "1 listing has no photo.", action: "add_photo" as const }] },
  provider: "mock" as const,
  model: "mock",
  costMicroUsd: 0,
  latencyMs: 1,
});

test("weekly tips: daily runs split the week, and a shop handled this week is skipped next run", async () => {
  const sellers = Array.from({ length: 569 }, (_, i) => tipSeller(i));
  const handled = new Set<string>();
  const mailed: string[] = [];
  const runOnce = async (now: Date) =>
    runWeeklySellerTips({
      now,
      env: tipsEnv,
      featureOn: async () => true,
      purge: async () => 0,
      sellers: sellers.map((seller) => ({ ...seller, alreadySent: handled.has(seller.userId) })),
      run: okRun,
      send: async (message) => {
        mailed.push(message.to);
        return "sent";
      },
      save: async (row) => {
        if (handled.has(row.userId)) throw new Error("duplicate");
        handled.add(row.userId);
      },
      markEmailed: async () => undefined,
    });

  const first = await runOnce(new Date("2026-12-21T01:05:00Z"));
  assert.equal(first.drafted, 7, "ceil(569 / 84)");
  assert.equal(first.deferred, 562);

  const second = await runOnce(new Date("2026-12-21T03:05:00Z"));
  assert.equal(second.drafted, 7, "ceil(562 / 83)");
  assert.equal(new Set(mailed).size, mailed.length, "nobody emailed twice");

  const start = Date.UTC(2026, 11, 21, 1, 5);
  for (let i = 2; i < 84; i += 1) await runOnce(new Date(start + i * 2 * 60 * 60 * 1000));
  assert.equal(handled.size, 569, "every shop handled by the end of the week");
  assert.equal(mailed.length, 569);
  assert.equal(new Set(mailed).size, 569);
});

test("weekly tips: the time budget stops a run cleanly and leaves the rest for later runs", async () => {
  let clock = 0;
  const saved: string[] = [];
  const result = await runWeeklySellerTips({
    now: new Date("2026-12-27T23:05:00Z"),
    env: tipsEnv,
    featureOn: async () => true,
    purge: async () => 0,
    sellers: Array.from({ length: 50 }, (_, i) => tipSeller(i)),
    clock: () => clock,
    timeBudgetMs: 45_000,
    run: async () => {
      clock += 10_000;
      return okRun();
    },
    send: async () => "sent",
    save: async (row) => {
      saved.push(row.userId);
    },
    markEmailed: async () => undefined,
  });
  assert.equal(saved.length, 5, "stops once 45 seconds have passed");
  assert.equal(result.deferred, 45);
});

function visibilitySeller(i: number, overrides: Partial<VisibilitySeller> = {}): VisibilitySeller {
  return {
    userId: `u${i}`,
    storefrontId: `s${i}`,
    email: `shop${i}@gmail.com`,
    name: `Shop ${i}`,
    slug: `shop-${i}`,
    optOut: false,
    lastSentAt: null,
    gaps: computeShopGaps({
      bannerUrl: "",
      bio: "",
      phone: "",
      whatsapp: "",
      offerings: [],
      listings: [],
      branches: [],
      hasSocialHandle: false,
    }),
    ...overrides,
  };
}

const visibilityEnv = {
  SELLER_VISIBILITY_EMAIL: "1",
  ZEPTOMAIL_TOKEN: "tok",
  EMAIL_FROM: "Rangach <no-reply@rangach.co.ke>",
  CRON_SECRET: "secret",
} as unknown as NodeJS.ProcessEnv;

test("visibility tips: dynamic batches cover 1,000+ shops in a week and never email a shop twice", async () => {
  const lastSent = new Map<string, Date>();
  const mailed: string[] = [];
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  const runOnce = async (now: Date) => {
    // Mirrors loadVisibilitySellers: a shop emailed in the last 7 days is not due.
    const sellers = Array.from({ length: 1100 }, (_, i) => visibilitySeller(i)).filter((seller) => {
      const last = lastSent.get(seller.storefrontId);
      return !last || now.getTime() - last.getTime() >= WEEK;
    });
    return runVisibilityTips({
      now,
      env: visibilityEnv,
      sellers,
      send: async (message) => {
        mailed.push(message.to);
        return "sent";
      },
      markSent: async (storefrontId, at) => {
        lastSent.set(storefrontId, at);
      },
    });
  };
  const first = await runOnce(new Date("2026-12-21T01:35:00Z"));
  assert.equal(first.emailed, 14, "ceil(1100 / 84)");
  const start = Date.UTC(2026, 11, 21, 1, 35);
  for (let i = 1; i < 84; i += 1) await runOnce(new Date(start + i * 2 * 60 * 60 * 1000));
  assert.equal(lastSent.size, 1100);
  assert.equal(mailed.length, 1100);
  assert.equal(new Set(mailed).size, 1100, "nobody emailed twice in the week");
});

test("visibility tips: opted-out shops are not counted, and the time budget stops the run", async () => {
  let clock = 0;
  const mailed: string[] = [];
  const sellers = [
    ...Array.from({ length: 20 }, (_, i) => visibilitySeller(i, { optOut: true })),
    ...Array.from({ length: 84 }, (_, i) => visibilitySeller(100 + i)),
  ];
  const result = await runVisibilityTips({
    now: new Date("2026-12-27T23:35:00Z"),
    env: visibilityEnv,
    sellers,
    clock: () => clock,
    timeBudgetMs: 45_000,
    send: async (message) => {
      clock += 20_000;
      mailed.push(message.to);
      return "sent";
    },
    markSent: async () => undefined,
  });
  assert.equal(mailed.length, 3, "stops once 45 seconds have passed");
  assert.equal(mailed.every((to) => Number(to.replace(/\D/g, "")) >= 100), true, "opted-out shops not emailed");
  assert.equal(result.deferred, 81);
});
