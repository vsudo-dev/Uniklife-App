# Events — Frontend Spec

> Scope: documents ONLY what the existing frontend code renders today. Field names, types and example values are taken verbatim from the source. Inline hardcoded arrays inside `event-detail.tsx` are captured as first-class entities because they must become DB tables in Phase 2.

## 1. Overview

The Events feature is a two-route section of the Next.js `(app)` route group:

| Route | Page file | Renders | Data source |
| --- | --- | --- | --- |
| `/events` | `frontend/src/app/(app)/events/page.tsx` | `EventsScreen` (`frontend/src/components/events/events-screen.tsx`) | `useStore((s) => s.events)` — the Zustand store, seeded from the mock `events` array |
| `/event/[slug]` | `frontend/src/app/(app)/event/[slug]/page.tsx` | `EventDetail` (`frontend/src/components/events/event-detail.tsx`) | Server-side lookup of the mock `events` array by slug |

- The list route shows a hero banner plus a grid of upcoming events (rendered via `EventCard`, `frontend/src/components/events/event-card.tsx`).
- The detail route is a static, pre-rendered page (`generateStaticParams`) with a hero and an 8-tab experience.
- The `EventItem` type and the seed `events` array live in `frontend/src/lib/mock.ts:311-335`. `slugify` lives in `frontend/src/lib/entities.ts:48-53`.
- The detail page is heavily "synthesized": Agenda, Speakers, Networking matches, Sponsors, Resources, community channels, and organizer analytics are all hardcoded constants inside `event-detail.tsx` (lines 55-94) and are NOT part of the `EventItem` data model.

Routing detail (`event/[slug]/page.tsx:7-8`):
```ts
const findRaw = (slug) => events.find((e) => slugify(e.title) === slug || e.id === slug) ?? null;
```
A slug matches either `slugify(title)` OR the raw `id`. `generateStaticParams` emits only `slugify(title)` params. Unmatched slugs call `notFound()`. `generateMetadata` sets `title = e.title` and `description = e.about`.

## 2. Screens & Sections

### 2.1 Events List screen — `/events` (`events-screen.tsx`)

**Hero banner** (`events-screen.tsx:16-27`)
- Title: `"Business events"` (hardcoded).
- Subtitle: `"Summits, expos, meetups and webinars — meet your next partner in person."` (hardcoded).
- CTA button: **"Host an event"** (`CalendarPlus` icon) → `openComposer("event")`.

**"Upcoming" section header** (`events-screen.tsx:29-32`)
- Title: `"Upcoming"` (hardcoded).
- Subtitle is conditional on how many events the user has registered for:
  - If `registeredCount > 0`: `` `${registeredCount} registered · curated for you` ``
  - Else: `"Curated for your industry and city"`

**Events grid** (`events-screen.tsx:33-37`)
- Responsive grid (`sm:grid-cols-2`) mapping every `event` in the store to an `<EventCard variant="full">`.
- No filters, no tabs, no search, no empty state are rendered on this screen (if `events` is empty the grid is simply empty).

**EventCard (full variant)** (`event-card.tsx:48-77`) — one card per event shows:
- Date badge: `event.day` (large) + `event.month` (uppercase).
- Title (links to `/event/${slugify(event.title)}`).
- `by {event.host}`.
- Chip 1: `Globe`+`"Online"` if `mode === "Online"`, else `MapPin`+`event.city`.
- Chip 2: `Users` + `` `${event.attendees} going` ``.
- `<RegisterButton id={event.id} full>` and a **"Details"** button (which only fires a toast `"Event details coming soon"` — it does NOT navigate; navigation is via the title link).

**EventCard (compact variant)** (`event-card.tsx:31-46`) — used elsewhere (e.g. insights rail), not on the events screen itself, but reads the same fields: date badge, title link, and `` `{Online|city} · {attendees} going` ``.

### 2.2 Event Detail screen — `/event/[slug]` (`event-detail.tsx`)

**Back link** (`event-detail.tsx:125-127`): `ArrowLeft` + "Events" → `router.push("/events")`.

