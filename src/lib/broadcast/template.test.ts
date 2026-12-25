import assert from "node:assert/strict";
import test from "node:test";
import { TEAM_SIGNATURE_TEXT } from "@/lib/email/signature";
import {
  CHRISTMAS_2026_BODY,
  CHRISTMAS_2026_SUBJECT,
  escapeHtml,
  greetingName,
  personalizeText,
  renderBroadcast,
  renderBroadcastHtml,
} from "@/lib/broadcast/template";

test("the Merry Christmas 2026 preset matches the approved draft exactly", () => {
  assert.equal(CHRISTMAS_2026_SUBJECT, "Merry Christmas from Rangach");
  assert.equal(
    CHRISTMAS_2026_BODY,
    [
      "Hi {Name},",
      "",
      "Merry Christmas from all of us at Rangach!",
      "",
      "Thank you for being part of our growing community — we just passed 500+ shops on Rangach, and it means a lot to have you with us. Wishing you, your family, and your business peace, joy, and a great year ahead.",
      "",
      "Warmly,",
      "Kevin & the Rangach team",
      "https://www.rangach.co.ke",
    ].join("\n"),
  );
});

test("{Name} is replaced with the display name, and blank names fall back to \"there\"", () => {
  assert.equal(personalizeText("Hi {Name}, bye {Name}", "Kev"), "Hi Kev, bye Kev");
  assert.equal(personalizeText("Hi {Name},", "  Usenge Fish "), "Hi Usenge Fish,");
  assert.equal(personalizeText("Hi {Name},", ""), "Hi there,");
  assert.equal(personalizeText("Hi {Name},", "   "), "Hi there,");
  assert.equal(personalizeText("Hi {Name},", null), "Hi there,");
  assert.equal(personalizeText("Hi {Name},", undefined), "Hi there,");
  assert.equal(greetingName("A\nB"), "A B");
});

test("the rendered Christmas email keeps the approved wording", () => {
  const rendered = renderBroadcast({ subject: CHRISTMAS_2026_SUBJECT, bodyText: CHRISTMAS_2026_BODY, name: "Millie" });
  assert.equal(rendered.subject, "Merry Christmas from Rangach");
  assert.ok(rendered.text.startsWith("Hi Millie,\n\nMerry Christmas from all of us at Rangach!"));
  // The old "Kevin & the Rangach team" sign-off and link are replaced by the branded team signature.
  assert.ok(rendered.text.endsWith(`Warmly,\n\n${TEAM_SIGNATURE_TEXT}`));
  assert.equal(rendered.text.includes("Kevin & the Rangach team\nhttps://www.rangach.co.ke"), false);
  assert.equal(rendered.text.includes("{Name}"), false);
  assert.match(rendered.html, /Hi Millie,/);
  assert.equal(rendered.html.split("Kevin &amp; the Rangach team").length - 1, 1);
  assert.ok(rendered.html.includes("<!-- Rangach email signature"));
  assert.match(rendered.html, /<a href="https:\/\/www\.rangach\.co\.ke"[^>]*>www\.rangach\.co\.ke<\/a>/);
});

test("HTML escapes names and body text", () => {
  assert.equal(escapeHtml(`<b>&"'</b>`), "&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;");
  const rendered = renderBroadcast({
    subject: "Hi <x>",
    bodyText: "Hello {Name},\n<script>alert(1)</script>",
    name: "<img src=x onerror=alert(1)>",
  });
  assert.equal(rendered.html.includes("<script>"), false);
  assert.equal(rendered.html.includes("<img"), false);
  assert.match(rendered.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(rendered.html, /<title>Hi &lt;x&gt;<\/title>/);
});

test("HTML turns blank lines into paragraphs and single breaks into <br>", () => {
  const html = renderBroadcastHtml("One\nTwo\n\nThree", "S");
  assert.match(html, /One<br>Two<\/p>/);
  assert.match(html, />Three<\/p>/);
});
