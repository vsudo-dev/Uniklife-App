# Landing Page — Plan

> **Source of truth for content:** [`USER_GUIDE.md`](USER_GUIDE.md).
> **Source of truth for structure:** [`frontend/src/lib/landing.ts`](../src/lib/landing.ts).
>
> This is a plan, not a copy deck. It decides *what the page says, in what order,
> and which parts are a publish versus a deploy* — then sequences the work.

---

## 1. Why this plan exists

We now have a complete, verified description of the product ([`USER_GUIDE.md`](USER_GUIDE.md))
and a landing page that predates it. Reading them side by side, **the landing page
is selling a business social network. The user guide describes a business
operating system.** Those are different products, and the page is selling the
smaller one.

Three specific gaps, all of them costing conversions:

| The product's strongest asset | What the landing page currently does with it |
|---|---|
| **The requirement → quote → deal engine**, with a five-stage roadmap carrying a real date at every stage | One feature block among seven, positioned as "marketplace" |
| **Trust as a 7-level ladder + a 0–100 score built from behaviour** | One card in the support trio |
| **A generous, genuinely usable Free plan** | Not mentioned above the fold; visitor must leave for `/pricing` |

And three assets the page does not mention **at all**, despite each being a
first-order reason someone in this market would sign up:

- **The Locker** — PIN-locked document store, enforced in the database.
- **Twelve languages** for content, three for the interface.
- **The published points table** — where *Followers is weighted 6%*, the single
  most persuasive sentence available to us.

## 2. The one thing that must not happen

The codebase is unusually disciplined about not inventing facts — empty states
render empty rather than showing placeholder cards, the deal roadmap draws a
stage as *pending* rather than guessing a date, and the seeded "complimentary
members" list was deliberately emptied because two invented names read as real
grants.

**The landing page inherits that rule.** Specifically:

- **No invented metrics.** No "10,000+ businesses", no "₹50 Cr transacted", no
  growth percentages, unless the number is real and we can point at where it
  comes from.
- **No fabricated testimonials, logos or case studies.** If we want social proof,
  we go and collect it. A quote attributed to a made-up owner in Nizamabad is the
  exact failure the rest of the codebase refuses.
- **Where we have no proof, we sell the mechanism instead.** "Post one
  requirement; it reaches every supplier whose catalogue matches" is checkable
  and true. "India's fastest-growing B2B network" is neither.

This constraint is not a handicap — it is the positioning. The audience has been
burned by exactly the platforms that make those claims.

---

## 3. How the landing page actually works (and why it matters to this plan)

The homepage is **not a hand-written component**. It is an ordered list of typed
blocks stored in the database and rendered by
[`landing-renderer.tsx`](../src/components/marketing/landing-renderer.tsx):

```
frontend/src/lib/landing.ts          ← block types + DEFAULT_LANDING (the page that ships)
        ↓
Admin → CMS landing builder ← reorder / hide / rewrite, then Publish
        ↓
frontend/src/app/page.tsx            ← force-dynamic, reads the published layout per request
```

**Twelve block types exist today:**

| Type | What it is | Repeatable? |
|---|---|---|
| `hero` | Full-bleed photo, headline, both CTAs, top nav | Singleton |
| `why` | Six reason cards | Singleton |
| `networkFlow` | Dark band, three steps | Singleton |
| `districts` | Scrolling district marquee (no copy) | Singleton |
| `stats` | Four short proof points | Singleton |
| `editorial` | Photo + paragraph + three metrics | Singleton |
| `ownerNeeds` | Four outcome cards + CTA | Singleton |
| `feature` | Bullets + live UI frame + spec sheet | **Repeatable** |
| `supportTrio` | Three linked cards | Singleton |
| `mobile` | App pitch + benefits + store badges | Singleton |
| `closing` | Final CTA | Singleton |
| `footerNav` | Company links | Singleton |

**Seven `feature` presets**, each with a real UI frame (not stock art):
`directory` · `marketplace` · `communities` · `unik-ai` · `learning` ·
`workspace` · `growth`.

### The single most important distinction in this plan

| Change | Cost | Who |
|---|---|---|
| **Rewriting copy, reordering, hiding a section** | A publish. Minutes. No deploy. | Anyone with CMS access |
| **A new block type or a new feature preset** | Type + default content + renderer + builder editor + normaliser case. A deploy. | Developer |

So every section below is tagged **`[CMS]`** or **`[CODE]`**. The plan is
sequenced so that **everything achievable by publishing ships first**, and the
code work is a second, separately-justified phase.

### Two constraints inherited from the renderer

1. **Blocks carry content, never styling.** A section chooses from six card
   accents (`blue · green · violet · amber · cyan · rose`) and a closed set of
   fourteen icon names. We are picking slots the design system already defines.
2. **`DEFAULT_LANDING` must always render a complete, correct page.** It is the
   fallback when the database is unreadable. Any new block we add must ship with
   real default copy, not a placeholder.