**Hero card** (`event-detail.tsx:130-192`)
- Gradient banner with a floating date tile: `event.day` (large), `event.month` (uppercase).
- Category chip overlaid on banner — only if `event.category` is set.
- Title `event.title`.
- Host line: `Avatar(event.host)` + "by" + `event.host` + `Verified` badge (verified badge is always shown, hardcoded).
- "You're registered" chip (`BadgeCheck`) — shown only when the user is registered for this event id.
- Meta row (`:156-161`):
  - `CalendarDays` → `` `{event.day} {event.month} · {event.time ?? "TBA"} {event.timezone}` ``
  - `Globe`/`MapPin` → `"Online event"` if online, else `event.venue ?? event.city`
  - `Users` → `` `{event.seatsLeft ?? "—"} seats left of {event.capacity ?? "—"}` ``
  - `IndianRupee` → `"Free entry"` if `price === "Free"`, else `event.price`
- Action row (`:164-184`) — see section 4.
- Stats row (`:186-190`): 6 `StatTile`s — see section 5.

**Tabs** (`event-detail.tsx:194-205`) — 8 tabs via `<Tabs>`; some carry a numeric badge:

| Tab id | Label | Badge | Component |
| --- | --- | --- | --- |
| `overview` | Overview | — | `Overview` |
| `agenda` | Agenda | `AGENDA.length` (6) | `Agenda` |
| `speakers` | Speakers | `SPEAKERS.length` (4) | `Speakers` |
| `networking` | Networking | — | `Networking` |
| `marketplace` | Marketplace | — | `Marketplace` |
| `community` | Community | — | `Community` |
| `resources` | Resources | — | `Resources` |
| `organizer` | Organizer | — | `Organizer` |

**Overview tab** (`event-detail.tsx:222-314`)
- **AI event assistant** card: 3 hardcoded action chips — "Summarize the agenda", "Who should I meet?", "Prep my meetings" — each fires an `ai` toast with a hardcoded `note`.
- **About this event** card: renders `event.about`.
- **Details** card: 6 rows (`details[]`, `:223-230`):
  - Date & time: `` `{day} {month} · {time ?? "TBA"} {timezone ?? ""}` ``
  - Online/Venue: `"Link shared on registration"` if online, else `event.venue ?? event.city ?? "TBA"`
  - Capacity: `` `{capacity ?? "—"} · {seatsLeft ?? "—"} left` ``
  - Price: `event.price ?? "Free"`
  - Registration: `"Closes 24h before start"` (hardcoded)
  - Organizer: `event.host`
- **What you'll get** card: 4 hardcoded perks — "Curated 1:1 meetings", "Qualified leads", "Attendance certificate", "Lifelong community".
- **Sponsors & partners** card: maps `SPONSORS[]` → avatar + name + `"{tier} sponsor"`.

**Agenda tab** (`event-detail.tsx:326-361`)
- Header "Day 1" (hardcoded — single day only).
- Timeline of `AGENDA[]` items: `time`, `tag` chip (colored by `TAG_CLS`), `title`, `speaker` (`Mic`), `room` (`MapPin`), and two no-op buttons "Add to agenda" / "Remind me" (toasts).

**Speakers tab** (`event-detail.tsx:365-396`)
- Grid of `SPEAKERS[]`: avatar, `person.name` + `Verified` (if `person.verified`), `"{person.role} · {person.company}"`, `topic` chip.
- Buttons per speaker: **Book meeting** → `onBook(name)` (opens BookingModal); **Message** → `startChatWith` + `/messages`; **Profile** → `/profile/${slugify(person.name)}`.

**Networking tab** (`event-detail.tsx:407-462`)
- **AI matchmaking** banner + **"Share my card"** button → opens CardModal.
- Maps `MATCHES[]`: `ProgressRing(score)`, avatar, `person.name` + `Verified`, `"{role} · {company}"`, `type` chip (colored by `MATCH_CLS`), `reasons[]` chips.
- Buttons per match: `<ConnectButton name>`; **Schedule meeting** → `onBook(name)`.
- Footer note: "Nearby attendees appear here live once you check in on the day." (static).

**Marketplace tab** (`event-detail.tsx:466-503`)
- "Sponsor booths & offers" banner + **"Share card"** → CardModal.
- Maps `SPONSORS[]`: avatar + name + `blurb` + **"Visit booth"** button (toast `Lead sent to {name}`).
- "Featured products": first 4 products from the store (`useStore((s) => s.products).slice(0,4)`) via `<ProductCard>`. (Products belong to the Marketplace feature, not Events.)

**Community tab** (`event-detail.tsx:507-544`)
- Banner: `"{event.title} community"` + **"Join community"** (toast).
- Channel chips: maps `CHANNELS[]` (8 hardcoded strings), each a toast `Opening #{c}…`. Icons vary: `Megaphone` for `announcements`, `Sparkles` for `ask-ai`, `Video` for `live`, else `Hash`.
- "Community feed": first 2 posts from the store (`useStore((s) => s.posts).slice(0,2)`) via `<PostCard>`. (Posts belong to the Feed feature.)

