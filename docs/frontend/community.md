# Community — Frontend Spec

> Scope: documents ONLY what the existing frontend code renders today. Source files:
> - `frontend/src/components/communities/communities-screen.tsx` (list screen)
> - `frontend/src/components/communities/community-card.tsx` (list cards/rows)
> - `frontend/src/components/communities/community-profile.tsx` (detail screen, ~819 lines, many inline sub-components)
> - `frontend/src/lib/mock.ts` (`Community` type + `communities` array)
> - `frontend/src/app/(app)/communities/page.tsx`, `frontend/src/app/(app)/community/[slug]/page.tsx` (routing)
> - Supporting: `frontend/src/lib/entities.ts` (`slugify`), `frontend/src/lib/store.ts` (join/bookmark client state), `frontend/src/components/actions/buttons.tsx` (`JoinButton`, `EnrollButton`)

## 1. Overview

The **Community** feature has two routes:

| Route | Page file | Component | Purpose |
|-------|-----------|-----------|---------|
| `/communities` | `frontend/src/app/(app)/communities/page.tsx` | `CommunitiesScreen` | List/discover screen. Page sets `metadata.title = "Communities"` and renders `<CommunitiesScreen />` with no props. |
| `/community/[slug]` | `frontend/src/app/(app)/community/[slug]/page.tsx` | `CommunityProfile` | Single-community detail screen. |

**Slug resolution** (`community/[slug]/page.tsx`):
- `slugify(name)` (from `frontend/src/lib/entities.ts:48`) lowercases the name and replaces non-alphanumeric runs with `-`, trimming leading/trailing dashes. Example: `"Surat Textile Exporters"` → `surat-textile-exporters`.
- `findRaw(slug)` (`page.tsx:7`) looks up a community where `slugify(c.name) === slug` **or** `c.id === slug`; returns `null` if none → `notFound()` (404).
- `generateStaticParams()` (`page.tsx:10`) pre-renders one page per community using `slugify(c.name)` — so 6 static community pages today.
- `generateMetadata()` sets `title = community.name ?? "Community"` and `description = community.blurb`.
- Note: this page imports `communities` and `slugify` **directly** and defines its own `findRaw`; it does NOT use `findCommunity`/`communityEntity` from `entities.ts` (those adapters exist but are unused by this route). The full raw `Community` object is passed to `CommunityProfile`.

The list screen and card links use `slugify(community.name)` for hrefs (`community-card.tsx:25,55`).

## 2. Screens & Sections

### 2.1 Communities LIST screen (`CommunitiesScreen`)

Reads `communities` and `joined` map from the store (`useStore`). Splits communities into:
- **joined** = `communities.filter(c => joinedMap[c.id])`
- **discover** = `communities.filter(c => !joinedMap[c.id])`

Layout:
- **Header**: title `"Communities"`, subtitle `"Knowledge, networking and trade — communities that produce value, not noise."`, and a **Create** button (`Plus` icon) → `openComposer("community")`.
- **Section "Your communities"** — `SectionHeader` sub = `` `${joined.length} joined` ``. If empty, `EmptyState` (title "No communities yet", description "Join a few below to see their updates here."). Otherwise a `card divide-y` list of `CommunityRow` items with `showActivity` and a `JoinButton`.
- **Section "Discover"** — `SectionHeader` sub = "Verified groups with active moderation". If empty, `EmptyState` (title "You're part of everything here 🎉"). Otherwise a 2-col grid of `CommunityCard` items each with a full-width `JoinButton`.

**`CommunityRow`** (`community-card.tsx:12`) shows: squircle `Avatar` seeded by name, name (link to `/community/{slug}`), line `"{members} members · {category}"`, and — when `showActivity` and `activity` present — a `Chip` displaying `community.activity` (hidden on mobile). Plus the passed `action` node.

