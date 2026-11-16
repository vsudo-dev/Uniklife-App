# Profile — Frontend Spec

> Documents the EXISTING frontend behavior of the Profile feature only. Every field, action, and value below is taken directly from the code. Where a value is hardcoded / placeholder it is marked as such. Nothing here is invented.

## 1. Overview

The Profile feature has **two distinct routes** with two different components:

| Route | File | Renders | Data source |
| --- | --- | --- | --- |
| `/profile` (own profile) | `frontend/src/app/(app)/profile/page.tsx` → `<ProfileScreen />` | `frontend/src/components/profile/profile-screen.tsx` (~1310 lines) | The signed-in user's editable `userProfile` + `userBusiness` slices from the client store (`frontend/src/lib/store.ts`), plus derived `BusinessMetrics`, plus hardcoded arrays inside the component. |
| `/profile/[username]` (any person's public entity page) | `frontend/src/app/(app)/profile/[username]/page.tsx` → `<EntityDetail entity={…} backHref="/explore" backLabel="Explore" />` | `frontend/src/components/entity/entity-detail.tsx` (generic entity shell) | `findProfile(username)` from `frontend/src/lib/entities.ts`, which adapts a `Person` (from `frontend/src/lib/mock.ts`) into a `UniversalEntity`. |

Key distinction:
- **`/profile`** is a rich, self-owned, editable dashboard (hero, strength ring, tabs: Overview, Business, Posts, Products, Reviews, Analytics; plus Edit modals). It is backed by the **store** (`userProfile`, `userBusiness`, `products`, `dealReviews`, `responseSamples`, `replyStats`), NOT by the `Person` type. The default identity is seeded from `me` in `mock.ts` (via `defaultUserProfile()` / `defaultUserBusiness()` in `store.ts`).
- **`/profile/[username]`** is a read-only generic entity view (cover, identity, universal actions, stats, one "About" paragraph, AI insight). It is backed by the **`Person` records** in `mock.ts` (`me` + `people` + `suggestions`), adapted through `profileEntity()`.

`/profile/[username]` is statically pre-rendered for every known person via `generateStaticParams()` → `profileSlugs()` (`entities.ts:288`), which returns `slugify(name)` for `me`, all `people`, and all `suggestions`.

---

## 2. Screens & Sections

### 2A. `/profile` — `ProfileScreen` (`profile-screen.tsx`)

#### Hero card (`profile-screen.tsx:746–819`)
- **Cover banner**: fixed gradient (`from-brand/30 via-ai/20 to-events/25`), no image. (`:747`)
- **Avatar**: initials avatar seeded from `profile.name` (size 88, no photo upload). (`:751`)
- **Action buttons** (top-right): **Share**, **Edit business**, **Edit profile**. (`:753–763`)
- **Identity block** (`:766–776`):
  - `profile.name` (h1)
  - `Verified` badge — **always rendered** (not conditional). (`:769`)
  - `TrustScore score={92}` — **hardcoded 92**. (`:770`)
  - `TrustBadge level={5}` — **hardcoded level 5**. (`:771`)
  - Subtitle line: `{profile.role}, {profile.company}` + ` · {profile.headline}` when headline present.
- **Meta row** (`:777–809`) — inline items, each with an icon:
  - `profile.city` (MapPin)
  - `business.name` (Building2)
  - **"Joined Mar 2024"** — hardcoded string. (`:785`)
  - `{metrics.responseLabel} response` (Clock)
  - Rating: `{metrics.rating.toFixed(1)} ({metrics.reviewCount})` or "No ratings" (Star)
  - `{metrics.productCount} products` (Package)
  - "Available for work" — only if `profile.available` (green, CheckCircle2)
  - `profile.website` — only if present (LinkIcon, brand color)
- **Stats grid** (`STATS`, `:736–741`, rendered `:813–817`): 4 `StatTile`s with `CountUp`:
  - Connections = `1278 + (# of conn entries === "connected")`, locale-formatted (`:725`, `:737`)
  - Followers = **"3.9k"** hardcoded (`:738`)
  - Profile views = **"12.4k"** hardcoded (`:739`)
  - Leads this month = **"47"** hardcoded (`:740`)

#### Profile strength card (`:821–850`)
- `ProgressRing` showing `completionClamped` % (computed — see §5).
- Title "Profile strength" + helper text.
- Suggestion chips shown when `< 100%`: "Add a longer about" (if `about.length < 40`), "List products" (if `productCount === 0`), "Add certifications" (if `certifications.length < 2`). At 100%: "Profile complete" chip. (`:831–847`)

#### Tabs (`Tabs`, `:852–922`) — defaultId `"overview"`

**Tab: Overview** (`Overview` component, `:88–264`)
- **AI profile summary card** (`:103–125`): "Regenerate" button (toast only). 3 bullet lines: (1) ``${profile.role} at ${profile.company} — focused on verified Indian supplier networks.``, (2) `profile.headline`, (3) hardcoded "Best fit for brands needing reliable partners. Open to collaborations."
- **About card** (`:127–144`): `profile.about` (whitespace-preserved); skill chips from `profile.skills` (if any); Edit button.
- **Contact card** (`:146–182`): rows for `profile.phone`, `profile.email`, `profile.website` (each shows "—" if empty). Edit button + "Save" button (toast "Contact saved to your address book").
- **Your business card** (`:184–227`): business avatar (initials from `business.name`), `business.name` + `Verified` (only if `business.gst`), `{business.category} · {business.city}`, `business.blurb`. Footer stats row: product count, rating+reviewCount (or "No reviews yet"), `{metrics.responseLabel} · {metrics.responseRate}% reply rate`, "GST verified" (if `business.gst`), "Exporter" (if `business.exporter`), `{business.years} yrs in business`. Note text: metrics auto-update, cannot be edited. "Edit business" button.
- **Achievements grid** (`ACHIEVEMENTS`, `:65–69`, rendered `:229–242`): 3 hardcoded cards — see §3.
- **Certifications card** (`:244–261`): chips from `profile.certifications`; empty-state text "Add certifications to lift trust." Edit button.

**Tab: Business** (`BusinessTab`, `:270–364`)
- Business banner card: cover gradient, business avatar, `business.name` + `Verified` (if gst), `{category} · {city}`, "Edit business" button, `business.blurb`.
- **4 read-only MetricTiles** (`:307–332`): "Catalogue"=`productCount` (hint "From products listed"), "Rating"=`rating` or "—" (hint reviewCount or "No deal reviews yet"), "Avg response"=`responseLabel` (hint "From message reply times"), "Reply rate"=`responseRate%` (hint `{repliedCount} threads answered`). Note that these are calculated, not editable.
- **Info `<dl>`** (`InfoRow`, `:338–346`): Website, Phone, Email, GST ("Verified"/"Not verified"), Exporter ("Yes"/"No"), City, Years in business — from `business.*`.
- **Product catalogue summary bar** (`:350–361`): live listing count + "Add product" button (opens composer).

**Tab: Posts** (`:880–901`) — badge = `allMine.length`
- "Share an update with your network…" button (opens composer type `update`).
- `PostCard` for each post in `allMine` (= store posts authored by `profile.name`, plus `seedMine` demo posts when `demoData` is on). Empty-state text if none.

**Tab: Products** (`ProductsTab`, `:397–498`) — badge = `metrics.productCount`
- Header: catalogue count + rating summary; "Add product" button.
- Grid of the user's products (`products` where `seller ∈ {business.name, profile.company, "Unik Ventures"}`). Each `ProductCard` gets an overlaid live-rating label (`{live.rating}★ · {n} reviews` or "No reviews yet — rating appears after deals") and an Edit (pencil) button opening `EditProductModal`.
- Empty state: "No products listed" + "Add first product".

**Tab: Reviews** (`ReviewsTab`, `:625–682`) — badge = `catalogueReviews.length`
- Empty state card if no reviews.
- Otherwise: average-rating summary card (avg of `reviews[].rating`, count) + one card per `DealReview`: 5-star display (filled to `r.rating`), `r.productTitle`, quoted `r.text` (if any), `{r.from} · {formatted r.createdAt}` (localized "MMM yyyy", en-IN).

**Tab: Analytics** (`AnalyticsTab`, `:595–623`)
- "Your analytics" AI card with hardcoded copy ("…lifted your leads 23% this month.").
- Grid of the 8 hardcoded `ANALYTICS` metrics (see §3), each with `CountUp`.

#### Modals
- **EditProfileModal** (`:934–1082`) — edits `userProfile`. Fields: name, role, company, city, headline, about, phone, email, website, `available` toggle, skills (TagEditor), certifications (TagEditor).
- **EditBusinessModal** (`:1088–1233`) — edits `userBusiness`. Shows read-only "Public performance (auto)" MetricTiles at top; editable fields: name, category, city, blurb, years (number), website, phone, email, `gst` toggle, `exporter` toggle.
- **EditProductModal** (`:500–589`) — edits one product: title, price, unit, moq, city; plus Remove.

### 2B. `/profile/[username]` — `EntityDetail` (`entity-detail.tsx`)

Generic entity shell rendering a `UniversalEntity` produced by `profileEntity()`:
- **Back link**: "← Explore" → `/explore`.
- **Cover** (`:35`): gradient from `entity.cover` = `DEFAULT_COVER.profile` = `from-brand/30 via-ai/20 to-events/25`.
- **Avatar** (`:38–43`): initials from `entity.avatarName` (= person name), circle shape (profiles are not `square`).
- **EntityActions** (`entity-actions.tsx`): Share, Save/bookmark (toggle), Report — universal on all entities.
- **Identity** (`:47–63`): `entity.title` (name), `Verified` (if `entity.verified`), `TrustScore` (if `entity.trust != null`), subtitle `{role}, {company}`, chips `[city, company]`.
- **EntityPrimary** for `profile` (`entity-primary.tsx:80–86`): **Connect** button (`ConnectButton`) + **Message** button (`MessageCTA`).
- **Stats grid** (`:69–75`): from `entity.stats` = `[{Trust: trust or "—"}, {City: city}]`.
- **About card** (`:79–82`): `entity.description` = ``${name} is ${role} at ${company}, based in ${city}.``
- **AiInsight** (`ai-insight.tsx`, keyed by `type="profile"`) — generic AI insight card.
- **Footer** (`:88–90`): ``Entity · profile · unikbiz.in{entity.url}``.

---

## 3. Frontend Data Model

> The `/profile` screen is backed by **store types** (`UserProfile`, `UserBusiness`, `BusinessMetrics`, `DealReview`, `Product`, `FeedPost`) NOT by `Person`. The `/profile/[username]` page is backed by **`Person`** via `UniversalEntity`. All are documented below, plus every hardcoded in-component structure.

### 3.1 `UserProfile` — signed-in user's editable identity (`store.ts:85–98`)
Backs the `/profile` hero + Overview. Default values from `defaultUserProfile()` (`store.ts:139–155`).

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| name | string | "Venu Kalyan" | Hero h1, feed post author |
| role | string | "Founder & CEO" | Hero subtitle, AI summary |
| company | string | "Unik Ventures" | Hero subtitle, seller matching |
| city | string | "Hyderabad" | Hero meta (MapPin) |
| headline | string | "Building trusted supplier networks for Indian D2C brands" | Hero subtitle suffix, AI summary line 2 |
| about | string | "Founder & CEO at Unik Ventures — …" | Overview About card; length drives strength |
| phone | string | "+91 90000 00000" | Contact card |
| email | string | "venu@unikventures.in" | Contact card |
| website | string | "unikventures.in" | Hero meta + Contact card; `https?://` stripped on save |
| skills | string[] | ["Sourcing","Supply Chain","D2C","Manufacturing","Exports"] | About card chips; TagEditor |
| certifications | string[] | ["GST Verified","IEC Certified","ISO 9001","Startup India"] | Certifications card chips; TagEditor |
| available | boolean | true | "Available for work" hero pill; EditProfile toggle |

### 3.2 `UserBusiness` — user's editable business (`store.ts:103–114`)
Default from `defaultUserBusiness()` (`store.ts:157–171`). Metrics (rating/response/count) are deliberately NOT stored here.

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| name | string | "Unik Ventures" | Business cards, hero meta |
| category | string | "Sourcing & Supply Chain" | Business subtitle |
| city | string | "Hyderabad" | Business subtitle |
| blurb | string | "Verified supplier network for D2C brands — …" | Business about; length drives strength |
| years | number | 12 | InfoRow "Years in business" |
| website | string | "unikventures.in" | Business InfoRow; `https?://` stripped on save |
| phone | string | "+91 90000 00000" | Business InfoRow |
| email | string | "hello@unikventures.in" | Business InfoRow |
| gst | boolean | true | Verified badge, "GST verified" chip, InfoRow |
| exporter | boolean | true | "Exporter" chip, InfoRow |

### 3.3 `BusinessMetrics` — derived, read-only (`store.ts:128–137`, computed `computeBusinessMetrics` `:262–297`)

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| productCount | number | 2 | Product/Business tabs, hero |
| reviewCount | number | 3 | Reviews, business card |
| rating | number \| null | 4.7 | null = "No reviews yet" |
| responseLabel | string | "~37 min" | Hero, business card (formatted from responseMinutes) |
| responseMinutes | number \| null | 36.67 | avg of `responseSamples` |
| responseRate | number (0–100) | 95 | Reply rate; `replied/(replied+missed)` |
| repliedCount | number | 38 | "threads answered" hint |
| pendingCount | number | 0 | count of `replyStats.pending` keys |

### 3.4 `DealReview` — marketplace review (`store.ts:117–125`)
Seeded by `seedDealReviews()` (`store.ts:173–204`) — 3 seed reviews.

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| id | string | "dr1" | key |
| productId | string | "pr-own-1" | links review → product |
| productTitle | string | "Verified supplier shortlist pack" | Reviews tab |
| from | string | "Sandeep Verma" | reviewer name (plain string, not a Person) |
| rating | number (1–5) | 5 | star display |
| text | string | "Fast quotes, GST docs ready…" | quoted review body (optional/empty allowed) |
| createdAt | number (epoch ms) | Date.now()-… | formatted "MMM yyyy" |

### 3.5 `Product` — catalogue item (`mock.ts:154–166`)
User-owned seed products from `seedOwnProducts()` (`store.ts:207–237`): `pr-own-1` "Verified supplier shortlist pack" (₹4,999/pack), `pr-own-2` "Packaging vendor match" (₹2,499/match). Editable/removable via profile.

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| id | string | "pr-own-1" | key |
| title | string | "Verified supplier shortlist pack" | ProductCard, EditProductModal |
| price | string | "₹4,999" | editable |
| unit | string | "/pack" | editable |
| moq | string | "MOQ 1" | editable |
| seller | string | "Unik Ventures" | seller-name match for "mine" filter |
| city | string | "Hyderabad" | editable |
| rating | number | 5 | overridden by live rating from DealReviews |
| response | string | "—" | overridden by `metrics.responseLabel` at render |
| grad | string | "from-sky-500/25 to-indigo-500/25" | card gradient |
| icon | ProductIcon | "box" | one of "cog"\|"shirt"\|"box"\|"leaf"\|"lamp"\|"zap" |

### 3.6 `FeedPost` (for Posts tab) — `Post` + feed flags (`store.ts:310–317`, base `Post` `mock.ts:51–61`)

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| id | string | "mp1" | key |
| author | Person | `me` | must equal `profile.name` to appear |
| time | string | "3d" | relative label |
| kind | "update"\|"question"\|"requirement"\|"achievement" | "achievement" | badge |
| text | string | "Unik Ventures closed its first ₹50L quarter…" | body |
| attachment? | PostAttachment | (rfq/media) | optional |
| likes / comments / shares | number | 342 / 57 / 22 | counters |
| liked / saved | boolean | false | feed state |
| reaction? | Reaction | — | optional |
| visibility? | Visibility | "public" | optional |
| commentList | FeedComment[] | [] | |
| poll? | Poll | — | optional |

`seedMine` (`profile-screen.tsx:82`) = `myPosts` mapped to FeedPosts. `myPosts` (`mock.ts:118–139`) has 2 entries: `mp1` (achievement, ₹50L quarter), `mp2` (update, supplier network).

### 3.7 `Person` — backs `/profile/[username]` (`mock.ts:6–14`)

| field | type | example value | shown where / notes |
| --- | --- | --- | --- |
| name | string | "Venu Kalyan" | entity title / avatar seed |
| role | string | "Founder & CEO" | subtitle |
| company | string | "Unik Ventures" | subtitle / chip |
| city | string | "Hyderabad" | chip + stat |
| verified? | boolean | true | Verified badge (optional) |
| trust? | number | 92 | TrustScore + stat (optional) |
| mutuals? | number | 23 | present on some `people` (rohan/vikram/neha); NOT rendered by EntityDetail |

Person records available to `/profile/[username]` (`allPeople` = `me` + 8 `people` + 3 `suggestions`, `entities.ts:223`): `me` (Venu Kalyan) plus priya, arjun, kavya, rohan, ananya, vikram, neha, sandeep. See §7.

### 3.8 `UniversalEntity` (profile shape) — output of `profileEntity()` (`entities.ts:225–246`)

| field | type | value for profile | notes |
| --- | --- | --- | --- |
| type | EntityType | "profile" | |
| id | string | `slugify(name)` e.g. "venu-kalyan" | |
| slug | string | `slugify(name)` | |
| url | string | "/profile/venu-kalyan" | via `entityUrl` |
| title | string | person.name | |
| subtitle | string | `{role}, {company}` | |
| description | string | `{name} is {role} at {company}, based in {city}.` | About card |
| cover | string | `from-brand/30 via-ai/20 to-events/25` | gradient classes |
| avatarName | string | person.name | avatar seed |
| verified | boolean | `!!person.verified` | |
| trust? | number | person.trust | |
| owner | string | person.name | used by Connect/Message |
| chips | string[] | `[city, company]` | |
| stats | EntityStat[] | `[{Trust: trust or "—"}, {City: city}]` | |

### 3.9 Hardcoded in-component data structures (`profile-screen.tsx`)

**`ACHIEVEMENTS`** (`:65–69`) — 3 fixed achievement cards, Overview tab:

| icon | label | sub | style class |
| --- | --- | --- | --- |
| Award | "Verified Exporter" | "IEC on record" | bg-brand/10 text-brand |
| Handshake | "50+ Deals Closed" | "via Uniklife Marketplace" | bg-gold/10 text-gold |
| Rocket | "Community Builder" | "Hyderabad Business Network" | bg-community/10 text-community |

**`ANALYTICS`** (`:71–80`) — 8 fixed analytics tiles, Analytics tab (all values hardcoded strings):

| label | value | icon |
| --- | --- | --- |
| Profile views | "12,480" | Eye |
| Search appearances | "3,120" | Search |
| Business clicks | "1,940" | MousePointerClick |
| Connection requests | "286" | Users |
| Messages started | "152" | MessageSquare |
| Product clicks | "2,410" | Package |
| Leads generated | "47" | Target |
| Content reach | "58,900" | TrendingUp |

**`STATS`** (`:736–741`) — 4 hero stat tiles (only Connections is derived; rest hardcoded):

| label | value | source |
| --- | --- | --- |
| Connections | `(1278 + connectedCount).toLocaleString("en-IN")` | derived |
| Followers | "3.9k" | hardcoded |
| Profile views | "12.4k" | hardcoded |
| Leads this month | "47" | hardcoded |

**Other hardcoded values in the hero/overview:**
- `TrustScore score={92}` (`:770`), `TrustBadge level={5}` (`:771`), `Verified` always shown (`:769`).
- "Joined Mar 2024" (`:785`).
- `COMPLETION_BASE = 72` (`:63`) — strength baseline.
- AI summary line 3: "Best fit for brands needing reliable partners. Open to collaborations." (`:122`).
- Analytics header copy: "…lifted your leads 23% this month." (`:604`).

---

## 4. Interactions & Actions

### `/profile` (ProfileScreen)

| Element | Location | Behavior today |
| --- | --- | --- |
| **Share** (hero) | `:754` | `toast("Profile link copied", "info")` — no real share/URL |
| **Edit business** (hero) | `:757` | opens `EditBusinessModal` (local `editBusinessOpen` useState) |
| **Edit profile** (hero) | `:760` | opens `EditProfileModal` (local `editProfileOpen` useState) |
| **Tabs** | `:852` | client tab switching via `Tabs` component (`defaultId="overview"`) |
| **AI summary "Regenerate"** | `:109` | `toast("Summary refreshed", "ai")` — no-op |
| **About / Contact / Certifications "Edit"** | `:130,151,247` | all open `EditProfileModal` |
| **Contact "Save"** | `:156` | `toast("Contact saved to your address book")` — no-op |
| **Business "Edit business"** (Overview + Business tab) | `:188,299` | opens `EditBusinessModal` |
| **Posts composer button** | `:888` | `openComposer("update")` (opens global composer) |
| **Products / Business "Add product"** | `:358,445,876,910` | `openComposer("product")` |
| **Product Edit (pencil)** | `:481` | opens `EditProductModal` (local `editId` useState) |
| **EditProfileModal → Save** | `:968` | `updateUserProfile(...)` (trims fields, strips website scheme) → toast; validates name required |
| **EditProfileModal → Skills/Certs Add/Remove** | `:952–966` | local `form` state; dedupe case-insensitive; Enter key adds |
| **EditProfileModal → Available toggle** | `:1054` | local form toggle |
| **EditBusinessModal → Save** | `:1117` | `updateUserBusiness(...)`; validates name; clamps `years ≥ 0`; strips website scheme |
| **EditBusinessModal → GST / Exporter toggles** | `:1217,1223` | local form toggles |
| **EditProductModal → Save** | `:524` | `updateProduct(id, {...})`; title required |
| **EditProductModal → Remove** | `:549` | `removeProduct(id)` → toast |

State: all modal open/close and drafts use local `useState`. Persisted mutations go through store actions (`updateUserProfile`, `updateUserBusiness`, `updateProduct`, `removeProduct`), which write to the in-memory store and `localStorage` (key `ub-store-v2`) and fire toasts. No network/API calls from the profile screen itself (Supabase sync only happens for posts/events elsewhere).

### `/profile/[username]` (EntityDetail)

| Element | Component | Behavior today |
| --- | --- | --- |
| **Back "Explore"** | entity-detail `:27` | link to `/explore` |
| **Share** | entity-actions `:21` | opens `ShareSheet` modal (local useState) |
| **Save / Saved** | entity-actions `:24` | `toggleEntityBookmark("profile:<id>")` in store → toast; button state reflects `bookmarks[key]` |
| **Report** | entity-actions `:28` | opens `ReportModal` (local useState) |
| **Connect** | `ConnectButton` (buttons.tsx `:14`) | `requestConnection(name)`; tri-state from `store.conn[name]`: none→Connect, requested→"Requested", connected→disabled "Connected"; toasts on change |
| **Message** | `MessageCTA` (entity-primary `:17`) | `startChatWith(name)` (finds/creates a conversation) then `router.push("/messages")` |

---

## 5. Derived & Computed Values

- **Slug** (`entities.ts:48–53`): `slugify(name)` → lowercase, non-alphanumerics → `-`, trim leading/trailing `-`. Used for the entity `id`, `slug`, `url` and for `generateStaticParams` / `findProfile` lookup.
- **Profile completion / strength** (`profile-screen.tsx:727–734`):
  `COMPLETION_BASE(72) + (about.length>40 ? 6:0) + (skills.length>=3 ? 4:0) + (certifications.length>=2 ? 4:0) + (business.blurb.length>20 ? 6:0) + (productCount>0 ? 8:0)`, then `Math.min(100, …)`. Drives the ProgressRing and suggestion chips.
- **Connections count** (`:725`): `1278 + Object.values(conn).filter(v => v==="connected").length`, then `toLocaleString("en-IN")`.
- **BusinessMetrics** (`computeBusinessMetrics`, `store.ts:262–297`):
  - catalogue = products whose `seller ∈ {userBusiness.name, userProfile.company, me.company}`.
  - `rating` = mean of DealReviews on catalogue products, rounded to 0.1, else null.
  - `responseMinutes` = mean of `responseSamples`; `responseLabel` via `formatResponseLabel` (`:239–247`): `<1`→"< 1 min", `<60`→"~N min", `<24h`→"~N hr", else "~N d"; null→"No data yet".
  - `responseRate` = `round(replied/(replied+missed)*100)`; 100 if none.
- **Product live rating** (`productLiveRating`, `store.ts:299–308`): mean of DealReviews for that productId (rounded 0.1) + count; falls back to product's own `rating` when no reviews.
- **catalogueReviews** (`profile-screen.tsx:714–718`): DealReviews whose `productId` belongs to products sold by `{business.name, profile.company}` → drives Reviews tab + badge.
- **Reviews average** (`ReviewsTab`, `:639–640`): mean of shown reviews' ratings, rounded 0.1.
- **`allMine` posts** (`:723–724`): store posts where `author.name === profile.name`, plus `seedMine` when `demoData` is on.
- **Avatar/initials**: `Avatar` derives initials from the `name`/`avatarName` prop (no photo field anywhere in profile).
- **`trustFromRating`** (`entities.ts:71`): `round(rating*20)` — used for business/product entities, NOT for profile (profile uses `person.trust` directly).
- **Website normalization** on save: `.replace(/^https?:\/\//, "")` in both edit modals.
- **Review date formatting**: `new Date(createdAt).toLocaleDateString("en-IN", { month:"short", year:"numeric" })`.

---

## 6. Relationships

- **Profile → Business (1:1)**: `userProfile.company` mirrors `userBusiness.name`. `updateUserBusiness` keeps them in sync (renaming the business updates `userProfile.company` and re-labels owned products' `seller`) (`store.ts:1476–1488`). On `/profile/[username]`, `Person.company` is a plain string (chip/subtitle only).
- **Profile → Products (1:many)**: ownership is by **seller-name match** (`seller ∈ {business.name, profile.company, "Unik Ventures"}`) — there is no owner id/foreign key today. Products live in `store.products`.
- **Product → Reviews (1:many)**: `DealReview.productId` → `Product.id`. Business rating aggregates reviews across owned products.
- **Profile → Posts (1:many)**: by **author name match** (`post.author.name === profile.name`) — again name-based, no id.
- **Profile → Connections**: `store.conn` is a `Record<personName, "none"|"requested"|"connected">` keyed by **name string**. Connect/Message on `/profile/[username]` operate on `entity.owner` (name).
- **Profile → Followers / Profile views / Leads / Analytics**: no relationship — all hardcoded display values.
- **Profile → Messaging**: Message CTA maps person name → conversation (`startChatWith`, keyed by name via `convPerson`).
- **Profile → Communities / Events / Courses**: none referenced from the profile screen or entity page (the "Community Builder" achievement is a static label only).
- **Achievements / Certifications / Skills**: skills & certifications are `string[]` on `userProfile`; achievements are a hardcoded component constant with no data backing.

---

## 7. Current Mock Data Inventory (Phase-2 removal checklist)

### In `frontend/src/lib/store.ts` (the live source for `/profile`)
- `defaultUserProfile()` — `store.ts:139–155` — seeds `userProfile` from `me` + hardcoded headline/about/phone/email/website/skills/certifications.
- `defaultUserBusiness()` — `store.ts:157–171` — seeds `userBusiness`.
- `seedDealReviews()` — `store.ts:173–204` — 3 fake reviews (dr1–dr3) from Sandeep/Priya/Kavya on `pr-own-1`/`pr-own-2`.
- `seedOwnProducts()` — `store.ts:207–237` — 2 fake owned products (`pr-own-1`, `pr-own-2`).
- `responseSamples: [32, 48, 18, 55, 27, 40]` — `store.ts:516` (and hydrate fallback `:613`) — fake reply latencies.
- `replyStats: { replied: 38, missed: 2, pending: {} }` — `store.ts:517` (hydrate fallback `:614–618`) — fake reply behavior.
- `conn` seeded to "connected" for all `people` (minus 3 suggested set to "none") — `store.ts:453–460` — drives Connections count.
- Persistence key `ub-store-v2` in `localStorage` — `store.ts:548`.

### In `frontend/src/lib/mock.ts` (source for `/profile/[username]` + defaults)
- `me` — `mock.ts:16–23` — the signed-in identity seed (name "Venu Kalyan", trust 92).
- `people` — `mock.ts:25–34` — 8 Person records (priya, arjun, kavya, rohan, ananya, vikram, neha, sandeep) that get `/profile/[username]` pages.
- `suggestions` — `mock.ts:402` (`[vikram, neha, rohan]`) — also part of `allPeople` for profile pages.
- `myPosts` — `mock.ts:118–139` — 2 seed posts (mp1, mp2) shown in Posts tab when `demoData` on (via `seedMine`, `profile-screen.tsx:82`).
- `Person` type — `mock.ts:6–14`.
- `Product` type — `mock.ts:154–166`.

### Hardcoded INSIDE `frontend/src/components/profile/profile-screen.tsx` (must be replaced)
- `COMPLETION_BASE = 72` — `:63`.
- `ACHIEVEMENTS` array (3 items) — `:65–69`.
- `ANALYTICS` array (8 items, fake counts) — `:71–80`.
- `seedMine` (from `myPosts`) — `:82`.
- Hero `TrustScore score={92}` — `:770`.
- Hero `TrustBadge level={5}` — `:771`.
- Hero `Verified` always-on — `:769`.
- "Joined Mar 2024" — `:785`.
- `STATS`: Followers "3.9k", Profile views "12.4k", Leads "47" — `:738–740`; Connections base `1278` — `:725`.
- AI summary bullet 3 (fixed) — `:122`; AI summary bullet 1 template — `:115`.
- Analytics copy "…leads 23% this month" — `:604`; "Only you can see this." — `:604`.
- ProductsTab "mine" filter also matches literal `"Unik Ventures"` — `:427`.

### Hardcoded INSIDE `frontend/src/components/entity/entity-detail.tsx` / adapters
- `entity-detail.tsx` itself has no mock data (pure presentational shell), BUT the profile entity it renders is built by:
- `profileEntity()` — `entities.ts:225–246` — hardcodes `cover`, `chips = [city, company]`, `stats = [Trust, City]`, and the templated `description`.
- `DEFAULT_COVER.profile` gradient — `entities.ts:62`.
- `findProfile` / `profileSlugs` / `allPeople` — `entities.ts:223, 276–279, 288` — resolve slugs against the mock `me`+`people`+`suggestions`.

---

### Notes on `store.ts` length
`store.ts` is 2030 lines; §3–§7 cover the profile-relevant slices (`userProfile`, `userBusiness`, `dealReviews`, `responseSamples`, `replyStats`, `products`, `conn`) and their actions. Non-profile slices (messaging, billing, communities, events, courses, admin config) are out of scope for this feature.