**Resources tab** (`event-detail.tsx:548-585`)
- List of `RESOURCES[]`: icon, `name`, `"{kind} · {size}"`, **"Get"** download button (toast).
- **Attendance certificate** card: "QR-verified, blockchain-ready — issued after check-in." + **"Verify"** button (toast). All static.

**Organizer tab** (`event-detail.tsx:589-633`)
- 6 stat tiles (`cards[]`, `:590-597`): Registrations = `event.attendees`; Checked in = `"0"`; Leads = `"184"`; Cards shared = `"612"`; Revenue = `"₹11.2L"`; Feedback = `"4.8★"`. (All hardcoded except Registrations.)
- **Dynamic check-in QR** card: "Open scanner" + "Export" buttons (toasts). Static copy.
- **Broadcast to registrants** card: "Send announcement" button (toast `Announcement sent to 1,240 registrants` — hardcoded count).

**Modals** (mounted at detail root):
- `ShareSheet` — title `event.title`, seed `event.id`.
- `BookingModal` — sub `` `1:1 at {event.title} with {booking}` ``.
- `CardModal` — the current user's digital business card (uses `me`).

## 3. Frontend Data Model

### Event (`EventItem`) — `frontend/src/lib/mock.ts:311-328`
The authoritative persisted entity. Optional fields marked ✓.

| field | type | example value | optional | shown where / notes |
| --- | --- | --- | --- | --- |
| `id` | string | `"e1"` | | Store key for `registered`, bookmark key `event:{id}`, share seed, slug fallback |
| `day` | string | `"24"` | | Date tile / badge (string, not number — note `"02"` in e4) |
| `month` | string | `"Jul"` | | Date tile (rendered uppercase) |
| `title` | string | `"MSME Export Summit 2026"` | | Hero title, card title, slug source, modals |
| `host` | string | `"FIEO × Uniklife"` | | "by {host}", Organizer detail, Contact organizer chat target |
| `mode` | `"Online" \| "In-person"` | `"In-person"` | | Drives Online-vs-venue branching everywhere |
| `city` | string | `"Mumbai"` | ✓ | Card chip, venue fallback (absent for online e3) |
| `attendees` | string | `"1,240"` | | "{attendees} going", Registered/Registrations stat (pre-formatted string) |
| `time` | string | `"10:00 AM – 6:00 PM"` | ✓ | Meta row, details; falls back to `"TBA"` |
| `timezone` | string | `"IST"` | ✓ | Appended after time |
| `venue` | string | `"Jio World Convention Centre, BKC, Mumbai"` | ✓ | Venue line (in-person); falls back to `city` |
| `price` | string | `"₹999"` / `"Free"` | ✓ | Price stat & details; `"Free"` triggers "Free entry"; falls back to `"Free"` |
| `capacity` | string | `"1,500"` / `"Unlimited"` | ✓ | "seats left of {capacity}"; falls back to `"—"` |
| `seatsLeft` | string | `"260"` / `"—"` | ✓ | "Seats left" stat; falls back to `"—"` |
| `category` | string | `"Conference"` | ✓ | Hero banner chip (hidden if absent) |
| `about` | string | `"India's flagship gathering…"` | ✓ | About card, page meta description |

Distinct `category` values in seed data: `Conference`, `Networking`, `Webinar`, `Expo`. Distinct `mode`: `In-person`, `Online`.

### Person — `frontend/src/lib/mock.ts:6-14`
Referenced by Speakers, Networking matches, and the business card. Not owned by Events but linked.

| field | type | example value | optional | notes |
| --- | --- | --- | --- | --- |
| `name` | string | `"Ananya Iyer"` | | Also the identity key used by `startChatWith`, `ConnectButton`, slug for profile link |
| `role` | string | `"Principal Mentor"` | | "{role} · {company}" |
| `company` | string | `"ScaleUp Studio"` | | |
| `city` | string | `"Bengaluru"` | | Shown on business card as "{city}, India" |
| `verified` | boolean | `true` | ✓ | Gates the `Verified` badge |
| `trust` | number | `96` | ✓ | Shown on business card ("Trust {trust}") |
| `mutuals` | number | `23` | ✓ | Not used in Events screens |

### AgendaItem — inline `AGENDA` (`event-detail.tsx:57-64`)
6 hardcoded items. Single day ("Day 1").

