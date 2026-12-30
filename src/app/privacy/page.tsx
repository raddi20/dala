import type { Metadata } from "next";
import Link from "next/link";
import { EntityContact } from "@/components/entity-contact";
import { InfoPage, InfoSection } from "@/components/info-page";
import { AGENT_COOKIE, AGENT_COOKIE_DAYS } from "@/lib/agent-code";
import { LIST_YOUR_SHOP_PATH, RECRUITER_COOKIE, RECRUITER_COOKIE_DAYS } from "@/lib/recruiter";
import { appName } from "@/lib/brand";
import { SEARCH_CACHE_MS } from "@/lib/ai/search-parse";
import { BUSINESS_PHYSICAL_ADDRESS, CONTACT_EMAIL, LICENSED_PAYMENT_PROVIDER, legalEntityLabel, publicInfoPage, verifiedProDurationCopy } from "@/lib/public-info";
import { STAT_RETENTION_DAYS } from "@/lib/stats/retention";
import { VIEW_DEDUPE_MS } from "@/lib/stats/track";
import { REJECT_PURGE_DAYS } from "@/lib/video/constants";

const page = publicInfoPage("/privacy");

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
};

const PROCESSORS = [
  { name: "Vercel", role: "Hosts the website." },
  { name: "Neon", role: "Holds the database of accounts, listings, shops, and the records described below." },
  { name: "Vercel Blob", role: "Stores photos you upload for a listing, an offering, a shop cover, or a profile." },
  { name: "Mux", role: "Stores and plays shop videos, and deletes a video file when we tell it to." },
  {
    name: "Google Gemini",
    role: "Provides AI search and the other AI features when those features are switched on. For weekly AI seller tips, it receives the counts and checklist numbers for your shop by default, unless you unsubscribe from those tips. If a different model provider is configured, the same kinds of text, numbers, and photos may go there instead.",
  },
  {
    name: "Licensed payment provider",
    role: `Takes payment for Featured and Verified Pro. Card numbers and the M-Pesa prompt stay with ${LICENSED_PAYMENT_PROVIDER}.`,
  },
  {
    name: "ZeptoMail",
    role: "Sends our emails. It receives the recipient’s name and email address and the content of the email. These are password-reset emails when someone asks; the Monday note about shops you follow; a one-time email when your shop first goes live; weekly AI seller tips and shop visibility emails when those features are switched on; announcements and other broadcast emails from Rangach admins, sent immediately or on a schedule; and test emails sent by admins. Seller-tip emails go to sellers with published shops by default, unless the seller unsubscribes.",
  },
  {
    name: "Paystack",
    role: "Processes a protected order when that feature is switched on. Paystack pays the shop directly. Rangach does not hold the money. Card numbers stay with Paystack.",
  },
] as const;

