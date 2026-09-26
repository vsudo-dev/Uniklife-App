# Uniklife — Frontend Specs (source of truth for the DB schema)

These documents capture **exactly what the current frontend shows the user and how it
behaves**, extracted from the real component code (not assumptions). They are the
source of truth for Phase 2: designing the Supabase schema, seeding real data, and
removing the mock layer.

| Feature | Routes | Spec |
|---|---|---|
| Events | `/events`, `/event/[slug]` | [events.md](./events.md) |
| Profile | `/profile`, `/profile/[username]` | [profile.md](./profile.md) |
| Business Profile | `/business/[slug]` | [business-profile.md](./business-profile.md) |
| Community | `/communities`, `/community/[slug]` | [community.md](./community.md) |

Each spec has the same 7 sections: **Overview · Screens & Sections · Frontend Data
Model · Interactions & Actions · Derived & Computed Values · Relationships · Mock Data
Inventory (removal checklist).**

---

## Entity inventory (what becomes DB tables)

**Canonical entities that exist as typed data today** (`frontend/src/lib/mock.ts`, `frontend/src/lib/store.ts`):

- `Person` / `me` / `people` — users
- `Business` (+ `lat`/`lng`, currently unrendered)
- `Product` (marketplace catalogue)
- `EventItem`
- `Community`
- `Post` / `FeedPost`, `Rfq`, `Conversation`, `ChatMessage`, `Notice`, `Course`
- Profile-store slices: `UserProfile`, `UserBusiness`, `BusinessMetrics` (derived), `DealReview`

**Structures that are hardcoded inside components today** (identical for every record — these
need real, per-parent tables in Phase 2):

- Business: `TEAM`, `SERVICES`, reviews, gallery, certificates, contact rows
- Event: agenda, speakers, networking matches, sponsors, resources, channels, organizer stats — and there is **no attendee entity** (attendance is a string + a local `registered[id]` boolean)
- Community: member roster, channels, discussions, jobs, resources, trending, rules/moderation
- Profile: `ACHIEVEMENTS`, `ANALYTICS`, hero stats, trust score/level, "Joined Mar 2024"

---

## Cross-cutting issues the schema must resolve

Discovered while documenting — these are the real design decisions for Phase 2:

1. **String-based joins, no foreign keys.** `Product.seller` joins to `Business.name`
   (not `id`); Profile → products / posts / connections all match by **name string**.
   → Phase 2 introduces real FKs (`business_id`, `owner_id`, `author_id`, …).
2. **Shared hardcoded content.** Team, reviews, gallery, event agenda/speakers, community
   roster/discussions/jobs are the same constants for every parent. → real child tables
   keyed to their parent (`business_id`, `event_id`, `community_id`).
3. **Two data sources.** Most screens read `mock.ts`; the `/profile` dashboard reads client
   **store slices in `store.ts`**. Both must be replaced by Supabase queries.
4. **Derived values.** e.g. `trust = rating × 20`, `followers = reviews × 8 + 420`, business
   `Clients`/`Orders` multipliers. → decide per value: store a real column or compute in a view.
5. **Cosmetic states / no-op actions.** Follow, Join (Public / Approval / Invite / Paid),
   Register/RSVP, and most buttons are `toast`-only or boolean toggles with no real flow.
   → real join tables (`follows`, `community_members`, `event_registrations`) + status enums.
6. **All numeric-ish values are strings** in events/communities (`attendees: "1,240"`,
   `members: "12.4k"`, `seatsLeft: "260"`). → store as integers; format in the UI.

---

## Phase 2 plan (after these specs are approved)

1. **Schema** — one migration set under `backend/supabase/migrations/`: tables + columns + types +
   FKs + indexes + RLS policies, derived from each spec's §3 and the issues above.
2. **Seed** — insert the current mock content as real rows so nothing visually disappears.
3. **Rewire** — replace `@/lib/mock` (and the relevant `store.ts` slices) with Supabase
   queries; delete the mock layer per each spec's §7 removal checklist.
4. **Verify** — every documented screen still renders with real data.

> **Blocker to flag:** pushing to the live Supabase project (`tbajavepfxxgncnfunvz`) needs
> `supabase login` + `supabase link` in an interactive terminal — the OAuth flow can't run
> in this environment. Migrations/seeds will be prepared so they're one `npm run db:push` away.