---

## 4. Colour & theme — the landing page is running a second palette

**This is a defect, not a preference.** The app runs a deliberate palette — "Color
System v3.2", where every module owns one colour and each colour has exactly one
job. The landing page runs a generic palette of raw hex values that were never
part of it, and the two disagree on five of six accents.

### 4.1 The evidence

The six landing accents are defined **twice, differently**, and both definitions
are live on the same page:

| Accent | `landing-atoms.tsx` → `TINT_MAP` | `globals.css` → `.lp-why-card-*` | Same? |
|---|---|---|---|
| `blue` | `--brand` `#1d4ed8` | `#1d4ed8` hardcoded | Value matches, **but frozen** |
| `green` | `--color-community` `#287c68` | `#059669` | ✗ different hue |
| `violet` | `--color-ai` `#6557c5` | `#7c3aed` | ✗ different hue |
| `amber` | `--color-events` | `#d97706` | ✗ |
| `cyan` | `--color-msg` `#237e9a` | `#0891b2` | ✗ different hue |
| `rose` | `--color-market` `#a96512` | `#e11d48` | ✗ **ochre vs crimson** |

The admin builder labels these **"Events amber"** and **"Market rose"**. So an
editor who picks *Market rose* on a `why` card gets crimson `#e11d48`, and the
same *Market rose* on a `feature` block gets the marketplace ochre `#a96512`.
**One accent name, two colours, one page.**

Three more findings from auditing the `lp-*` CSS block:

1. **`#f59e0b` appears 9 times.** That is the value the token table explicitly
   retired — gold and market were byte-identical, which meant "every rating star,
   trophy, achievement chip and invite card wore the Marketplace's section mark".
   The app fixed it. The landing page still ships the bug.
2. **`#1d4ed8` is hardcoded 49 times.** It is the correct brand blue *today*, but
   frozen: it does not read `--brand`, so a brand change never reaches the
   homepage.
3. **Three different greens** — `#059669`, `#10b981`, `#34d399` — none of which
   is `--color-community` or `--color-success`.

### 4.2 What the platform palette actually is

| Token | Value | The one job it does |
|---|---|---|
| `--brand` | `#1d4ed8` | **The action colour.** Every primary button, everywhere. |
| `--color-success` | `#2d7d58` | Verification and live status. GST verified, the Live dot. Never decoration. |
| `--color-market` | `#a96512` | The Marketplace section mark, and only that. |
| `--color-ai` | `#6557c5` | The assistant, as a glyph. **Never a filled button** — a purple CTA beside a brand CTA is two primaries. |
| `--color-community` | `#287c68` | Communities / clubs |
| `--color-events` | theme-aware | Events |
| `--color-learn` | `#b64a2b` | Learning |
| `--color-msg` | `#237e9a` | Messages |
| `--color-analytics` | `#326b8e` | Analytics |
| `--color-gold` | `#a87918` | Standing, achievements, leaderboard |
| `--color-danger` | `#c83b3b` | Destructive / error |
| `--color-brand-on-dark` | `#60a5fa` | Brand text on dark photography only — **never on a light surface**, where it fails the other way |

**Why the landing page must inherit this:** the palette is a wayfinding system. A
visitor who reads the marketplace section in ochre on the homepage and then meets
ochre on the Marketplace tab has learned something without being told. A visitor
who reads it in crimson learns nothing, and the app then looks like a different
product from the page that sold it.

### 4.3 What is *not* wrong, and must stay

**The landing page is light-only, and that is deliberate.** It was converted from
a dark cinema to a light, product-first page on `#fafbff` washes, with the closing
CTA card kept dark as the page's single dark accent and finisher. That decision
stands — this plan does not add a dark landing page.

**The accents were also deepened on purpose** during that conversion, because pale
tints do not survive on white. That reasoning is sound and the fix must respect
it: the answer is **not** to paste the app's values in, since those are tuned for
the near-white app shell. The answer is to *derive* light-surface variants from
the tokens so the hue is inherited and the contrast is tuned.

### 4.4 The fix `[CODE]`

Three changes to `globals.css`, no CMS schema change, nothing an editor published
is invalidated.

**Fix A — repoint the six accents at the tokens.** Derive rather than copy:

```css
/* Landing accents inherit the platform hue and darken for the white shell.
   The hue comes from the token; only the lightness is landing-specific. */
.lp-why-card-blue   { --why-accent: var(--brand); }
.lp-why-card-green  { --why-accent: color-mix(in srgb, var(--color-community) 88%, #000); }
.lp-why-card-violet { --why-accent: color-mix(in srgb, var(--color-ai)        92%, #000); }
.lp-why-card-amber  { --why-accent: var(--color-events); }
.lp-why-card-cyan   { --why-accent: color-mix(in srgb, var(--color-msg)       92%, #000); }
.lp-why-card-rose   { --why-accent: var(--color-market); }
```

