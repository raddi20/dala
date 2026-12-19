import { appName } from "@/lib/brand";

export type StatusKitShop = {
  name: string;
  slug: string;
  town?: string;
  category?: string;
};

export const STATUS_CARD = { width: 1080, height: 1920 } as const;

/** "Kisumu · Food & restaurants". Missing parts are dropped, never shown as blanks. */
export function statusKitPlace(shop: Pick<StatusKitShop, "town" | "category">) {
  return [shop.town, shop.category]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(" · ");
}

export function statusKitUrl(origin: string, slug: string) {
  return `${origin.replace(/\/$/, "")}/b/${encodeURIComponent(slug)}`;
}

/** What the card prints: "rangach.co.ke/b/<slug>", no scheme and no www. */
export function statusKitDisplayUrl(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
}

/** The caption for a WhatsApp status or group. One shop, one link, nothing promised that is not on the page. */
export function statusKitCaption(shop: StatusKitShop, url: string) {
  const place = statusKitPlace(shop);
  const lines = [`Find us on ${appName()}: ${shop.name.trim() || "our shop"}`];
  if (place) lines.push(place);
  lines.push(url);
  return lines.join("\n");
}

export function statusKitWhatsAppHref(caption: string) {
  return `https://wa.me/?text=${encodeURIComponent(caption)}`;
}

export function statusCardFileName(slug: string) {
  const safe = slug.replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "") || "shop";
  return `rangach-${safe}-status.png`;
}

/** Shop name size on the 1080 wide card, so a long name still fits in three lines. */
export function statusNameSize(name: string) {
  const length = name.trim().length;
  if (length > 60) return 54;
  if (length > 36) return 66;
  if (length > 20) return 80;
  return 96;
}

/** Link size so the longest slug still fits inside the 920px pill. */
export function statusLinkSize(displayUrl: string) {
  const fit = Math.floor(860 / Math.max(1, displayUrl.length * 0.56));
  return Math.max(28, Math.min(52, fit));
}
