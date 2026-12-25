import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  TEAM_SIGNATURE_HTML,
  TEAM_SIGNATURE_TEXT,
  renderSignedPlainEmailHtml,
  signOutgoingMail,
  withTeamSignatureText,
} from "@/lib/email/signature";
import { CHRISTMAS_2026_BODY, CHRISTMAS_2026_SUBJECT, renderBroadcast } from "@/lib/broadcast/template";
import { NEW_YEAR_2027_BODY, NEW_YEAR_2027_SUBJECT } from "@/lib/broadcast/rich-templates";
import { buildThankYouMessage, type ThankYouShop } from "@/lib/seller-mail/thank-you";
import { buildBackfillThankYouMessage } from "@/lib/seller-mail/thank-you-backfill";
import { visibilityEmailText } from "@/lib/seller-mail/visibility";
import { tipEmailText } from "@/lib/ai/seller-tips";
import { digestEmailText } from "@/lib/community/digest";
import { resetEmailText } from "@/lib/password-reset";
import { deliverMail } from "@/lib/email/zeptomail";

const HTML_MARK = "<!-- Rangach email signature (";
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

function assertSignedOnce(label: string, message: { text: string; html?: string }) {
  assert.equal(count(message.text, TEAM_SIGNATURE_TEXT), 1, `${label}: text signature once`);
  assert.ok(message.html, `${label}: has an HTML part`);
  assert.equal(count(message.html ?? "", HTML_MARK), 1, `${label}: HTML signature once`);
  assert.equal(count(message.html ?? "", "<!-- /Rangach email signature -->"), 1, `${label}: HTML signature closed once`);
}

/** No old plain sign-off line is left outside the branded signature. */
function assertNoDuplicateSignoff(label: string, text: string) {
  const outside = text.replace(TEAM_SIGNATURE_TEXT, "");
  for (const line of outside.split("\n")) {
    assert.doesNotMatch(line.trim(), /^(kevin & the rangach team|the rangach team|rangach|the gateway to the luo home\.)$/i, `${label}: ${line}`);
  }
  assert.equal(count(text, "Kevin & the Rangach team"), 1, `${label}: team name once`);
}

