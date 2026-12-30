import assert from "node:assert/strict";
// These pages describe today's pay copy. PAYMENTS_LIVE=1 is that copy. The off state is tested beside the flag.
process.env.PAYMENTS_LIVE = "1";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import AboutPage, { metadata as aboutMeta } from "@/app/about/page";
import ContactPage, { metadata as contactMeta } from "@/app/contact/page";
import FaqPage, { metadata as faqMeta } from "@/app/faq/page";
import PrivacyPage, { metadata as privacyMeta } from "@/app/privacy/page";
import RefundPage, { metadata as refundMeta } from "@/app/refund/page";
import TermsPage, { metadata as termsMeta } from "@/app/terms/page";
import { EntityContact } from "@/components/entity-contact";
import { Footer } from "@/components/footer";
import { CHARGE, FEATURED_DAYS, FREE_OFFERING_CAP, PRO_DAYS } from "@/lib/constants";
import { pricingRateNote } from "@/lib/pricing-display";
import {
  BUSINESS_ADDRESS,
  BUSINESS_PHYSICAL_ADDRESS,
  BUSINESS_PHONE,
  BUSINESS_PHONE_TEL,
  CONTACT_EMAIL,
  LEGAL_ENTITY_NAME,
  LEGAL_ENTITY_OWNER,
  LEGAL_ENTITY_REG_NO,
  LICENSED_PAYMENT_PROVIDER,
  PUBLIC_INFO_PAGES,
  PUBLIC_PAGES_UPDATED,
  VERIFIED_PRO_DAYS,
  featuredDurationCopy,
  legalEntityLabel,
  legalEntityOwnerLine,
  paidPriceLine,
  publicBusinessAddress,
  publicBusinessPhone,
  publicBusinessPhoneTel,
  verifiedProDayCount,
  verifiedProDurationCopy,
} from "@/lib/public-info";
import { buildSitemap, staticPublicPaths } from "@/lib/sitemap-entries";
import { mayStoreResponse, navigationCacheKey, planRequest, servesStoredDocument } from "@/lib/sw-policy";

const origin = "https://www.rangach.co.ke";

test("about, faq, terms, and privacy are in the sitemap and the footer", () => {
  const paths = staticPublicPaths().map((item) => item.path);
  const pages = buildSitemap({ origin, shops: [], listings: [], people: [] });
  const urls = pages.map((page) => page.url);
  for (const page of PUBLIC_INFO_PAGES) {
    assert.ok(paths.includes(page.path), page.path);
    assert.ok(urls.includes(`${origin}${page.path}`), page.path);
    const row = pages.find((item) => item.url === `${origin}${page.path}`);
    assert.equal(row?.changeFrequency, "monthly");
    assert.equal(row?.priority, 0.5);
  }

  const footer = renderToStaticMarkup(createElement(Footer));
  for (const page of PUBLIC_INFO_PAGES) {
    assert.ok(footer.includes(`href="${page.path}"`), page.path);
    assert.ok(footer.includes(page.label), page.label);
  }
  for (const path of ["/contact", "/refund", "/terms", "/privacy"]) {
    assert.ok(footer.includes(`href="${path}"`), path);
  }
});

test("the four pages render, name themselves, and show the last-updated date", async () => {
  const cases = [
    { path: "/about", Page: AboutPage, meta: aboutMeta, needle: "The gateway to the Luo home" },
    { path: "/faq", Page: FaqPage, meta: faqMeta, needle: "not a verification badge" },
    { path: "/terms", Page: TermsPage, meta: termsMeta, needle: "laws of Kenya" },
    { path: "/privacy", Page: PrivacyPage, meta: privacyMeta, needle: "Kenya Data Protection Act 2019" },
  ] as const;

  for (const item of cases) {
    const defined = PUBLIC_INFO_PAGES.find((page) => page.path === item.path);
    assert.ok(defined);
    assert.equal(item.meta.title, defined.title);
    assert.equal(item.meta.description, defined.description);
    assert.ok(defined.description.length > 40);

    const html = renderToStaticMarkup(await item.Page());
    assert.match(html, new RegExp(`Last updated ${PUBLIC_PAGES_UPDATED.label}`));
    assert.match(html, new RegExp(item.needle));
    assert.ok(html.includes(`href="${CONTACT_EMAIL}"`) || html.includes(`mailto:${CONTACT_EMAIL}`));
  }
});

