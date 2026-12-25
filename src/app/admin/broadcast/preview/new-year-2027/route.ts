import { renderNewYear2027Html, NEW_YEAR_2027_BANNER_URL } from "@/lib/broadcast/rich-templates";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Admin-only preview of the approved rich New Year 2027 email, rendered for the sample name "Achieng".
 * The banner is loaded from this site (/email/ny2027-banner.png) so the preview works before and after deploy;
 * the email that is sent always uses the hosted https://www.rangach.co.ke URL.
 */
export async function GET() {
  await requireAdmin("/admin/broadcast");
  const html = renderNewYear2027Html("Achieng").replace(NEW_YEAR_2027_BANNER_URL, "/email/ny2027-banner.png");
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
