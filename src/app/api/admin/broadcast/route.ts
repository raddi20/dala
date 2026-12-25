import { crossSitePost, jsonNoStore, requireAdminApi } from "@/lib/broadcast/admin-api";
import { createBroadcastCampaign, loadBroadcastSelection, recentCampaigns } from "@/lib/broadcast/campaigns";
import { broadcastContentError } from "@/lib/broadcast/template";

export const dynamic = "force-dynamic";

/** Recipient count and breakdown, plus recent campaigns. Counts only: no recipient addresses. */
export async function GET() {
  const gate = await requireAdminApi();
  if (gate.response) return gate.response;
  const selection = await loadBroadcastSelection();
  return jsonNoStore({
    eligible: selection.recipients.length,
    scanned: selection.scanned,
    excluded: selection.excluded.length,
    excludedByReason: selection.excludedByReason,
    campaigns: await recentCampaigns(),
  });
}

/** Creates a campaign and snapshots its recipients. Sends nothing by itself. */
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
  const expectedCount = typeof body.expectedCount === "number" ? body.expectedCount : NaN;
  const clientKey = typeof body.clientKey === "string" ? body.clientKey.slice(0, 80) : null;
  const contentError = broadcastContentError(subject, bodyText);
  if (contentError) return jsonNoStore({ error: contentError }, 400);
  if (!Number.isInteger(expectedCount) || expectedCount < 1) {
    return jsonNoStore({ error: "Confirm the recipient count before sending." }, 400);
  }
  const result = await createBroadcastCampaign({
    subject,
    bodyText,
    expectedCount,
    clientKey,
    admin: { id: gate.admin.id, email: gate.admin.email },
  });
  if (!result.ok) return jsonNoStore({ error: result.error, currentCount: result.currentCount }, result.status);
  return jsonNoStore({ campaign: result.campaign, reused: result.reused }, result.reused ? 200 : 201);
}