**`CommunityCard`** (`community-card.tsx:43`) shows: gradient header bar using `community.grad`, squircle `Avatar`, name (link), line `"{members} members · {category}"` with a `Users` icon, and the passed `action` node.

### 2.2 Community DETAIL screen (`CommunityProfile`)

Receives one `community: Community`. Local client state: `share` (boolean, share sheet), `notify` (boolean, default `true`). Reads from store: `joined[community.id]`, `bookmarks["community:{id}"]`, and `posts`.

Computed at top: `trust = community.trust ?? 88`, `membership = community.membership ?? "Public"`, `feed = posts.slice(0, 4)`.

**Back link**: "← Communities" → `router.push("/communities")`.

**Hero / cover header** (`community-profile.tsx:153`):
- Gradient cover band using `community.grad`.
- Squircle `Avatar` (size 84) seeded by `community.name`.
- **Action buttons** (right): Join/Joined toggle, Open chat, Invite, Share, Notifications (bell) toggle, Bookmark/Save toggle. (See §4.)
- **Identity block**:
  - `community.name` + `Verified` badge + `TrustScore` (score = trust) + `TrustBadge level={4}` (hardcoded level 4).
  - Meta row: `"{members} members"` (Users icon); `"{online ?? '—'} online"` (success dot); membership line `"{type ?? 'Industry'} · {membership}"` with a Users icon when Public else a Lock icon; `"{location}"` (MapPin) only if `location`; `"Since {founded}"` (Clock) only if `founded`.
  - `community.blurb` paragraph, only if present.
- **Stats strip** (6 `StatTile`s): Members = `members`; Online now = `online ?? '—'`; Posts today = first number matched in `activity` via `activity?.match(/\d+/)?.[0] ?? "24"`; Events = `allEvents.length` (from mock `events`); Courses = `allCourses.length` (from mock `courses`); Trust = `trust`.

**Tabs** (`community-profile.tsx:230`) — a `Tabs` component with 12 tabs. Some carry a numeric `badge`:

| Tab id | Label | Badge | Sub-component |
|--------|-------|-------|---------------|
| overview | Overview | — | `Overview` |
| feed | Feed | — | `Feed` |
| members | Members | `ROSTER.length` (9) | `Members` |
| marketplace | Marketplace | — | `Marketplace` |
| learning | Learning | — | `Learning` |
| events | Events | `allEvents.length` (4) | `Events` |
| discussions | Discussions | `DISCUSSIONS.length` (5) | `Discussions` |
| jobs | Jobs | `JOBS.length` (4) | `Jobs` |
| mentorship | Mentorship | — | `Mentorship` |
| resources | Resources | — | `Resources` |
| analytics | Analytics | — | `Analytics` |
| about | About | — | `About` |

Also renders a `ShareSheet` (open bound to `share`), titled `community.name`, seeded by `community.id`.

#### Overview tab (`Overview`)
- **AI Community Center** card: `ProgressRing` showing `trust`; title "AI Community Center"; sub "Weekly summary, trending topics and buyer–supplier matching."; button "This week in 60s" → toast. Three hardcoded insight lines (each icon + text): "Export finance is the hottest topic — 3 threads trending"; "12 new RFQs posted · ₹2.4Cr in open trade leads"; "48 members joined this week, 6 verified businesses".
- **Pinned announcement** card: hardcoded text referencing meetup "Saturday, 4 PM" at `community.location ?? "the city hub"`.
- **Community chat / Channels** (`SectionCard`): grid of `CHANNELS` buttons (each name + icon; voice channel shows a live dot). "Open all" → `onChat`.
- **Trending topics** (`SectionCard`): chips from `TRENDING` array; each → toast.
- **Leadership & experts** (`SectionCard`): `MemberChip` for every `ROSTER` member whose role ≠ "Member".

#### Feed tab (`Feed`)
- A composer button "Share an update with {community.name}…" (Avatar seeded by `me.name`) → `openComposer("update")`.
- Renders `feed` (= `posts.slice(0,4)` from store) as `PostCard`s. **The feed is the global store posts, not community-scoped.**

