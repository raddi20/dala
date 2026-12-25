import { crossSitePost, jsonNoStore, requireAdminApi } from "@/lib/broadcast/admin-api";
import { BROADCAST_BATCH_SIZE, sendBroadcastBatch } from "@/lib/broadcast/campaigns";
import { canSendMail, mailConfigProblems } from "@/lib/email/zeptomail";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Sends the next small batch of PENDING recipients. Safe to call again after a failure or refresh. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminApi();
  if (gate.response) return gate.response;
  if (crossSitePost(request)) return jsonNoStore({ error: "Cross-site request refused." }, 403);
  if (!canSendMail()) {
    return jsonNoStore({ error: `Mail is not configured: ${mailConfigProblems(process.env).join("; ")}` }, 503);
  }
  const { id } = await context.params;
  let batchSize = BROADCAST_BATCH_SIZE;
  try {
    const body = (await request.json()) as { batchSize?: unknown };
    if (typeof body?.batchSize === "number" && Number.isFinite(body.batchSize)) batchSize = body.batchSize;
  } catch {
    // No body: use the default batch size.
  }
  const result = await sendBroadcastBatch(id, { batchSize });
  if (!result) return jsonNoStore({ error: "Campaign not found." }, 404);
  if (result.blocked) return jsonNoStore({ error: result.blocked, campaign: result.campaign }, 409);
  return jsonNoStore(result);
}