test("terms and privacy name Rangach at Forty One Limited and show the company number", async () => {
  assert.equal(LEGAL_ENTITY_NAME, "Rangach at Forty One Limited");
  assert.equal(LEGAL_ENTITY_REG_NO, "PVT-QQ1ZQMWL");
  assert.equal(legalEntityLabel(), "Rangach at Forty One Limited (company no. PVT-QQ1ZQMWL)");
  assert.equal(legalEntityLabel("Rangach at Forty One Limited", "PVT-123456"), "Rangach at Forty One Limited (company no. PVT-123456)");
  assert.equal(legalEntityLabel("Rangach at Forty One Limited", "  "), "Rangach at Forty One Limited");

  const terms = renderToStaticMarkup(await TermsPage());
  const privacy = renderToStaticMarkup(await PrivacyPage());
  assert.ok(terms.includes("Rangach at Forty One Limited"));
  assert.ok(privacy.includes("Rangach at Forty One Limited"));
  assert.ok(terms.includes("Rangach at Forty One Limited (company no. PVT-QQ1ZQMWL)"));
  assert.ok(privacy.includes("Rangach at Forty One Limited (company no. PVT-QQ1ZQMWL)"));
  assert.equal(terms.includes("[Rangach legal entity, TBC]"), false);
  assert.equal(privacy.includes("[Rangach legal entity, TBC]"), false);
  assert.equal(LEGAL_ENTITY_OWNER, "");
  assert.equal(legalEntityOwnerLine(), "");
  assert.equal(legalEntityOwnerLine("  "), "");
  assert.equal(legalEntityOwnerLine("Kevin Okullo"), "Owned by Kevin Okullo.");
  assert.equal(terms.includes("Owned by"), false);
  assert.equal(privacy.includes("Owned by"), false);
  for (const html of [terms, privacy]) {
    assert.equal(html.includes("This page is a draft for review."), false);
    assert.equal(html.includes("Rangach Ltd"), false);
    assert.match(html, /Last updated 29 December 2026/);
  }
});

test("privacy describes seller-tip emails as sent by default with separate unsubscribe options", async () => {
  const privacy = renderToStaticMarkup(await PrivacyPage());
  assert.equal(privacy.includes("emailed only if you opt in"), false);
  assert.equal(privacy.includes("the seller has asked for them"), false);
  assert.match(privacy, /we send you two separate kinds of seller-tip email by default, unless you unsubscribe/);
  assert.match(privacy, /at most once a week/);
  assert.match(privacy, /href="\/account\/insights"/);
  assert.match(privacy, /Stop the weekly email/);
  assert.match(privacy, /about once every four weeks/);
  assert.match(privacy, /Each Unsubscribe link stops only the kind of email it came in/);
  const privacyText = privacy.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.ok(privacyText.includes("You can withdraw consent for optional AI drafts. You can unsubscribe from seller-tip emails at any time using the link in each email. You can also stop the AI weekly tips under Your week."));
  assert.equal(privacyText.includes("for seller tip emails"), false);
});

