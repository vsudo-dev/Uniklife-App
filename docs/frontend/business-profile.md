# Business Profile — Frontend Spec

> Source of truth for this doc: the code as it exists today. Nothing here is invented — every field/behaviour is cited to a file:line. This documents the **existing frontend** so it can later drive a Supabase schema (Phase 2).

## 1. Overview

The Business Profile is the public detail page for a single business. It renders a hero/header, a set of stats, and a tabbed body (Overview, Products, Services, Gallery, Reviews, Team, Certificates, Contact).

**Files:**
- Route: `/business/[slug]` — `frontend/src/app/(app)/business/[slug]/page.tsx`
- Component: `frontend/src/components/business/business-profile.tsx` (~480 lines) — renders everything.
- Data: `frontend/src/lib/mock.ts` — `Business` type + `businesses[]` (lines 177–200), `Product` type + `products[]` (lines 152–175).
- Slug helper: `slugify()` in `frontend/src/lib/entities.ts:48-53`.

**Slug resolution** (`page.tsx:7-8`): `findRaw(slug)` looks up a business by matching **either** `slugify(b.name) === slug` **or** `b.id === slug`; returns `null` → `notFound()` (`page.tsx:26`).
- `generateStaticParams()` pre-builds a static page per business using `slugify(b.name)` (`page.tsx:10-12`).
- `generateMetadata()` sets page `title = b.name` (fallback `"Business"`) and `description = b.blurb` (`page.tsx:14-21`).
- `slugify()` (`entities.ts:48-53`): lowercases, replaces runs of non-`[a-z0-9]` with `-`, trims leading/trailing `-`. Example: `"Meraki Textiles"` → `"meraki-textiles"`.

The page is a **client component** (`"use client"`, line 1). Data is passed in as a single `business` prop; products are read from the imported `allProducts` mock array.

---

## 2. Screens & Sections

### 2.1 Back link
`ArrowLeft` + "Business Directory", links to `/directory` (`business-profile.tsx:89-91`).

### 2.2 Hero / Cover (lines 93–183)
- **Cover band**: decorative gradient only, no image field (`h-32/h-40`, `bg-gradient-to-br from-brand/30 via-analytics/20 to-brand/10`, line 95).
- **Avatar**: generated from `business.name` via `<Avatar>` (initials-style, `size=84`, squircle, line 98). No stored logo/photo.
- **Primary action buttons** (top-right, lines 100–114): **Chat**, **Request quote**, **Follow/Following**.
- **Identity block** (lines 118–149):
  - `business.name` (h1) + `Verified` icon + `TrustScore score={trust}` + `TrustBadge level={4}` (level hardcoded to 4).
  - Sub-line: `business.category · business.city` (line 126).
  - Meta row (lines 128–141):
    - **"Open · closes 7:00 PM"** — hardcoded string, always shown, styled as success (line 130).
    - `business.city` with MapPin (line 133).
    - `business.rating (business.reviews)` with star (line 136).
    - `business.response` + "response" (line 139).
  - **Badge chips** (lines 142–147): the computed `badges[]` array (see §5).
- **Secondary contact channels** (lines 152–168): 5 hardcoded buttons — **Call, WhatsApp, Email, Website, Directions** — each `onClick` fires a `toast(tone)` only (e.g. "Calling…"). Plus **Share** (line 169) and **Save/Saved** (line 172).
- **Stats grid** (lines 177–181): renders the computed `stats[]` array (6 tiles, see §3.6).

### 2.3 Tabs (lines 185–218)
Tab bar via `<Tabs items=[...] />`. Tabs (id / label / badge):

| id | label | badge | body component |
|---|---|---|---|
| overview | Overview | — | `<Overview>` |
| products | Products | `catalogue.length` | inline (catalogue grid or EmptyState) |
| services | Services | — | `<Services>` |
| gallery | Gallery | — | `<Gallery>` |
| reviews | Reviews | `business.reviews` | `<Reviews>` |
| team | Team | — | `<Team>` |
| certificates | Certificates | — | `<Certificates badges={badges}>` |
| contact | Contact | — | `<Contact>` |

