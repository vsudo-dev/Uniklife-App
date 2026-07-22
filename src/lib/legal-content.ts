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
  company: "Unikbiz",
  email: "support@unikbiz.com",
  website: "https://unikbiz.com",
  country: "India",
} as const;

const UPDATED = "22 July 2026";

export const LEGAL_DOCS: Record<LegalDocId, LegalDoc> = {
  privacy: {
    slug: "privacy",
    kind: "legal",
    title: "Privacy Policy",
    summary: "What we collect, how we use it, and the choices you have.",
    updated: UPDATED,
    body: `## 1. Who we are
Unikbiz ("we", "us") operates the Unikbiz platform — the website at unikbiz.com and the Unikbiz mobile applications — which helps businesses network, trade, learn, and grow. This policy explains what personal data we collect, why we collect it, and the rights and choices you have. It applies to everyone who uses Unikbiz on the web or in our apps.

## 2. Information we collect
- **Account data** — name, email address, phone number, password (stored as a secure hash), and login/session records.
- **Profile and business data** — username, photo, company name, business category, GST or other registration details you choose to add, location, and anything else you put on your profile.
- **Content you create** — posts, comments, product listings, RFQs (requests for quotation), messages, reviews, community and event activity, and course progress.
- **Transaction data** — subscription plan, billing cycle, payment status, and invoices. Card and banking details are processed by our payment providers and are never stored on our servers.
- **Usage and device data** — app version, device type, operating system, IP address, language, pages viewed, and interactions, used for security, analytics, and product improvement.
- **Communications** — support requests and emails you send us.

## 3. How we use your information
- To provide and operate the platform: profiles, feed, marketplace, messaging, communities, events, and learning.
- To process payments and manage subscriptions.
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
- **Business transfers** — if Unikbiz is involved in a merger or acquisition, data may transfer as part of that transaction under the same protections.

## 6. Data retention
We keep your data for as long as your account is active. When you delete your account we delete or anonymise your personal data within 30 days, except for records we must keep for legal, tax, or dispute-resolution purposes (kept only as long as required by law).

## 7. Your rights
Depending on applicable law (including India's Digital Personal Data Protection Act, 2023), you have the right to access, correct, update, export, or delete your personal data, and to withdraw consent. You can exercise most of these directly in the app under Settings, or by writing to us at support@unikbiz.com. We respond to verified requests within the timelines required by law.

## 8. Deleting your account
You can request deletion of your account and associated data at any time:
- In the app: Settings → Security & privacy → request account deletion, or
- By email: write to support@unikbiz.com from your registered email with the subject "Delete my account".
Once verified, deletion is completed within 30 days as described in the Data retention section above.

## 9. Children
Unikbiz is a business platform intended for users who are 18 years or older. We do not knowingly collect data from children. If you believe a minor has created an account, contact us and we will remove it.

## 10. Security
We use industry-standard safeguards: encryption in transit, hashed passwords, row-level access controls on our database, and restricted internal access. No system is completely secure, so please use a strong, unique password and enable the additional protections offered in Settings.

## 11. International transfers
Our infrastructure providers may process data in data centres outside your country. Wherever data is processed, it remains protected by this policy and by contracts with our providers.

## 12. Changes to this policy
We may update this policy from time to time. Material changes will be announced in the app or by email, and the "Last updated" date above will always reflect the current version. Continued use after changes take effect means you accept the updated policy.

## 13. Contact and grievances
For any privacy question, complaint, or grievance, contact our Grievance Officer at support@unikbiz.com. We acknowledge complaints within 48 hours and aim to resolve them within 15 days, in line with applicable Indian law.`,
  },

  terms: {
    slug: "terms",
    kind: "legal",
    title: "Terms & Conditions",
    summary: "The rules that govern your use of Unikbiz.",
    updated: UPDATED,
    body: `## 1. Agreement
These Terms & Conditions ("Terms") are an agreement between you and Unikbiz ("we", "us") governing your use of the Unikbiz website (unikbiz.com), mobile applications, and related services (together, the "Platform"). By creating an account or using the Platform you agree to these Terms and to our Privacy Policy and Cancellation & Refund Policy.

## 2. Eligibility
You must be at least 18 years old and capable of entering a binding contract. If you use Unikbiz on behalf of a business, you confirm you are authorised to bind that business to these Terms.

## 3. Your account
- You are responsible for all activity under your account and for keeping your credentials secure.
- Provide accurate information and keep it up to date, including business and GST details where applicable.
- Notify us immediately at support@unikbiz.com if you suspect unauthorised use of your account.

## 4. Subscriptions and payment
- Parts of the Platform are free; premium features require a paid plan billed monthly or yearly in Indian Rupees.
- Prices are shown before checkout and may change; changes apply from your next billing cycle after notice.
- Subscriptions renew automatically until cancelled. You can cancel anytime from Settings; access continues until the end of the paid period.
- Refunds are governed by our Cancellation & Refund Policy, which provides a 14-day refund window.
- Purchases made through the Apple App Store or Google Play are also subject to those stores' payment and refund terms.

## 5. Marketplace, RFQs, and transactions between users
Unikbiz enables discovery and communication between buyers and sellers. Unless expressly stated otherwise, the contract of sale for any product or service listed on the Platform is between the buyer and the seller. We are not a party to those transactions and do not guarantee the quality, safety, legality, or delivery of listed items. Sellers are responsible for the accuracy of their listings and for complying with applicable law, including tax (GST) and consumer-protection obligations.

## 6. Your content
- You retain ownership of the content you post (posts, listings, messages, media, reviews).
- You grant us a worldwide, non-exclusive, royalty-free licence to host, store, display, and distribute that content as needed to operate and promote the Platform.
- You are responsible for your content and confirm you have the rights to post it.
- We may remove content that violates these Terms or applicable law.

## 7. Acceptable use
You must not:
- Post content that is illegal, fraudulent, misleading, defamatory, harassing, hateful, or obscene.
- List counterfeit, prohibited, or illegal products or services.
- Spam, scrape, or harvest data, or use bots or automated access without our written permission.
- Impersonate any person or business, or misrepresent your affiliation.
- Interfere with the Platform's operation, attempt to bypass security, or reverse-engineer our software.
- Use the Platform to send unsolicited commercial communications.
We may suspend or terminate accounts that violate these rules.

## 8. AI features
The Platform includes AI-assisted features (for example content suggestions and translations). AI output can be inaccurate; review it before relying on it or publishing it. You are responsible for content you publish, including AI-assisted content.

## 9. Intellectual property
The Platform — including its software, design, logos, and trademarks — is owned by Unikbiz or its licensors. These Terms do not grant you any right to use our branding without written permission.

## 10. Third-party services
The Platform may link to or integrate third-party services (payment gateways, maps, external links posted by users). We are not responsible for third-party content or services; your use of them is at your own risk and subject to their terms.

## 11. Termination
You may stop using the Platform and delete your account at any time. We may suspend or terminate your access if you breach these Terms, create legal exposure, or where required by law. Sections that by nature survive termination (content licences for already-public content, disclaimers, limitations of liability, governing law) survive.

## 12. Disclaimers
The Platform is provided "as is" and "as available". To the maximum extent permitted by law, we disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose, and non-infringement. We do not warrant that the Platform will be uninterrupted, error-free, or secure.

## 13. Limitation of liability
To the maximum extent permitted by law, Unikbiz will not be liable for indirect, incidental, special, consequential, or punitive damages, or for lost profits, data, or goodwill. Our total aggregate liability for any claim relating to the Platform is limited to the greater of the amount you paid us in the 12 months before the claim or INR 5,000. Nothing in these Terms limits liability that cannot be limited under applicable law.

## 14. Indemnity
You agree to indemnify Unikbiz against claims, losses, and expenses (including reasonable legal fees) arising from your content, your use of the Platform, your transactions with other users, or your breach of these Terms.

## 15. Governing law and disputes
These Terms are governed by the laws of India. Subject to applicable law, the courts of India shall have exclusive jurisdiction over disputes arising out of these Terms or the Platform.

## 16. Changes to these Terms
We may update these Terms from time to time. Material changes will be announced in the app or by email before they take effect. Continued use after the effective date means you accept the revised Terms.

## 17. Contact
Questions about these Terms: support@unikbiz.com.`,
  },

  refund: {
    slug: "refund",
    kind: "legal",
    title: "Cancellation & Refund Policy",
    summary: "14-day refund window for paid plans, and how cancellation works.",
    updated: UPDATED,
    body: `## 1. Overview
This policy applies to paid Unikbiz subscription plans and paid digital content (such as courses) purchased directly from Unikbiz. Our refund window is **14 days** from the date of the charge.

## 2. Cancelling your subscription
- You can cancel your subscription at any time from Settings → Plan (web or app), or by writing to support@unikbiz.com from your registered email.
- Cancellation stops the next automatic renewal. Your paid features remain active until the end of the current billing period.
- Cancelling does not by itself trigger a refund — see the refund rules below.

## 3. Refunds — 14-day window
- You may request a full refund of a subscription charge within **14 days** of that charge.
- Requests made after 14 days from the charge date are not eligible for a refund. The subscription simply runs until the end of its paid period after you cancel.
- Paid digital content (for example a paid course) is refundable within 14 days of purchase, provided it has not been substantially consumed (for example, most lessons completed or a certificate issued).
- Refunds may be declined where we detect abuse of the refund policy (for example repeated purchase-and-refund cycles) or violations of our Terms & Conditions.

## 4. How to request a refund
- Email support@unikbiz.com from your registered email with the subject "Refund request", including your invoice or payment reference (visible under Settings → Plan → Payment history).
- We acknowledge refund requests within 48 hours and process approved refunds within 5–7 business days.
- Refunds are issued to the original payment method. Depending on your bank or card issuer, the amount may take additional time to reflect in your statement.

## 5. Purchases made through app stores
If you subscribed through the Apple App Store or Google Play, the payment is processed by Apple or Google and refunds must be requested through them, per their policies. We will assist where we can, but we cannot directly refund charges processed by the app stores.

## 6. Marketplace purchases
Products and services listed by other businesses on Unikbiz are sold by those sellers, not by Unikbiz. Cancellations, returns, and refunds for such purchases are governed by the seller's own policy and applicable consumer-protection law. Contact the seller first; if you believe a listing violates our rules, report it to support@unikbiz.com.

## 7. Price changes and plan changes
- Upgrades take effect immediately; you are charged the difference or a new full period, as shown at checkout.
- Downgrades apply from the next billing cycle.
- If we materially reduce what a paid plan includes during your paid period, you may request a pro-rated refund for the unused time.

## 8. Contact
For anything related to cancellations or refunds: support@unikbiz.com.`,
  },

  faq: {
    slug: "faq",
    kind: "help",
    title: "Frequently Asked Questions",
    summary: "Quick answers about accounts, plans, refunds, and features.",
    updated: UPDATED,
    body: `## What is Unikbiz?
Unikbiz is a business platform for India's MSMEs and growing companies — verified business profiles, a social feed, a marketplace with RFQs, communities and events, learning courses, and AI tools, on the web and in our mobile apps.

## Is Unikbiz free?
Yes. Core networking, discovery, and browsing are free. Premium modules (advanced business tools, higher limits, AI features) are available on paid plans.

## How do I upgrade or change my plan?
Go to Settings → Plan, or visit unikbiz.com/pricing. Upgrades apply immediately; downgrades apply from your next billing cycle.

## How do I cancel my subscription?
From Settings → Plan choose cancel, or email support@unikbiz.com. Cancellation stops the next renewal and your paid features stay active until the end of the period you already paid for.

## What is your refund policy?
We offer a **14-day refund window**: any subscription charge can be refunded in full if you request it within 14 days of the charge. See the Cancellation & Refund Policy page for details, including app-store purchases and paid courses.

## How long do refunds take?
Approved refunds are processed within 5–7 business days to your original payment method. Your bank may take a few extra days to show the credit.

## How do I delete my account?
Go to Settings → Security & privacy and request account deletion, or email support@unikbiz.com from your registered email with the subject "Delete my account". Deletion completes within 30 days; see the Privacy Policy for what is retained and why.

## Is my data safe? Do you sell my data?
We never sell personal data. Data is encrypted in transit, passwords are hashed, and database access is restricted by row-level security. Read the Privacy Policy for the full picture, including the consent toggles you control in Settings.

## What is a verified business profile?
Verification confirms details such as your GST registration so other members can trade with confidence. Add your business details under Business profiles and follow the verification steps.

## Who am I buying from on the Marketplace?
From the seller listed on the product. Unikbiz connects buyers and sellers; the sale contract is between you and the seller, and their return policy plus consumer law applies. Report problem listings to support@unikbiz.com.

## What is an RFQ?
A Request For Quotation — post what you need to buy, and relevant sellers respond with quotes (price, quantity, lead time) directly in your Messages.

## Do courses include certificates?
Yes — completing eligible courses in Learning issues a certificate you can share from your profile.

## Which languages does Unikbiz support?
The app supports multiple Indian languages. Set your app language and translation preferences in Settings → Locale.

## I found a bug or need help. Where do I go?
Email support@unikbiz.com, or use the Help Center at unikbiz.com/content/help/getting-started. We usually respond within 48 hours.`,
  },
};

/** Ordered list for hub pages and footers. */
export const LEGAL_DOC_LIST: LegalDoc[] = [
  LEGAL_DOCS.terms,
  LEGAL_DOCS.privacy,
  LEGAL_DOCS.refund,
  LEGAL_DOCS.faq,
];
