/**
 * Who receives an admin broadcast email.
 *
 * Eligible: active accounts (suspended = false) that have not opted out of the
 * Monday follow digest (followDigestOptOut = false) and whose shop, if they have
 * one, has not opted out of visibility emails (Storefront.visibilityEmailOptOut
 * is false; accounts with no shop are fine). Addresses must look valid, must not
 * be internal/test addresses, and must not use one of the bad domains below.
 * Duplicates (same address, ignoring case and surrounding spaces) are kept once.
 */

export type BroadcastCandidate = {
  id: string;
  email: string;
  name: string;
  suspended: boolean;
  followDigestOptOut: boolean;
  /** Storefront.visibilityEmailOptOut, or null/undefined when the account has no shop. */
  visibilityEmailOptOut?: boolean | null;
  broadcastOptOut?: boolean;
};

export type BroadcastRecipientChoice = { userId: string; email: string; name: string };

export type ExclusionReason =
  | "suspended"
  | "broadcast opt-out"
  | "follow digest opt-out"
  | "visibility email opt-out"
  | "empty email"
  | "internal/test domain"
  | "bad/typo domain"
  | "invalid syntax"
  | "duplicate";

export type BroadcastSelection = {
  recipients: BroadcastRecipientChoice[];
  excluded: { email: string; reason: ExclusionReason }[];
  excludedByReason: Partial<Record<ExclusionReason, number>>;
  scanned: number;
};

/** Internal and test domains. Never mailed by a broadcast. */
export const BROADCAST_INTERNAL_DOMAINS: readonly string[] = ["dala.local", "rangach.co.ke", "example.com"];

/**
 * Bad or mistyped domains found on 25 Dec 2026 while preparing the Merry Christmas email.
 * 18 accounts used these 17 domains (gmil.com twice). They were removed from the clean list,
 * leaving 584 recipients. Matched exactly, case-insensitively.
 */
export const BROADCAST_BAD_DOMAINS: readonly string[] = [
  "74.gmail.com",
  "gimail.com",
  "45.com",
  "jmail.com",
  "98.gmail.com",
  "84.email",
  "g.emali.com",
  "gmail.comg",
  "72gmail.com",
  "gmil.com",
  "gmal.com",
  "74.co.ke",
  "gamail.com",
  "bedjossolutions.co.ke",
  "gmail.comm",
  "kombewafuneral.co.ke",
  "gmaik.com",
];

const EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function normalizeBroadcastEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export function broadcastEmailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 0 ? "" : email.slice(at + 1);
}

export function isValidBroadcastEmail(email: string): boolean {
  if (!email || email.length > 254 || /\s/.test(email) || email.includes("..")) return false;
  return EMAIL_RE.test(email);
}

function isInternalDomain(domain: string): boolean {
  return BROADCAST_INTERNAL_DOMAINS.includes(domain) || domain.endsWith(".test") || domain.endsWith(".local");
}

/** Why this account is left out, or null when it may receive the broadcast. Duplicate check is separate. */
export function broadcastExclusionReason(row: BroadcastCandidate): ExclusionReason | null {
  if (row.suspended) return "suspended";
  if (row.broadcastOptOut) return "broadcast opt-out";
  if (row.followDigestOptOut) return "follow digest opt-out";
  if (row.visibilityEmailOptOut === true) return "visibility email opt-out";
  const email = normalizeBroadcastEmail(row.email);
  if (!email) return "empty email";
  const domain = broadcastEmailDomain(email);
  if (isInternalDomain(domain)) return "internal/test domain";
  if (BROADCAST_BAD_DOMAINS.includes(domain)) return "bad/typo domain";
  if (!isValidBroadcastEmail(email)) return "invalid syntax";
  return null;
}

export function selectBroadcastRecipients(rows: readonly BroadcastCandidate[]): BroadcastSelection {
  const recipients: BroadcastRecipientChoice[] = [];
  const excluded: { email: string; reason: ExclusionReason }[] = [];
  const excludedByReason: Partial<Record<ExclusionReason, number>> = {};
  const seen = new Set<string>();
  const drop = (email: string, reason: ExclusionReason) => {
    excluded.push({ email, reason });
    excludedByReason[reason] = (excludedByReason[reason] ?? 0) + 1;
  };
  for (const row of rows) {
    const reason = broadcastExclusionReason(row);
    const email = normalizeBroadcastEmail(row.email);
    if (reason) {
      drop(email, reason);
      continue;
    }
    if (seen.has(email)) {
      drop(email, "duplicate");
      continue;
    }
    seen.add(email);
    recipients.push({ userId: row.id, email, name: (row.name ?? "").trim() });
  }
  return { recipients, excluded, excludedByReason, scanned: rows.length };
}
