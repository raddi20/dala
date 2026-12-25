import { crossSitePost, jsonNoStore, requireAdminApi } from "@/lib/broadcast/admin-api";
import { campaignDetail, resolveUnconfirmed, retryFailedRecipients } from "@/lib/broadcast/campaigns";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Body { action: "retry-failed" } moves FAILED rows back to PENDING.
 * Body { action: "unconfirmed-sent" | "unconfirmed-retry" } resolves rows left SENDING by a stopped request.
 * Nothing is sent here; the admin then presses Resume.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminApi();
  if (gate.response) return gate.response;
  if (crossSitePost(request)) return jsonNoStore({ error: "Cross-site request refused." }, 403);
  const { id } = await context.params;
  const exists = await prisma.broadcastCampaign.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return jsonNoStore({ error: "Campaign not found." }, 404);
  let action = "";
  try {
    action = String(((await request.json()) as { action?: unknown }).action ?? "");
  } catch {
    action = "";
  }
  let changed = 0;
  if (action === "retry-failed") changed = await retryFailedRecipients(id);
  else if (action === "unconfirmed-sent") changed = await resolveUnconfirmed(id, "sent");
  else if (action === "unconfirmed-retry") changed = await resolveUnconfirmed(id, "retry");
  else return jsonNoStore({ error: "Unknown action." }, 400);
  return jsonNoStore({ changed, campaign: await campaignDetail(id) });
}