| field | type | example value | notes |
| --- | --- | --- | --- |
| `time` | string | `"10:00"` | Also the React key (must be unique) |
| `title` | string | `"Opening keynote — the ₹1Cr export playbook"` | |
| `speaker` | string | `"Priya Sharma · Arjun Mehta"` | Free text, may be several names or e.g. "All attendees", "120+ suppliers" |
| `room` | string | `"Main Hall"` | |
| `tag` | string | `"Keynote"` | One of Keynote / Panel / Networking / Workshop / Expo (colored via `TAG_CLS`) |

### Speaker — inline `SPEAKERS` (`event-detail.tsx:66-71`)
4 items; each references a `Person` from `people`.

| field | type | example value | notes |
| --- | --- | --- | --- |
| `person` | Person | `people.ananya` | Provides name/role/company/verified |
| `topic` | string | `"Export finance & GTM"` | Speaker's talk topic chip |

### NetworkingMatch — inline `MATCHES` (`event-detail.tsx:73-79`)
4 items; each references a `Person`.

| field | type | example value | notes |
| --- | --- | --- | --- |
| `person` | Person | `people.sandeep` | |
| `score` | number | `94` | Smart Match Score, rendered in `ProgressRing` |
| `type` | `"Supplier match" \| "Buyer match" \| "Investor match" \| "Mentor match"` | `"Buyer match"` | Colored via `MATCH_CLS`; "Investor match" defined but unused in seed data |
| `reasons` | string[] | `["Sources your category","Same city goals","Trust 90"]` | Rendered as chips |

### Sponsor — inline `SPONSORS` (`event-detail.tsx:81-85`)
3 items. Used on Overview (tier) and Marketplace (blurb) tabs.

| field | type | example value | notes |
| --- | --- | --- | --- |
| `name` | string | `"ClearBooks"` | |
| `tier` | string | `"Title"` | Title / Gold / Silver — shown as "{tier} sponsor" |
| `blurb` | string | `"GST & accounting for MSMEs"` | Shown on Marketplace booth card |

### Resource — inline `RESOURCES` (`event-detail.tsx:87-92`)
4 items.

| field | type | example value | notes |
| --- | --- | --- | --- |
| `name` | string | `"Event agenda & floor map"` | |
| `kind` | string | `"PDF"` | PDF / Slides / Template / Video |
| `size` | string | `"1.4 MB"` | Free text (one value is "Available Aug 3") |
| `icon` | LucideIcon | `FileText` | Presentational only (`FileText`, `Presentation`, `Play`) — not persistable data |

### CommunityChannel — inline `CHANNELS` (`event-detail.tsx:94`)
Array of 8 bare strings: `general`, `announcements`, `networking`, `marketplace`, `questions`, `support`, `live`, `ask-ai`. No object shape — just names.

### OrganizerStat — inline `cards` (`event-detail.tsx:590-597`)
6 label/value pairs (metrics dashboard). Only "Registrations" is real (`event.attendees`); the rest are hardcoded.

| label | value (source) |
| --- | --- |
| Registrations | `event.attendees` |
| Checked in | `"0"` |
| Leads | `"184"` |
| Cards shared | `"612"` |
| Revenue | `"₹11.2L"` |
| Feedback | `"4.8★"` |

### Additional inline UI-only collections (no persisted fields, but hardcoded today)
- **AI assistant actions** (`:240-244`): `{label, note}` × 3 (Overview tab).
- **"What you'll get" perks** (`:280-284`): `{icon, t}` × 4 (Overview tab).
- **Hero stats** (`:109-116`): derived, see section 5.
- **Business card** (`CardModal`, `:637-672`): reads `me` (a `Person`) + literal strings "Unik Ventures business profile".

## 4. Interactions & Actions

### Events list (`events-screen.tsx` / `event-card.tsx`)
| Element | Action | Type |
| --- | --- | --- |
| "Host an event" | `openComposer("event")` — opens global create composer | real client state |
| EventCard title | `<Link>` to `/event/{slug}` | navigation |
| EventCard "Register" | `<RegisterButton>` → `toggleRegister(id)` (store) | real client state + toast |
| EventCard "Details" | `toast("Event details coming soon")` | **no-op** (does not navigate) |