**Overview tab** (`Overview`, lines 247–307):
- **AI Business Center** card (lines 251–268): `ProgressRing` showing `Math.round(business.rating*20)`, title "AI Business Center", subtitle "Business health, SWOT and growth opportunities.", **Generate insights** button → `toast("Unik AI is analysing this business…","ai")`.
- **AI business summary** card (lines 270–272): renders `business.blurb`.
- **Trust Center** card (lines 274–287): 6 StatTiles (see §3.7).
- **Featured products** card (lines 289–297): only if `catalogue.length > 0`; shows first 2 `catalogue` products via `ProductCard`.
- **What customers say** card (lines 299–304): hardcoded quote "Reliable quality, quick to respond, and paperwork always in order." + "Verified customer · {business.city}".

**Products tab** (inline, lines 188–210): if `catalogue.length === 0` → `EmptyState` ("Catalogue coming soon"). Else header "Catalogue" + **Download catalogue** button (`toast("Catalogue PDF downloaded")`) + grid of `ProductCard` for every `catalogue` item.

**Services tab** (`Services`, lines 342–355): renders the hardcoded `SERVICES[]` (see §3.9). Each card has a **Request quote** button (no handler — pure static button).

**Gallery tab** (`Gallery`, lines 309–340): renders 6 hardcoded `MediaItem`s (see §3.10). Each is a button → `openViewer(items, i)` (media lightbox). Video kind shows a Play badge; doc kind shows a FileText icon; label overlaid.

**Reviews tab** (`Reviews`, lines 357–405): rating summary `business.rating`, 5 filled stars (always 5, decorative), `business.reviews` reviews, hardcoded distribution bars `dist = [70,20,6,3,1]` (lines 358, 373). AI line "Most mentioned: quality, response time, packaging, on-time delivery." (hardcoded). Then 2 hardcoded review cards (see §3.8).

**Team tab** (`Team`, lines 407–421): renders hardcoded `TEAM[]` (see §3.11), Avatar + name + role.

**Certificates tab** (`Certificates`, lines 423–437): renders the computed `badges[]`, each as a card with BadgeCheck icon + badge name + "Verified".

**Contact tab** (`Contact`, lines 439–479): "Contact center" card with **Save contact** button (`toast("Contact saved")`), and 5 contact rows (see §3.12). Below, a map placeholder card ("Map · {business.city}") with a **Directions** button (`toast("Opening maps…")`). No real map/coords rendered despite `lat`/`lng` existing on `Business`.

---

## 3. Frontend Data Model

### 3.1 `Business` (from `mock.ts:177-191`)
The prop driving the whole page.

| field | type | example value | shown where / notes |
|---|---|---|---|
| id | string | `"b1"` | bookmark key `business:${id}`; ShareSheet seed; gallery item id prefix; also accepted as slug |
| name | string | `"Meraki Textiles"` | h1, avatar, chat target, quote title, email/website derivation, metadata title |
| category | string | `"Textiles & Apparel"` | identity sub-line, quote `target` |
| city | string | `"Surat"` | sub-line, meta row, map, contact row, "Verified customer · {city}" |
| rating | number | `4.9` | star display, `trust` (×20), TrustScore, ProgressRing, Trust Center, Reviews header |
| reviews | number | `212` | rating count, Reviews badge, `followers`, Clients (×3), Orders (×6) |
| response | string | `"~30 min"` | meta row, Responds stat, Trust Center |
| years | number | `9` | "In business" stat, Years active, badge logic (Startup India ≤6, ISO 9001 ≥10) |
| gst | boolean | `true` | drives "GST Verified" badge |
| exporter | boolean *(optional)* | `true` | drives "Exporter" badge |
| blurb | string | `"GOTS-certified organic cotton mill…"` | AI business summary; metadata description |
| lat | number | `21.1702` | **not rendered** anywhere today (present in data only) |
| lng | number | `72.8311` | **not rendered** anywhere today |

