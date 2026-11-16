# Uniklife V3

India's Business Operating System. Foundation build scaffolded from the V3 product
documentation (`archive/UNIKLIFE V3.pdf` — Master Roadmap, Product Vision, Design Principles,
Brand & Visual Identity, Information Architecture).

## Documentation

| Document | What it answers |
| --- | --- |
| [`docs/TECH_STACK.md`](docs/TECH_STACK.md) | What every layer is built from, at what version, and why |
| [`docs/HOW_IT_WORKS.md`](docs/HOW_IT_WORKS.md) | How sign-in, payments, uploads, realtime and releases actually work — and how to ship a change |
| [`docs/MOBILE_RELEASE.md`](docs/MOBILE_RELEASE.md) | Getting Android and iOS into the stores: the blockers, in order |
| [`docs/STORE_REQUIREMENTS_RESEARCH.md`](docs/STORE_REQUIREMENTS_RESEARCH.md) | The store rules themselves — fees, deadlines, target APIs, policy wording, each claim sourced |
| [`docs/PLATFORM_DOCUMENTATION.md`](docs/PLATFORM_DOCUMENTATION.md) | Every feature, from the member's side |
| [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) | How to use the product |
| [`docs/DATABASE.md`](docs/DATABASE.md) · [`docs/BACKEND.md`](docs/BACKEND.md) | Schema and backend notes |
| [`docs/ADMIN_RBAC.md`](docs/ADMIN_RBAC.md) | Staff roles and permissions |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed, newest first. The project's memory — if it is not in there, it did not happen |

**Before touching the database or cutting a mobile release**, read
`docs/TECH_STACK.md` §5 and `docs/HOW_IT_WORKS.md` §6. Both contain a trap that
looks like it works: `supabase db push` would replay seventy migrations, and a
mobile version bumped only in `app.json` ships the previous build.

## Stack

- **Next.js 15** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4** (CSS-first design tokens)
- **lucide-react** (outlined, rounded, consistent iconography per the brand doc)
- System font stack (zero font download — "Speed Is A Feature")

## Interactive — every wireframe works

All screens are wired to a dependency-free client store (`frontend/src/lib/store.ts`,
`useSyncExternalStore` + `localStorage`, so your actions survive a reload):

- **Feed** — post via the composer or the Create menu (update / question / requirement /
  achievement / poll / event / product / community); like, comment, save, share, and vote in
  polls; tap a story to open the auto-advancing viewer.
- **Marketplace** — live search + filters; "Get quote" / "Enquire" / "Send quote" open working
  forms; "Post a requirement" adds a real RFQ; product Chat jumps into Messages.
- **Messages** — switch conversations, send messages (with a simulated reply + unread counts),
  and Accept / Counter a quotation.
- **Network** — Connect (request → requested → connected), Join communities, Register for events,
  Enroll in courses — all with persistent state and toasts.
- **Notifications** — mark read / mark all read, accept connection requests inline; the top-bar
  bell badge tracks unread live.
- **Unik AI** — ask the advisor for a response, or open any AI tool for generated insights.
- **Global search** (Ctrl/⌘+K) — searches people, businesses, products, communities, events and
  courses, and routes to the right section.
- **Profile / Settings** — edit-profile form, working toggles, theme switch, sign-out confirm.

## What's implemented (per the spec)

- **Dark Mode First** — dark is the default theme, light is first-class, toggle in the top bar.
- **Navigation Philosophy** — three-column desktop shell (Left Navigation / Center Content /
  Right Insights), bottom navigation + floating Create action with quick-menu sheet on mobile.
- **Feature-owned colors** — Business/Trust blue, Marketplace orange, Learning indigo,
  AI purple, Communities emerald, Events pink, Messages teal, Analytics cyan.
- **Trust First** — verified badges, trust scores, GST chips, response times and ratings on
  every profile, business and listing surface.
- **Routes from the IA** — `/home` (feed with stories + composer), `/explore`, `/marketplace`
  (products / suppliers / RFQs), `/messages` (business chat with quotations), `/notifications`,
  `/profile`, `/communities`, `/events`, `/learning`, `/directory`, `/ai`, `/settings`.
- **Indian First** — ₹ pricing, MOQs, GST/UPI touches, Indian cities and business categories
  throughout the mock data layer (`frontend/src/lib/mock.ts`).

## Repository layout

The repo is split into three top-level folders (since 2026-09-26). Each is its
own npm project — run commands from inside the folder.

```
frontend/            the website — Next.js 16 on Cloudflare Workers (OpenNext)
  src/               App Router, components, lib (the `@/` alias)
  public/            static files, PWA icons, .well-known/
  packages/          shared tracker libraries (`@uniklife/tracker-*`) — also
                     used by mobile, via file:../frontend/packages/*
  scripts/           web + brand/asset tooling (icons, OG image, checks)
  .env.local         web secrets (not committed)
backend/             everything server-side
  supabase/          migrations/ + functions/ (edge functions) + config
  mcp-admin/         read-only admin MCP server (Cloudflare Worker)
  lms-proxy/         lms.uniklife.com reverse proxy (Cloudflare Pages)
  scripts/           DB tools: apply-sql, setup-auth, course import, storage move
mobile/              the Expo app (Android + iOS), unchanged
  android/           native Android project (gitignored; EAS uses app.json)
  store/             Play Store / App Store listing artwork
  scripts/           release tools: publish-apk, apk version check
scripts/             repo tooling only (changelog hook self-test)
docs/  design/       documentation and design files
archive/             old APKs, PDFs and decks (not code)
```

## Commands

```bash
# website
cd frontend
npm install
npm run dev          # http://localhost:3000
npm run cf:deploy    # build + deploy to Cloudflare (runs next build --webpack)

# database + edge functions
cd backend
npm install          # installs the Supabase CLI
npm run db:push      # apply pending migrations to the linked project
npm run fn:deploy    # deploy edge functions
node scripts/apply-sql.mjs supabase/migrations/0253_x.sql   # one migration

# mobile
cd mobile
npm install
npx expo start
npm run apk:check    # app.json and build.gradle agree on the version
```

## Web source structure

```
frontend/src/
  app/                # App Router — root layout, theme bootstrap, route group (app)/
  components/
    layout/           # Sidebar, TopBar, RightRail, BottomNav, Create FAB, Logo, ThemeToggle
    feed/             # Stories, Composer, PostCard
    market/           # ProductCard, BusinessCard, RfqCard
    ui/               # Avatar, Badges (Verified/TrustScore/Chip), Button, Card, Tabs
  lib/                # nav config, mock data, utils
```

## State layer

`frontend/src/lib/store.ts` is a small external store (no Redux/Zustand dependency): immutable
updates, selector hook `useStore(...)`, action functions, toast queue, and localStorage
persistence hydrated after mount (so SSR markup matches the first client render). Swap this
for real API calls in Phase 2 without touching the screens — they only call actions/selectors.

## Next steps (Phase 2+ of the roadmap)

Authentication, database + API layer (replacing the mock store), realtime messaging,
PWA/offline, motion system (shared element transitions), regional languages (i18n),
analytics, admin and moderation.
