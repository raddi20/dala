"use client";

import { useState } from "react";
import { btnPrimary, btnSecondary, cardClass, fieldClass } from "@/components/ui";
import { statusKitWhatsAppHref } from "@/lib/seller-share/status-kit";

/**
 * "Find us on Rangach" kit for one shop: the 9:16 status card, a one-tap WhatsApp share,
 * and the same text and link to copy. The card is a plain PNG route on our own origin, so
 * it downloads the same on Android Chrome and iPhone Safari.
 */
export function ShopStatusKit({
  slug,
  name,
  caption,
  cardPath,
}: {
  slug: string;
  name: string;
  caption: string;
  cardPath: string;
}) {
  const [copied, setCopied] = useState<"" | "yes" | "fail">("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied("yes");
      window.setTimeout(() => setCopied(""), 2500);
    } catch {
      setCopied("fail");
    }
  }

  return (
    <section className={`${cardClass} grid gap-4 p-4 sm:grid-cols-[minmax(0,220px)_1fr]`} aria-label="Find us on Rangach share kit">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cardPath}
        alt={`WhatsApp status card for ${name}`}
        width={1080}
        height={1920}
        loading="lazy"
        className="mx-auto aspect-[9/16] w-full max-w-[220px] rounded-2xl border border-line bg-navy object-cover"
      />
      <div className="grid content-start gap-3">
        <div>
          <h2 className="font-serif text-xl text-navy">Find us on Rangach</h2>
          <p className="mt-1 text-sm text-ink/70">
            Post the card on your WhatsApp status, then paste the text so people can tap the link to {name}.
          </p>
        </div>
        <a href={`${cardPath}?download=1`} download={`rangach-${slug}-status.png`} className={btnPrimary}>
          Download status card
        </a>
        <a href={statusKitWhatsAppHref(caption)} target="_blank" rel="noreferrer" className={btnSecondary}>
          Share on WhatsApp
        </a>
        <label className="grid gap-1 text-sm font-medium text-ink/80">
          Text and link for your status or a group
          <textarea readOnly value={caption} rows={4} className={`${fieldClass} text-sm`} onFocus={(event) => event.currentTarget.select()} />
        </label>
        <button type="button" className={btnSecondary} onClick={copy}>
          {copied === "yes" ? "Copied" : "Copy text + link"}
        </button>
        <p className="min-h-5 text-sm" role="status" aria-live="polite">
          {copied === "yes" ? "Copied. Paste it under your status or into a group." : null}
          {copied === "fail" ? "Could not copy. Select the text above and copy it." : null}
        </p>
      </div>
    </section>
  );
}
