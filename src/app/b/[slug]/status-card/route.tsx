import { ImageResponse } from "next/og";
import { APP_TAGLINE, appName } from "@/lib/brand";
import { inlineImage } from "@/lib/og-card";
import { loadShopStatusKit } from "@/lib/og-load";
import { publicOrigin } from "@/lib/payments/origin";
import {
  STATUS_CARD,
  statusCardFileName,
  statusKitDisplayUrl,
  statusKitPlace,
  statusKitUrl,
  statusLinkSize,
  statusNameSize,
} from "@/lib/seller-share/status-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NAVY = "#1a2436";
const CREAM = "#fbf1dc";
const GOLD = "#c8881a";
const PHOTO = 480;

function GateMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <path d="M9.5 26V13.2" stroke={CREAM} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M22.5 26V13.2" stroke={CREAM} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M9.5 13.4c0-4.6 13-4.6 13 0" stroke={CREAM} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M9.5 16.4h13" stroke={GOLD} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

type CardProps = {
  brand: string;
  name: string;
  place: string;
  displayUrl: string;
  photo: string;
};

function StatusCard({ brand, name, place, displayUrl, photo }: CardProps) {
  const initial = (name.trim().charAt(0) || "R").toUpperCase();
  return (
    <div
      style={{
        width: STATUS_CARD.width,
        height: STATUS_CARD.height,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        background: NAVY,
        color: CREAM,
        fontFamily: "sans-serif",
        padding: "200px 70px 260px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <div
          style={{
            width: 92,
            height: 92,
            borderRadius: 24,
            background: "#2a364c",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <GateMark size={60} />
        </div>
        <div style={{ display: "flex", fontSize: 44, letterSpacing: "0.12em", color: GOLD }}>{brand.toUpperCase()}</div>
      </div>

      <div style={{ display: "flex", marginTop: 56, fontSize: 84, letterSpacing: "-0.03em", textAlign: "center" }}>
        Find us on {brand}
      </div>
      <div style={{ display: "flex", width: 160, height: 8, borderRadius: 4, background: GOLD, marginTop: 34 }} />

      <div
        style={{
          display: "flex",
          width: PHOTO,
          height: PHOTO,
          marginTop: 52,
          borderRadius: 56,
          overflow: "hidden",
          border: `10px solid ${CREAM}`,
          background: "#2a364c",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" width={PHOTO - 20} height={PHOTO - 20} style={{ width: PHOTO - 20, height: PHOTO - 20, objectFit: "cover" }} />
        ) : (
          <div style={{ display: "flex", fontSize: 260, color: GOLD }}>{initial}</div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          marginTop: 48,
          fontSize: statusNameSize(name),
          lineHeight: 1.05,
          letterSpacing: "-0.03em",
          textAlign: "center",
          justifyContent: "center",
          maxHeight: 330,
          overflow: "hidden",
        }}
      >
        {name}
      </div>
      {place ? (
        <div style={{ display: "flex", marginTop: 28, fontSize: 40, color: GOLD, textAlign: "center", justifyContent: "center" }}>{place}</div>
      ) : null}

      <div style={{ display: "flex", flex: 1 }} />

      <div
        style={{
          display: "flex",
          width: 940,
          height: 120,
          borderRadius: 60,
          background: CREAM,
          color: NAVY,
          alignItems: "center",
          justifyContent: "center",
          fontSize: statusLinkSize(displayUrl),
        }}
      >
        {displayUrl}
      </div>
      <div style={{ display: "flex", marginTop: 34, fontSize: 32, color: "#c9c2b2" }}>{APP_TAGLINE}</div>
    </div>
  );
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const shop = await loadShopStatusKit(slug);
  if (!shop) return new Response("Shop not found.", { status: 404 });
  const brand = appName();
  const displayUrl = statusKitDisplayUrl(statusKitUrl(await publicOrigin(), shop.slug));
  const props = { brand, name: shop.name, place: statusKitPlace(shop), displayUrl };
  const photo = shop.photoUrl ? await inlineImage(shop.photoUrl, PHOTO - 20, PHOTO - 20) : "";
  const draw = (image: string) =>
    new ImageResponse(<StatusCard {...props} photo={image} />, { width: STATUS_CARD.width, height: STATUS_CARD.height });
  let png: ArrayBuffer | null = null;
  if (photo) {
    try {
      png = await draw(photo).arrayBuffer();
    } catch {
      png = null;
    }
  }
  png ??= await draw("").arrayBuffer();
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(png, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=3600",
      ...(download ? { "Content-Disposition": `attachment; filename="${statusCardFileName(shop.slug)}"` } : {}),
    },
  });
}
