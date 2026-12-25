import { prisma } from "@/lib/prisma";
import { BROADCAST_BATCH_SIZE, sendBroadcastBatch, summarizeCampaign, type Deliver } from "@/lib/broadcast/campaigns";

/** Stop starting new sends after this long, comfortably inside Vercel's 60s maxDuration. */
export const BROADCAST_CRON_BUDGET_MS = 45_000;

export type ScheduledRunReport = {
  started: string[];
  processedCampaigns: string[];
  completed: string[];
  sentNow: number;
  failedNow: number;
  timedOut: boolean;
};

/**
 * Sends scheduled broadcasts that are due.
 * 1. Moves due SCHEDULED campaigns to SENDING with a conditional update, so overlapping cron runs never race.
 * 2. Sends PENDING recipients of scheduled campaigns that are SENDING, in small batches, using the same
 *    per-recipient atomic claim as the admin page, so nobody is sent the same email twice.
 * 3. Stops starting new sends at the time budget; the next run continues where this one stopped.
 * Manual campaigns (scheduledFor = null), including ones an admin paused, and CANCELED campaigns are never touched.
 */
export async function runScheduledBroadcasts(
  options: { deliver?: Deliver; now?: () => Date; budgetMs?: number; clockMs?: () => number } = {},
): Promise<ScheduledRunReport> {
  const clock = options.now ?? (() => new Date());
  const clockMs = options.clockMs ?? (() => Date.now());
  const startedMs = clockMs();
  const budget = options.budgetMs ?? BROADCAST_CRON_BUDGET_MS;
  const outOfTime = () => clockMs() - startedMs >= budget;
  const report: ScheduledRunReport = {
    started: [],
    processedCampaigns: [],
    completed: [],
    sentNow: 0,
    failedNow: 0,
    timedOut: false,
  };

  const now = clock();
  const due = await prisma.broadcastCampaign.findMany({
    where: { status: "SCHEDULED", scheduledFor: { not: null, lte: now } },
    orderBy: { scheduledFor: "asc" },
    select: { id: true },
  });
  for (const row of due) {
    const moved = await prisma.broadcastCampaign.updateMany({
      where: { id: row.id, status: "SCHEDULED", scheduledFor: { not: null, lte: now } },
      data: { status: "SENDING", startedAt: clock() },
    });
    if (moved.count === 1) report.started.push(row.id);
  }

  const active = await prisma.broadcastCampaign.findMany({
    where: {
      scheduledFor: { not: null },
      status: "SENDING",
      recipients: { some: { status: "PENDING" } },
    },
    orderBy: { scheduledFor: "asc" },
    select: { id: true },
  });

  for (const row of active) {
    if (outOfTime()) {
      report.timedOut = true;
      break;
    }
    report.processedCampaigns.push(row.id);
    for (;;) {
      if (outOfTime()) {
        report.timedOut = true;
        break;
      }
      const result = await sendBroadcastBatch(row.id, {
        batchSize: BROADCAST_BATCH_SIZE,
        deliver: options.deliver,
        now: clock,
        shouldStop: outOfTime,
      });
      if (!result || result.blocked) break;
      report.sentNow += result.sentNow;
      report.failedNow += result.failedNow;
      if (result.campaign.pending === 0 || result.processed === 0) break;
    }
    const summary = await summarizeCampaign(row.id, clock());
    if (summary?.status === "COMPLETED") report.completed.push(row.id);
  }
  return report;
}
