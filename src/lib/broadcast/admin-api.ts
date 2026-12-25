import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";

type AdminUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;

/**
 * Admin check for JSON API routes. Unlike requireAdmin (which redirects pages),
 * this answers 401 when signed out and 403 when signed in without the admin role,
 * and never returns data to a non-admin.
 */
export async function requireAdminApi(): Promise<{ admin: AdminUser; response?: undefined } | { admin?: undefined; response: NextResponse }> {
  const user = await getSessionUser();
  const headers = { "Cache-Control": "no-store" };
  if (!user) return { response: NextResponse.json({ error: "Sign in required." }, { status: 401, headers }) };
  if (user.role !== "admin") return { response: NextResponse.json({ error: "Admins only." }, { status: 403, headers }) };
  return { admin: user };
}

/** Rejects cross-site POSTs: a browser sends Origin on POST, and it must match this host. */
export function crossSitePost(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
    return originHost !== host;
  } catch {
    return true;
  }
}

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
