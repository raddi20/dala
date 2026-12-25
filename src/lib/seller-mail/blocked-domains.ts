/**
 * Addresses the weekly seller emails must never go to, so we do not bounce or mail ourselves.
 *
 * Internal/test: @dala.local (seeded demo accounts), @rangach.co.ke, example.com, and any
 * .test or .local domain. Bad/typo: the domains found on 25 Dec 2026 while preparing the
 * Merry Christmas email, when 18 accounts on these 17 domains were removed from the list.
 */

import { shouldSkipSellerEmail } from "@/lib/seller-mail/demo";

/** Internal and test domains. Never mailed. */
export const INTERNAL_EMAIL_DOMAINS: readonly string[] = ["dala.local", "rangach.co.ke", "example.com"];

/** Bad or mistyped domains (17 domains, 18 accounts). Matched exactly, case-insensitively. */
export const BAD_EMAIL_DOMAINS: readonly string[] = [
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

export function normalizeSellerEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export function sellerEmailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 0 ? "" : email.slice(at + 1);
}

export function isValidSellerEmail(email: string): boolean {
  if (!email || email.length > 254 || /\s/.test(email) || email.includes("..")) return false;
  return EMAIL_RE.test(email);
}

export function isInternalEmailDomain(domain: string): boolean {
  return INTERNAL_EMAIL_DOMAINS.includes(domain) || domain.endsWith(".test") || domain.endsWith(".local");
}

export type BlockedEmailReason = "invalid email" | "internal/test domain" | "bad/typo domain" | "demo shop";

/** Why this seller address must not be mailed, or null when it may be mailed. */
export function blockedSellerEmailReason(input: {
  email?: string | null;
  shopName?: string | null;
}): BlockedEmailReason | null {
  const email = normalizeSellerEmail(input.email);
  if (!isValidSellerEmail(email)) return "invalid email";
  const domain = sellerEmailDomain(email);
  if (isInternalEmailDomain(domain)) return "internal/test domain";
  if (BAD_EMAIL_DOMAINS.includes(domain)) return "bad/typo domain";
  if (shouldSkipSellerEmail({ email, shopName: input.shopName })) return "demo shop";
  return null;
}