Exact mix percentages are set at implementation time against the measured
contrast on `#fafbff` — the values above are the starting point, not the answer.

**Fix B — unfreeze the brand.** Replace the 49 hardcoded `#1d4ed8`, plus `#1e40af`
(hover) and `#60a5fa`, with `var(--brand)` and `color-mix` derivations.

**Fix C — retire `#f59e0b`.** All 9 occurrences resolve to either
`var(--color-market)` or `var(--color-gold)` depending on whether the element
means *marketplace* or *standing*. That distinction is the entire reason the two
tokens were split.

**The rule going forward:**

> The `lp-*` CSS may not contain a raw hex for any colour the token table owns.
> Neutrals (`#fff`, the slate ramp, the `#fafbff` wash) are exempt — they are the
> light shell, not module colour.

### 4.5 Colour assignment for the new blocks

Each new block from §7 wears the colour of the surface it is selling, so the page
teaches the palette while it sells the product:

| Block | Colour | Why |
|---|---|---|
| `dealFlow` | `--color-market` for the stages; `--brand` for the CTA only | It is the Marketplace mechanism |
| `trustLadder` | `--color-success` climbing the levels | Success **is** the verification colour, by definition |
| `reputation` | `--color-gold` | Gold owns standing — that is why it was split from market |
| `languages` | Neutral ink, no accent | Twelve scripts are the graphic; an accent competes with them |
| `pricingTeaser` | Neutral cards, `--brand` on the recommended plan's CTA only | One primary per screen |
| `onboardPreview` | `--brand` | It is the signup path |
| `faq` | Neutral | Text, not a module |

**One primary per screen.** No section gets a filled non-brand CTA. The AI violet
in particular is a glyph colour, never a button — the token comment says so
explicitly and the landing page should not be the exception.

### 4.6 Acceptance checks

- [ ] `grep -oE "#[0-9a-fA-F]{3,8}"` over the `lp-*` block returns **only**
      neutrals and the `#fafbff`/`#f7f9ff` washes
- [ ] `#f59e0b` returns zero hits anywhere in the landing CSS
- [ ] Publishing a different `--brand` visibly changes the homepage hero button
- [ ] The six builder accent labels render the colour their label names —
      *Market rose* is the marketplace colour in **every** block that uses it
- [ ] Every accent on `#fafbff` measured at ≥ 4.5:1 for text, ≥ 3:1 for icons
- [ ] The closing CTA card is still the only dark section

---

## 5. Who the page is for

Three visitors, in descending order of volume. The page must answer all three
without three separate pages.

### A. The owner who has never heard of us
*A 48-year-old fabricator in Nizamabad, arrived from a WhatsApp forward.*

- **Asks:** What is this? Is it for someone like me? Is it free? Will I look
  stupid using it?
- **Needs:** Plain language, a face like his, Telugu available, an obvious free
  tier, no jargon. "Requirement" not "RFQ".
- **Wins when:** he sees the district marquee with his own district in it.

### B. The buyer with a live need
*Sourcing manager, arrived from a search for "corrugated box supplier Hyderabad".*

- **Asks:** Can I actually get quotes here, today?
- **Needs:** The requirement mechanism explained in one screen, and proof that
  suppliers are real (GST, trust levels, reviews).
- **Wins when:** he understands he posts once and quotes come to him.

### C. The evaluator
*Founder or professional comparing us to IndiaMART, LinkedIn and a WhatsApp group.*

- **Asks:** What do I get that I don't already have? What does it cost?
- **Needs:** The breadth (workspace, CRM, analytics, learning, AI), the plan
  matrix, and a reason to believe the trust model.
- **Wins when:** he reads that followers are 6% of reputation.

**Design implication:** A is served by the top third, B by the middle, C by the
bottom. The page must be readable in three depths — skim the headlines, read the
sections, read the spec sheets.

---

## 6. The narrative spine

The current page runs: *why we built it → how the network works → what's in it
(×7) → get the app → sign up.* That is a **product tour**. It works for C and
loses B entirely, because a buyer with a live need has to scroll past six
sections before reaching the one that solves their problem.

The new spine puts the mechanism early and the tour after:

```
1  HOOK          What this is, in one line, with the free tier stated
2  RECOGNITION   The problem, in their words                      (why)
3  MECHANISM     Post a requirement → quotes come to you          ← moved up, new
4  PROOF         Trust ladder, GST, reviews, real dates           ← new
5  BREADTH       The seven sections                               (feature ×7)
6  BELONGING     Your district, your language                     ← languages new
7  RISK REVERSAL Free plan, 14-day refund, delete anytime, pricing ← new
8  ACT           Sign up
```

**The change in one sentence:** move *how a deal actually happens* from position
9 to position 3, and add the proof and risk-reversal that the guide gives us and
the page never had.

---

## 7. Section-by-section plan

Ordered as the page will render. `[CMS]` = publish. `[CODE]` = deploy.

