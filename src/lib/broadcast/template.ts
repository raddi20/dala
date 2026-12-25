import { renderNewYear2027Html, TEMPLATE_NEW_YEAR_2027 } from "@/lib/broadcast/rich-templates";
import {
  TEAM_SIGNATURE_TEXT,
  teamSignatureHtmlBlock,
  withTeamSignatureText,
} from "@/lib/email/signature";

/** Broadcast email templates: the Merry Christmas 2026 preset, {Name} personalization, and HTML rendering. */

export const BROADCAST_SITE_URL = "https://www.rangach.co.ke";
export const NAME_PLACEHOLDER = "{Name}";
export const NAME_FALLBACK = "there";
export const BROADCAST_SUBJECT_MAX = 200;
export const BROADCAST_BODY_MAX = 20000;

export const CHRISTMAS_2026_SUBJECT = "Merry Christmas from Rangach";

export const CHRISTMAS_2026_BODY = [
  "Hi {Name},",
  "",
  "Merry Christmas from all of us at Rangach!",
  "",
  "Thank you for being part of our growing community — we just passed 500+ shops on Rangach, and it means a lot to have you with us. Wishing you, your family, and your business peace, joy, and a great year ahead.",
  "",
  "Warmly,",
  "Kevin & the Rangach team",
  "https://www.rangach.co.ke",
].join("\n");

/**
 * Greeting name: the account's display name, trimmed. Blank or missing names become "there".
 * Line breaks inside a name are flattened so they cannot break the message layout.
 */
export function greetingName(name: string | null | undefined): string {
  const clean = (name ?? "").replace(/\s+/g, " ").trim();
  return clean || NAME_FALLBACK;
}

/** Plain-text body with every {Name} replaced. */
export function personalizeText(body: string, name: string | null | undefined): string {
  return body.split(NAME_PLACEHOLDER).join(greetingName(name));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const URL_RE = /https:\/\/[^\s<]+/g;

/** Escaped text with bare https:// links made clickable. Trailing punctuation stays outside the link. */
function linkifyEscaped(escaped: string): string {
  return escaped.replace(URL_RE, (match) => {
    const trail = match.match(/[.,;:!?)]+$/)?.[0] ?? "";
    const url = trail ? match.slice(0, -trail.length) : match;
    return `<a href="${url}" style="color:#9a6412;text-decoration:underline;">${url}</a>${trail}`;
  });
}

/**
 * Rangach-branded HTML for a personalized plain-text body.
 * Blank lines separate paragraphs; single line breaks become <br>. Everything is HTML-escaped first.
 */
export function renderBroadcastHtml(personalizedText: string, subject: string): string {
  const signed = withTeamSignatureText(personalizedText);
  const sigAt = signed.indexOf(TEAM_SIGNATURE_TEXT);
  const beforeSignature = sigAt === -1 ? signed : signed.slice(0, sigAt);
  const afterSignature = sigAt === -1 ? "" : signed.slice(sigAt + TEAM_SIGNATURE_TEXT.length);
  const paragraphs = beforeSignature
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.replace(/^\n+|\n+$/g, ""))
    .filter((block) => block.length > 0)
    .map((block) => {
      const lines = block.split("\n").map((line) => linkifyEscaped(escapeHtml(line)));
      return `<p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#141a24;">${lines.join("<br>")}</p>`;
    })
    .join("\n");
  const footerLines = afterSignature
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => linkifyEscaped(escapeHtml(line)));
  const signatureBlock =
    sigAt === -1
      ? ""
      : `${teamSignatureHtmlBlock()}${
          footerLines.length > 0
            ? `\n<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#5c6573;">${footerLines.join("<br>")}</p>`
            : ""
        }`;
  const safeSubject = escapeHtml(subject);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background:#fffcf6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeSubject}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffcf6;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #e8e0d4;border-radius:14px;overflow:hidden;">
<tr><td style="background:#1a2436;padding:22px 32px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.2;color:#fbf1dc;letter-spacing:0.2px;">Rangach</td></tr>
<tr><td style="height:4px;background:#c8881a;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
${paragraphs}
${signatureBlock}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export type RenderedBroadcast = { subject: string; text: string; html: string };

/**
 * Renders one recipient's copy. templateKey "new_year_2027" uses the approved rich layout for the HTML part;
 * the plain-text part is always the personalized bodyText. Both parts end with the branded team signature. Unknown or missing keys render the plain layout.
 */
export function renderBroadcast(input: {
  subject: string;
  bodyText: string;
  name: string | null | undefined;
  templateKey?: string | null;
}): RenderedBroadcast {
  const text = withTeamSignatureText(personalizeText(input.bodyText.replace(/\r\n?/g, "\n"), input.name));
  const html =
    input.templateKey === TEMPLATE_NEW_YEAR_2027
      ? renderNewYear2027Html(input.name)
      : renderBroadcastHtml(text, input.subject.trim());
  return { subject: input.subject.trim(), text, html };
}

export function broadcastContentError(subject: string, bodyText: string): string | null {
  if (!subject.trim()) return "Add a subject.";
  if (subject.trim().length > BROADCAST_SUBJECT_MAX) return `Subject must be ${BROADCAST_SUBJECT_MAX} characters or fewer.`;
  if (!bodyText.trim()) return "Add a message.";
  if (bodyText.length > BROADCAST_BODY_MAX) return `Message must be ${BROADCAST_BODY_MAX} characters or fewer.`;
  return null;
}
