/* ---------------------------------------------------------------------------
   Canonical legal & policy content — single source of truth for the public
   pages (/privacy, /terms, /refund, /faq, /legal) and the CMS seed migration.

   Bodies use the same mini-markdown that cmsBodyToHtml() renders:
   #/##/### headings, - lists, **bold**. No links — write URLs as plain text.

   Mirrored in mobile/lib/legal-content.ts — keep both in sync when editing.
--------------------------------------------------------------------------- */

export type LegalDocId = "privacy" | "terms" | "refund" | "faq";

export type LegalDoc = {
  slug: LegalDocId;
  /** CMS kind the doc syncs to (legal → /content/legal/*, help → /content/help/*) */
  kind: "legal" | "help";
  title: string;
  summary: string;
  /** Human-readable effective date shown on the page */
  updated: string;
  body: string;
};

export const LEGAL_CONTACT = {
  company: "Uniklife",
  email: "info@uniklife.com",
  website: "https://app.uniklife.com",
  country: "India",
} as const;

const UPDATED = "10 September 2026";

export const LEGAL_DOCS: Record<LegalDocId, LegalDoc> = {
  privacy: {
    slug: "privacy",
    kind: "legal",
    title: "Privacy Policy",
    summary: "What we collect, how we use it, and the choices you have.",
    updated: UPDATED,
    body: `## 1. Who we are
Uniklife ("we", "us") operates the Uniklife platform — the website at app.uniklife.com and the Uniklife mobile applications — which helps businesses network, trade, learn, and grow. This policy explains what personal data we collect, why we collect it, and the rights and choices you have. It applies to everyone who uses Uniklife on the web or in our apps.

## 2. Information we collect
- **Account data** — name, email address, phone number, password (stored as a secure hash), and login/session records.
- **Profile and business data** — username, photo, company name, business category, GST or other registration details you choose to add, location, and anything else you put on your profile.
- **Content you create** — posts, comments, catalogue listings, messages, community and event activity, and course progress.
- **Transaction data** — course and event-ticket purchases, payment status, and invoices. There is no subscription or billing cycle, because accounts are free. Card and banking details are processed by our payment providers and are never stored on our servers.
- **Usage and device data** — app version, device type, operating system, IP address, language, pages viewed, and interactions, used for security, analytics, and product improvement.
- **Communications** — support requests and emails you send us.

## 3. How we use your information
- To provide and operate the platform: profiles, feed, catalogues, messaging, communities, events, and learning.
- To process payments for paid courses and event tickets, and to issue your tickets.
- To personalise your experience, including content recommendations and language preferences.
- To keep the platform safe: preventing fraud, spam, abuse, and unauthorised access.
- To communicate with you about your account, transactions, and — only with your consent — marketing.
- To improve our products, including aggregated analytics and, where you have opted in, anonymised data used to improve AI features.
- To comply with legal obligations.

## 4. Consent and your controls
Where processing is based on consent (for example marketing emails, product analytics, or AI training data), you can grant or withdraw that consent at any time from Settings → Security & privacy. Withdrawing consent does not affect processing that happened before withdrawal.

## 5. Sharing of information
We do not sell your personal data. We share data only with:
- **Service providers** — hosting, database, and storage providers, payment processors, email/notification services, and analytics providers, strictly to the extent needed to run the platform, under contractual confidentiality obligations.
- **Other users** — information you choose to make public (profile, posts, listings) is visible to other users; your privacy settings control fields such as email, phone, and location visibility.
- **Legal requirements** — where required by law, court order, or to protect the rights and safety of our users or the public.
- **Business transfers** — if Uniklife is involved in a merger or acquisition, data may transfer as part of that transaction under the same protections.

## 6. Data retention
We keep your data for as long as your account is active. When you delete your account we delete or anonymise your personal data within 30 days, except for records we must keep for legal, tax, or dispute-resolution purposes (kept only as long as required by law).

## 7. Your rights
Depending on applicable law (including India's Digital Personal Data Protection Act, 2023), you have the right to access, correct, update, export, or delete your personal data, and to withdraw consent. You can exercise most of these directly in the app under Settings, or by writing to us at info@uniklife.com. We respond to verified requests within the timelines required by law.

## 8. Deleting your account
You can request deletion of your account and associated data at any time:
- In the app: Settings → Security & privacy → request account deletion, or
- By email: write to info@uniklife.com from your registered email with the subject "Delete my account".
Once verified, deletion is completed within 30 days as described in the Data retention section above.

## 9. Children
Uniklife is a business platform intended for users who are 18 years or older. We do not knowingly collect data from children. If you believe a minor has created an account, contact us and we will remove it.

## 10. Security
We use industry-standard safeguards: encryption in transit, hashed passwords, row-level access controls on our database, and restricted internal access. No system is completely secure, so please use a strong, unique password and enable the additional protections offered in Settings.

## 11. International transfers
Our infrastructure providers may process data in data centres outside your country. Wherever data is processed, it remains protected by this policy and by contracts with our providers.

## 12. Changes to this policy
We may update this policy from time to time. Material changes will be announced in the app or by email, and the "Last updated" date above will always reflect the current version. Continued use after changes take effect means you accept the updated policy.

## 13. Contact and grievances
For any privacy question, complaint, or grievance, contact our Grievance Officer at info@uniklife.com. We acknowledge complaints within 48 hours and aim to resolve them within 15 days, in line with applicable Indian law.`,
  },

  terms: {
    slug: "terms",
    kind: "legal",
    title: "Terms & Conditions",
    summary: "The rules that govern your use of Uniklife.",
    updated: UPDATED,
    body: `## 1. Agreement
These Terms & Conditions ("Terms") are an agreement between you and Uniklife ("we", "us") governing your use of the Uniklife website (app.uniklife.com), mobile applications, and related services (together, the "Platform"). By creating an account or using the Platform you agree to these Terms and to our Privacy Policy and Cancellation & Refund Policy. An account is free; see section 4 for the only two things that are paid.

## 2. Eligibility
You must be at least 18 years old and capable of entering a binding contract. If you use Uniklife on behalf of a business, you confirm you are authorised to bind that business to these Terms.

## 3. Your account
- You are responsible for all activity under your account and for keeping your credentials secure.
- Provide accurate information and keep it up to date, including business and GST details where applicable.
- Notify us immediately at info@uniklife.com if you suspect unauthorised use of your account.

## 4. What is free, and what is paid
- **An account on Uniklife is free.** There is no paid membership or subscription, and we will not charge you for using the Platform.
- Two things may carry a price: **paid courses** in Learning, and **paid tickets** for events. Both are one-off purchases — nothing on the Platform renews automatically, so there is no subscription to cancel.
- Prices are shown in Indian Rupees before you pay, including any GST that applies.
- Event tickets are sold for a specific event and date. Where an event is organised by a host, we handle the booking and payment; the host is responsible for running the event itself.
- Refunds for both are governed by our Cancellation & Refund Policy.
- Purchases made through the Apple App Store or Google Play are also subject to those stores' payment and refund terms.

## 5. Your content
- You retain ownership of the content you post (posts, listings, messages, media, reviews).
- You grant us a worldwide, non-exclusive, royalty-free licence to host, store, display, and distribute that content as needed to operate and promote the Platform.
- You are responsible for your content and confirm you have the rights to post it.
- We may remove content that violates these Terms or applicable law.

## 6. Acceptable use
You must not:
- Post content that is illegal, fraudulent, misleading, defamatory, harassing, hateful, or obscene.
- List counterfeit, prohibited, or illegal products or services.
- Spam, scrape, or harvest data, or use bots or automated access without our written permission.
- Impersonate any person or business, or misrepresent your affiliation.
- Interfere with the Platform's operation, attempt to bypass security, or reverse-engineer our software.
- Use the Platform to send unsolicited commercial communications.
We may suspend or terminate accounts that violate these rules.

## 7. AI features
The Platform includes AI-assisted features (for example content suggestions and translations). AI output can be inaccurate; review it before relying on it or publishing it. You are responsible for content you publish, including AI-assisted content.

## 8. Intellectual property
The Platform — including its software, design, logos, and trademarks — is owned by Uniklife or its licensors. These Terms do not grant you any right to use our branding without written permission.

## 9. Third-party services
The Platform may link to or integrate third-party services (payment gateways, maps, external links posted by users). We are not responsible for third-party content or services; your use of them is at your own risk and subject to their terms.

## 10. Termination
You may stop using the Platform and delete your account at any time. We may suspend or terminate your access if you breach these Terms, create legal exposure, or where required by law. Sections that by nature survive termination (content licences for already-public content, disclaimers, limitations of liability, governing law) survive.

## 11. Disclaimers
The Platform is provided "as is" and "as available". To the maximum extent permitted by law, we disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose, and non-infringement. We do not warrant that the Platform will be uninterrupted, error-free, or secure.

## 12. Limitation of liability
To the maximum extent permitted by law, Uniklife will not be liable for indirect, incidental, special, consequential, or punitive damages, or for lost profits, data, or goodwill. Our total aggregate liability for any claim relating to the Platform is limited to the greater of the amount you paid us in the 12 months before the claim or INR 5,000. Nothing in these Terms limits liability that cannot be limited under applicable law.

## 13. Indemnity
You agree to indemnify Uniklife against claims, losses, and expenses (including reasonable legal fees) arising from your content, your use of the Platform, your transactions with other users, or your breach of these Terms.

## 14. Governing law and disputes
These Terms are governed by the laws of India. Subject to applicable law, the courts of India shall have exclusive jurisdiction over disputes arising out of these Terms or the Platform.

## 15. Changes to these Terms
We may update these Terms from time to time. Material changes will be announced in the app or by email before they take effect. Continued use after the effective date means you accept the revised Terms.

## 16. Contact
Questions about these Terms: info@uniklife.com.`,
  },

  refund: {
    slug: "refund",
    kind: "legal",
    title: "Cancellation & Refund Policy",
    summary: "Refunds for paid courses and event tickets. Membership is free.",
    updated: UPDATED,
    body: `## 1. What this policy covers
**Using Uniklife is free.** There is no paid membership, no subscription and no recurring charge for an account, so there is nothing to cancel and nothing to refund at the account level.

Two things on the Platform can be paid for, and this policy covers both:

- **Paid courses** in Learning.
- **Paid tickets** for events listed on the Platform.

Everything below applies to those two purchases only.

## 2. Paid courses — 14 days
- You may request a full refund within **14 days** of purchase.
- A course is not refundable once it has been substantially consumed — for example most of its lessons completed, or a certificate issued. This is judged on what has actually been watched or completed on your account, not on time elapsed.
- After 14 days a course purchase is final, because access does not expire: what you bought remains available to you.
- If a course is withdrawn or materially changed after you buy it and before you complete it, you may request a full refund regardless of the 14 days.

## 3. Event tickets
Event tickets hold a seat, so the rules follow the event rather than the calendar:

- **You cancel, more than 48 hours before the event starts** — full refund.
- **You cancel, within 48 hours of the event starting** — not refundable. By that point the seat has been held, and the host has committed to the venue and numbers on the basis of it.
- **The ticket has already been scanned at the door** — not refundable. The ticket has been used.
- **The organiser cancels the event** — full refund, automatically. You do not need to ask.
- **The organiser reschedules the event** — your ticket moves to the new date and stays valid. If the new date does not suit you, tell us and we refund in full.
- **A free ticket** has no charge and therefore no refund; please release the seat if you cannot attend, so someone else can take it.

## 4. Taxes
Where GST was charged on a purchase, an approved refund returns it in the same proportion as the amount refunded. Any convenience or payment-gateway fee shown separately at checkout is returned with a full refund and retained on a partial one.

## 5. How to request a refund
- Email info@uniklife.com from your registered email with the subject "Refund request", including the course name or the event and ticket ID, and your payment reference.
- Your ticket ID is on the ticket itself, under Tickets in the app.
- We acknowledge refund requests within 48 hours and process approved refunds within 5–7 business days.
- Refunds are issued to the original payment method. Depending on your bank or card issuer, the amount may take additional time to appear on your statement.

## 6. Purchases made through app stores
If a purchase was made through the Apple App Store or Google Play, the payment is processed by Apple or Google and the refund must be requested through them, under their policies. We will help where we can, but we cannot directly refund a charge we did not process.

## 7. Abuse
Refunds may be declined where we see the policy being abused — repeated buy-and-refund cycles on courses, or repeated late event cancellations — or where our Terms & Conditions have been broken.

## 8. Contact
For anything related to refunds: info@uniklife.com.`,
  },

  faq: {
    slug: "faq",
    kind: "help",
    title: "Frequently Asked Questions",
    summary: "Quick answers about accounts, courses, events, refunds, and features.",
    updated: UPDATED,
    body: `## What is Uniklife?
Uniklife is a business platform for India's MSMEs and growing companies — verified business profiles, a social feed, business catalogues, communities and events, learning courses, and AI tools, on the web and in our mobile apps.

## Is Uniklife free?
Yes. Your account, your business profile, the feed, communities, messaging and discovery are all free, and there is no paid membership or subscription.

## Is anything paid?
Two things can be: some **courses** in Learning, and some **event tickets**. Both are one-off purchases with the price shown before you pay. Many courses and events are free — it says so on each one.

## What is your refund policy?
Paid courses are refundable within **14 days** of purchase, unless you have already substantially completed them. Event tickets are refundable in full up to **48 hours** before the event, and always in full if the organiser cancels. See the Cancellation & Refund Policy for the details.

## How long do refunds take?
Approved refunds are processed within 5–7 business days to your original payment method. Your bank may take a few extra days to show the credit.

## How do I delete my account?
Go to Settings → Security & privacy and request account deletion, or email info@uniklife.com from your registered email with the subject "Delete my account". Deletion completes within 30 days; see the Privacy Policy for what is retained and why.

## Is my data safe? Do you sell my data?
We never sell personal data. Data is encrypted in transit, passwords are hashed, and database access is restricted by row-level security. Read the Privacy Policy for the full picture, including the consent toggles you control in Settings.

## What is a verified business profile?
Verification confirms details such as your GST registration so other members can trade with confidence. Add your business details under Business profiles and follow the verification steps.

## What is a requirement post?
A post that says what you are looking for. It appears in the feed like any other post, and members who can help reply there or message you directly.

## Do courses include certificates?
Yes — completing eligible courses in Learning issues a certificate you can share from your profile.

## Which languages does Uniklife support?
The app supports multiple Indian languages. Set your app language and translation preferences in Settings → Locale.

## Who runs Uniklife?
Uniklife is built around the training work of **Venu Kalyan**, a business growth strategist based in Hyderabad and a full-time business and life trainer with more than twelve years' experience. He studied at Osmania University and works through the Unik Life Group, teaching in Telugu and English. He has been named Best Leading Business Coach of Andhra Pradesh and Telangana by the World Association for Small and Medium Enterprises, Best Emerging Life Coach by the Government of Telangana (2019), and Social Media Star by the Government of Andhra Pradesh (2019).

## What are the live programmes?
Three, and they run alongside the platform rather than inside it: the **B.O.S.S workshop** (one full day, in person), **Ultimate Business Mastery** (three days, in person), and a **three-hour online workshop** on Zoom. Dates, venues and booking are on [venukalyan.com](https://venukalyan.com).

## What happens at the B.O.S.S workshop?
A full day, roughly 9:30am to 5pm, in person — Hyderabad dates are usually at KLN Auditorium, Lakdikapul, with other dates in Tirupathi, Guntur and Vijayawada. It runs in Telugu and English. The day covers the seven-step framework for a stable business, the "4C" obstacles to growth, the seven departments that decide whether a business can scale, automation and systems, lead generation and sales, and cash-flow basics. A workbook, lunch and high tea are included.

## What happens at Ultimate Business Mastery?
Three days, 9:30am to 8:30pm, in person in Hyderabad, in Telugu. Day one is profitable and scalable foundations — profit models and the growth pillars of marketing, sales and delivery. Day two is building the team: hiring, leadership, and a culture where people take ownership. Day three is culture, automating repetitive work, and the systems that let a business run without the owner in the room. It includes a workbook and templates, lunch, and time with the other owners in the room.

## Is there an option if I cannot travel?
Yes — a three-hour live workshop on Zoom, in Telugu. It is live rather than recorded, and covers business fundamentals, the "4C" formula, the seven departments, a growth assessment for your own business, and six principles for leading it.

## How do the programmes relate to my level on Uniklife?
Your member level follows the programmes you have attended — BOSS, then UBM, then MSGB, SIP and VKM. That level travels with your account and decides which courses, events and communities open up for you.

## How much do the programmes cost?
Fees vary by programme, by city and by the seat type you choose, so we do not publish them here — the current price for a given date is on its page at [venukalyan.com](https://venukalyan.com), and you can ask us at info@uniklife.com.

## Where can I follow Uniklife?
The official accounts are [uniklife.com](https://uniklife.com), [facebook.com/uniklife01](https://www.facebook.com/uniklife01) and the [Telegram channel](https://t.me/UnikLife). Venu Kalyan posts on [YouTube](https://www.youtube.com/@venukalyan), [Instagram](https://www.instagram.com/venukalyan01/), [LinkedIn](https://in.linkedin.com/in/venukalyan01) and [Facebook](https://www.facebook.com/venukalyan01). Anything else using the name is not us — if in doubt, ask at info@uniklife.com.

## I found a bug or need help. Where do I go?
Email info@uniklife.com, or use the Help Center at app.uniklife.com/content/help/getting-started. We usually respond within 48 hours.`,
  },
};

/** Ordered list for hub pages and footers. */
export const LEGAL_DOC_LIST: LegalDoc[] = [
  LEGAL_DOCS.terms,
  LEGAL_DOCS.privacy,
  LEGAL_DOCS.refund,
  LEGAL_DOCS.faq,
];
