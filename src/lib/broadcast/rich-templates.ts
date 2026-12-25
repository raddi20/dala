/**
 * Rich broadcast layouts. The New Year 2027 layout matches Kevin's approved sample exactly,
 * with the hosted banner at https://www.rangach.co.ke/email/ny2027-banner.png.
 */

import { escapeHtml, greetingName } from "@/lib/broadcast/template";

export const TEMPLATE_PLAIN = "plain";
export const TEMPLATE_NEW_YEAR_2027 = "new_year_2027";
export type BroadcastTemplateKey = typeof TEMPLATE_PLAIN | typeof TEMPLATE_NEW_YEAR_2027;

export const NEW_YEAR_2027_BANNER_URL = "https://www.rangach.co.ke/email/ny2027-banner.png";
export const NEW_YEAR_2027_SUBJECT = "Happy New Year 2027 from Rangach";
export const NEW_YEAR_2027_PREVIEW_TEXT =
  "Erokamano for a wonderful 2026. Here's to a bright, prosperous 2027 for you, your shop, and your loved ones.";
/** Fri 1 Jan 2027, 06:00 UTC = 07:00 CET = 09:00 EAT. */
export const NEW_YEAR_2027_SCHEDULED_FOR = "2027-01-01T06:00:00.000Z";

export const NEW_YEAR_2027_BODY = "Hi {Name},\n\nAs one year closes and a new one begins, we wanted to pause and say erokamano \u2014 thank you \u2014 for being part of Rangach.\n\nIn 2026, our community grew past 500 shops. Behind every one of them is someone like you: a craft, a business, a hustle, and the courage to put it online and share it with the world. You built this with us, and we don't take that for granted.\n\n[ 500+ Shops strong  |  2026 Built together  |  2027 Growing together ]\n\nIn 2027, our wish for you is simple: more buyers discovering your shop, more customers walking through your door, and new tools from us to help you grow. We'll be right beside you for every step.\n\nMay 2027 bring your business prosperity, your family good health, and your loved ones joy. Here's to a bright new year, together.\n\nVisit Your Shop on Rangach: https://www.rangach.co.ke\n\nWarmly,\nKevin & the Rangach team";

export function normalizeTemplateKey(value: unknown): BroadcastTemplateKey | null {
  if (value === undefined || value === null || value === "") return TEMPLATE_PLAIN;
  if (value === TEMPLATE_PLAIN || value === TEMPLATE_NEW_YEAR_2027) return value;
  return null;
}

export function isRichTemplate(key: string | null | undefined): boolean {
  return key === TEMPLATE_NEW_YEAR_2027;
}

/** Approved New Year 2027 HTML. The greeting name is HTML-escaped. */
export function renderNewYear2027Html(name: string | null | undefined): string {
  const safeName = escapeHtml(greetingName(name));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Happy New Year 2027 from Rangach</title>
</head>
<body style="margin:0;padding:0;background:#fffcf6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Erokamano for a wonderful 2026. Here&#39;s to a bright, prosperous 2027 for you, your shop, and your loved ones.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffcf6;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #e8e0d4;border-radius:14px;overflow:hidden;">

<!-- Brand header -->
<tr><td style="background:#1a2436;padding:22px 32px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.2;color:#fbf1dc;letter-spacing:0.2px;">Rangach</td></tr>
<tr><td style="height:4px;background:#c8881a;font-size:0;line-height:0;">&nbsp;</td></tr>

<!-- Hero banner -->
<tr><td style="background:#1a2436;padding:0;font-size:0;line-height:0;">
<img src="${NEW_YEAR_2027_BANNER_URL}" width="560" alt="Happy New Year 2027 from the Rangach community" style="display:block;width:100%;max-width:560px;height:auto;border:0;outline:none;text-decoration:none;font-family:Georgia,'Times New Roman',serif;font-size:28px;color:#fbf1dc;">
</td></tr>

<!-- Body -->
<tr><td style="padding:34px 32px 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
<p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#141a24;">Hi ${safeName},</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#141a24;">As one year closes and a new one begins, we wanted to pause and say <strong style="color:#9a6412;">erokamano</strong> &mdash; thank you &mdash; for being part of Rangach.</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#141a24;">In 2026, our community grew past <strong>500 shops</strong>. Behind every one of them is someone like you: a craft, a business, a hustle, and the courage to put it online and share it with the world. You built this with us, and we don&rsquo;t take that for granted.</p>

<!-- 2026 to 2027 highlight card -->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 26px;background:#fbf1dc;border:1px solid #ecdcb8;border-radius:12px;">
<tr>
<td width="33%" align="center" valign="top" style="padding:20px 8px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.1;color:#1a2436;">500+</div>
<div style="margin-top:6px;font-size:12px;line-height:1.4;letter-spacing:0.6px;text-transform:uppercase;color:#9a6412;font-weight:600;">Shops strong</div>
</td>
<td width="1" style="padding:16px 0;"><div style="width:1px;height:52px;background:#e2cfa4;font-size:0;line-height:0;">&nbsp;</div></td>
<td width="33%" align="center" valign="top" style="padding:20px 8px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.1;color:#1a2436;">2026</div>
<div style="margin-top:6px;font-size:12px;line-height:1.4;letter-spacing:0.6px;text-transform:uppercase;color:#9a6412;font-weight:600;">Built together</div>
</td>
<td width="1" style="padding:16px 0;"><div style="width:1px;height:52px;background:#e2cfa4;font-size:0;line-height:0;">&nbsp;</div></td>
<td width="33%" align="center" valign="top" style="padding:20px 8px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.1;color:#1a2436;">2027</div>
<div style="margin-top:6px;font-size:12px;line-height:1.4;letter-spacing:0.6px;text-transform:uppercase;color:#9a6412;font-weight:600;">Growing together</div>
</td>
</tr>
</table>

<p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#141a24;">In 2027, our wish for you is simple: more buyers discovering your shop, more customers walking through your door, and new tools from us to help you grow. We&rsquo;ll be right beside you for every step.</p>
<p style="margin:0 0 26px;font-size:16px;line-height:1.65;color:#141a24;">May 2027 bring your business prosperity, your family good health, and your loved ones joy. Here&rsquo;s to a bright new year, together.</p>

<!-- CTA -->
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 28px;">
<tr><td align="center" bgcolor="#1a2436" style="border-radius:10px;">
<a href="https://www.rangach.co.ke" style="display:inline-block;padding:14px 30px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:16px;font-weight:600;line-height:1.2;color:#fbf1dc;text-decoration:none;border-radius:10px;border-bottom:3px solid #c8881a;">Visit Your Shop on Rangach</a>
</td></tr>
</table>

<p style="margin:0 0 4px;font-size:16px;line-height:1.65;color:#141a24;">Warmly,</p>
<p style="margin:0 0 22px;font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:1.5;color:#1a2436;">Kevin &amp; the Rangach team</p>
</td></tr>

<!-- Footer -->
<tr><td align="center" style="padding:18px 32px 24px;border-top:1px solid #ece4d4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:13px;line-height:1.6;color:#5c6573;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;color:#1a2436;margin-bottom:4px;">Rangach</div>
<a href="https://www.rangach.co.ke" style="color:#5c6573;text-decoration:underline;">www.rangach.co.ke</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