#### Members tab (`Members`)
- Splits `ROSTER` into **Leadership** (role ≠ "Member") and **Members** (role === "Member"). Each rendered as `MemberRow`.
- **`MemberRow`**: Avatar; name + `Verified` badge if `person.verified`; sub `"{person.role} · {person.company}"`; role `Chip` (icon+colour from `ROLE_META`); optional `badge` chip; a "Message" button (hidden for self `me`) → `startChatWith(person.name)` + `router.push("/messages")`.
- **`MemberChip`** (used in Overview): Avatar, name, `person.company`, role chip.

#### Marketplace tab (`Marketplace`)
- Reads `products` from store, takes `.slice(0,4)`. Banner "Community marketplace" + "Post a listing" button → `openComposer("product")`. Renders `ProductCard`s. Product data is the global store products (not community-scoped).

#### Learning tab (`Learning`)
- Iterates `allCourses` (mock `courses`). Each card shows: gradient header (`c.grad`) with a cap icon, `c.title`, `"{c.mentor} · {c.duration} · {c.level}"`, `c.rating` (star), `"{c.learners} learners"`, `c.price`, and an `EnrollButton`.

#### Events tab (`Events`)
- Iterates `allEvents` (mock `events`), rendering `EventCard` for each. Not community-scoped.

#### Discussions tab (`Discussions`)
- Header "Discussions" + "Start a thread" → `openComposer("question")`. Lists `DISCUSSIONS`; each row: tag chip (colour from `DISC_TAG`), leading icon by tag (Pin/CheckCircle2/MessageSquare), `d.title`, sub `"{author} · {replies} replies · {time} ago"`, arrow. Row click → toast "Opening discussion…".

#### Jobs tab (`Jobs`)
- Header "Jobs & referrals" + "Post a job" → toast. 2-col grid of `JOBS`; each card: briefcase icon, type chip (colour from `JOB_TAG`), `j.role`, `"{company} · {location}"`, `j.pay`, and a button "Refer" (if type Referral) else "Apply" → toast.

#### Mentorship tab (`Mentorship`)
- Filters `ROSTER` to roles Mentor / Expert / Owner. Intro card "Mentorship program". Each mentor card: Avatar, name + Verified, `"{role} · {company}"`, "Book session" → toast, and "Message" → `startChatWith` + `router.push("/messages")`.

#### Resources tab (`Resources`)
- Lists `RESOURCES`; each row: kind-coloured icon (`RES_TAG`), `r.name`, `"{r.kind} · {r.size}"`, and a "Get" download button → toast.

#### Analytics tab (`Analytics`)
- 6 stat tiles (`cards` array): Members = `community.members`; Growth (30d) = "+8.4%"; Active today = `online ?? '—'`; Posts / week = "312"; Engagement = "27%"; Retention = "84%".
- "Member growth" bar chart from hardcoded `bars = [42,55,48,63,71,68,82,91]`, x-labels W1–W8.
- "Community health" card: text "strong ({trust}/100)" + hardcoded advisory paragraph.

#### About tab (`About`)
- **About this community**: `community.blurb`; 4 key/value cells: Type = `type ?? "Industry"`, Membership = `membership`, Location = `location ?? "Pan-India"`, Founded = `founded ?? "2021"`.
- **Community rules**: hardcoded ordered list `rules` (5 items).
- **Moderation**: hardcoded chips: "AI spam detection", "Approval on join", "Keyword filters", "Verified-first", "Audit logs", "Appeals".
- **Membership tiers**: "Free member" (Feed, discussions, events and marketplace access) and "Premium · ₹499/mo" (Exclusive courses, mentor sessions and priority event passes) — both hardcoded.

## 3. Frontend Data Model

### 3.1 `Community` (authoritative — `frontend/src/lib/mock.ts:366`)