### 3.2 `Product` (from `mock.ts:154-166`)
Catalogue items; filtered by `p.seller === business.name` into `catalogue` (line 63).

| field | type | example value | shown where / notes |
|---|---|---|---|
| id | string | `"pr1"` | key |
| title | string | `"Brass CNC turned components"` | ProductCard |
| price | string | `"₹18"` | ProductCard |
| unit | string | `"/pc"` | ProductCard |
| moq | string | `"MOQ 5,000"` | ProductCard |
| seller | string | `"Mehta Precision Works"` | **join key** to `Business.name` |
| city | string | `"Rajkot"` | ProductCard |
| rating | number | `4.8` | ProductCard |
| response | string | `"~1 hr"` | ProductCard |
| grad | string | `"from-amber-500/25 to-orange-600/25"` | card gradient |
| icon | `ProductIcon` (`"cog"\|"shirt"\|"box"\|"leaf"\|"lamp"\|"zap"`) | `"cog"` | card icon (`mock.ts:152`) |

### 3.3 `TEAM` — hardcoded team members (`business-profile.tsx:40-45`)
Module-level constant; **identical for every business**.

| field | type | example value | shown where / notes |
|---|---|---|---|
| name | string | `"Rahul Nair"` | Team tab; avatar |
| role | string | `"Founder & CEO"` | Team tab |

Rows: Rahul Nair / Founder & CEO; Anita Rao / Head of Sales; Imran Shaikh / Operations Lead; Deepa Menon / Quality Manager.

### 3.4 `SERVICES` — hardcoded services (`business-profile.tsx:47-51`)
Module-level constant; identical for every business.

| field | type | example value | shown where / notes |
|---|---|---|---|
| name | string | `"Standard supply"` | Services tab title |
| price | string | `"From ₹—"` | Services tab price |
| desc | string | `"Catalogue orders with GST invoicing…"` | Services tab description |

Rows: "Standard supply" / "From ₹—"; "Bulk & wholesale" / "Volume pricing"; "Custom / OEM" / "On quote".

### 3.5 `badges` — computed certification badges (`business-profile.tsx:65-71`)
Array of strings, `.filter(Boolean)`. Rendered as chips in hero (§2.2) and cards in Certificates tab.

| candidate badge | condition |
|---|---|
| "GST Verified" | `business.gst` truthy |
| "MSME Registered" | always included |
| "Startup India" | `business.years <= 6` |
| "Exporter" | `business.exporter` truthy |
| "ISO 9001" | `business.years >= 10` |

### 3.6 `stats` — hero stats grid (`business-profile.tsx:73-80`)
| label | value expression | example |
|---|---|---|
| In business | `${business.years} yrs` | "9 yrs" |
| Clients | `${business.reviews * 3}+` | "636+" |
| Products | `${catalogue.length || 24}` | "0" → "24" fallback |
| Reviews | `${business.reviews}` | "212" |
| Followers | `followers.toLocaleString("en-IN")` | "2,116" |
| Responds | `business.response` | "~30 min" |

### 3.7 Trust Center stats — inline array (`business-profile.tsx:276-283`)
| label | value | notes |
|---|---|---|
| Trust score | `Math.round(business.rating*20)` | e.g. 98 |
| Years active | `business.years` | |
| Rating | `${business.rating}★` | |
| Orders | `${business.reviews * 6}+` | |
| Repeat customers | `"68%"` | **hardcoded** |
| Responds | `business.response` | |

### 3.8 Reviews — inline data (`Reviews`, lines 357–402)
- `dist` (line 358): `[70, 20, 6, 3, 1]` — 5→1 star distribution bar percentages. Hardcoded.
- Review cards (lines 389–392), hardcoded:

| by | text |
|---|---|
| "Sandeep Verma · UrbanKart Retail" | "Samples upfront, GST-verified, delivered on time. Exactly how B2B should work." |
| "Neha Gupta · Craftora" | "Consistent quality across three repeat orders. Highly recommend." |

