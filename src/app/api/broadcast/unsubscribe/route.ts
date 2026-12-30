import { recordBroadcastOptOut, verifyBroadcastUnsubscribe } from "@/lib/broadcast/unsubscribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

function page(title: string, message: string, status: number, plain: boolean): Response {
  if (plain) {
    return new Response(title + " " + message, {
      status,
      headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      "<title>" + title + " | Rangach</title></head>" +
      '<body style="margin:0;background:#fffcf6;color:#141a24;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;">' +
      '<main style="max-width:560px;margin:48px auto;padding:32px 24px;background:#fff;border:1px solid #e8e0d4;">' +
      '<p style="font-family:Georgia,serif;font-size:24px;margin:0 0 20px;">Rangach</p>' +
      '<h1 style="font-size:24px;">' + title + "</h1>" +
      '<p style="font-size:16px;line-height:1.65;">' + message + "</p>" +
      "</main></body></html>",
    { status, headers: { ...headers, "content-type": "text/html; charset=utf-8" } },
  );
}

async function unsubscribe(request: Request): Promise<Response> {
  const plain = request.method === "POST";
  const target = verifyBroadcastUnsubscribe(new URL(request.url));
  if (!target) {
    return page("This unsubscribe link is not valid.", "Your email preferences have not been changed.", 400, plain);
  }
  try {
    const result = await recordBroadcastOptOut(target);
    if (result === "deleted") {
      return page(
        "This Rangach account has been deleted.",
        "Rangach broadcasts and announcements will not be sent for this deleted account.",
        200,
        plain,
      );
    }
    return page(
      "You have unsubscribed from Rangach broadcasts and announcements.",
      "We will no longer send you broadcast emails or announcements from Rangach, including holiday greetings. " +
        "Your Monday note about shops you follow and your seller-tip emails are unchanged. " +
        "Password-reset emails and other emails needed for your account will still be sent.",
      200,
      plain,
    );
  } catch {
    return page("Could not update that preference.", "Please try the link again.", 500, plain);
  }
}

export async function GET(request: Request) {
  return unsubscribe(request);
}

/** RFC 8058 one-click unsubscribe from the mail client. */
export async function POST(request: Request) {
  return unsubscribe(request);
}