| field | type | example | shown where / notes |
|-------|------|---------|---------------------|
| `id` | string | `"cm1"` | Store key for join/bookmark state; slug fallback. |
| `name` | string | `"Surat Textile Exporters"` | Title, avatar seed, slug source. |
| `members` | string | `"12.4k"` | Members stat/meta (pre-formatted string, not a number). |
| `category` | string | `"Textiles"` | Card sub-line; About/analytics. |
| `activity` | string _(optional)_ | `"34 new posts today"` | Row chip; "Posts today" stat parses first number from it. |
| `joined` | boolean _(optional)_ | `true` | Seeds store `joined[id]` at init (`store.ts:464`). |
| `grad` | string | `"from-emerald-500/30 to-teal-500/30"` | Cover/hero gradient classes. |
| `type` | string _(optional)_ | `"Industry"` | Membership meta line, About. Falls back to "Industry". |
| `blurb` | string _(optional)_ | `"A verified network of textile…"` | Hero paragraph, About, metadata description. |
| `trust` | number _(optional)_ | `91` | TrustScore/badge, ProgressRing, stats. Falls back to `88`. |
| `online` | string _(optional)_ | `"1.2k"` | "online"/"Online now"/"Active today". Falls back to "—". |
| `founded` | string _(optional)_ | `"2021"` | "Since {founded}", About. Falls back to "2021". |
| `location` | string _(optional)_ | `"Surat, Gujarat"` | MapPin meta, pinned announcement, About. Falls back to "Pan-India"/"the city hub". |
| `membership` | enum _(optional)_ | `"Approval Required"` | Union: `"Public" \| "Approval Required" \| "Invite Only" \| "Paid"`. Meta line + About. Falls back to "Public". |

The `communities` array (`mock.ts:383`) has **6 entries**: `cm1`–`cm6`. See §7 for values.

### 3.2 `Member` / roster (inline — `community-profile.tsx:57`)

`type Member = { person: Person; role: Role; badge?: string }` where `Role = "Owner" | "Admin" | "Moderator" | "Mentor" | "Expert" | "Member"`.

`const ROSTER: Member[]` (line 59) — 9 hardcoded members referencing `people`/`me`:

| person (from mock) | role | badge |
|--------------------|------|-------|
| `people.priya` | Owner | Founder |
| `people.ananya` | Mentor | Top Mentor |
| `people.arjun` | Admin | Verified Business |
| `people.sandeep` | Moderator | Top Contributor |
| `people.vikram` | Admin | Speaker |
| `people.kavya` | Expert | Industry Expert |
| `me` | Member | Premium |
| `people.neha` | Member | Verified |
| `people.rohan` | Member | _(none)_ |

`Person` shape (mock.ts:6): `name`, `role`, `company`, `city`, `verified?`, `trust?`, `mutuals?`. Fields displayed in member rows: `name`, `verified`, `role`, `company`.

`ROLE_META` (line 71): per-role `{ icon, cls }` styling — Owner/Admin/Moderator/Mentor/Expert/Member. Presentation only.

### 3.3 Channels (inline — `community-profile.tsx:80`)

`const CHANNELS: { name; icon; kind? }[]` — 10 items:

| name | kind |
|------|------|
| general | — |
| business | — |
| marketplace | — |
| hiring | — |
| events | — |
| learning | — |
| random | — |
| voice-lounge | voice |
| announcements | read-only |
| ask-ai | ai |

### 3.4 Discussions (inline — `community-profile.tsx:93`)

`const DISCUSSIONS: { title; author; replies; tag; time }[]` where `tag: "Pinned" | "Solved" | "Popular" | "Open"` — 5 items:

