import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/ai/cron-auth";
import { runScheduledBroadcasts } from "@/lib/broadcast/scheduled-cron";
import { canSendMail, mailConfigProblems } from "@/lib/email/zeptomail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron GETs this path every 10 minutes with `Authorization: Bearer $CRON_SECRET`.
 * Missing or wrong secret: 401. Sends due scheduled broadcasts in safe batches and resumes unfinished ones.
 */
export async function handleBroadcastCron(
  request: Request,
  deps: { env?: NodeJS.ProcessEnv; run?: typeof runScheduledBroadcasts; mailReady?: () => boolean } = {},
): Promise<Response> {
  const env = deps.env ?? process.env;
  if (!cronAuthorized(request, env)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const mailReady = deps.mailReady ?? canSendMail;
  if (!mailReady()) {
    // Leave campaigns untouched so nothing is marked FAILED just because mail settings are missing.
    return NextResponse.json({ skipped: "mail not configured", problems: mailConfigProblems(env) });
  }
  try {
    const result = await (deps.run ?? runScheduledBroadcasts)();
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 500 });
  }
}

export function GET(request: Request) {
  return handleBroadcastCron(request);
}