test("privacy describes broadcasts, all email types, AI seller-tip data, and email record retention", async () => {
  const privacy = renderToStaticMarkup(await PrivacyPage()).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.match(privacy, /Announcements from Rangach/);
  assert.match(privacy, /Every broadcast and announcement email, including scheduled broadcasts and admin test emails, has an Unsubscribe link/);
  assert.match(privacy, /Before we send a broadcast to each person, whether it is scheduled or sent by an admin, we check again/);
  assert.doesNotMatch(privacy, /Broadcast emails do not have their own unsubscribe link|may still be sent to you/);
  assert.match(privacy, /to ask us to stop sending you broadcasts/);
  for (const phrase of [
    "password-reset emails",
    "the Monday note about shops you follow",
    "a one-time email when your shop first goes live",
    "weekly AI seller tips and shop visibility emails",
    "broadcast emails from Rangach admins",
    "test emails sent by admins",
  ]) {
    assert.ok(privacy.includes(phrase), phrase);
  }
  assert.match(privacy, /By default, unless you unsubscribe from these tips, we send the AI service numbers about your shop/);
  assert.match(privacy, /While your account exists, we have not set an automatic deletion date for weekly AI seller tips or broadcast records/);
  assert.match(privacy, /When we delete your account, we delete your weekly AI seller tips, your broadcast recipient records, your email preferences/);
  assert.doesNotMatch(privacy, /Deleting an account does not automatically delete them/);
});

test("privacy has no placeholder text and keeps the original retention sentence", async () => {
  const privacy = renderToStaticMarkup(await PrivacyPage()).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.doesNotMatch(privacy, /placeholder|XX_|TODO|TBC|lorem ipsum|undefined|\[object Object\]/i);
  assert.ok(
    privacy.includes(
      "Accounts, listings, photos, shop pages, payment records, and AI listing drafts stay while the account is in use. We have not set a shorter automatic deletion date for those.",
    ),
  );
  assert.ok(privacy.includes("You can also write to " + CONTACT_EMAIL + " to ask us to stop sending you broadcasts."));
  assert.ok(
    privacy.includes("Write to " + CONTACT_EMAIL + " if you want your account or these records deleted."),
  );
});

test("privacy has our lawful basis section", async () => {
  const privacy = renderToStaticMarkup(await PrivacyPage()).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.match(privacy, /Our lawful basis/);
  assert.match(privacy, /section 30 of the Kenya Data Protection Act 2019/);
  const start = privacy.indexOf("Our lawful basis");
  const end = privacy.indexOf("How long we keep it", start);
  assert.ok(start >= 0 && end > start);
  const section = privacy.slice(start, end);
  for (const ground of ["Contract", "Consent", "Legitimate interests", "Legal obligation"]) {
    assert.ok(section.includes(ground), ground);
  }
  assert.ok(section.includes("You can withdraw your consent at any time by writing to " + CONTACT_EMAIL + "."));
  assert.doesNotMatch(section, /never carry paid promotions/);
});

test("faq and terms use checkout prices and do not hardcode them", async () => {
  const faq = renderToStaticMarkup(await FaqPage());
  const terms = renderToStaticMarkup(await TermsPage());
  assert.match(faq, new RegExp(FREE_OFFERING_CAP.toString()));
  assert.ok(faq.includes(CHARGE.featured.Nairobi.label));
  assert.ok(faq.includes(CHARGE.featured.London.label));
  assert.ok(faq.includes(CHARGE.verified_pro.Nairobi.label));
  assert.ok(faq.includes(CHARGE.verified_pro.London.label));
  assert.equal(
    paidPriceLine("featured"),
    `${CHARGE.featured.Nairobi.label} for shops in Kenya and East Africa and ${CHARGE.featured.London.label} for Diaspora shops`,
  );
  assert.equal(
    paidPriceLine("verified_pro"),
    `${CHARGE.verified_pro.Nairobi.label} for shops in Kenya and East Africa and ${CHARGE.verified_pro.London.label} for Diaspora shops`,
  );
  assert.match(faq, /for shops in Kenya and East Africa/);
  assert.equal(faq.includes("in Nairobi"), false);
  assert.match(faq, /for Diaspora shops/);
  assert.match(faq, /Diaspora prices are pounds/);
  assert.match(faq, /a Diaspora price is paid by card/);
  assert.equal(faq.includes("in London"), false);
  assert.equal(terms.includes("in London"), false);
  assert.ok(terms.includes(paidPriceLine("featured")));
  assert.ok(terms.includes(paidPriceLine("verified_pro")));
  assert.match(faq, new RegExp(featuredDurationCopy()));
  assert.match(terms, /except where the law requires a refund/);

  for (const file of ["about/page.tsx", "faq/page.tsx", "terms/page.tsx", "privacy/page.tsx"]) {
    const source = readFileSync(new URL(`../app/${file}`, import.meta.url), "utf8");
    assert.equal(source.includes("1,500"), false, file);
    assert.equal(source.includes("2,500"), false, file);
    assert.equal(source.includes("£12"), false, file);
    assert.equal(source.includes("£20"), false, file);
  }
});