| title | author | replies | tag | time |
|-------|--------|---------|-----|------|
| Best practices for LC vs advance payment with new export buyers? | Arjun Mehta | 48 | Pinned | 2h |
| Which GST rate applies to job-work on cotton fabric? | Neha Gupta | 21 | Solved | 5h |
| Anyone using AI for catalogue photography? Share your stack | Kavya Reddy | 63 | Popular | 1d |
| Freight rates to Middle East — sudden 18% spike this week | Rohan Kulkarni | 34 | Open | 1d |
| Template: exporter code (IEC) application checklist | Sandeep Verma | 12 | Pinned | 3d |

`DISC_TAG` (line 518): tag → colour classes.

### 3.5 Jobs (inline — `community-profile.tsx:101`)

`const JOBS: { role; company; type; location; pay }[]` where `type: "Hiring" | "Referral" | "Internship" | "Remote"` — 4 items:

| role | company | type | location | pay |
|------|---------|------|----------|-----|
| Export Documentation Executive | Meraki Textiles | Hiring | Surat | ₹4–6 LPA |
| B2B Sales Lead | Mehta Precision Works | Hiring | Rajkot | ₹6–9 LPA |
| Performance Marketer (D2C) | Craftora | Remote | Remote | ₹8–12 LPA |
| Sourcing Intern | UrbanKart Retail | Internship | Indore | ₹15k/mo |

`JOB_TAG` (line 559): type → colour classes.

### 3.6 Resources (inline — `community-profile.tsx:108`)

`const RESOURCES: { name; kind; size; icon }[]` where `kind: "PDF" | "Video" | "Template" | "Scheme"` — 6 items:

| name | kind | size |
|------|------|------|
| Export Readiness Handbook 2026 | PDF | 3.2 MB |
| RFQ & quotation template (XLSX) | Template | 48 KB |
| MSME government schemes directory | Scheme | Updated Jul |
| Workshop replay: pricing for exports | Video | 42 min |
| GST compliance checklist | PDF | 1.1 MB |
| Buyer outreach email templates | Template | 64 KB |

`RES_TAG` (line 649): kind → colour classes.

### 3.7 Trending (inline — `community-profile.tsx:117`)

`const TRENDING: string[]` = `["#ExportFinance","#GSTUpdates","#TextileSourcing","#Hiring","#Freight","#AIforMSME","#PackagingDeals"]`.

### 3.8 Stats (computed inline)

Hero `stats` (`community-profile.tsx:134`): 6 `{ label, value }` — Members, Online now, Posts today, Events, Courses, Trust (values derived from `community` + mock array lengths; see §2.2).

Analytics `cards` (`community-profile.tsx:686`): 6 `{ label, value }` — Members, Growth (30d) "+8.4%", Active today, Posts / week "312", Engagement "27%", Retention "84%". Analytics `bars` = `[42,55,48,63,71,68,82,91]`.

### 3.9 About-tab literals

`rules: string[]` (line 729, 5 items); moderation chips (line 768, 6 strings); membership tiers "Free member" / "Premium · ₹499/mo" — all hardcoded inline.

### 3.10 Overview-tab literals

AI insight lines (3, line 276); pinned announcement text (line 297) — hardcoded inline.

### 3.11 Referenced external entities (rendered but not community-owned)

- `posts` / `FeedPost` (store; `store.ts:310`, base `Post` = `mock.ts:51`) → Feed tab.
- `products` / `Product` (store; `mock.ts:154`) → Marketplace tab.
- `events` / `EventItem` (`mock.ts:311`) → Events tab + Events count.
- `courses` / `Course` (`mock.ts:339`) → Learning tab + Courses count.
- `people` / `Person` (`mock.ts:25`) → members, mentorship.

## 4. Interactions & Actions

All actions are client-side/mock. There is no server mutation for community data; join/bookmark state lives in the Zustand store (`frontend/src/lib/store.ts`) and is not persisted to a backend for communities.

**List screen:**
- **Create** → `openComposer("community")` (opens a composer modal).
- **Join** (`JoinButton`, `buttons.tsx:46`) → `toggleJoin(id)`; label toggles "Join" ↔ "Joined" based on `joined[id]`.

