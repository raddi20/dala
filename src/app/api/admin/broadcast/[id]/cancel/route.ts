import { crossSitePost, jsonNoStore, requireAdminApi } from "@/lib/broadcast/admin-api";
import { cancelScheduledCampaign } from "@/lib/broadcast/campaigns";

export const dynamic = "force-dynamic";

/** Cancels a scheduled broadcast that has not started. Admin only, same-site POST only. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminApi();
  if (gate.response) return gate.response;
  if (crossSitePost(request)) return jsonNoStore({ error: "Cross-site request refused." }, 403);
  const { id } = await context.params;
  const result = await cancelScheduledCampaign(id);
  if (!result.ok) return jsonNoStore({ error: result.error }, result.status);
  return jsonNoStore({ campaign: result.campaign });
}