test("pro duration is the renewable 30-day plan, and a lapse hides extras", async () => {
  assert.equal(PRO_DAYS, 30);
  assert.equal(VERIFIED_PRO_DAYS, PRO_DAYS);
  assert.equal(verifiedProDayCount(), 30);

  const copy = verifiedProDurationCopy();
  assert.match(copy, /paid plan, not a verification badge/);
  assert.match(copy, /lasts 30 days/);
  assert.match(copy, /adds another 30 days to that date/);
  assert.match(copy, /hidden, not deleted/);
  assert.equal(/open-ended|no end date|turns it off|starts another 30 days/i.test(copy), false);

  const unset = verifiedProDurationCopy(null);
  assert.match(unset, /paid plan, not a verification badge/);
  assert.match(unset, /adds another period of the same length to that date/);
  assert.match(unset, /hidden, not deleted/);
  assert.equal(/open-ended|no end date|turns it off/i.test(unset), false);

  assert.match(featuredDurationCopy(), new RegExp(`${FEATURED_DAYS} days`));

  const faq = renderToStaticMarkup(await FaqPage());
  const terms = renderToStaticMarkup(await TermsPage());
  const privacy = renderToStaticMarkup(await PrivacyPage());
  for (const html of [faq, terms, privacy]) {
    assert.ok(html.includes(copy));
    assert.equal(/open-ended|no end date|until Rangach turns it off/i.test(html), false);
  }
  assert.match(faq, /Renewing before the end date adds another 30 days to that date/);
});

test("phone and address render when set, and stay hidden when blank", async () => {
  assert.equal(BUSINESS_PHONE, "+254 729 217 350");
  assert.equal(BUSINESS_PHONE_TEL, "+254729217350");
  assert.equal(BUSINESS_ADDRESS, "P.O. Box 46799 - 00100 Nairobi, Kenya");
  assert.equal(LEGAL_ENTITY_OWNER, "");
  assert.equal(publicBusinessPhone(), BUSINESS_PHONE);
  assert.equal(publicBusinessPhone("   "), "");
  assert.equal(publicBusinessPhoneTel(), BUSINESS_PHONE_TEL);
  assert.equal(publicBusinessPhoneTel("  "), "");
  assert.equal(publicBusinessAddress(), BUSINESS_ADDRESS);
  assert.equal(publicBusinessAddress("   "), "");

  const blank = renderToStaticMarkup(
    createElement(EntityContact, { owner: "", address: "", physicalAddress: "", phone: "", phoneTel: "" }),
  );
  assert.equal(blank.includes("Parklands Road"), false);
  assert.equal(BUSINESS_PHYSICAL_ADDRESS, "Gallant 12th floor, Parklands Road, Westlands, Nairobi");
  assert.equal(blank.includes("TODO"), false);
  assert.equal(blank.includes("Owned by"), false);
  assert.equal(blank.includes("tel:"), false);
  assert.equal(blank.includes("P.O. Box"), false);
  assert.match(blank, new RegExp(`mailto:${CONTACT_EMAIL}`));
  assert.ok(blank.includes(LEGAL_ENTITY_NAME));

  const filled = renderToStaticMarkup(createElement(EntityContact));
  assert.equal(filled.includes("Owned by"), false);
  assert.ok(filled.includes(BUSINESS_PHONE));
  assert.ok(filled.includes(BUSINESS_ADDRESS));
  assert.ok(filled.includes(BUSINESS_PHYSICAL_ADDRESS));
  assert.ok(filled.includes(`href="tel:${BUSINESS_PHONE_TEL}"`));
  assert.equal(filled.includes("tel:+254 729"), false);

  const contact = renderToStaticMarkup(await ContactPage());
  const terms = renderToStaticMarkup(await TermsPage());
  const privacy = renderToStaticMarkup(await PrivacyPage());
  assert.equal(contactMeta.title, "Contact");
  for (const html of [contact, terms, privacy]) {
    assert.equal(html.includes("TODO"), false);
    assert.equal(html.includes("Owned by"), false);
    assert.ok(html.includes(BUSINESS_PHONE));
    assert.ok(html.includes(BUSINESS_ADDRESS));
    assert.ok(html.includes(BUSINESS_PHYSICAL_ADDRESS));
    assert.ok(html.includes(`href="tel:${BUSINESS_PHONE_TEL}"`));
    assert.match(html, new RegExp(`mailto:${CONTACT_EMAIL}`));
  }
});