### 3.9 (see §3.4 SERVICES)

### 3.10 Gallery `MediaItem`s — inline (`Gallery`, lines 310–317)
`MediaItem` type imported from `@/lib/store`. 6 hardcoded items; `id` prefixed with `business.id`.

| field | type | example | notes |
|---|---|---|---|
| id | string | `"b1-g0"` | `${business.id}-g{n}` |
| kind | `"image"\|"video"\|"doc"` | `"image"` | video shows Play, doc shows FileText |
| label | string | `"Factory floor"` | overlay caption / aria-label |
| grad | string | `"from-sky-500/25 to-indigo-500/25"` | tile gradient |

Items: "Factory floor" (image), "Office & team" (image), "Product line" (image), "Factory tour" (video), "Awards & recognition" (image), "Company profile (PDF)" (doc).

### 3.11 (see §3.3 TEAM)

### 3.12 Contact rows — inline (`Contact`, lines 440–446)
| icon | label value | notes |
|---|---|---|
| Phone | `"+91 90000 00000"` | **hardcoded placeholder number** |
| MessageCircle | `"WhatsApp Business"` | hardcoded label |
| Mail | `hello@${name...}.in` | **derived** from name (lowercase, strip non-alphanumerics) |
| Globe | `${name...}.in` | derived from name |
| MapPin | `${business.city}, India` | derived from city |

---

## 4. Interactions & Actions

| control | location | behaviour today |
|---|---|---|
| Back link "Business Directory" | line 89 | `<Link href="/directory">` navigation |
| **Chat** (primary) | line 100 | `chat()` → `startChatWith(business.name)` then `router.push("/messages")` (lines 82-85) |
| **Request quote** | line 103 | `setQuote(true)` → opens `EnquiryModal` |
| **Follow / Following** | lines 106-114 | toggles `following` state; `toast("Following {name}"/"Unfollowed")`. No persistence |
| Call / WhatsApp / Email / Website / Directions | lines 153-168 | each → `toast(tone)` only (no real action) |
| **Share** | line 169 | `setShare(true)` → opens `ShareSheet` (`title=business.name`, `seed=business.id`) |
| **Save / Saved** | line 172 | `toggleEntityBookmark(bookKey)` where `bookKey = business:${id}`; label/style reflect `bookmarked` from store |
| Tab switching | Tabs, lines 185-218 | client-side tab UI (`<Tabs>`) |
| Generate insights (AI) | line 264 | `toast("Unik AI is analysing this business…","ai")` — no-op |
| Download catalogue | line 199 | `toast("Catalogue PDF downloaded","success")` — no-op |
| ProductCard clicks | lines 205, 293 | delegated to `ProductCard` component (market) |
| Gallery tile | lines 321-323 | `openViewer(items, i)` — opens media viewer/lightbox |
| Services "Request quote" | line 350 | static button, **no onClick** |
| Save contact | line 452 | `toast("Contact saved","success")` — no-op |
| Directions (contact) | line 474 | `toast("Opening maps…","info")` — no-op |
| **EnquiryModal** submit | lines 220-227 | `onSubmit={() => sendEnquiry(business.name)}`; title `Request a quote — {name}`, target `{category} · {city}`, cta "Request quote" |
| **ShareSheet** | line 228 | mock share sheet |

**Client state (`useState` / store):**
- `following` — local, line 57.
- `share` — modal open, line 58.
- `quote` — modal open, line 59.
- `bookmarked` — from `useStore` selector on `bookmarks[bookKey]`, line 56 (persisted via store, not local).

All server-side effects (chat, enquiry, bookmark) go through `@/lib/store` helpers; most buttons are `toast`-only mocks.

---

## 5. Derived & Computed Values

