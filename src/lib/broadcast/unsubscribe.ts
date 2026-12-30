import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { lockAccount } from "@/lib/account-lock";
import { signOutgoingMail } from "@/lib/email/signature";
import type { TipEmail } from "@/lib/email/zeptomail";

const SITE = "https://www.rangach.co.ke";

export type BroadcastUnsubscribeTarget = { userId: string } | { email: string };

export function broadcastUnsubscribeSecret(): string {
  return process.env.CRON_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || "";
}

export function normalizeBroadcastAddress(email: string): string {
  return email.trim().toLowerCase();
}

export function broadcastEmailHash(email: string): string {
  return createHash("sha256").update(normalizeBroadcastAddress(email)).digest("hex");
}

function signedValue(target: BroadcastUnsubscribeTarget): string {
  return "userId" in target
    ? "broadcast:" + target.userId
    : "broadcast-test-address:" + normalizeBroadcastAddress(target.email);
}

export function broadcastUnsubscribeToken(target: BroadcastUnsubscribeTarget, secret: string): string {
  return createHmac("sha256", secret).update(signedValue(target)).digest("hex");
}

export function broadcastUnsubscribeUrl(target: BroadcastUnsubscribeTarget, secret = broadcastUnsubscribeSecret()): string {
  if (!secret) throw new Error("Broadcast unsubscribe links cannot be signed: CRON_SECRET or AUTH_SECRET is missing.");
  const token = broadcastUnsubscribeToken(target, secret);
  const who =
    "userId" in target
      ? "user=" + encodeURIComponent(target.userId)
      : "email=" + encodeURIComponent(normalizeBroadcastAddress(target.email));
  return SITE + "/api/broadcast/unsubscribe?" + who + "&token=" + token;
}

export function verifyBroadcastUnsubscribe(url: URL, secret = broadcastUnsubscribeSecret()): BroadcastUnsubscribeTarget | null {
  if (!secret) return null;
  const user = url.searchParams.get("user");
  const email = url.searchParams.get("email");
  const token = url.searchParams.get("token") ?? "";
  let target: BroadcastUnsubscribeTarget;
  if (user && email === null) target = { userId: user };
  else if (email && user === null) target = { email };
  else return null;
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return timingSafeEqual(Buffer.from(broadcastUnsubscribeToken(target, secret), "hex"), Buffer.from(token, "hex"))
    ? target
    : null;
}

function escape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Adds a separate footer after the unchanged branded signature, in both parts, and the one-click headers. */
export function withBroadcastUnsubscribe(message: TipEmail, target: BroadcastUnsubscribeTarget): TipEmail {
  const url = broadcastUnsubscribeUrl(target);
  const signed = signOutgoingMail(message);
  const footer =
    '<div style="max-width:560px;margin:0 auto;padding:0 16px 28px;text-align:center;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,\'Helvetica Neue\',Arial,sans-serif;font-size:13px;line-height:1.5;color:#5c6573;"><a href="' +
    escape(url) +
    '" style="color:#5c6573;text-decoration:underline;">Unsubscribe from Rangach broadcasts and announcements</a></div>';
  const at = signed.html.toLowerCase().lastIndexOf("</body>");
  const html = at === -1 ? signed.html + "\n" + footer : signed.html.slice(0, at) + footer + "\n" + signed.html.slice(at);
  return {
    ...signed,
    text: signed.text.replace(/\s+$/, "") + "\n\nUnsubscribe from Rangach broadcasts and announcements: " + url,
    html,
    headers: {
      ...message.headers,
      "List-Unsubscribe": "<" + url + ">",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** A test email's link belongs to the address that receives it, never automatically to the admin who sent it. */
export async function broadcastTestTarget(email: string): Promise<BroadcastUnsubscribeTarget> {
  const normalized = normalizeBroadcastAddress(email);
  const user = await prisma.user.findUnique({ where: { email: normalized }, select: { id: true } });
  if (user) return { userId: user.id };
  if (email !== normalized) {
    const original = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (original) return { userId: original.id };
  }
  return { email: normalized };
}

export async function broadcastOptedOut(userId: string, ...emails: string[]): Promise<boolean> {
  const hashes = [...new Set(emails.map(broadcastEmailHash))];
  const count = await prisma.broadcastOptOut.count({
    where: { OR: [{ userId }, ...(hashes.length ? [{ emailHash: { in: hashes } }] : [])] },
  });
  return count > 0;
}

export async function loadBroadcastOptOuts(): Promise<(userId: string, email: string) => boolean> {
  const rows = await prisma.broadcastOptOut.findMany({ select: { userId: true, emailHash: true } });
  const users = new Set(rows.map((r) => r.userId).filter(Boolean));
  const hashes = new Set(rows.map((r) => r.emailHash).filter(Boolean));
  return (userId, email) => users.has(userId) || (hashes.size > 0 && hashes.has(broadcastEmailHash(email)));
}

export type BroadcastUnsubscribeResult = "unsubscribed" | "deleted";

export async function recordBroadcastOptOut(target: BroadcastUnsubscribeTarget): Promise<BroadcastUnsubscribeResult> {
  return prisma.$transaction(async (tx) => {
    let userId: string | null = null;
    if ("userId" in target) {
      await lockAccount(tx, target.userId);
      const user = await tx.user.findUnique({ where: { id: target.userId }, select: { id: true } });
      if (!user) return "deleted";
      userId = user.id;
    } else {
      const user = await tx.user.findUnique({
        where: { email: normalizeBroadcastAddress(target.email) },
        select: { id: true },
      });
      userId = user?.id ?? null;
    }
    if (userId) {
      if (!("userId" in target)) {
        await lockAccount(tx, userId);
        if (!(await tx.user.findUnique({ where: { id: userId }, select: { id: true } }))) return "deleted";
      }
      const key = "user:" + userId;
      await tx.broadcastOptOut.upsert({ where: { key }, create: { key, userId }, update: {} });
    } else if ("email" in target) {
      const emailHash = broadcastEmailHash(target.email);
      const key = "email:" + emailHash;
      await tx.broadcastOptOut.upsert({ where: { key }, create: { key, emailHash }, update: {} });
    }
    return "unsubscribed";
  });
}