test("refund page has no draft notice and public policy pages do not name a processor or env vars", async () => {
  const refund = renderToStaticMarkup(await RefundPage());
  assert.equal(refundMeta.title, "Refunds");
  assert.doesNotMatch(refund, /not legal advice/);
  assert.equal(refund.includes("This page is a draft for review."), false);
  assert.match(refund, /except where the law requires a refund|the law requires a refund/);
  assert.match(refund, /Neither plan renews by itself/);
  assert.match(refund, new RegExp(CONTACT_EMAIL));
  assert.match(refund, /5 business days/);
  assert.match(refund, /14 days/);
  assert.equal(refund.includes("TODO"), false);
  assert.equal(refund.includes("Flutterwave"), false);

  const pages = [
    "terms/page.tsx",
    "privacy/page.tsx",
    "faq/page.tsx",
    "pricing/page.tsx",
    "refund/page.tsx",
    "contact/page.tsx",
  ];
  const rendered = [
    renderToStaticMarkup(await TermsPage()),
    renderToStaticMarkup(await PrivacyPage()),
    renderToStaticMarkup(await FaqPage()),
    refund,
    renderToStaticMarkup(await ContactPage()),
    pricingRateNote(),
  ];
  for (const file of pages) {
    const source = readFileSync(new URL(`../app/${file}`, import.meta.url), "utf8");
    assert.equal(/Flutterwave/i.test(source), false, file);
    assert.equal(/FX_/.test(source), false, file);
  }
  for (const html of rendered) {
    assert.equal(/Flutterwave/i.test(html), false);
    assert.equal(/FX_/.test(html), false);
  }
  assert.ok(rendered[2].includes(LICENSED_PAYMENT_PROVIDER));
});

test("Rangach at Forty One Limited is only hardcoded as LEGAL_ENTITY_NAME", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const paths = [join(root, "README.md"), ...walk(join(root, "src"))];
  const hits: string[] = [];
  for (const path of paths) {
    if (path.endsWith(".test.ts") || path.endsWith(".test.tsx")) continue;
    if (path.endsWith(`${join("src", "lib", "public-info.ts")}`)) continue;
    const source = readFileSync(path, "utf8");
    if (source.includes("Rangach at Forty One Limited")) hits.push(path.slice(root.length));
  }
  assert.deepEqual(hits, []);
  assert.equal(LEGAL_ENTITY_NAME, "Rangach at Forty One Limited");
});

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(ts|tsx|md)$/.test(name)) out.push(path);
  }
  return out;
}

test("the info pages stay network-only so the offline fallback is unchanged", () => {
  for (const page of PUBLIC_INFO_PAGES) {
    const navigation = planRequest({
      method: "GET",
      pathname: page.path,
      destination: "document",
      mode: "navigate",
      sameOrigin: true,
    });
    assert.equal(navigation.kind, "navigate", page.path);
    assert.equal(mayStoreResponse(navigation), false, page.path);
    assert.equal(servesStoredDocument(navigation), false, page.path);
    assert.equal(navigationCacheKey(page.path), null, page.path);
  }
});
