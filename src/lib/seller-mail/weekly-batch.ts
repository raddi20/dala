/**
 * Dynamic weekly batching for the seller email crons.
 *
 * Both weekly seller emails (AI seller tips and visibility tips) run several times a day,
 * every day. Each run handles about remainingEligible / remainingRunsThisWeek sellers, so the
 * work is spread across the week and every eligible seller is reached by the last run of the
 * week. The week starts Monday 00:00 UTC, the same as weekStartUtc in seller tips.
 */

const MINUTE_MS = 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type WeeklyCronSchedule = {
  /** UTC minute of every run. */
  minute: number;
  /** UTC hours of every run, each day. */
  hours: readonly number[];
};

/** /api/ai/cron/weekly-tips: "5 1-23/2 * * *" (UTC). 12 runs a day, 84 a week. */
export const WEEKLY_TIPS_SCHEDULE: WeeklyCronSchedule = {
  minute: 5,
  hours: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23],
};

/** /api/seller/cron/visibility-tips: "35 1-23/2 * * *" (UTC). 12 runs a day, 84 a week. */
export const VISIBILITY_TIPS_SCHEDULE: WeeklyCronSchedule = {
  minute: 35,
  hours: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23],
};

/** Stop starting new sellers after this long, so the run answers well before the 60 second limit. */
export const RUN_TIME_BUDGET_MS = 45_000;

function weekStartUtc(now: Date): Date {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return date;
}

/**
 * Runs left in this week, counting the current run.
 * A scheduled slot counts when it is at or after the start of the current minute, so a run that
 * starts a few seconds late still counts itself. Never less than 1.
 */
export function remainingRunsThisWeek(now: Date, schedule: WeeklyCronSchedule): number {
  const end = weekStartUtc(now).getTime() + WEEK_MS;
  const from = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  let count = 0;
  for (let t = from; t < end; t += MINUTE_MS) {
    const slot = new Date(t);
    if (slot.getUTCMinutes() === schedule.minute && schedule.hours.includes(slot.getUTCHours())) count += 1;
  }
  return Math.max(1, count);
}

/**
 * Sellers this run should handle: ceil(remainingEligible / remainingRunsThisWeek),
 * clamped to perRunCeiling. The last run of the week gets everything still left, up to the ceiling.
 */
export function computeDynamicWeeklyBatchSize(input: {
  remainingEligible: number;
  remainingRunsThisWeek: number;
  perRunCeiling: number;
}): number {
  const eligible = Math.max(0, Math.floor(input.remainingEligible));
  if (eligible === 0) return 0;
  const runs = Math.max(1, Math.floor(input.remainingRunsThisWeek));
  const ceiling = Math.max(1, Math.floor(input.perRunCeiling));
  return Math.min(ceiling, Math.ceil(eligible / runs));
}