---

### 1 · Hero `[CMS]` — rewrite

**Job:** Answer "what is this and is it for me" in under four seconds, and state
the free tier before the first scroll.

**Currently:** *"Meet the people. Build the trust. Grow business together."* —
warm, but it describes a social network. A visitor cannot tell whether this is
LinkedIn, a directory, or a marketplace.

**Change:**

| Field | Direction |
|---|---|
| `kicker` | Keep the category claim: *India's business operating system* |
| `title` | Lead with the mechanism, not the sentiment. Draft: **"Post what you need.\nGet real quotes.\n*Grow the business.*"** |
| `body` | Name the four things in one sentence: verified profiles, live requirements and quotes, district clubs, and an AI that knows your catalogue. |
| `primary` | **"Start free"** → `/signup`. Stronger than "Join the business network" — it answers the price objection in the button. |
| `secondary` | **"See who's on it"** → `/directory`. Lets a sceptic verify before committing. |
| `signals` (3) | Replace with the three checkable facts: **"Free plan, no card"** · **"GST-verified profiles"** · **"Telugu, Hindi & English"** |
| `rail` (3) | Re-point at the mechanism: *Post a requirement* / *Compare real quotes* / *Track the deal to done* |
| `navLinks` | Add **Pricing** prominence; keep About and Contact for sitelinks |