### Event detail hero (`event-detail.tsx:164-184`)
| Element | Action | Type |
| --- | --- | --- |
| Back "Events" | `router.push("/events")` | navigation |
| `<RegisterButton id={event.id}>` | `toggleRegister(id)` → toggles `registered[id]`, toast "Registered — see you there!" / "Registration cancelled" | real client state |
| "Add to calendar" | `toast("Added to your calendar")` | **no-op** |
| "Contact organizer" | `startChatWith(event.host)` + `router.push("/messages")` | real (opens chat) |
| "Event chat" | `toast("Opening event chat…")` | **no-op** |
| "Invite" | `toast("Invite link copied")` | **no-op** (no real copy) |
| "Share" | `setShare(true)` → opens `ShareSheet` | real client state |
| Bookmark toggle | `toggleEntityBookmark("event:{id}")`, toast | real client state |

### Tab-level actions
| Tab | Element | Action | Type |
| --- | --- | --- | --- |
| Overview | 3 AI action chips | `toast("Unik AI: {note}", "ai")` | **no-op** |
| Agenda | "Add to agenda" | `toast("Added to your agenda")` | **no-op** |
| Agenda | "Remind me" | `toast("Reminder set")` | **no-op** |
| Speakers | "Book meeting" | `setBooking(name)` → `BookingModal` | real client state |
| Speakers | "Message" | `startChatWith(name)` + `/messages` | real |
| Speakers | "Profile" | `router.push("/profile/{slug}")` | navigation |
| Networking | "Share my card" | `setCard(true)` → `CardModal` | real client state |
| Networking | `<ConnectButton>` | store connect action | real |
| Networking | "Schedule meeting" | `setBooking(name)` | real client state |
| Marketplace | "Share card" | `setCard(true)` | real client state |
| Marketplace | "Visit booth" | `toast("Lead sent to {name}")` | **no-op** |
| Community | "Join community" | `toast("Joined the event community 🎉")` | **no-op** |
| Community | channel chips | `toast("Opening #{c}…")` | **no-op** |
| Resources | "Get" | `toast("Downloading {name}…")` | **no-op** |
| Resources | "Verify" | `toast("Certificate issues after you check in")` | **no-op** |
| Organizer | "Open scanner" | `toast("Opening live check-in scanner…")` | **no-op** |
| Organizer | "Export" | `toast("Attendee report exported (CSV)")` | **no-op** |
| Organizer | "Send announcement" | `toast("Announcement sent to 1,240 registrants")` | **no-op** |
| CardModal | "Share card" | `toast("Card shared")` + close | **no-op** |
| CardModal | "Save" | `toast("Saved to your wallet")` | **no-op** |

### Client state (`useState`) in `EventDetail`
- `share: boolean` — ShareSheet open (`:103`)
- `booking: string | null` — selected person name for BookingModal (`:104`)
- `card: boolean` — CardModal open (`:105`)

### Persistent store state consumed
- `registered: Record<string, boolean>` — per-event registration (store, `:363`; `toggleRegister` `:1276`).
- `bookmarks: Record<string, boolean>` — keyed `event:{id}` (store; `toggleEntityBookmark` `:1304`).
- Tab selection is internal to the `<Tabs>` component (not persisted here).

## 5. Derived & Computed Values

- **Slug** — `slugify(event.title)` (`entities.ts:48-53`): lowercase → non-alphanumerics to `-` → trim leading/trailing `-`. Example: `"MSME Export Summit 2026"` → `"msme-export-summit-2026"`. Used for URLs and profile links.
- **Slug resolution** — `slugify(e.title) === slug || e.id === slug` (`page.tsx:8`); unmatched → `notFound()`.
- **`registeredCount`** (`events-screen.tsx:12`): `events.filter((e) => registered[e.id]).length` — drives the "Upcoming" subtitle.
- **`online`** (`event-detail.tsx:107`): `event.mode === "Online"` — branches venue/icon/label everywhere.
- **`bookKey`** (`:101`): `` `event:${event.id}` `` — the bookmark store key.
- **Hero stats array** (`:109-116`): Registered = `event.attendees`; Seats left = `event.seatsLeft ?? "—"`; Sessions = `` `${AGENDA.length}` `` (6); Speakers = `` `${SPEAKERS.length}` `` (4); Matches = `` `${MATCHES.length}` `` (4); Price = `event.price ?? "Free"`.
- **Meta "seats left of capacity"** (`:159`): `` `{seatsLeft ?? "—"} seats left of {capacity ?? "—"}` `` — string interpolation only, no numeric math (all are strings, incl. `"260"`, `"Unlimited"`).
- **Fallback strings**: `time ?? "TBA"`, `venue ?? city ?? "TBA"`, `price ?? "Free"`, `capacity/seatsLeft ?? "—"`.
- **Price display rule**: `price === "Free" ? "Free entry" : price` (hero) and `price ?? "Free"` (stats/details).
- **`registeredCount` subtitle & "You're registered" chip** are the only registration-driven UI.