| value | expression | line |
|---|---|---|
| slug | `slugify(business.name)` | page.tsx:11; entities.ts:48 |
| business lookup | match `slugify(name) === slug` OR `id === slug` | page.tsx:8 |
| `trust` | `Math.round(business.rating * 20)` | 61 |
| `followers` | `business.reviews * 8 + 420` | 62 |
| `catalogue` | `allProducts.filter(p => p.seller === business.name)` | 63 |
| `badges` | conditional array + `.filter(Boolean)` (see §3.5) | 65-71 |
| Clients stat | `business.reviews * 3` | 75 |
| Products stat | `catalogue.length || 24` | 76 |
| AI score / ProgressRing | `Math.round(business.rating * 20)` | 254-255, 277 |
| Orders (Trust Center) | `business.reviews * 6` | 280 |
| Repeat customers | `"68%"` hardcoded | 281 |
| Email address | `hello@${name.toLowerCase().replace(/[^a-z0-9]/g,"")}.in` | 443 |
| Website | `${name.toLowerCase().replace(/[^a-z0-9]/g,"")}.in` | 444 |
| Rating stars | always 5 filled stars (decorative) | 366-368, 395-397 |
| TrustBadge level | hardcoded `level={4}` | 123 |
| Review distribution | hardcoded `[70,20,6,3,1]` | 358 |

---

## 6. Relationships

- **Business → Products (catalogue):** implicit join on `Product.seller === Business.name` (line 63). No FK/id link today — matched by name string. (Note: `Business.id` exists but products reference the seller by name, not id.)
- **Business → Reviews:** no real review entities; `Business.reviews` is only a count. Displayed review cards are hardcoded and unrelated to the business.
- **Business → Team:** none in data — `TEAM` is a shared hardcoded constant.
- **Business → Category / City:** plain string fields (`category`, `city`); no separate entity.
- **Business → Location (lat/lng):** `lat`/`lng` present on `Business` but **never rendered** (map is a placeholder).
- **Business → Owner/Person:** no link. `mock.ts` has a separate `Person` type / `people` object (e.g. `people.priya` = "Meraki Textiles" founder) but the profile does **not** join to it.
- **Business → RFQs:** none from this component. `mock.ts` has a separate `Rfq` type / `rfqs[]` (lines 202-216) not referenced here.
- **Business → Community:** none from this component. `communities[]` exists in mock but unused here.
- **Business → Bookmarks / Chat / Enquiry:** via store keyed by `business:${id}` and `business.name` (chat/enquiry targets use the name string).

---

## 7. Current Mock Data Inventory (removal checklist for Phase 2)

**In `frontend/src/lib/mock.ts`:**
- `Business` type — lines 177–191.
- `businesses[]` (6 rows) — lines 193–200.
- `Product` type — lines 154–166; `ProductIcon` — line 152.
- `products[]` (6 rows) — lines 168–175. (`catalogue` is derived from this by name match.)

**Hardcoded inside `frontend/src/components/business/business-profile.tsx`:**
- `TEAM` (4 members) — lines 40–45.
- `SERVICES` (3 services) — lines 47–51.
- Cover gradient (no image) — line 95.
- "Open · closes 7:00 PM" — line 130.
- `TrustBadge level={4}` — line 123.
- Secondary contact channel buttons (Call/WhatsApp/Email/Website/Directions tones) — lines 153–160.
- `stats[]` grid formulas — lines 73–80.
- AI Business Center copy — lines 259–261.
- "What customers say" quote — lines 300–303.
- Trust Center inline stats incl. "68%" repeat customers — lines 276–283.
- `Gallery` `items[]` (6 media items) — lines 310–317.
- `Reviews` `dist = [70,20,6,3,1]` — line 358; "Most mentioned…" AI line — lines 384-386; 2 hardcoded review cards — lines 389–392.
- `Certificates` uses computed `badges[]` (lines 65-71).
- `Contact` rows incl. placeholder phone `+91 90000 00000` and name/city-derived email/website/address — lines 440–446; map placeholder — lines 471–477.

**Derivations that must map to real fields:** `trust` (rating×20), `followers` (reviews×8+420), Clients (reviews×3), Orders (reviews×6), email/website from name — all in `business-profile.tsx` (lines 61-63, 75-80, 280, 443-444).
