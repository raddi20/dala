import { crossSitePost, jsonNoStore, requireAdminApi } from "@/lib/broadcast/admin-api";
import { isValidBroadcastEmail, normalizeBroadcastEmail } from "@/lib/broadcast/recipients";
import { broadcastContentError, greetingName, renderBroadcast } from "@/lib/broadcast/template";
import { normalizeTemplateKey } from "@/lib/broadcast/rich-templates";
import { deliverMail } from "@/lib/email/zeptomail";

export const dynamic = "force-dynamic";

/**
 * Sends one rendered copy to the signed-in admin, or to the test address typed on the page.
 * Uses the admin's own name for {Name}, or "there" when it is blank. Touches no campaign.
 */
export async function POST(request: Request) {
  const gate = await requireAdminApi();
  if (gate.response) return gate.response;
  if (crossSitePost(request)) return jsonNoStore({ error: "Cross-site request refused." }, 403);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonNoStore({ error: "Invalid request." }, 400);
  }
  const subject = typeof body.subject === "string" ? body.subject : "";
  const bodyText = typeof body.bodyText === "string" ? body.bodyText : "";
  const templateKey = normalizeTemplateKey(body.templateKey);
  if (!templateKey) return jsonNoStore({ error: "Unknown template." }, 400);
  const contentError = broadcastContentError(subject, bodyText);
  if (contentError) return jsonNoStore({ error: contentError }, 400);
  const to = normalizeBroadcastEmail(typeof body.to === "string" && body.to.trim() ? body.to : gate.admin.email);
  if (!isValidBroadcastEmail(to)) return jsonNoStore({ error: "Enter a valid test email address." }, 400);
  const rendered = renderBroadcast({ subject, bodyText, name: gate.admin.name, templateKey });
  const delivery = await deliverMail({
    to,
    name: greetingName(gate.admin.name),
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
  });
  return jsonNoStore({
    result: delivery.result,
    to,
    status: delivery.status,
    problems: delivery.problems,
    body: delivery.body,
  });
}
