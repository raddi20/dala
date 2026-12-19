import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShopStatusKit } from "@/components/shop-status-kit";
import { loadShopStatusKit } from "@/lib/og-load";
import { publicOrigin } from "@/lib/payments/origin";
import { statusKitCaption, statusKitUrl } from "@/lib/seller-share/status-kit";

export const metadata: Metadata = {
  title: "Find us on Rangach · share kit",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ShopSharePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shop = await loadShopStatusKit(slug);
  if (!shop) notFound();
  const url = statusKitUrl(await publicOrigin(), shop.slug);
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 py-6">
      <div>
        <h1 className="font-serif text-2xl text-navy">{shop.name}</h1>
        <p className="mt-1 text-sm text-ink/70">
          A ready WhatsApp status card and caption for this shop.{" "}
          <Link href={`/b/${shop.slug}`} className="font-semibold text-lake-dark underline">
            Back to the shop
          </Link>
        </p>
      </div>
      <ShopStatusKit
        slug={shop.slug}
        name={shop.name}
        caption={statusKitCaption(shop, url)}
        cardPath={`/b/${encodeURIComponent(shop.slug)}/status-card`}
      />
    </div>
  );
}