> **Guide source:** [Part 0.1](USER_GUIDE.md#01-what-unikbiz-is), [§5 Requirements](USER_GUIDE.md#5-requirements-rfq--the-quote-engine), [§22 plan matrix](USER_GUIDE.md#22-pricing-plans--billing)

---

### 2 · Why Uniklife `[CMS]` — keep, light edit

**Job:** Recognition. This is the best-written section on the page and it should
stay almost exactly as it is.

The six cards land because each one names a real, specific pain — *"One of them
slows down and the whole month is gone"*, *"A cheque that bounced"*, *"Social
media grew up without us"*. That is the voice the whole page should be written in.

**Change:** card 04 (trust) should now point forward to the verification ladder
section rather than ending on itself. One sentence.

---

### 3 · How a deal happens `[CODE]` — **new block: `dealFlow`**

**Job:** The mechanism, in one screen. This is the highest-value addition in the
plan and the one that serves visitor B.

**Why a new block and not `networkFlow`:** `networkFlow` renders exactly three
steps. The deal has five, and the five stages *are* the point — a three-step
compression loses the roadmap, which is the differentiator.

**Content shape:**

```
dealFlow {
  kicker, title, body
  lanes: [ { role: "buyer" | "supplier", steps: [{ label, body }] } ]
  stages: [ { label, note } ]     // Posted · Quoted · Decided · Started · Completed
  footnote                        // the "no invented dates" promise
  cta
}
```

**Copy direction:**

> **Buyer:** Post one requirement — item, quantity, city, budget, closing date.
> It reaches every supplier whose catalogue matches. Compare real quotes. Accept
> one. Track it to delivery.
>
> **Supplier:** Matching requirements appear in your rail with the closest fit
> named. Quote. Revise if they push back. Get paid, get reviewed.

And underneath, the roadmap drawn as the product actually draws it:

```
Posted ──── Quoted ──── Decided ──── Started ──── Completed
```

with the footnote that earns the trust: **"Every stage carries the real date it
happened. A stage that hasn't happened is drawn empty — we never fill in a
plausible date."**

**Why that footnote matters:** it is a small, specific, verifiable claim about
engineering honesty, and this audience buys those. It says more about whether we
can be trusted with their money than any adjective would.

> **Guide source:** [§5.1–5.4](USER_GUIDE.md#5-requirements-rfq--the-quote-engine)

---

### 4 · Trust ladder `[CODE]` — **new block: `trustLadder`**

**Job:** Answer "how do I know these people are real" with a structure, not an
adjective.

**Content shape:** the seven levels as a climbing rail, the five score bands as a
legend, and three supporting proofs.

| Level | Label |
|---|---|
| 0 | Unverified |
| 1 | Email verified |
| 2 | Phone verified |
| 3 | Identity verified |
| 4 | **Business verified** |
| 5 | **Premium verified** |
| 6 | Enterprise verified |

Plus the bands — *Excellent 85+ · Very Good 70+ · Good 55+ · Average 40+ · Needs
improvement* — and the line that does the real work:

> **"A paid plan does not raise your trust score."**

That sentence already exists in the `supportTrio` copy, buried in a bullet. It
deserves to be a headline. It is the difference between us and every directory
that sells its badges.

**Supporting proofs:** GST verification (+30 points, the largest single award),
reviews from real counterparties after real deals, business hours with a live
open/closed state, and six explicit report categories including *fake reviews*
and *fake business*.

> **Guide source:** [Part 4.1](USER_GUIDE.md#41-trust--verification), [Part 4.10](USER_GUIDE.md#410-safety-reporting--moderation)

---

### 5 · District marquee `[CMS]` — keep, add a caption

**Job:** Belonging. A visitor seeing their own district scroll past is the single
cheapest emotional hit on the page.

**Change:** the block currently has no copy at all, by design. Add one line above
it (via the adjacent block's closing, or a one-field extension) making the *fact*
explicit: **"One official club for every district — so everyone in your area is
in the same room, not scattered across nine WhatsApp groups."**

Right now the marquee is a graphic whose meaning a visitor has to infer.

> **Guide source:** [§11 Clubs](USER_GUIDE.md#11-communities--clubs)

---

### 6 · Stats strip `[CMS]` — keep, audit every number

**Job:** Four checkable proof points.

**Action required:** each of the four values must be verified as true *today*
before publish, and any that can't be verified gets replaced with a
structural fact rather than a count. Structural facts that are always true and
always impressive:

- **7** verification levels
- **12** languages for content
- **5** deal stages, each with a real date
- **250** catalogue items on Max

> **Rule from §2:** a stat we cannot source does not ship.

---

### 7 · Editorial band `[CMS]` — keep

Photo, paragraph, three metrics. Same audit applies to the metrics.

---

### 8 · Owner outcomes `[CMS]` — keep, re-point

**Job:** Four cards on what owners actually come for.

**Change:** align the four to the four highest-value jobs the guide identifies —
*get found*, *get quotes*, *stop losing leads*, *know what's working* — each
ending in the specific product surface that delivers it (Directory, Requirements,
Workspace Inbox, Analytics).

---

### 9–15 · The seven feature sections `[CMS]` — reorder + enrich

Keep all seven. They are the breadth argument and they use real UI frames.

**Reorder** so the sequence tells a story rather than listing modules:

| # | Preset | Why here |
|---|---|---|
| 1 | `marketplace` | The mechanism, now expanded with the quote lifecycle |
| 2 | `directory` | Being found is the other half of the same trade |
| 3 | `workspace` | Where the leads land — Inbox, CRM, Catalogue, **Locker** |
| 4 | `communities` | Where relationships form |
| 5 | `unik-ai` | The multiplier on everything above |
| 6 | `learning` | Capability |
| 7 | `growth` | Proof it worked |

**Enrichment per block** — each `feature` block has a `detail` spec sheet
(`{h, p}` pairs) that is under-used today. The guide supplies exactly the
concrete specifics these need:

| Preset | Spec-sheet additions from the guide |
|---|---|
| `marketplace` | Products / Suppliers / Requirements tabs · voice search · Ask AI intent parsing · compare bar for MOQ + lead time |
| `directory` | List / Map / For You · six filters · logo pins · open in Google/Apple/Waze · your listing pinned first |
| `workspace` | Dashboard · Catalogue · Inbox · CRM · **the Locker, PIN-enforced in the database** |
| `communities` | Official district clubs · Chat vs Discussions (and why both) · approval-required clubs |
| `unik-ai` | Six modules · four agents · reference cards that link to the real object · **numbers are computed, never generated** |
| `learning` | Cross-device watch progress · floating mini-player · offline auto-download · certificates |
| `growth` | Five tabs · CSV export · **engagement per view, not total views** |

**The Locker deserves its own callout** inside the `workspace` block. It is a
distinctive, easily-understood, emotionally resonant feature — every owner has
six PDFs living in a WhatsApp "self" chat — and it currently appears nowhere on
the page.

> **Guide source:** [§3](USER_GUIDE.md#3-marketplace), [§6](USER_GUIDE.md#6-business-directory), [§9](USER_GUIDE.md#9-business-workspace-your-back-office), [§10](USER_GUIDE.md#10-the-locker), [§11](USER_GUIDE.md#11-communities--clubs), [§13](USER_GUIDE.md#13-learning-the-lms), [§17](USER_GUIDE.md#17-unik-ai), [§18](USER_GUIDE.md#18-analytics)

---

### 16 · Reputation `[CODE]` — **new block: `reputation`**

**Job:** Differentiate from LinkedIn in one screen.

**The whole argument is one table.** Ten pillars with their weights, sorted, with
*Followers — 6%* visible:

| Pillar | Weight |
|---|---|
| Business Growth | 16% |
| Business Influence | 14% |
| Marketplace | 14% |
| Community | 12% |
| Trust | 12% |
| Reviews | 8% |
| Learning | 8% |
| **Followers** | **6%** |
| Events | 6% |
| AI Contribution | 4% |

Headline direction: **"Reputation you earn by trading, not by posting."**

Support it with the three highest-value point awards, which are all real work:
**host or mentor a session +40 · GST verified +30 · complete a verified order
+25**. And the payoff line: rank feeds search visibility, search visibility feeds
enquiries.

> **Guide source:** [§20](USER_GUIDE.md#20-leaderboard--reputation), [Part 4.3](USER_GUIDE.md#43-points--reputation)

---

### 17 · Language & belonging `[CODE]` — **new block: `languages`**

**Job:** Remove the single largest silent objection for visitor A.

**Content:** the twelve content languages as a strip in their own scripts —
English · తెలుగు · हिन्दी · தமிழ் · ಕನ್ನಡ · മലയാളം · मराठी · ગુજરાતી · ਪੰਜਾਬੀ ·
বাংলা · ଓଡ଼ିଆ · اردو — with the interface languages (English, Telugu, Hindi)
marked.

Headline direction: **"Do business in your language."**
Body: *"Read any post in your own language with one tap. The app itself speaks
English, Telugu and Hindi."*

**Why this earns a block:** most B2B platforms in India are English-only, which
quietly excludes the majority of the market they claim to serve. Saying this out
loud, in the scripts themselves, is both a feature and a statement of who we are
for. It is also visually striking — twelve scripts is a graphic, not just a list.

> **Guide source:** [Part 4.4](USER_GUIDE.md#44-languages--translation)

---

### 18 · Support trio `[CMS]` — keep, swap one card

Events and Messaging stay. **Verification & trust moves out** — it is now its own
section (§4 above) and would be a duplicate.

**Replace it with Security & control**, which the page currently never addresses:
every active session listed with a real device name and revocable in one tap,
five privacy switches, and account deletion available **without signing in**.

For a hesitant first-time user this is the "can I get out again" answer, and it
belongs before the pricing ask, not after.

> **Guide source:** [§23.3](USER_GUIDE.md#233-security--privacy), [Part 4.11](USER_GUIDE.md#411-privacy--deleting-your-data)

---

### 19 · Mobile showcase `[CMS]` — keep, strengthen

**Change the four benefits** from generic app claims to the things the guide says
are actually distinctive:

1. **Deep links** — a product link from WhatsApp opens the product screen, not a browser
2. **Voice notes and camera posting** — post from the floor, not from a desk
3. **Works on patchy connections** — Wi-Fi-only mode, low-power mode, offline lessons
4. **Push where it matters** — new matching requirement, quote accepted, security alert

> **Guide source:** [Part 4.6–4.9](USER_GUIDE.md#46-notifications--push)

---

### 20 · Plans `[CODE]` — **new block: `pricingTeaser`**

**Job:** Answer the price question on the page instead of exporting the visitor
to `/pricing` — a navigation away from the page is a conversion lost.

**Content:** three plan cards with the headline numbers, and the honest framing
that Free is genuinely usable.

| | **Free** | **Pro ₹499/mo** | **Max ₹799/mo** |
|---|---|---|---|
| | Get online | Active founders & SMEs | Serious businesses |
| Business profile | 1 | 1 | 3 |
| Posts / mo | 10 | 100 | Unlimited |
| Catalogue | 3 | 50 | 250 |
| Direct messaging | — | ✓ | ✓ |
| Quotations / mo | — | 100 | Unlimited |
| AI requests / mo | — | 100 | 500 |
| Search visibility | Standard | Boosted | Highest |

Plus the two lines that reverse the risk:
**"14-day refund."** · **"Delete your account any time — including without signing in."**

**Implementation note:** the card values must read from the same catalogue the
pricing screen uses (`frontend/src/lib/plans.ts`), not be re-typed into landing content.
Two hand-maintained copies of a price is how a homepage ends up contradicting the
checkout.

> **Guide source:** [§22](USER_GUIDE.md#22-pricing-plans--billing), [§24](USER_GUIDE.md#24-public--legal-pages)

---

### 21 · What happens when you sign up `[CODE]` — **new block: `onboardPreview`**

**Job:** Remove signup anxiety. A visitor who doesn't know what's behind the
button assumes the worst — a sales call, a mandatory GST number, a credit card.

**Content:** three honest steps.

1. **Create an account** — name, email, password. A code arrives to verify it.
2. **Tell us your trade and district** — nine short questions, **all skippable**,
   and you can finish them later.
3. **You're in** — your district club, requirements you can quote on, and
   businesses near you are already there.

Close with: **"No credit card. No sales call."**

> **Guide source:** [Part 1.2](USER_GUIDE.md#12-sign-up-signup), [Part 1.6](USER_GUIDE.md#16-the-onboarding-wizard)

---

### 22 · FAQ `[CODE]` — **new block: `faq`**

**Job:** Two jobs at once — objection handling, and `FAQPage` structured data for
rich results in search.

**Seed questions** (all answerable straight from the guide):

- Is it really free?
- Do I need a GST number to join?
- Is this only for Telangana and Andhra Pradesh?
- How is this different from IndiaMART / LinkedIn / a WhatsApp group?
- Can I use it in Telugu or Hindi?
- What happens to my data if I leave?
- Do you take a cut of my deals?
- Is there an iPhone app?

**SEO value:** the domain already has `/faq` indexed, and it was one of only two
pages Google had. An `FAQPage`-marked block on the root URL is the cheapest
rich-result win available to us.

> **Guide source:** [§24](USER_GUIDE.md#24-public--legal-pages), [Part 0.2](USER_GUIDE.md#02-who-its-for), [Part 4.4](USER_GUIDE.md#44-languages--translation), [Part 4.11](USER_GUIDE.md#411-privacy--deleting-your-data)

---

### 23 · Closing CTA `[CMS]` — keep, align

Align the primary button with the hero (**"Start free"**) so the page opens and
closes on the same promise. Keep "See pricing" as secondary only if the
`pricingTeaser` block does **not** ship; once pricing is on the page, the
secondary becomes **"Browse the directory"** — a lower-commitment action for
someone not yet ready.

---

### 24 · Footer `[CMS]` — keep

About and Contact lead deliberately (Google draws sitelinks from what the
homepage links to). Add **Delete account** to the legal group — it is a Play
Store compliance surface and a trust signal.

---

## 8. Summary of work

### `[CMS]` — publishable with no deploy

| Section | Action |
|---|---|
| Hero | Rewrite headline, body, CTAs, signals, rail |
| Why | One-sentence edit to card 04 |
| Districts | Add the explanatory caption |
| Stats | **Audit every number**, replace unverifiable ones |
| Editorial | Audit metrics |
| Owner outcomes | Re-point the four cards |
| Feature ×7 | Reorder, enrich all seven spec sheets, add Locker callout |
| Support trio | Swap Verification → Security & control |
| Mobile | Rewrite the four benefits |
| Closing | Align to hero CTA |
| Footer | Add Delete account |

### `[CODE]` — the palette fix, then six new block types

| Work | Purpose | Priority |
|---|---|---|
| **Palette repoint** (§4.4) | Retire the second palette: six accents onto tokens, unfreeze `--brand`, kill `#f59e0b` | **0 — do first** |

Do the palette first, before any new block. Every block built after it inherits
the tokens for free; every block built before it has to be repainted afterwards.

| Block | Purpose | Priority |
|---|---|---|
| `dealFlow` | The mechanism + five-stage roadmap | **1 — highest** |
| `pricingTeaser` | Plans on the page, reading from `plans.ts` | **2** |
| `trustLadder` | Seven levels, five bands, "a paid plan does not raise it" | **3** |
| `faq` | Objections + `FAQPage` schema | **4** |
| `reputation` | Ten pillars, Followers at 6% | 5 |
| `languages` | Twelve scripts | 6 |
| `onboardPreview` | Three honest signup steps | 7 |

Each new block needs all five of: a content type, an entry in `BLOCK_META`, a
`defaultContent` case with **real shipping copy**, a `normalizeContent` case, a
renderer, and a builder editor. A block missing the normaliser case is a blank
homepage the first time someone saves it.

---

## 9. Build sequence

### Phase 0 — Verify (before anything ships)
- [ ] Audit every number in `stats` and `editorial` against live data
- [ ] Confirm the district count (`59` appears in three places — hero signals,
      stats, mobile floats) is still correct, and make one of them the source
- [ ] Confirm store-badge state (Android live; iOS copy says "coming days" —
      is that still true?)
- [ ] Run `npm run landing:check`

### Phase 1 — Publish-only rewrite `[CMS]`
Everything in the CMS table above. **No deploy.** This alone reframes the page
from social network to operating system and should be measurable on its own.

- [ ] Draft full copy for each edited block
- [ ] Stage in the builder, preview at all three breakpoints, both themes
- [ ] Publish; verify the live root URL reflects it (the page is `force-dynamic`,
      so a reload is enough — no deploy, no cache wait)

### Phase 1.5 — The palette repoint `[CODE]`
Purely visual, touches no content and no schema. Ships independently of every
block below, and everything below inherits it.

- [ ] Fix A — the six `.lp-why-card-*` accents onto tokens, mix percentages set
      against measured contrast on `#fafbff`
- [ ] Fix B — `#1d4ed8` / `#1e40af` / `#60a5fa` → `var(--brand)` + derivations
- [ ] Fix C — all 9 `#f59e0b` resolved to `--color-market` or `--color-gold`
      by meaning
- [ ] Run the §4.6 acceptance checks
- [ ] Visual diff at all breakpoints — the page should read as *the same page,
      correctly coloured*, not as a redesign

### Phase 2 — The mechanism `[CODE]`
- [ ] `dealFlow` block, end to end
- [ ] `pricingTeaser` block, reading from `frontend/src/lib/plans.ts`
- [ ] Insert both, republish

### Phase 3 — Proof & conversion `[CODE]`
- [ ] `trustLadder`
- [ ] `faq` (+ `FAQPage` JSON-LD)
- [ ] `reputation`

### Phase 4 — Belonging & onboarding `[CODE]`
- [ ] `languages`
- [ ] `onboardPreview`

### Phase 5 — Social proof (ongoing, gated on real material)
- [ ] Collect genuine member quotes with permission and attribution
- [ ] Only then build a `testimonials` block

---

## 10. Voice rules

Taken from the section of the page that already works (`why`) and from the
product's own copy decisions.

1. **Say "requirement", not "RFQ".** The URLs can keep the jargon; the page
   cannot. Same for "club" over "community group" — the product settled this and
   the page follows.
2. **Specific beats superlative.** *"Every stage carries the real date it
   happened"* beats *"full transparency"*.
3. **Name the pain in their words.** *"A cheque that bounced"* — not "payment
   risk mitigation".
4. **Numbers must be sourceable.** See §2.
5. **Short sentences.** A large share of readers are reading their second
   language.
6. **No feature name without a consequence.** Not "PIN-locked Locker" but
   "the six PDFs every buyer asks for, in one place, behind a PIN".
7. **Never claim a competitor is bad.** State what we do and let the comparison
   happen in the reader's head.

---

## 11. SEO plan

The root URL used to `redirect("/login")`, which Googlebot could not follow into
(robots.txt disallows `/login`), so the domain's most important page resolved to
a blocked one. That is fixed — this plan must not regress it.

- [ ] Root stays server-rendered and crawlable. **No auth wall, no client-only
      content.** `HomeGate` moves signed-in members to the feed; anonymous
      visitors and crawlers get the full page.
- [ ] Keep `force-dynamic`. Prerendering would freeze CMS edits into the deployed
      bundle and the builder would appear to work while doing nothing.
- [ ] Add `FAQPage` JSON-LD with the `faq` block (Phase 3).
- [ ] Keep `Organization` schema pointing `mainEntityOfPage` at `/about`.
- [ ] Footer keeps linking About and Contact first — sitelink candidates.
- [ ] Target queries: `unikbiz` (brand — the title must win this), plus
      `business network india`, `msme marketplace`, `get quotes from suppliers
      india`, `b2b directory telangana`.
- [ ] Verify: every new block's content is in the server HTML, not injected on
      the client.

---

## 12. How we'll know it worked

| Signal | Where | What good looks like |
|---|---|---|
| **Signup start rate** | GA4, `/` → `/signup` | The primary metric. Phase 1 should move it on its own. |
| **Signup completion** | `/signup` step 1 → step 2 | `onboardPreview` (Phase 4) targets this specifically |
| **Scroll depth to `dealFlow`** | GA4 | If B-type visitors bounce before it, the block is too low |
| **`/pricing` exits** | GA4 | Should **fall** after `pricingTeaser` ships — the answer is now on the page |
| **Brand query impressions** | Search Console | `unikbiz` should stop returning "did you mean unibiz" |
| **FAQ rich result** | Search Console | Appears within a few weeks of Phase 3 |
| **Core Web Vitals** | PageSpeed | Must not regress — the page is `force-dynamic` and already costs a worker render |

---

## 13. Open decisions — need a call before Phase 1

1. **Headline direction.** Mechanism-led (*"Post what you need. Get real
   quotes."*) or identity-led (keep *"Meet the people. Build the trust."*)? The
   plan recommends **mechanism-led** — it serves the buyer with a live need, who
   is the visitor most likely to convert the same day — but it does trade away
   some of the current warmth.
2. **How hard to lead with Free.** Putting "Start free" in the hero button
   maximises signups and may lower paid conversion quality. Recommend **yes** —
   the plans are usage-gated, so a Free user who grows hits the limits naturally.
3. **Do we have any real numbers to publish?** Business count, quote count,
   district coverage. If yes, the `stats` strip becomes much stronger. If no, it
   becomes structural facts per §7.6.
4. **iOS status.** The mobile block currently promises iPhone "in the coming
   days". Still accurate, or does the copy need to change?
5. **Testimonials.** Is there anyone willing to be quoted by name? Nothing ships
   in Phase 5 until there is.
6. **Palette repoint — one question.** The fix in §4.4 changes visible colour on
   a live page. Five of six accents shift hue (crimson → ochre is the most
   visible). Recommend **yes, ship it** — the current state means the homepage
   and the app disagree about what the Marketplace colour is — but it is a
   visible change and worth a look before it goes out.
7. **Length.** The page is already long and Phase 2–4 add seven sections. Do we
   accept a longer page (fine for C, tiring for A), or hide two of the existing
   seven feature blocks to compensate? Recommend **hiding `growth` and
   `learning` from the top-level flow** once `reputation` ships, since it covers
   adjacent ground — and they remain one click away.

---

*Related:* [`USER_GUIDE.md`](USER_GUIDE.md) (the content source) ·
[`frontend/src/lib/landing.ts`](../src/lib/landing.ts) (block types + defaults) ·
[`frontend/src/components/marketing/`](../src/components/marketing/) (renderer + frames) ·
[`CHANGELOG.md`](../CHANGELOG.md)