export default function PrivacyPage() {
  const name = appName();
  const viewMinutes = Math.round(VIEW_DEDUPE_MS / 60_000);
  const searchCacheDays = Math.round(SEARCH_CACHE_MS / 86_400_000);

  return (
    <InfoPage
      path="/privacy"
      kicker="Privacy"
      title="Privacy"
      lede={`${legalEntityLabel()} is the controller for personal data on ${name}. This note is written for the Kenya Data Protection Act 2019, and for the UK GDPR where you use ${name} from the United Kingdom.`}
    >
      <InfoSection title="Who we are">
        <p>
          The product is called {name}. The controller is {legalEntityLabel()}. For privacy questions, including a
          request to see, correct, or delete your data, write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="break-all font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <p>Controller address: {BUSINESS_PHYSICAL_ADDRESS}.</p>
      </InfoSection>

      <InfoSection title="What we collect">
        <p>Account data. When you register we ask for your name, email, a password, whether you are a person or a business, and whether you are in Kenya / East Africa or the Diaspora. You can also name a town. The password is stored as a hash. We do not keep the password itself. You can also add a phone number, a WhatsApp number, a short bio, and a profile photo. If you arrived from a brochure link with an agent code, we store that short code and the time you registered. We do not change it later.</p>
        <p>
          Your sign-in email is not shown on your shop, your listings, or your public profile. Buyers see the phone and
          WhatsApp number you choose to add. When you create an account you agree to the Terms and this privacy notice,
          and we store the time you agreed. Accounts created before that tick-box have no time stored.
        </p>
        <p>
          Shop and listing content. That includes titles, descriptions, categories, cities, addresses you choose to
          publish, prices, contact names, and the offerings on a shop. Reviews you write are stored with your name.
          Reports you send, and the people you block, are stored too.
        </p>
        <p>
          Photos and videos. Photos you upload are stored so they can be shown on the listing or shop. A shop video,
          its caption, and the record that you confirmed you had the rights and consent, are stored. The video file
          itself is stored by Mux.
        </p>
        <p>
          View and tap counts. When counting is switched on, we count views of a listing or a shop, and taps on a
          WhatsApp link or a call link. Your browser keeps a random id in a first-party cookie named rangach_visitor,
          and a copy of that id for the browsing session. We do not store the raw id. We store a salted HMAC-SHA256
          hash of it. A secret salt is the key. The same visitor on the same listing or shop is counted once every{" "}
          {viewMinutes} minutes. WhatsApp and call taps are counted when you tap. Automated crawlers are skipped. If
          the salt is not set, we do not store the count. The optional AI features use a separate salted hash of the
          same cookie so we can limit how often a visitor can ask. That hash is not your name.
        </p>
        <p>
          Payment references. For Featured and Verified Pro we store the product, the amount, the currency, the method
          (M-Pesa or card), our payment reference, the provider’s transaction id, and whether the payment is pending,
          paid, failed, or cancelled. We do not store card numbers. The card and the M-Pesa prompt stay with{" "}
          {LICENSED_PAYMENT_PROVIDER}. An M-Pesa phone number is sent to that provider for the prompt. It is not written
          on our payment record.
        </p>
        <p>
          Protected orders. This stays off until it is switched on. When it is on and you place one, we store your
          name, email, phone number, the items, the delivery choice, the Paystack reference, and a 6-digit collect
          code. We do not store card numbers. Paystack pays the shop directly and processes the payment. Rangach takes
          a commission on that payment. Rangach does not hold the money.
        </p>
        <p>
          The “Buying for family back home” note is written in your browser and opens in WhatsApp. We do not save it.
          If you use the optional sentence helper, that sentence is sent to the AI provider to fill the form, and we
          do not store the sentence.
        </p>
        <p>
          Send-home waitlist. If you ask to hear when a basket can be sent home, we store your name, your email, the
          country you are in, the home area or town, the baskets you ticked, a WhatsApp number if you typed one, and
          the time you agreed. We use that to email you when a pilot shop is ready. We do not store your IP address
          with it. We do not take a card order from this form. Write to us if you want the row deleted.
        </p>
        <p>
          Rangach Business interest. If you ask about a shop plan, we store the business name, your name, your phone
          number in international form, the town, the plan you chose, any note you wrote, the time, a short source code
          if you opened a printed link (for example kisumu-qr), and an agent code if this browser already had a known
          brochure code. We use that to contact you about the plan. We do not store your IP address with it. Write to
          us if you want that sign-up deleted.
        </p>
      </InfoSection>

      <InfoSection title="Who processes it">
        <p>These companies process data for us. We do not sell personal data.</p>
        <ul className="grid gap-2">
          {PROCESSORS.map((processor) => (
            <li key={processor.name}>
              <span className="font-semibold text-navy">{processor.name}.</span> {processor.role}
            </li>
          ))}
        </ul>
        <p>
          WhatsApp is not our processor for the chat. When you message a seller, that conversation stays on WhatsApp,
          between you and them. We may only count that you tapped the link, as the salted hash above.
        </p>
      </InfoSection>

      <InfoSection title="Why we use it">
        <p>
          Running your account, your shop, your listings, and a Featured or Verified Pro upgrade you asked for. The basis is our contract with you. A send-home waitlist entry is kept because you asked us to email you,
          and you ticked that you agree. A Rangach Business sign-up is the same kind of request: you asked us to
          contact you about a plan.
        </p>
        <p>
          A protected order, when that feature is switched on and you place one. We keep the order so the shop can
          deliver it, and so an admin can ask Paystack to refund the buyer if it is not delivered within 72 hours.
          Paystack pays the shop directly. Rangach does not hold the money. The basis is our contract with you, to carry out the order you asked for.
        </p>
        <p>
          Following a shop stores that you follow it, so the shop can show on your account and so a Monday note can
          tell you when that shop posts something new. Unfollowing deletes that row. Deleting the account deletes the
          follows with it. The Monday note is only sent when there is something new, and the link in it stops the
          notes without unfollowing. A shop update is the short note and optional photo the shop posted. It is removed
          after 60 days. The basis for storing a follow is our contract with you, when you choose to follow a shop. The basis for sending the Monday note is our legitimate interest in keeping you informed about the shops you follow.
        </p>
        <p>
          Keeping the site safe: scam checks on listing text, reports, blocks, and admin review of shop videos and shop
          updates. An AI moderation pass, when it is switched on, can flag a listing or a shop update for an admin. A
          flagged shop update stays off the shop page until an admin approves it. The basis is our legitimate interest
          in a directory people can trust, and, where the law requires a step, our legal duty.
        </p>
        <p>
          Understanding which listings are opened and which contact buttons are used, so a seller can see simple
          counts. The basis is our legitimate interest in knowing the directory is used. We use the salted hash
          instead of your name.
        </p>
        <p>
          Optional tools that need a yes from you. The listing writer sends the sentence you type, and a photo if you
          attached one, to the AI service, and only after you agree. The draft is saved on your account so you can
          use it. You check it before anything is published. A shop
          video is uploaded only if you tick the rights and consent box. You can say no and still use the rest of{" "}
          {name}.
        </p>
        <p>
          Seller-tip emails. If your shop is published, has not been hidden by an admin, and your account is not
          suspended, we send you two separate kinds of seller-tip email by default, unless you unsubscribe.
        </p>
        <p>
          The AI weekly tips email, “Your week on Rangach”, is sent at most once a week. You get it only if your shop had a view or
          a tap in the last 14 days and there is a tip to send. To stop it, open the Unsubscribe link in that email, or
          sign in and open{" "}
          <Link href="/account/insights" className="font-semibold text-lake-dark hover:text-lake">
            Account → Your week
          </Link>{" "}
          and press “Stop the weekly email”. You can turn it back on from the same page with “Email me this note”.
        </p>
        <p>
          The shop visibility email, “A few tips for your Rangach shop”, is sent about once a week, or about once every
          four weeks when your shop looks complete. To stop it, open the Unsubscribe link in that email. There is no
          setting on your account for this email. Each Unsubscribe link stops only the kind of email it came in and
          works without signing in.
        </p>
        <p>
          Announcements from Rangach. Rangach admins can send the same broadcast email, such as a holiday greeting or an
          announcement, to many accounts at once, immediately or at a later time they choose. It goes by default to
          active accounts, whether or not they have a shop. Suspended accounts, and internal, test, or invalid
          addresses, are left out. When an admin creates the broadcast, we save the list of recipients, with each
          person’s name and email address.
        </p>
        <p>
          Every broadcast and announcement email, including scheduled broadcasts and admin test emails, has an
          Unsubscribe link in both the HTML and plain-text versions. This link works without signing in and stops only
          broadcasts and announcements. It does not stop the Monday note about shops you follow or seller-tip emails.
          You will also be left out of broadcasts if you stopped the Monday note, using the “Stop these notes” link in
          that note, or if you unsubscribed from shop visibility emails, using the Unsubscribe link in one of those
          emails. Stopping the AI weekly tips does not stop broadcasts. We leave unsubscribed people off new recipient
          lists. Before we send a broadcast to each person, whether it is scheduled or sent by an admin, we check again
          and skip them if they unsubscribed from broadcasts, stopped the Monday note, or unsubscribed from shop
          visibility emails, or if their account is suspended or deleted or their account email address has changed.
          You can also write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>{" "}
          to ask us to stop sending you broadcasts.
        </p>
        <p>
          Search can read a sentence with ordinary rules and never call a model. When AI search is switched on, the
          sentence may be sent to the model. We store a hash of the sentence and the filters we understood, not a
          profile of you, for {searchCacheDays} days.
        </p>
        <p>
          Weekly AI seller tips. By default, unless you unsubscribe from these tips, we send the AI service numbers
          about your shop to write the weekly email. These are your listing views, shop views, WhatsApp taps, and call
          taps for the last 7 days and for the 7 days before that, plus the number of visible listings you have, how
          many of those have no photo, no price, a short description (under 40 characters), or no occasion tag, and
          whether your shop has no offerings. We do not send your name, email address, photos, or listing text for
          these tips. If you unsubscribe, we stop sending these numbers for future weekly tips. The shop visibility
          emails do not use the AI service.
        </p>
      </InfoSection>

      <InfoSection title="Our lawful basis">
        <p>
          Under section 30 of the Kenya Data Protection Act 2019, we use your personal data only where we have one of
          the following grounds.
        </p>
        <p>
          Contract (performing our agreement with you). We use your data to create and run your account, sign you in,
          reset your password, and keep you signed in with the session cookie. This includes publishing your shop,
          listings, photos, and shop updates, and showing your reviews and the shops you follow or listings you save. It
          also covers payments for Featured and Verified Pro and protected orders, including refunds, and the service
          emails needed to run these things, such as password-reset emails and the email when your shop first goes live.
          We use search, including AI search, and the optional sentence helper when you choose to use them, to provide
          the feature you asked for. When you sign up to ask about a Rangach Business plan, we contact you about that
          plan because you asked us to, before any agreement between us.
        </p>
        <p>
          Consent. We rely on your yes before the optional AI listing writer sends your sentence and any photo to the AI
          service, before a shop video is uploaded (when you tick the rights and consent box), and when you join the
          send-home waitlist. We also ask for your consent before processing any sensitive personal data, where consent
          is required. You can withdraw your consent at any time by writing to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>
          . We will stop the future use
          of your data for that purpose. Withdrawing your consent does not affect use before you withdrew it, and you
          can still use the rest of {name}.
        </p>
        <p>
          Legitimate interests. Our interest is in helping sellers get found and keeping users informed about the
          service. On this basis we send the AI weekly tips, including sending the shop numbers described above to the
          AI service; shop visibility emails; the Monday note about shops you follow; and broadcasts and announcements
          from Rangach admins. You can unsubscribe at any time: for AI weekly tips, use the Unsubscribe link in that
          email or press “Stop the weekly email” under Account → Your week; for shop visibility emails, use the
          Unsubscribe link in that email; for the Monday note, use the “Stop these notes” link in that note; and for
          broadcasts, use the Unsubscribe link in any broadcast. We keep your choice so that we stop sending the emails
          you unsubscribed from.
        </p>
        <p>
          Legitimate interests also cover other ways we run Rangach. We handle fraud and safety by checking listing text
          for scams, receiving and reviewing reports, storing blocks, and reviewing shop videos and shop updates,
          including with AI moderation when it is switched on, and we keep records needed to handle these problems or to
          establish or defend legal claims. Our interest is a directory people can trust. We count listing and shop
          views and contact taps, and use Vercel Web Analytics, to understand how the directory is used and to give
          sellers simple counts. We store agent and recruiter codes to know which brochures and recruiters brought
          people to Rangach, and we remember on your device if you dismiss the install hint. We limit how often the AI
          features can be used to prevent abuse, and admins send test emails to check that our emails work. You can
          object to any use based on legitimate interests by writing to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <p>
          Legal obligation. We keep and use payment records, reports, and other data where we need them to meet a legal
          duty, including a duty to keep records, to respond to a lawful request, or to act on fraud or a safety report.
          We also respond to your requests to see, correct, or delete your personal data because the law requires us to
          handle these requests.
        </p>
      </InfoSection>

      <InfoSection title="How long we keep it">
        <p>
          View and tap counts are deleted after {STAT_RETENTION_DAYS} days. A rejected shop video is removed from Mux
          after {REJECT_PURGE_DAYS} days. We keep the rejection note and the poster image. A shop update and its photo
          are deleted 60 days after it was posted. A search-result cache lasts {searchCacheDays} days.
        </p>
        <p>
          Weekly AI seller tips. For each week we write tips for you, we store your account and shop identifiers, the
          week, the numbers we sent to the AI service, the tips, and when the record was created and emailed. This copy
          of the numbers is kept even after the original view and tap counts are deleted. We use these records to show
          your latest tips on Your week and to avoid sending the same week’s tips twice.
        </p>
        <p>
          Broadcasts. For each broadcast we store the subject, the message, the admin who created it, and scheduling and
          sending times. For each recipient we store their account identifier, name, and email address, whether the
          email was sent or failed, the number of attempts, any sending error, and the times. We use these records to
          finish a broadcast and to avoid sending the same broadcast twice.
        </p>
        <p>
          While your account exists, we have not set an automatic deletion date for weekly AI seller tips or broadcast
          records. Unsubscribing stops future emails but does not delete these records. We keep your broadcast
          unsubscribe choice so that we do not send you more broadcasts. When we delete your account, we delete your
          weekly AI seller tips, your broadcast recipient records, your email preferences, your password-reset tokens,
          and the other email records for your account. If the deleted account belonged
          to an admin, the broadcasts they created remain for the other recipients, but we remove that admin’s
          identifier and email address from those broadcasts. Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>{" "}
          if you want your account or these records deleted.
        </p>
        <p>
          Accounts, listings, photos, shop pages, payment records, and AI listing drafts stay while the account is in
          use. We have not set a shorter automatic deletion date for those. {verifiedProDurationCopy()} Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>{" "}
          if you want your account or a draft deleted. We may keep a payment record, or a report, for longer where we
          need it for a legal claim or a duty under Kenyan or UK law.
        </p>
      </InfoSection>

      <InfoSection title="Your rights">
        <p>
          You can ask for access to the personal data we hold, for a correction, for deletion, for a restriction, or
          for a copy you can take elsewhere (portability). You can object to a use that is based on legitimate
          interests, including the view and tap counts. You can withdraw consent for optional AI drafts.
          You can unsubscribe from seller-tip emails at any time using the link in each email.
          You can also stop the AI weekly tips under Your week.
          You can unsubscribe from broadcasts and announcements at any time using the Unsubscribe link in each of
          those emails.
        </p>
        <p>
          You can edit your profile, shop, and listings while you are signed in. There is not yet a button that
          downloads or deletes the whole account. Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="break-all font-semibold text-lake-dark hover:text-lake">
            {CONTACT_EMAIL}
          </a>{" "}
          and we will handle the request. We may need to confirm it is you.
        </p>
        <p>
          You can complain to the Office of the Data Protection Commissioner in Kenya, and, if you are in the United
          Kingdom, to the Information Commissioner’s Office (ICO). You can do that whether or not you have written to
          us first.
        </p>
      </InfoSection>

      <InfoSection title="Transfers out of Kenya and the UK">
        <p>
          Vercel, Neon, Vercel Blob, Mux, Google Gemini, {LICENSED_PAYMENT_PROVIDER}, and ZeptoMail may store or process personal data
          outside Kenya and the United Kingdom. If you use {name} from London, the UK GDPR rules on international
          transfers apply to your personal data as well as the Kenya Data Protection Act. If you use it from Kenya, the
          Act’s rules on cross-border transfers apply.
        </p>
        <p>Ask us at {CONTACT_EMAIL} if you want to know which safeguard covers a particular transfer.</p>
      </InfoSection>

      <InfoSection title="Cookies and sessions">
        <p>
          Signing in uses a session cookie so you stay signed in. That cookie is essential for the account. We do not
          use advertising cookies, and we do not set a third-party analytics cookie.
        </p>
        <p>We use Vercel Web Analytics to count page visits. It sets no cookies and only reports aggregated totals.</p>
        <p>
          We also set rangach_visitor, described above. It lasts about a year, on this site only, with SameSite=Lax.
          It is there so view and tap counts, and the optional AI limits, can tell one browser from another without
          storing the raw id. You can clear it in your browser. Clearing it starts a new random id. The site still
          works.
        </p>
        <p>
          If you open a link with an agent code, for example from a printed brochure, we store that short code in a
          first-party cookie named {AGENT_COOKIE}. It lasts about {AGENT_COOKIE_DAYS} days, on this site only, with
          SameSite=Lax. The first valid code is kept. A later visit with a different valid code replaces it. A junk
          value is ignored. When you create an account, we copy the code onto that new account. We do not overwrite a
          code already saved on an account. We do not store your IP address or a device id for this. You can clear the
          cookie in your browser. The site still works.
        </p>
        <p>
          If you open a shop recruiter link ({LIST_YOUR_SHOP_PATH}?ref=…, or the short form /r/…), we store that short code in a first-party
          cookie named {RECRUITER_COOKIE} for about {RECRUITER_COOKIE_DAYS} days, on this site only, with SameSite=Lax,
          and a copy in local storage on this device. A later visit with a different valid code replaces it. A junk
          value is ignored. When you start a shop, and the code belongs to an active recruiter, we copy it onto that
          shop. We do not store an unknown or inactive code. We do not change a code already saved on a shop. We do
          not store your IP address or a device id for this. You can clear the cookie in your browser. The site still
          works, and the shop still opens.
        </p>
        <p>
          The install hint remembers, on your device, if you have dismissed it. That uses local storage, not a cookie,
          and it is not sent to us as a profile.
        </p>
      </InfoSection>

      <InfoSection title="Children">
        <p>
          {name} is not aimed at children. Do not open an account for anyone under 18. Do not show a child in a photo
          or a video unless you have the right consent, and do not film children who happen to be nearby. We do not
          knowingly keep an account for a child. If you believe we have, write to {CONTACT_EMAIL} and we will delete
          it.
        </p>
      </InfoSection>

      <InfoSection title="Contact">
        <EntityContact />
      </InfoSection>
    </InfoPage>
  );
}
