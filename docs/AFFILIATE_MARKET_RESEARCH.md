# Affiliate programs for courses, coaching, memberships and events — market research

Research date: **2026-09-09**. Compiled to inform the design of the Uniklife /
Unikbiz affiliate system (India-first MSME platform selling courses,
memberships/programmes and event tickets).

**Honesty note.** Everything below is either quoted from a primary source (the
platform's own page or help centre, an Act, a CBIC/CBDT circular) or explicitly
marked as a secondary/aggregator claim. Where a number is *not* publicly
documented, it says so. Nothing here is invented. Several affiliate directories
contradict each other; where that happened the primary page wins and the
conflict is noted.

---

## 1. What this means for Uniklife

Opinionated recommendations first. Justification is in the detailed sections.

### 1.1 Commission bands by product type

| Product type | Recommended default | Ceiling the creator may set | Why |
| --- | --- | --- | --- |
| **Self-paced course** (recorded, near-zero marginal cost) | **30%** of net order value | up to 50% | 20–40% is the documented norm for course/info products; digital goods routinely run 20–70% because marginal cost is ~0 ([Referral Rock](https://referralrock.com/blog/affiliate-program-for-your-online-course/), [Dollarpocket benchmarks](https://www.dollarpocket.com/affiliate-marketing-benchmarks-2026/)). 30% matches Teachable/Thinkific/Podia/LearnWorlds/Graphy. |
| **Cohort / coaching programme** (has real delivery cost per seat: mentor hours, batch size) | **15%** | up to 25% | Delivery cost is linear in seats, so a 30–50% band destroys unit economics. B2B SaaS guidance of "15–30% of first 12 months" is the closer analogue ([Referral Rocket](https://blogs.referralrocket.io/how-to-structure-affiliate-commissions-for-saas-recurring-tiered-performance-based-models/)). |
| **Membership / programme subscription** (recurring) | **20% recurring for 12 months**, then 0 | up to 30%, 12-month cap | See §1.2. Matches Teachable's "30% for the first year" shape and Circle's 10–20% band, without Skool/Systeme's unbounded lifetime liability. |
| **Event ticket** | **10%** (or a flat ₹ amount per ticket, creator's choice) | up to 20% | Events carry venue/F&B/logistics cost against a fixed price. Eventbrite organisers commonly set "a flat fee (e.g. $5/ticket) or a percentage (e.g. 20%)" ([UpPromote](https://uppromote.com/affiliate-directory/eventbrite/)). Flat-per-ticket is the safer default for low-margin events. |
| **Platform-level referral** (someone brings a *seller/creator* onto Uniklife) | **20% of platform fees for 12 months** | fixed, not creator-settable | This is the Kajabi/Thinkific-shaped SaaS referral, distinct from a product sale. Keep it separate from creator programmes. |

Design consequences:

- **Commission is set per product, with a platform-wide band the creator cannot
  exceed.** Graphy does exactly this (default rate + per-affiliate override,
  global or per-course scope). Uncapped creator-set rates are how a platform
  ends up with 100% front-end offers and a fraud surface.
- **Commission must be computed on *net* value** — after coupon discount, after
  the platform's own fee, excluding GST. Circle's help centre is explicit that
  commission is calculated on the subscription value actually collected. Say so
  in the terms before launch, not after the first dispute.
- **Cap the absolute rupee value per conversion** (suggest ₹10,000 default,
  raisable per programme). Indian course prices span ₹499 to ₹3,00,000; a
  percentage-only rule with no cap makes a single fraudulent high-ticket sale
  catastrophic.

### 1.2 Recurring vs one-time — pay 12 months, not lifetime

**Recommendation: 12-month recurring on memberships/subscriptions, one-time on
courses and tickets.**

The market is genuinely split. Lifetime recurring (Skool 40%, Systeme.io 60%,
Thinkific 30%, GoHighLevel 40%) is real and it is what top-of-market affiliates
now expect. But every one of those is a *SaaS* selling to businesses with high
LTV and ~90% gross margin. Teachable pays 30% for the first year only. Kajabi
cut its legacy flat 30% lifetime to a 100%-first-month bounty then 10–20%
recurring, which is the clearest signal in this dataset that unbounded lifetime
liability got repriced downward by an operator with real data.

For an Indian MSME membership at ₹1,000–5,000/yr, lifetime 20% is a permanent
20% haircut on a thin margin for a customer the affiliate touched once, three
years ago. 12 months is defensible, easy to explain, and lets you extend later —
you can always lengthen a window; shortening one enrages your best partners.

**Exception worth building:** allow *lifetime* on a per-programme basis for
creators who want it and are paying out of their own share. The engine should
support `duration_months: null` even if the platform default is 12.

### 1.3 Attribution

- **Last click, 60-day cookie, first-party.** Last click is the affiliate
  industry default and is what partners already understand
  ([Rootabl](https://www.rootabl.com/blog/first-click-vs-last-click-attribution)).
  60 days sits between Teachable/Podia (30) and Thinkific/Circle/LearnWorlds (90);
  it is long enough for a considered ₹10k+ purchase and short enough to limit
  cookie-stuffing value.
- **Cookie is the weak leg — make the account the strong one.** Once a referred
  visitor creates a Uniklife account, bind `referred_by` to the **user row** and
  keep it for a **90-day conversion window** independent of the browser. Mobile
  app installs, WhatsApp in-app browsers and iOS ITP make cookie-only tracking
  lose a large share of real referrals in India. Also honour an explicit
  `?ref=` / referral-code entry at signup — code-based attribution survives
  everything a cookie does not.
- **Cross-product purchases: credit them, within the window.** If an affiliate
  links to Course A and the user buys Membership B within the window, pay the
  affiliate at *B's* rate. This is how Skool, Systeme and most SaaS programs
  behave, it removes an entire class of "you cheated me" disputes, and it is
  strictly better for GMV. The alternative (only the linked SKU pays) is what
  makes affiliates stop bothering.
  - Carve-out: let a creator mark a programme **"direct-link only"** so it pays
    only on its own link. Needed for high-margin flagship products where the
    creator does not want to pay commission on organic upsells.
- **Self-referral: hard block, always.** Circle's terms are the model — *"You
  will not 'self-refer' … only transactions by Customers who are not you using
  your Link may result in Affiliate Fees."* Match on user id, email, phone,
  device fingerprint, and payment instrument.
- **Existing-customer clause.** No commission if the buyer already has an
  account older than the cookie window and has previously transacted. Without
  this, affiliates farm your own customer base with discount codes.

### 1.4 Approval model

**Join once, approve manually, then opt in per programme.**

- One affiliate identity per user, reviewed by a human. Auto-approval is called
  out repeatedly as *the* most common structural mistake
  ([Rewardful](https://www.rewardful.com/articles/why-many-affiliate-programs-fail)).
  Review within 2 business days (Teachable promises 2–3) — slower than that and
  people forget they applied.
- **Gate on identity, not on follower count.** Require: verified phone, verified
  email, **PAN** and a validated bank account/UPI VPA *before the first payout*
  (not before joining — a KYC wall at signup kills the funnel). PAN is not
  optional: without it TDS jumps from 2% to 20% (§5.2).
- **Per-programme opt-in with creator approval optional.** A creator running a
  ₹50,000 cohort must be able to require approval; a ₹499 course should not.
- **Do NOT require having bought the course.** Kajabi restricts its programme to
  existing customers ("Kajabi Heroes"), which works for a platform with a large
  installed base and works against a platform trying to grow one.
- **Tier ladder, on a rolling 12-month window.** Circle's shape is the cleanest
  in the dataset: 0–9 referrals → base, 10–49 → +5pts, 50+ → +10pts, measured
  over a rolling 12 months so it can go down as well as up. For Uniklife:
  20% → 25% → 30% on the platform-referral track; on creator products, let the
  tier act as a *bonus paid by the platform*, not a change to the creator's
  agreed rate, so the creator's economics stay predictable.

### 1.5 Payout policy

- **Threshold ₹1,000.** The dollar norm is $25–100 ($50 typical; Skool $100,
  GoHighLevel $50, Systeme $30, Circle $5). ₹1,000 is low enough that a first-time
  Indian affiliate actually gets paid — the single biggest cause of affiliate
  churn is never reaching a threshold — and high enough that a ₹3–5 UPI payout
  fee is noise.
- **Hold period: 30 days after the refund window closes.** Uniklife's refund
  policy is 14 days, so **approve at T+30, pay in the next monthly cycle.**
  Industry guidance is a 30-day hold minimum, 45–60 for new affiliates' first 90
  days; Kajabi pays on ~60-day-old transactions, Circle takes 30–60 days,
  Thinkific holds 30. A 30-day hold on a 14-day refund window is comfortably safe.
- **Cadence: monthly, one run, on a fixed date** (say the 10th, covering the
  previous month's approved commissions). Every documented program does exactly
  this: Systeme the 10th, GoHighLevel the 15th, Kajabi the 25th. A fixed date is
  worth more to affiliates than a fast one.
- **Rail: RazorpayX Payouts** — UPI for small amounts, IMPS for instant, NEFT for
  batch. Validate the destination with **reverse penny drop** (the affiliate
  sends ₹1 from their UPI app; Razorpay returns the verified name + account),
  which both verifies the account and gives you a name to match against PAN.
  Budget ₹2–5 per payout plus GST, with 250 free/month on RazorpayX.
- **Never pay affiliates out of the payment-gateway settlement balance.**
  Settle to the current account, then disburse via Payouts. Keeps the money flow
  auditable and out of PA/PG regulatory grey area.

### 1.6 India compliance — non-negotiable (details in §5)

1. **Deduct TDS at 2% under s.194H** once cumulative commission to one affiliate
   crosses **₹20,000 in a financial year** (FY 2025-26 threshold). **20% if no
   PAN.** Deduct on the commission *excluding* GST where GST is shown separately
   (CBDT Circular 23/2017). File 26Q quarterly, issue Form 16A. Sections 206AB /
   206CCA (higher rate for non-filers) were **omitted from 1 April 2025** — do not
   build that check.
2. **GST**: commission for referral services is an 18% supply by the affiliate.
   GST-registered affiliates must raise an invoice with 18% GST and you pay
   commission + GST (and claim ITC). Unregistered affiliates below the ₹20 lakh
   threshold charge no GST. There is **no reverse charge on ordinary commission**
   (RCM on commission agents is limited to specified cases such as agriculturists).
   Build the affiliate profile with a `gstin` field and branch the payout on it
   from day one — retrofitting this is painful.
3. **Do not build multi-level.** A second tier that pays on *recruiting other
   affiliates* (GoHighLevel's 5% tier-2, Skool's group-of-group attribution) is
   materially riskier in India than in the US: the Prize Chits and Money
   Circulation Schemes (Banning) Act, 1978 bans schemes where reward derives from
   enrolment of further participants, and enforcement agencies explicitly treat
   "referral marketing / chain marketing" front-ends as camouflaged money
   circulation schemes. Pay on **product sales only**, one level. If a two-level
   scheme is ever wanted, get a written legal opinion first.
4. **Never charge a joining fee to become an affiliate.** Fee-to-join plus
   commission-on-recruitment is the exact fact pattern the 1978 Act targets.

### 1.7 What to build first (and what to skip)

Build: one affiliate identity → per-programme opt-in → code + link attribution →
last-click 60d cookie + 90d account binding → 30-day hold → monthly RazorpayX
payout with TDS → affiliate dashboard with clicks / signups / sales / EPC /
pending vs approved vs paid → creative kit per programme.

Skip in v1: multi-level, per-click or per-lead payouts, coupon-code-only
affiliates (see §6 on coupon leaking), custom landing pages, real-time
sub-minute stats.

---

## 2. Platform comparison

Primary sources where linked to the vendor's own page; secondary sources marked.
Blank cells mean the figure is **not publicly documented** — not zero.

| Platform | Commission | Recurring policy | Cookie | Payout terms | Source quality |
| --- | --- | --- | --- | --- | --- |
| **Teachable** (partner) | 30% | **First year only** — "the entire first year that creator is on Teachable" | 30 days | via PartnerStack; threshold not published; applications reviewed in 2–3 business days | Primary ([teachable.com/partners](https://www.teachable.com/partners)) |
| **Thinkific** (partner) | 30%; **$150/mo flat** on Plus plans | Lifetime recurring while referral stays paid | 90 days | PartnerStack; commissions generated after a **30-day delay** for reconciliation | Vendor help centre + secondary (thinkific.com returned 403 to direct fetch) |
| **Kajabi** (partner) | **100% of first month** on referrals 1–4; then **10% / 15% / 20% recurring** at 5 / 25 / 50 active referrals | Recurring while both parties active; **12-month inactivity cliff** — no new referral in 12 months and you lose eligibility | not published | Reviewed 19th–23rd, issued ~25th, covering transactions ~60 days prior; PayPal | Primary FAQ ([help.kajabi.com](https://help.kajabi.com/articles/resources/kajabi-partner-program/kajabi-partner-program-faq)) + secondary for the tier thresholds |
| **Podia** | 30% | Recurring (duration not stated on the public help page) | 30 days | PayPal or wire; **no minimum payout** | Secondary only — Podia's help centre no longer states the rate publicly |
| **Circle** | **$100 bounty + 10 / 15 / 20% recurring** (5 / 7.5 / 10% on Plus), tiers at 0–9, 10–49, 50+ referrals **over a rolling 12 months** | Recurring "for as long as they stay on Circle" | 90 days, **explicit last-click** | PartnerStack; **$5 minimum**; fees take **30–60 days** to process, approved in the first 7 days of the following month; explicit clawback on refunds/chargebacks | Primary ([affiliate terms](https://circle.so/affiliate-terms-and-conditions)) |
| **Skool** | **40% of monthly recurring revenue, for life**; also auto-attributes groups spawned from your group | Lifetime | 60 days (secondary) | FirstPromoter; **$100 minimum** (secondary) | Rate + "for life" primary ([skool.com/affiliate-program](https://www.skool.com/affiliate-program)); cookie/threshold secondary |
| **LearnWorlds** | up to 30% | Recurring while subscribed | 90 days | Stripe / PayPal / bank transfer, monthly, typically within 45 days | Vendor pages + secondary |
| **Systeme.io** | **60%** | Lifetime recurring | **Lifetime cookie** ("tagged to you permanently") | **$30 minimum**, monthly on the 10th, PayPal or wire; **no application, no purchase required** | Primary ([systeme.io/affiliate-program](https://systeme.io/affiliate-program)) |
| **GoHighLevel** | 40% recurring + **5% second tier** on affiliates you recruit | Lifetime while subscribed | 90 days | **$50 minimum**, 15th of the month, PayPal or cheque | Secondary only |
| **ClickFunnels** | ~20–40% (tiered by history) | Recurring | 30 days | not verified here | Secondary only — treat as indicative |
| **Graphy** (partner program) | 30%+ recurring | Recurring | 60 days | not published | Secondary (Post Affiliate Pro / affiliate directories) |
| **Exly** (partner program, India) | **15% upfront + recurring monthly** while the creator stays | Recurring | not published | not published | Vendor-adjacent page ([exlyapp.com/home/refer-exly](https://exlyapp.com/home/refer-exly/)); a third-party page advertises "₹4,500–₹15,000 per referral" — **unverified** |
| **Coursera** | 10–45% per sale (varies by product) | One-time | 30 days (secondary) | via affiliate networks (Impact/vCommission) | Secondary |
| **Udemy** | 15% on course sales | One-time | **7 days** | via network | Secondary |
| **upGrad** | reported ₹2,000–₹10,000 per enrolment, or 10–45% | One-time | — | via network | Secondary, wide spread — treat as indicative only |
| **Simplilearn** | reported ₹1,000–₹5,000 per enrolment | One-time | — | via network | Secondary |
| **ClickBank / Digistore24** (marketplaces) | Vendor-set, commonly **50–75%**, some front-ends at 100% | Varies | Varies | Network handles payouts | Vendor blogs |

**Not found publicly:** Classplus, Rigi, Winuall and Kutumb do not publish
affiliate/partner program terms that could be verified. Rigi runs a consumer
"refer and earn" coin/prize scheme rather than a commission program. Classplus
and Winuall appear to sell white-label apps to educators without a public
affiliate program. **Do not cite numbers for these — none were found.**

### What the comparison actually shows

1. **30% is the anchor for course-platform SaaS**, and it has been for years:
   Teachable, Thinkific, Podia, LearnWorlds and Graphy all sit there.
2. **The frontier has moved to 40–60% lifetime** (Skool, Systeme) — but only for
   products with software margins and no per-unit delivery cost.
3. **The most sophisticated operators are moving *away* from flat lifetime.**
   Kajabi replaced flat 30% lifetime with a bounty + 10–20% ladder + inactivity
   cliff. Circle uses a bounty + rolling-window ladder. Both convert "pay
   forever for one click" into "keep earning by keeping producing".
4. **Cookie windows cluster at 30 / 60 / 90 days.** 90 is now the premium signal;
   lifetime is a marketing claim more than a norm.
5. **In-platform affiliate tools for creators are far weaker than the platforms'
   own partner programs.** Graphy's built-in affiliate module defaults to a
   **24-hour** attribution window (extensible to N days or "lifelong"), and
   Thinkific's own docs say its affiliate feature only tracks commissions and
   "does not handle the broader business details of any arrangements you make
   with affiliates" — i.e. no payouts, no compliance. **That gap is Uniklife's
   opportunity: an Indian platform that actually pays the affiliate, with TDS
   handled, is doing something none of these do.**

---

## 3. Commission structures in detail

### Rate norms by product class

- **Digital / info products:** 20–70% is the documented band, with 50–75%
  standard on affiliate *marketplaces* (ClickBank, Digistore24) where the
  merchant is buying customer acquisition and monetises on the back end.
  Front-end 100% offers exist there and are a specific business model, not a
  default.
- **Online courses sold direct:** "typically 20–40%, or recurring percentages
  for subscription plans" (Referral Rock).
- **SaaS / platform subscriptions:** 20–40% average, up to 50% recurring; 15–30%
  of the first 12 months is the sustainable band for B2B SaaS.
- **Physical goods:** 5–30% — the reason course affiliates find e-commerce rates
  insulting and why you cannot benchmark across categories.
- **Events/tickets:** no industry-standard rate exists. Eventbrite does not set
  one; organisers choose flat-per-ticket or a percentage. Treat 10% / flat ₹ as a
  starting default and let creators tune it.

### Benchmarks worth holding in your head

- Education/online-course affiliate programs average **~3.5% conversion rate**,
  against 0.5–1% for affiliate marketing overall (GrowSurf / Dollarpocket
  aggregations — secondary, directionally consistent across sources).
- Healthy EPC for digital products: roughly **$1–8 per 100 clicks**, higher for
  warm audiences. Against an all-industry average EPC of $0.45–1.50.
- **Content affiliates convert ~2.4× better than coupon affiliates.** This is the
  strongest single argument for recruiting creators/trainers rather than deal
  sites.
- **The top 10–20% of affiliates produce 60–80% of affiliate revenue.** Design
  the program for the top 20 partners you will actually have, not the 2,000 you
  hope to sign up.

### Tier design

Documented shapes:

- Circle: 0–9 / 10–49 / 50+ referred customers in a **rolling 12-month** window
  → 10 / 15 / 20%.
- Kajabi: 5 / 25 / 50 active referrals → 10 / 15 / 20%, on top of a 100%
  first-month bounty for referrals 1–4.
- Generic SaaS patterns: 20% for 5 referrals/quarter rising to 30% at 50;
  or revenue bands (15% to $5k/mo, 20% to $15k, 25% above).

The **bounty-then-recurring** hybrid (Kajabi, Circle) is worth stealing: a
visible one-time payment converts a new affiliate into a believer far faster
than a trickle of ₹200/month, and the recurring tail retains them.

---

## 4. Attribution in detail

- **Last click is the industry standard** and the model affiliates expect; it is
  simple to explain and most tracking platforms do not offer first-click as a
  first-class option. First-click suits long, education-heavy funnels
  (podcasters, bloggers warming cold audiences) but you will be building it
  yourself.
- **Windows observed:** Udemy 7d · Teachable 30d · Podia 30d · ClickFunnels 30d ·
  Skool 60d · Graphy 60d · Thinkific 90d · Circle 90d · LearnWorlds 90d ·
  GoHighLevel 90d · Systeme lifetime. Graphy's *creator-facing* module defaults
  to **24 hours**, which is almost certainly too short and is a good example of a
  default that quietly kills a feature.
- **Cross-product purchase:** none of the surveyed programs restrict the
  commission to the exact linked SKU — Circle pays on "a transaction on the
  Site" within 90 days of the click, Systeme pays on any later upgrade. Restricting
  to the linked SKU is unusual and hostile.
- **Self-referral** is universally prohibited in terms; enforcement is another
  matter (§6).
- **Multi-click conflicts:** Circle states plainly that the most recent referrer
  wins. Publish the same rule.

---

## 5. Payouts and Indian compliance

### 5.1 Payout norms (global)

| Element | Observed range | Note |
| --- | --- | --- |
| Minimum threshold | $5 (Circle) – $100 (Skool); $30 Systeme, $50 GoHighLevel; **$50 is the recommended default**, $25–100 the common range | Podia has none |
| Cadence | Monthly on a fixed date: Systeme 10th, GoHighLevel 15th, Kajabi 25th | Net-30 to net-60 effectively |
| Hold / approval delay | Thinkific 30 days; Circle 30–60 days; Kajabi pays ~60-day-old transactions; guidance: 30-day minimum, 45–60 for new affiliates' first 90 days | Anti-fraud as much as anti-refund |
| Clawback | Circle: debit the payment account, offset future commissions, or invoice the affiliate | Have all three rights in your terms; use the middle one |
| Chargeback reserve | Guidance suggests holding 10–15% of earned commissions, released quarterly | Probably over-engineered for v1 in India where card chargebacks are rarer |

### 5.2 India — income tax (this is the part that gets platforms in trouble)

**Section 194H — TDS on commission or brokerage.**

- Rate: **2%** where the payee furnishes a valid PAN (reduced from 5% w.e.f.
  1 Oct 2024). **20% where PAN is not furnished.**
- Threshold: aggregate commission to one payee exceeding **₹20,000 in a financial
  year** (raised from ₹15,000 w.e.f. 1 April 2025). Once crossed, TDS applies —
  design the ledger to deduct on the crossing payout, not just prospectively.
- **Deduct on the commission excluding GST**, where GST is shown separately on
  the invoice — CBDT **Circular No. 23/2017 dated 19 July 2017**.
- Compliance: deposit by the 7th of the following month, file **Form 26Q**
  quarterly, issue **Form 16A** to each affiliate. The affiliate sees the credit
  in their 26AS/AIS — which, incidentally, is a real trust feature: show the TDS
  line in the affiliate dashboard.
- **Sections 206AB / 206CCA (higher TDS for ITR non-filers) were omitted with
  effect from 1 April 2025.** No need to check filing status. Do not build it.

**Section 194R — 10% TDS on benefits/perquisites.** If you reward affiliates in
**kind** — vouchers, phones, trips, "win a Dubai trip" style schemes of the sort
Rigi runs — 194R bites at 10% once the value to one recipient exceeds ₹20,000 in
a year, and *you* must deduct before providing the benefit. **Recommendation:
pay cash commissions only.** Non-cash contests create a tax mechanic (deducting
tax on a prize you already gave away) that is genuinely awkward to operate.

**Section 194-O** (1%/0.1% TDS by e-commerce operators on facilitated sales) is a
different obligation, applying to what you pay the *seller*, not the affiliate.
Worth confirming with your CA whether Uniklife is an "e-commerce operator" for
creator payouts — it is a separate workstream from the affiliate system, but the
two ledgers will be reconciled together.

### 5.3 India — GST

- Referral/affiliate commission is a **supply of service, taxable at 18%**
  (commission agent services, SAC 997157 per practitioner sources).
- The affiliate must register for GST once aggregate turnover crosses **₹20 lakh**
  (₹10 lakh in special-category states). Below that, no GST is charged and you
  simply pay the net commission.
- **The "agents must register regardless of turnover" trap.** Section 24(vii)
  CGST requires compulsory registration for persons who make taxable supplies
  **on behalf of** other taxable persons. **CBIC Circular No. 57/31/2018-GST
  (4 Sep 2018)** clarifies this turns on whether the agent has the authority to
  supply/receive goods on behalf of the principal and issues invoices in their
  own name — a C&F agent does; an ordinary commission agent who merely refers
  business and never handles the supply generally does not, and the ₹20L/₹10L
  threshold applies to them.
  **Flagging honestly: this is contested and practitioner opinion is split.**
  Some commentaries assert flatly that commission agents need compulsory
  registration irrespective of turnover. Get a written opinion from your GST
  counsel before publishing affiliate terms, and design the system so the answer
  is a config flag, not a code change.
- **No reverse charge** on ordinary commission paid to an unregistered affiliate.
  (RCM for commission agents is confined to notified cases such as supplies on
  behalf of agriculturists.) You will not be able to claim ITC on commission paid
  to unregistered affiliates — that is a real cost, not a bug.
- Practical build: store `gstin`, `pan`, `legal_name`, `state_code` on the
  affiliate. Where a GSTIN is present, the payout = commission + 18% GST and you
  need a tax invoice from them (or a self-billed invoice under an agreed
  arrangement). Where it is absent, payout = commission only.

### 5.4 India — payout rails

**RazorpayX Payouts** is the default answer and does everything needed:

- One REST API disbursing over **UPI, IMPS, NEFT and RTGS** to any Indian bank
  account, plus **bulk payouts** by upload.
- **Contact → Fund Account → Payout** object model, which maps cleanly onto
  affiliate → bank/VPA → commission run.
- **Reverse penny drop** for verification: the affiliate pays ₹1 from their UPI
  app and Razorpay returns the verified **name, account number, IFSC, account
  type and VPA** pulled from their bank — covering "99% of Indian bank accounts".
  This is the single best onboarding step you can add: it verifies the account
  *and* gives you a bank-verified name to match against the PAN before you ever
  deduct TDS. There are also direct account/VPA validation APIs if you prefer
  forward penny-drop.
- **Pricing:** roughly ₹2–5 per payout depending on rail and volume (NEFT
  cheapest, IMPS dearest), **250 free payouts/month**, GST extra. No minimum
  balance on the current account. *(Pricing is from a secondary summary —
  confirm the current rate card with Razorpay before modelling.)*
- Rail choice: **UPI for payouts under ~₹1 lakh** (cheapest, instant, and what
  Indian affiliates actually expect), IMPS as fallback where only account+IFSC is
  known, NEFT for large batches where instant does not matter.

Alternatives worth a look if RazorpayX terms disappoint: Cashfree Payouts and
Zoho/Open equivalents offer the same primitives; the design should not hard-code
one provider.

### 5.5 India — the structural legal risk

The **Prize Chits and Money Circulation Schemes (Banning) Act, 1978** bans
promoting or conducting any money circulation scheme, with imprisonment up to
two years. State CID/economic-offences material is explicit that schemes
"promoted in the name of Direct marketing, Multi-Level Marketing, Network
marketing, **Referral Marketing**, Introduction Marketing, Chain Marketing" with
products at the front end and enrolment-based rewards at the back end are treated
as camouflaged money circulation schemes. The **Consumer Protection (Direct
Selling) Rules, 2021** add a separate compliance regime for anything that looks
like direct selling.

Practical rules that keep an affiliate program clearly on the right side:

1. **Commission is earned only when a real product is sold at a real price.**
   Never for enrolling another affiliate.
2. **One level only.** No override on downline sales.
3. **No entry fee, deposit or mandatory purchase to become an affiliate.**
4. **No income guarantees or earnings claims** in your own marketing, and
   prohibit them in the affiliate terms (as Circle, Skool and LearnWorlds all
   do).
5. Keep the affiliate agreement, the commission ledger and the TDS record
   auditable per-affiliate — that record is your defence.

*This is research, not legal advice. Have an Indian lawyer review the affiliate
terms before launch.*

---

## 6. Fraud and abuse controls

Mapped to what mature programs actually do.

| Abuse | Signal | Control |
| --- | --- | --- |
| **Self-referral** | Affiliate's own account, email, phone, device or payment instrument matches the buyer | Hard block at conversion time. Cross-reference last-4 of card, billing address and payment email against affiliate payout details — matching payment info is a strong indicator. Circle bans it in terms; you should also block it in code. |
| **Family/colluding referral** | Same device, same IP subnet, same UPI handle root, buyer created minutes after click | Flag for manual approval rather than auto-block; too many false positives to hard-block. |
| **Cookie stuffing** | Very high click volume with near-zero conversion; cookies set without a real click (hidden iframes) | Shorter cookie window is itself a control. Only set the cookie on a genuine, user-initiated click through your own redirector. Monitor clicks-to-conversion ratio per affiliate. |
| **Coupon leaking** | An affiliate's code appears on coupon aggregators; orders arrive with no click preceding the code | **Rotate per-affiliate codes**; never issue a public-looking generic code to an affiliate; require a preceding click within the window for a code to earn commission; ban "coupon"/"discount" keyword bidding. |
| **Brand bidding / ad hijacking** | Unfamiliar URLs bidding on "Uniklife coupon", "Uniklife discount" | Zero-tolerance clause (Circle's model: violation forfeits **all** unpaid commissions). Audit branded search periodically from multiple locations. |
| **Fake signups / lead farms** | Signups that never activate, disposable emails, no response, bulk creation | Pay on **paid conversion**, never on signup. This eliminates the category. |
| **Payment fraud → chargeback** | Elevated chargeback rate concentrated in one affiliate | The 30–60-day hold *is* the control; add per-affiliate refund-rate monitoring and suspend above a threshold. |
| **Cloaked links / redirect chains** | Opaque redirect sequences | Only allow links through your own domain redirector; ban third-party cloaking in terms. |
| **Refund gaming** | Buy → commission → refund | Approve only after the hold; clawback rights in terms (debit, offset, or invoice). |

Two operating principles from the sources: **manual approval above a value
threshold** (hold large commissions for human review), and **enforce visibly** —
acting fast on the first violator deters the rest.

---

## 7. What affiliates need in the dashboard

Consistently cited as the core set:

**Metrics:** clicks · signups · conversions · **conversion rate** · **EPC** ·
AOV · commission earned, split into **pending / approved / paid** · payout status
and next payout date.

- **EPC and conversion rate are the diagnostic pair.** High clicks + <1%
  conversion is a landing-page or offer problem, not a traffic problem — and the
  affiliate cannot see that without both numbers.
- Break every metric down **by link, by programme, and by source** (support
  `?utm_source` / a `sub_id` parameter passed through the redirect). Without
  sub-ID reporting a serious affiliate cannot tell which of their placements
  works, and they will leave for a program that tells them.
- **Near-real-time clicks, delayed commissions.** Clicks and signups should
  appear within a minute — that is the feedback loop that keeps people posting.
  Commission state legitimately lags (pending → approved after the hold), and
  the dashboard should say *why* and *when it flips*, with a date.

**Assets:** deep links to any programme/lesson/event page (not just the home
page), a per-programme creative kit — banners, vertical/story-size images,
WhatsApp-forwardable cards, a short video/reel cut — plus **swipe copy** in
English *and* the local language, since Uniklife already carries Telugu content.
QR codes for the referral link matter more in India than in the US markets these
sources describe.

**Motivation:** leaderboards, milestone badges and progress-to-next-tier are
repeatedly cited as effective. Pair with a monthly partner email covering new
programmes, price changes and what is converting — "affiliates were not kept in
the loop" is a named failure cause.

**India-specific dashboard needs (not in any source — Uniklife's own
requirement):** the TDS deducted per payout with the quarter it belongs to,
PAN/bank verification status, GSTIN status and its effect on the payout, and a
downloadable statement the affiliate can hand to their accountant.

---

## 8. Anti-patterns — why these programs fail

Evidence-based, from operator write-ups (Rewardful, Tapfiliate, GRIN, Referral
Rock, eLearning Industry, Matt McWilliams):

1. **Auto-approval.** Named as *the* most common structural mistake: anyone with
   a link is an affiliate, and you inherit their traffic quality and their
   compliance risk.
2. **Treating it as a launch-only channel.** Course creators switch the program
   on for a launch and let it go dormant until the next one; affiliates who
   earned once and then heard nothing do not come back.
3. **Recruiting general influencers instead of niche creators.** The conversion
   gap between niche-relevant creators and general influencers is cited at
   **3–5×**. For Uniklife this means district-level trainers, community leads and
   BOSS/UBM-stage members — not follower counts.
4. **Flat, unmoving commissions with no ladder or milestone.** Nothing to aim at,
   so effort decays.
5. **No onboarding, no media kit, no positioning help.** Affiliates who do not
   know how to describe the product produce content that does not convert.
6. **The link appears at the wrong moment** — no context, no landing page that
   continues the affiliate's argument. Give affiliates a deep link to the exact
   programme, not the homepage.
7. **Terms that do not match the software's actual settings.** A specifically
   named failure: your written terms say 30-day cookie and last-click, your
   tracker is configured differently, and the first dispute destroys trust.
   Write the terms *from* the implementation.
8. **Thresholds nobody reaches.** A $100/₹5,000 minimum on a ₹499 product means
   most affiliates never see money and stop.
9. **Silent commission changes.** Kajabi's repricing was legitimate but the
   affiliate-facing reaction across review sites is instructive: grandfather
   existing partners or announce far ahead, and never change retroactively.
10. **Building the program before the product converts.** If organic
    conversion on a programme page is poor, affiliate traffic converts worse and
    your partners conclude the offer is dead.
11. *(India-specific, no source needed)* **Paying late, or paying without a TDS
    statement.** Both convert a growth channel into a support and reputation
    problem.

---

## 9. Open questions to resolve before build

1. **GST classification of Uniklife affiliates** — Section 24(vii) compulsory
   registration or the ₹20L threshold? Needs a written opinion (§5.3).
2. **Is Uniklife an "e-commerce operator" under s.194-O** for creator payouts,
   and does that interact with affiliate commission accounting?
3. **Who bears the commission** — the creator's share, the platform's fee, or
   split? This decides whether commission reduces creator payout (needs consent
   in the creator agreement) or platform margin.
4. **Refund interaction**: Uniklife's 14-day refund policy sets the floor on the
   hold period; confirm it is not longer for any programme type.
5. **Razorpay current rate card** for Payouts and reverse penny drop, and whether
   the existing Razorpay relationship already includes RazorpayX.
6. **Mobile attribution**: deep links already exist (App Links / Universal
   Links). Confirm a `?ref=` parameter survives the web→app handoff via
   `+native-intent.ts`, or affiliate links shared on WhatsApp will lose
   attribution on every device with the app installed.

---

## Sources

Primary (vendor's own page or statute/circular):
[Teachable partners](https://www.teachable.com/partners) ·
[Skool affiliate program](https://www.skool.com/affiliate-program) ·
[Systeme.io affiliate program](https://systeme.io/affiliate-program) ·
[Circle affiliate terms](https://circle.so/affiliate-terms-and-conditions) ·
[Circle affiliate program](https://circle.so/affiliate-program) ·
[Kajabi partner program FAQ](https://help.kajabi.com/articles/resources/kajabi-partner-program/kajabi-partner-program-faq) ·
[Graphy affiliate settings](https://help.graphy.com/support/solutions/articles/1060000133433-how-to-use-affiliate-settings-within-the-graphy-platform-) ·
[Thinkific affiliate docs](https://support.thinkific.com/hc/en-us/articles/360030718573-Become-a-Thinkific-Affiliate) ·
[LearnWorlds affiliate terms](https://www.learnworlds.com/affiliate-program-terms-conditions/) ·
[Exly partner program](https://exlyapp.com/home/refer-exly/) ·
[Prize Chits and Money Circulation Schemes (Banning) Act, 1978 (India Code)](https://www.indiacode.nic.in/bitstream/123456789/1628/1/197843.pdf) ·
[Telangana CID on money circulation schemes](https://cid.tspolice.gov.in/cid/ecooffenses/frauds/ofen1) ·
[CBIC Circular 57/31/2018-GST (principal–agent)](https://cbic-gst.gov.in/pdf/Circular_57-31_Principal_Agent.pdf) ·
[Income Tax Dept — s.194R](https://www.incometaxindia.gov.in/w/tds-on-benefit-or-perquisite-arising-from-business-or-profession) ·
[RazorpayX Payouts](https://razorpay.com/x/payouts/) ·
[Razorpay reverse penny drop docs](https://razorpay.com/docs/x/fund-accounts/reverse-penny-drop/?preferred-country=IN) ·
[Razorpay account validation API](https://razorpay.com/docs/api/x/account-validation/)

Secondary (practitioner, aggregator or vendor blog — used for figures marked as
secondary):
[Tax2win s.194H](https://tax2win.in/guide/section-194h-tds-on-commission-brokerage) ·
[TaxBuddy s.194H threshold FY 2025-26](https://www.taxbuddy.com/blog/tds-threshold-limit-under-194h-in-fy-2025-26) ·
[ClearTax — no TDS on GST component](https://cleartax.in/s/no-tds-on-gst) ·
[TaxGuru — omission of 206AB/206CCA](https://taxguru.in/income-tax/budget-2025-removal-higher-tds-tcs-non-filers-april-2025.html) ·
[TaxGuru — commission agents under GST](https://taxguru.in/goods-and-service-tax/commission-agents-brokers-gst-perspective.html) ·
[Grant Thornton — GST on affiliate marketing](https://www.grantthornton.in/insights/blogs/unravelling-the-realm-of-gst-on-youtube-blogging-and-affiliate-marketing-industry/) ·
[Rewardful — why affiliate programs fail](https://www.rewardful.com/articles/why-many-affiliate-programs-fail) ·
[Rewardful — affiliate fraud tactics](https://www.rewardful.com/articles/affiliate-fraud-tactics) ·
[FirstPromoter — affiliate fraud](https://firstpromoter.com/blog/affiliate-fraud) ·
[Track360 — clawback operator guide](https://track360.io/blog/affiliate-commission-clawback-operator-guide) ·
[TinyAffiliate — payout threshold](https://www.tinyaffiliate.com/affiliate-payout-threshold-best-practice) ·
[Rootabl — first vs last click](https://www.rootabl.com/blog/first-click-vs-last-click-attribution) ·
[Referral Rock — course affiliate programs](https://referralrock.com/blog/affiliate-program-for-your-online-course/) ·
[Reditus — tiered commission structures](https://getreditus.com/help/tiered-commission-structures-saas-affiliate-program) ·
[Dollarpocket — 2026 affiliate benchmarks](https://www.dollarpocket.com/affiliate-marketing-benchmarks-2026/) ·
[GrowSurf — affiliate program benchmarks](https://growsurf.com/statistics/affiliate-program-benchmarks/) ·
[Post Affiliate Pro — affiliate dashboard features](https://www.postaffiliatepro.com/blog/affiliate-dashboard-features-partner-engagement-retention/) ·
[UpPromote — Eventbrite affiliate](https://uppromote.com/affiliate-directory/eventbrite/) ·
[Reditus — Kajabi program](https://getreditus.com/affiliate-programs/kajabi) ·
[Reditus — Skool program](https://getreditus.com/affiliate-programs/skool) ·
[Cuelinks — education affiliate programs in India](https://www.cuelinks.com/blog/top-education-affiliate-programs/)