Note: there is no real date parsing, seat arithmetic, or status computation ("Sessions"/"Speakers"/"Matches" counts come from the lengths of hardcoded arrays, not from the event).

## 6. Relationships

An `Event` links to other entities as follows:

- **Host / Organizer** → `event.host` is a free-text string (e.g. `"FIEO × Uniklife"`), NOT a `Person`/entity reference. It is used as the chat target for "Contact organizer" (`startChatWith(event.host)`) and shown in the Organizer detail. No FK today.
- **City / Venue** → `event.city` and `event.venue` are free-text strings, not references to a city/venue entity.
- **Category** → `event.category` free-text string (Conference/Networking/Webinar/Expo). Not an FK.
- **Speakers** (`SPEAKERS`) → reference real `Person` records from `people` (`mock.ts:25-34`) plus a per-event `topic`. Hardcoded, not linked to the specific event.
- **Networking matches** (`MATCHES`) → reference `Person` records + `score`/`type`/`reasons`. Hardcoded.
- **Sponsors** (`SPONSORS`) → free-text `name`/`tier`/`blurb`; no reference to a company/business entity.
- **Agenda / Resources / Channels / Organizer stats** → entirely hardcoded, not linked to the event id.
- **Attendees** → represented ONLY as the pre-formatted string `event.attendees` (e.g. `"1,240"`) and the current user's own `registered[id]` boolean. There is NO attendee list, no attendee avatars entity, no per-user attendee records.
- **Current user** → `me` (`mock.ts:16-23`) used by the CardModal (digital business card).
- **Cross-feature borrows** (not Event-owned, pulled live from the store): Marketplace tab shows `products.slice(0,4)`; Community tab shows `posts.slice(0,2)`.

## 7. Current Mock Data Inventory (Phase 2 removal checklist)

**Canonical mock data (`frontend/src/lib/mock.ts`):**
- `EventItem` type — `mock.ts:311-328`
- `events` seed array (4 events e1–e4) — `mock.ts:330-335`
- `Person` type — `mock.ts:6-14`
- `me` (current user) — `mock.ts:16-23`
- `people` (8 people referenced by speakers/matches) — `mock.ts:25-34`

**Store wiring (`frontend/src/lib/store.ts`):**
- `events: EventItem[]` state field — `store.ts:356`; initialized `[]` at `:475`; seeded from mock via `seedEvents` (imported `:9`) at `:1532` (`events: [...seedEvents]`), unioned by `title` at `:1559` / `:1642`.
- `registered` / `bookmarks` state — `store.ts:363,366`; `toggleRegister` `:1276-1280`; `toggleEntityBookmark` `:1304-1308`.
- Event creation path (`openComposer("event")`) prepends to `s.events` and calls `persistEventToSupabase` — `store.ts:963-988`, insert at `:1183`.

**Inline hardcoded arrays inside `frontend/src/components/events/event-detail.tsx` (must become tables/seed data):**
- `AGENDA` (6 agenda items) — `event-detail.tsx:57-64`
- `SPEAKERS` (4 speakers) — `event-detail.tsx:66-71`
- `MatchType` union + `MATCHES` (4 networking matches) — `event-detail.tsx:73-79`
- `SPONSORS` (3 sponsors) — `event-detail.tsx:81-85`
- `RESOURCES` (4 resources) — `event-detail.tsx:87-92`
- `CHANNELS` (8 channel names) — `event-detail.tsx:94`
- Organizer `cards` stats (6, mostly hardcoded metrics) — `event-detail.tsx:590-597`
- Overview AI-assistant actions (3) — `event-detail.tsx:240-244`
- Overview "What you'll get" perks (4) — `event-detail.tsx:280-284`
- Overview `details` rows incl. literal "Closes 24h before start" — `event-detail.tsx:223-230`
- CardModal literals ("Unik Ventures business profile", etc.) — `event-detail.tsx:637-672`

**Hardcoded copy on the list screen (`events-screen.tsx`):** hero title/subtitle (`:19-21`), section header strings (`:30-31`).

**Cross-feature data shown but owned elsewhere:** `products` (Marketplace) and `posts` (Feed) from the store — out of scope for the Events schema.