test("the shared signature matches the approved Version 1 files exactly and uses no images", () => {
  const assets = "/workspace/rangach-email-signature";
  try {
    const html = readFileSync(`${assets}/signature-team.html`, "utf8");
    assert.ok(html.includes(TEAM_SIGNATURE_HTML));
    const txt = readFileSync(`${assets}/signature-team.txt`, "utf8");
    assert.equal(TEAM_SIGNATURE_TEXT, txt.trim());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  assert.ok(TEAM_SIGNATURE_HTML.startsWith("<!-- Rangach email signature"));
  assert.ok(TEAM_SIGNATURE_HTML.endsWith("<!-- /Rangach email signature -->"));
  assert.equal(/<img|\.png|\.svg|\.jpg/i.test(TEAM_SIGNATURE_HTML), false);
  assert.ok(TEAM_SIGNATURE_HTML.includes("Kevin &amp; the Rangach team"));
  assert.ok(TEAM_SIGNATURE_HTML.includes("mailto:admin@rangach.co.ke"));
  for (const url of [
    "https://www.instagram.com/rangachke",
    "https://x.com/rangachke",
    "https://www.tiktok.com/@rangachke",
    "https://www.facebook.com/rangachke",
  ]) {
    assert.ok(TEAM_SIGNATURE_HTML.includes(`href="${url}"`), url);
    assert.ok(TEAM_SIGNATURE_TEXT.includes(url), url);
  }
  assert.ok(TEAM_SIGNATURE_TEXT.startsWith("--\nRangach\nThe gateway to the Luo home."));
});

test("plain text gets the signature once, and signing twice changes nothing", () => {
  const once = withTeamSignatureText("Hello Amina,\n\nA short note.");
  assert.equal(once, `Hello Amina,\n\nA short note.\n\n${TEAM_SIGNATURE_TEXT}`);
  assert.equal(withTeamSignatureText(once), once);
  const signed = signOutgoingMail({ subject: "S", text: "Hello" });
  assert.deepEqual(signOutgoingMail(signed), signed);
});

test("redundant sign-offs are replaced, while a closing word such as Warmly, is kept", () => {
  const cases: [string, string][] = [
    ["Hi,\n\nNote.\n\nWarmly,\nKevin & the Rangach team\nhttps://www.rangach.co.ke", "Hi,\n\nNote.\n\nWarmly,"],
    ["Hi,\n\nNote.\n\nWarm regards,\nRangach", "Hi,\n\nNote.\n\nWarm regards,"],
    ["Hi,\n\nNote.\n\nThe Rangach team", "Hi,\n\nNote."],
    ["Hi,\n\nNote.\n\n— Rangach", "Hi,\n\nNote."],
    ["Hi,\n\nNote.\n\nRangach\nThe gateway to the Luo home.", "Hi,\n\nNote."],
  ];
  for (const [input, body] of cases) {
    assert.equal(withTeamSignatureText(input), `${body}\n\n${TEAM_SIGNATURE_TEXT}`, input);
  }
  // A homepage link that is part of the message, not a sign-off, stays.
  const kept = withTeamSignatureText("Hi,\n\nVisit us:\nhttps://www.rangach.co.ke");
  assert.ok(kept.startsWith("Hi,\n\nVisit us:\nhttps://www.rangach.co.ke\n\n"));
});

test("unsubscribe lines move below the signature, unchanged", () => {
  const vis = "https://www.rangach.co.ke/api/seller/visibility-unsubscribe?user=u1&token=abc";
  const text = withTeamSignatureText(`Hello,\n\nTips.\n\nUnsubscribe: ${vis}\n\nRangach`);
  assert.ok(text.endsWith(`${TEAM_SIGNATURE_TEXT}\n\nUnsubscribe: ${vis}`));
  const stop = "https://www.rangach.co.ke/api/community/digest-unsubscribe?user=u1&token=abc";
  const digest = withTeamSignatureText(`Hello,\n\nNews.\n\nStop these notes: ${stop}\n\nRangach`);
  assert.ok(digest.endsWith(`${TEAM_SIGNATURE_TEXT}\n\nStop these notes: ${stop}`));
});

test("the generated HTML version carries the HTML signature and keeps links clickable", () => {
  const link = "https://www.rangach.co.ke/reset-password?token=abc123";
  const html = renderSignedPlainEmailHtml(`Hello Amina,\n\nOpen ${link}\n\nRangach`, "Reset");
  assert.equal(count(html, HTML_MARK), 1);
  assert.ok(html.includes(`<a href="${link}"`));
  assert.equal(html.includes("\n--\nRangach"), false);
  const escaped = renderSignedPlainEmailHtml("<script>alert(1)</script>", "<b>");
  assert.equal(escaped.includes("<script>"), false);
  assert.ok(escaped.includes("&lt;script&gt;"));
});

const shop: ThankYouShop = {
  storefrontId: "s1",
  slug: "amina-kitchen",
  shopName: "Amina Kitchen",
  email: "amina@example.com",
  ownerName: "Amina",
  thankYouEmailSentAt: null,
  published: true,
  wasAlreadyPublished: false,
};

test("every automated email builder sends the signature once in text and HTML", () => {
  const visUnsub = "https://www.rangach.co.ke/api/seller/visibility-unsubscribe?user=u1&token=v1";
  const tipsUnsub = "https://www.rangach.co.ke/api/ai/tips-unsubscribe?user=u1&token=t1";
  const digestUnsub = "https://www.rangach.co.ke/api/community/digest-unsubscribe?user=u1&token=d1";
  const messages: [string, { text: string; html?: string }, string | null][] = [
    ["thank-you", buildThankYouMessage(shop, "https://www.rangach.co.ke")!, null],
    ["thank-you backfill", buildBackfillThankYouMessage(shop, "https://www.rangach.co.ke")!, null],
    [
      "visibility tips",
      signOutgoingMail({
        subject: "A few tips for your Rangach shop",
        text: visibilityEmailText({
          name: "Amina",
          shopUrl: "https://www.rangach.co.ke/b/amina-kitchen",
          tips: [{ title: "Photos", body: "Add a cover photo." }],
          unsubscribe: visUnsub,
        }),
      }),
      visUnsub,
    ],
    [
      "weekly AI seller tips",
      signOutgoingMail({
        subject: "Your week on Rangach",
        text: tipEmailText(
          "Amina",
          { summary: "Good week.", tips: [{ title: "Share", body: "Share your link." }] } as Parameters<typeof tipEmailText>[1],
          tipsUnsub,
        ),
      }),
      tipsUnsub,
    ],
    [
      "follow digest",
      signOutgoingMail({
        subject: "New from shops you follow",
        text: digestEmailText({
          name: "Amina",
          shops: [
            { name: "Kisumu Crafts", slug: "kisumu-crafts", ownerEmail: "k@example.com", updates: [{ body: "New baskets." }], listings: [] },
          ] as unknown as Parameters<typeof digestEmailText>[0]["shops"],
          origin: "https://www.rangach.co.ke",
          unsubscribe: digestUnsub,
        }),
      }),
      digestUnsub,
    ],
    [
      "password reset",
      signOutgoingMail({
        subject: "Reset your Rangach password",
        text: resetEmailText("Amina", "https://www.rangach.co.ke/reset-password?token=abc123"),
      }),
      null,
    ],
    [
      "admin mail test",
      signOutgoingMail({ subject: "Rangach mail test", text: "This is a test email from the Rangach admin page." }),
      null,
    ],
  ];
  for (const [label, message, unsub] of messages) {
    assertSignedOnce(label, message);
    assertNoDuplicateSignoff(label, message.text);
    if (unsub) {
      assert.ok(message.text.indexOf(unsub) > message.text.indexOf(TEAM_SIGNATURE_TEXT), `${label}: unsubscribe below signature`);
      const html = message.html ?? "";
      assert.ok(html.includes(`href="${unsub.replace(/&/g, "&amp;")}"`), `${label}: unsubscribe link in HTML`);
      assert.ok(html.indexOf(unsub.replace(/&/g, "&amp;")) > html.indexOf("<!-- /Rangach email signature -->"), `${label}: HTML unsubscribe below signature`);
    }
  }
  // The reset link is unchanged.
  const reset = messages.find(([label]) => label === "password reset")![1];
  assert.ok(reset.text.includes("https://www.rangach.co.ke/reset-password?token=abc123"));
  assert.ok(reset.html?.includes('href="https://www.rangach.co.ke/reset-password?token=abc123"'));
});

test("plain and rich broadcasts carry the signature once, replacing the old sign-off and footer", () => {
  for (const rendered of [
    renderBroadcast({ subject: CHRISTMAS_2026_SUBJECT, bodyText: CHRISTMAS_2026_BODY, name: "Achieng" }),
    renderBroadcast({ subject: "Custom", bodyText: "Hi {Name},\n\nNews.", name: "Achieng" }),
    renderBroadcast({ subject: NEW_YEAR_2027_SUBJECT, bodyText: NEW_YEAR_2027_BODY, name: "Achieng", templateKey: "new_year_2027" }),
  ]) {
    assertSignedOnce(rendered.subject, rendered);
    assertNoDuplicateSignoff(rendered.subject, rendered.text);
    assert.equal(count(rendered.html, "Kevin &amp; the Rangach team"), 1);
    assert.equal(rendered.html.includes("<!-- Footer -->"), false);
  }
  const ny = renderBroadcast({ subject: NEW_YEAR_2027_SUBJECT, bodyText: NEW_YEAR_2027_BODY, name: "Achieng", templateKey: "new_year_2027" });
  assert.ok(ny.html.includes(">Warmly,</p>"));
  assert.ok(ny.html.includes("Visit Your Shop on Rangach</a>"));
  assert.ok(ny.html.includes("ny2027-banner.png"));
});

test("ZeptoMail delivery adds the signature and an HTML part to any message that lacks them", async () => {
  const bodies: { textbody: string; htmlbody?: string }[] = [];
  const fetchImpl = (async (_input: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 201 });
  }) as typeof fetch;
  const env = { ZEPTOMAIL_TOKEN: "zoho-token", EMAIL_FROM: "Rangach <hello@rangach.co.ke>" } as unknown as NodeJS.ProcessEnv;
  const result = await deliverMail(
    { to: "a@example.com", name: "Amina", subject: "Note", text: "Hello Amina,\n\nNote.", html: "<html><body><p>Hello Amina</p></body></html>" },
    { env, fetchImpl },
  );
  assert.equal(result.result, "sent");
  assert.equal(bodies[0]?.textbody, `Hello Amina,\n\nNote.\n\n${TEAM_SIGNATURE_TEXT}`);
  assert.equal(count(bodies[0]?.htmlbody ?? "", HTML_MARK), 1);
  assert.ok((bodies[0]?.htmlbody ?? "").indexOf(HTML_MARK) < (bodies[0]?.htmlbody ?? "").indexOf("</body>"));

  await deliverMail({ to: "a@example.com", name: "Amina", subject: "Note", text: "Hello Amina" }, { env, fetchImpl });
  assert.ok(bodies[1]?.htmlbody?.includes(TEAM_SIGNATURE_HTML));

  const already = signOutgoingMail({ subject: "Note", text: "Hello Amina" });
  await deliverMail({ to: "a@example.com", name: "Amina", ...already }, { env, fetchImpl });
  assert.equal(bodies[2]?.textbody, already.text);
  assert.equal(bodies[2]?.htmlbody, already.html);
});
