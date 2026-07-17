# Unikbiz V3 — Web

India's Business Operating System. Foundation build scaffolded from the V3 product
documentation (`UNIKBIZ V3.pdf` — Master Roadmap, Product Vision, Design Principles,
Brand & Visual Identity, Information Architecture).

## Stack

- **Next.js 15** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4** (CSS-first design tokens)
- **lucide-react** (outlined, rounded, consistent iconography per the brand doc)
- System font stack (zero font download — "Speed Is A Feature")

## Interactive — every wireframe works

All screens are wired to a dependency-free client store (`src/lib/store.ts`,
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
  throughout the mock data layer (`src/lib/mock.ts`).

## Scripts

```bash
npm install     # install dependencies
npm run dev     # start the dev server on http://localhost:3000
npm run build   # production build
npm run start   # serve the production build
```

## Structure

```
src/
  app/                # App Router — root layout, theme bootstrap, route group (app)/
  components/
    layout/           # Sidebar, TopBar, RightRail, BottomNav, Create FAB, Logo, ThemeToggle
    feed/             # Stories, Composer, PostCard
    market/           # ProductCard, BusinessCard, RfqCard
    ui/               # Avatar, Badges (Verified/TrustScore/Chip), Button, Card, Tabs
  lib/                # nav config, mock data, utils
```

## State layer

`src/lib/store.ts` is a small external store (no Redux/Zustand dependency): immutable
updates, selector hook `useStore(...)`, action functions, toast queue, and localStorage
persistence hydrated after mount (so SSR markup matches the first client render). Swap this
for real API calls in Phase 2 without touching the screens — they only call actions/selectors.

## Next steps (Phase 2+ of the roadmap)

Authentication, database + API layer (replacing the mock store), realtime messaging,
PWA/offline, motion system (shared element transitions), regional languages (i18n),
analytics, admin and moderation.