**Detail hero:**
- **Join community / Joined** → `toggleJoin(community.id)` (`store.ts:1270`): flips `joined[id]`, toasts "Joined community" / "Left community". **No differentiation by membership model** — Public/Approval Required/Invite Only/Paid all just toggle immediately. `membership` only affects the displayed label/icon (Lock vs Users) and the About key/values; there is no approval flow, invite gate, or payment.
- **Open chat** → `openChat()` → toast "Opening {name} chat…". No navigation.
- **Invite** → toast "Invite link copied". No real link.
- **Share** → `setShare(true)` opens `ShareSheet` modal (seeded by community id).
- **Notifications (bell)** → toggles local `notify` state, toasts "Notifications muted"/"Notifications on". Not persisted.
- **Bookmark/Save** → `toggleEntityBookmark("community:{id}")` (`store.ts:1304`), toasts.

**Tabs:** client-side tab switching via the `Tabs` component (no route change).

**Overview:** "This week in 60s" → toast; channel buttons → toast "Opening #{name}…"; trending chips → toast; "Open all" → openChat.

**Feed:** composer button → `openComposer("update")`; `PostCard` has its own like/comment/share behaviour.

**Members / Mentorship:** "Message" → `startChatWith(person.name)` then `router.push("/messages")` — the one real navigation to another route. "Book session" (mentorship) → toast.

**Marketplace:** "Post a listing" → `openComposer("product")`.

**Learning:** `EnrollButton` → `toggleEnroll(id)` (store), toasts.

**Discussions:** "Start a thread" → `openComposer("question")`; rows → toast.

**Jobs:** "Post a job" → toast; per-job "Apply"/"Refer" → toast.

**Resources:** "Get" → toast "Downloading …". No file.

## 5. Derived & Computed Values

- **Slug**: `slugify(community.name)` (`entities.ts:48`) — used for URLs, `generateStaticParams`, and `findRaw` matching (also matches on raw `id`).
- **Join state**: `joined[community.id]` boolean from store; seeded at store init from `community.joined` (`store.ts:464` `joined[c.id] = !!c.joined`).
- **Bookmark state**: key `` `community:${community.id}` `` in `bookmarks` map.
- **`trust`**: `community.trust ?? 88`.
- **`membership`**: `community.membership ?? "Public"`.
- **`feed`**: `posts.slice(0, 4)` (store posts).
- **"Posts today" stat**: `community.activity?.match(/\d+/)?.[0] ?? "24"` — extracts first integer substring from the `activity` string.
- **Events / Courses counts**: `allEvents.length` (4) / `allCourses.length` (4) — array lengths, not per-community.
- **`members` / `online`**: displayed as-is (already human-formatted strings like "12.4k", "1.2k").
- **Trust visualization**: `TrustScore`, `TrustBadge level={4}` (hardcoded), `ProgressRing value={trust}`.
- **Membership icon**: `membership === "Public" ? Users : Lock`.
- **Roster partitions**: leaders = role ≠ "Member"; members = role === "Member"; mentors = role ∈ {Mentor, Expert, Owner}.

## 6. Relationships

Today these are UI associations only (no FK/schema); this is the intended relational shape for Phase 2:

- **Community → Members (Person)**: `ROSTER` maps community members to `people`/`me` with a `role` (Owner/Admin/Moderator/Mentor/Expert/Member) and optional `badge`. Currently the SAME hardcoded roster is shown for every community. Members are `Person` records (which carry `company`, so a member implicitly links to a business).
- **Community → Posts (feed)**: rendered from global store `posts` (`FeedPost`), sliced to 4 — not yet scoped per community. (Store composer supports `targetCommunityIds`, `store.ts:926`, hinting posts→communities is planned.)
- **Community → Events / Courses / Products**: rendered from global mock `events` / `courses` / store `products`; not scoped per community.
- **Community → Discussions / Jobs / Resources**: entirely local hardcoded arrays, no link to `Community` fields.
- **Community → Moderators/Leadership**: derived subset of `ROSTER` (role ≠ Member).
- **Community → Category**: `community.category` (free string, e.g. Textiles, Manufacturing).
- **Community → Location**: `community.location` (free string, e.g. "Surat, Gujarat", "Pan-India").
- **Community → Membership model**: `community.membership` enum (no behavioural link yet).

