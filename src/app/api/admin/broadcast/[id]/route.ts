import { jsonNoStore, requireAdminApi } from "@/lib/broadcast/admin-api";
import { campaignDetail } from "@/lib/broadcast/campaigns";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminApi();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const campaign = await campaignDetail(id);
  if (!campaign) return jsonNoStore({ error: "Campaign not found." }, 404);
  return jsonNoStore({ campaign });
}
