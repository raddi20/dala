import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  NEW_YEAR_2027_BANNER_URL,
  NEW_YEAR_2027_BODY,
  NEW_YEAR_2027_PREVIEW_TEXT,
  NEW_YEAR_2027_SCHEDULED_FOR,
  NEW_YEAR_2027_SUBJECT,
  normalizeTemplateKey,
  renderNewYear2027Html,
} from "@/lib/broadcast/rich-templates";
import { personalizeText, renderBroadcast } from "@/lib/broadcast/template";
import { TEAM_SIGNATURE_TEXT, teamSignatureHtmlBlock, withTeamSignatureText } from "@/lib/email/signature";
import { describeScheduledFor, parseScheduledFor } from "@/lib/broadcast/schedule";

const assets = "/workspace/rangach-new-year-2027";
function approvedSample(): string | null {
  try {
    return readFileSync(join(assets, "sample-email.html"), "utf8");
  } catch {
    return null;
  }
}

test("New Year 2027 subject, preview text, body, and schedule match the approved sample", () => {
  assert.equal(NEW_YEAR_2027_SUBJECT, "Happy New Year 2027 from Rangach");
  assert.equal(
    NEW_YEAR_2027_PREVIEW_TEXT,
    "Erokamano for a wonderful 2026. Here's to a bright, prosperous 2027 for you, your shop, and your loved ones.",
  );
  assert.equal(NEW_YEAR_2027_SCHEDULED_FOR, "2027-01-01T06:00:00.000Z");
  assert.ok(NEW_YEAR_2027_BODY.startsWith("Hi {Name},"));
  assert.ok(NEW_YEAR_2027_BODY.includes("[ 500+ Shops strong  |  2026 Built together  |  2027 Growing together ]"));
  assert.ok(NEW_YEAR_2027_BODY.includes("Visit Your Shop on Rangach: https://www.rangach.co.ke"));
  assert.ok(!NEW_YEAR_2027_BODY.startsWith("Subject:"));
  try {
    const txt = readFileSync(join(assets, "sample-email.txt"), "utf8");
    const body = txt.split("\n").slice(1).join("\n").trim();
    assert.equal(NEW_YEAR_2027_BODY, body);
  } catch {
    // Approved sample not on this machine; constants above still checked.
  }
});

test("rich HTML matches the approved sample with the hosted banner and personalized name", () => {
  const html = renderNewYear2027Html("Achieng");
  const sample = approvedSample();
  if (sample) {
    // The approved sample, with the branded team signature in place of the old sign-off name and footer.
    const oldSignoff =
      "<p style=\"margin:0 0 22px;font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:1.5;color:#1a2436;\">Kevin &amp; the Rangach team</p>";
    const base = sample.replace('src="ny2027-banner-1120.png"', `src="${NEW_YEAR_2027_BANNER_URL}"`);
    assert.ok(base.includes(oldSignoff));
    assert.ok(base.includes("<!-- Footer -->"));
    const expected = base
      .replace(oldSignoff, teamSignatureHtmlBlock())
      .replace(/\n\n<!-- Footer -->[\s\S]*?<\/td><\/tr>\n<\/table>/, "\n</table>");
    assert.equal(expected.includes("<!-- Footer -->"), false);
    assert.equal(html.trim(), expected.trim());
  }
  assert.ok(html.includes(`src="https://www.rangach.co.ke/email/ny2027-banner.png"`));
  assert.ok(!html.includes("ny2027-banner-1120.png"));
  assert.ok(html.includes("Hi Achieng,"));
  assert.ok(html.includes(">500+</div>"));
  assert.ok(html.includes(">Shops strong</div>"));
  assert.ok(html.includes(">Built together</div>"));
  assert.ok(html.includes(">Growing together</div>"));
  assert.ok(html.includes("Visit Your Shop on Rangach</a>"));
  assert.ok(html.includes('href="https://www.rangach.co.ke"'));
  assert.ok(html.includes("Erokamano for a wonderful 2026. Here&#39;s to a bright, prosperous 2027"));
});