## 7. Current Mock Data Inventory (Phase 2 removal checklist)

**A. Canonical community data — `frontend/src/lib/mock.ts`**
- `Community` type — `mock.ts:366-381`.
- `communities` array (6 rows, `cm1`–`cm6`) — `mock.ts:383-390`. Full field set per row:
  - `cm1` Surat Textile Exporters — 12.4k, Textiles, "34 new posts today", joined, type Industry, trust 91, online 1.2k, founded 2021, Surat Gujarat, **Approval Required**, +blurb.
  - `cm2` MSME Manufacturers Hub — 21.2k, Manufacturing, "12 new posts today", joined, type Association, trust 88, online 2.4k, founded 2020, Pan-India, **Public**, +blurb.
  - `cm3` Hyderabad Business Network — 6.8k, Local, "Meetup this Saturday", joined, type Location, trust 86, online 540, founded 2022, Hyderabad Telangana, **Public**, +blurb.
  - `cm4` D2C Brand Builders — 9.6k, E-commerce, (no activity, not joined), type Interest, trust 84, online 820, founded 2022, Pan-India, **Public**, +blurb.
  - `cm5` SaaS Founders India — 8.1k, Technology, (not joined), type Startup, trust 90, online 1.1k, founded 2021, Pan-India, **Approval Required**, +blurb.
  - `cm6` Women Entrepreneurs of India — 15.3k, Community, (not joined), type Mentorship, trust 93, online 1.6k, founded 2020, Pan-India, **Approval Required**, +blurb.
- Related mock arrays consumed by the detail screen: `people` (`mock.ts:25`), `me` (`mock.ts:16`), `events` (`mock.ts:330`), `courses` (`mock.ts:351`). Store-backed: `posts`, `products`.

**B. Inline hardcoded data — `frontend/src/components/communities/community-profile.tsx`** (must be replaced with real, per-community data)
- `ROSTER` (9 members) — line 59. *Same roster for all communities.*
- `ROLE_META` — line 71 (styling; can stay in UI).
- `CHANNELS` (10) — line 80.
- `DISCUSSIONS` (5) — line 93.
- `JOBS` (4) — line 101.
- `RESOURCES` (6) — line 108.
- `TRENDING` (7) — line 117.
- Hero `stats` (6) — line 134 (some values hardcoded: "24", Events/Courses counts).
- Overview AI insight lines (3) — line 276; pinned announcement text — line 297.
- `Analytics` `bars` + `cards` (growth "+8.4%", posts/week "312", engagement "27%", retention "84%") — lines 685-693; health advisory text — line 718.
- `About` `rules` (5) — line 729; moderation chips (6) — line 768; membership tiers ("Free member", "Premium · ₹499/mo") — lines 778-787.
- `DISC_TAG` (518), `JOB_TAG` (559), `RES_TAG` (649) — tag→colour maps (UI-only).

**C. List screen — `frontend/src/components/communities/communities-screen.tsx`**
- No inline data; header/subtitle/empty-state copy strings are hardcoded (lines 22-24, 36-37, 49, 51). Data comes from store `communities` + `joined`.

**D. Client state — `frontend/src/lib/store.ts`** (currently local, must become DB-backed)
- `joined: Record<string, boolean>` seeded from `community.joined` (`store.ts:462-464,481`); `toggleJoin` (`store.ts:1270`).
- `bookmarks` with key `community:{id}`; `toggleEntityBookmark` (`store.ts:1304`).
- Detail-local, non-persisted: `notify` state; `share` (ShareSheet visibility).
