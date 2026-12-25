/** Validation for "Schedule for later" times on admin broadcasts. */

/** Smallest lead time accepted, so a schedule cannot race the next cron tick while the admin is confirming. */
export const SCHEDULE_MIN_LEAD_MS = 60 * 1000;
/** Furthest ahead a broadcast can be scheduled. */
export const SCHEDULE_MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export type ScheduleParse = { ok: true; at: Date | null } | { ok: false; error: string };

/**
 * Parses an optional scheduledFor value. Missing, null, or "" means "send now" (at = null).
 * Otherwise it must be an ISO 8601 timestamp with an explicit zone (Z or +hh:mm), in the future,
 * and no more than a year ahead.
 */
export function parseScheduledFor(value: unknown, now = new Date()): ScheduleParse {
  if (value === undefined || value === null || value === "") return { ok: true, at: null };
  if (typeof value !== "string" || !ISO_WITH_ZONE.test(value.trim())) {
    return { ok: false, error: "Enter a valid scheduled date and time." };
  }
  const ms = Date.parse(value.trim());
  if (!Number.isFinite(ms)) return { ok: false, error: "Enter a valid scheduled date and time." };
  const at = new Date(ms);
  // Reject impossible calendar dates that Date.parse rolls over (for example 2027-02-30).
  const [y, m, d] = value.trim().slice(0, 10).split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return { ok: false, error: "Enter a valid scheduled date and time." };
  }
  if (at.getTime() <= now.getTime()) return { ok: false, error: "The scheduled time must be in the future." };
  if (at.getTime() < now.getTime() + SCHEDULE_MIN_LEAD_MS) {
    return { ok: false, error: "Schedule at least one minute ahead, or choose Send now." };
  }
  if (at.getTime() > now.getTime() + SCHEDULE_MAX_AHEAD_MS) {
    return { ok: false, error: "Schedule no more than a year ahead." };
  }
  return { ok: true, at };
}

function formatIn(at: Date, timeZone: string, label: string): string {
  const text = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
  return `${text} ${label}`;
}

/** One scheduled instant shown in Luxembourg time, Nairobi time, and UTC. */
export function describeScheduledFor(at: Date): { cet: string; eat: string; utc: string } {
  const cetZone = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Luxembourg", timeZoneName: "short" })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value;
  return {
    cet: formatIn(at, "Europe/Luxembourg", cetZone === "GMT+2" || cetZone === "CEST" ? "CEST" : "CET"),
    eat: formatIn(at, "Africa/Nairobi", "EAT"),
    utc: formatIn(at, "UTC", "UTC"),
  };
}