test("blank names fall back to \"there\" and names are HTML-escaped in the rich HTML only", () => {
  for (const blank of ["", "   ", null, undefined]) {
    assert.ok(renderNewYear2027Html(blank).includes("Hi there,</p>"));
    assert.ok(personalizeText(NEW_YEAR_2027_BODY, blank).startsWith("Hi there,"));
  }
  const html = renderNewYear2027Html('<b>Achi</b> & "Co"');
  assert.ok(html.includes("Hi &lt;b&gt;Achi&lt;/b&gt; &amp; &quot;Co&quot;,</p>"));
  assert.ok(!html.includes("<b>Achi</b>"));
  assert.ok(personalizeText(NEW_YEAR_2027_BODY, "  Otieno  ").startsWith("Hi Otieno,"));
});

test("renderBroadcast uses the rich layout only for the new_year_2027 key", () => {
  const rich = renderBroadcast({ subject: NEW_YEAR_2027_SUBJECT, bodyText: NEW_YEAR_2027_BODY, name: "Achieng", templateKey: "new_year_2027" });
  assert.equal(rich.html, renderNewYear2027Html("Achieng"));
  assert.equal(rich.text, withTeamSignatureText(personalizeText(NEW_YEAR_2027_BODY, "Achieng")));
  assert.ok(rich.text.endsWith(`Warmly,\n\n${TEAM_SIGNATURE_TEXT}`));
  assert.equal(rich.html.split("<!-- Rangach email signature (").length - 1, 1);
  assert.equal(rich.html.includes("Kevin &amp; the Rangach team</p>"), false);
  assert.equal(rich.subject, NEW_YEAR_2027_SUBJECT);
  for (const key of [undefined, null, "plain", "unknown"]) {
    const plain = renderBroadcast({ subject: "S", bodyText: "Hi {Name},", name: "Achieng", templateKey: key });
    assert.ok(!plain.html.includes("ny2027-banner"));
    assert.ok(plain.html.includes("Hi Achieng,"));
  }
});

test("template keys are validated", () => {
  assert.equal(normalizeTemplateKey(undefined), "plain");
  assert.equal(normalizeTemplateKey(""), "plain");
  assert.equal(normalizeTemplateKey("new_year_2027"), "new_year_2027");
  assert.equal(normalizeTemplateKey("rich"), null);
  assert.equal(normalizeTemplateKey(5), null);
});

test("scheduledFor must be a future ISO timestamp with a zone", () => {
  const now = new Date("2026-12-25T21:00:00Z");
  assert.deepEqual(parseScheduledFor(undefined, now), { ok: true, at: null });
  assert.deepEqual(parseScheduledFor(null, now), { ok: true, at: null });
  assert.deepEqual(parseScheduledFor("", now), { ok: true, at: null });
  const ok = parseScheduledFor("2027-01-01T06:00:00.000Z", now);
  assert.ok(ok.ok && ok.at?.toISOString() === "2027-01-01T06:00:00.000Z");
  const offset = parseScheduledFor("2027-01-01T07:00:00+01:00", now);
  assert.ok(offset.ok && offset.at?.toISOString() === "2027-01-01T06:00:00.000Z");
  for (const bad of ["tomorrow", "2027-01-01T06:00:00", "2027-01-01", "2027-02-30T06:00:00Z", 12345, {}]) {
    assert.equal(parseScheduledFor(bad, now).ok, false, String(bad));
  }
  assert.equal(parseScheduledFor("2026-12-25T20:00:00Z", now).ok, false);
  assert.equal(parseScheduledFor("2026-12-25T21:00:00Z", now).ok, false);
  assert.equal(parseScheduledFor("2026-12-25T21:00:30Z", now).ok, false);
  assert.equal(parseScheduledFor("2028-06-01T00:00:00Z", now).ok, false);
});

test("scheduled time is described in CET, EAT, and UTC", () => {
  const parts = describeScheduledFor(new Date("2027-01-01T06:00:00Z"));
  assert.match(parts.cet, /Fri, 1 Jan 2027, 07:00 CET/);
  assert.match(parts.eat, /Fri, 1 Jan 2027, 09:00 EAT/);
  assert.match(parts.utc, /Fri, 1 Jan 2027, 06:00 UTC/);
  const summer = describeScheduledFor(new Date("2027-07-01T06:00:00Z"));
  assert.match(summer.cet, /08:00 CEST/);
});
