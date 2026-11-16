# Uniklife — Frontend Web & Mobile App (Current State)

> **India's Business Operating System.** Two client apps — a **Next.js web app** and an
> **Expo (React Native) mobile app** — that share one Supabase backend (Postgres + RLS,
> Realtime, Storage, and 14 Edge Functions). This document describes what each app is
> *today*, not a plan. Generated from the live codebase on 2026-07-24.

---

## 1. At a glance

| | Web | Mobile |
|---|---|---|
| **Framework** | Next.js 16 (App Router, Turbopack dev) | Expo SDK 57 / expo-router |
| **UI runtime** | React 19 · TypeScript 5.7 | React 19.2 · React Native 0.86 · TypeScript 6 |
| **Styling** | Tailwind v4 (CSS-first tokens) | Native `StyleSheet` + themed styles + glass/blur system |
| **Icons** | `lucide-react` | `reicon-react-native` + `@expo/vector-icons` |
| **Version** | `3.0.0` (package.json) | app `1.1.2` · Android `versionCode 4` · package `1.0.0` |
| **Deploy target** | Cloudflare (OpenNext + Wrangler) | EAS Build (Android app-bundle / APK, iOS) + in-app APK update |
| **Backend** | Supabase (client SDK + Edge Functions) | Same Supabase project |
| **Approx. size** | ~237 `.tsx`, ~86 `.ts` under `frontend/src/` | ~81 `.tsx`, ~50 `.ts` under `mobile/` |

Both clients are **live-data first** — content comes from Supabase over Realtime; there is
no bundled mock content in normal operation.

---

## 2. Shared backend (context)

Both apps talk to the same Supabase project. The real backend logic lives in
**Supabase Edge Functions** (`backend/supabase/functions/`), called directly from the clients —
*not* through Next.js API routes.

- **78 SQL migrations** (`backend/supabase/migrations/0001…0078`) define schema, RLS, RPCs, triggers, cron.
- **14 Edge Functions:** `ai-gateway`, `api-gateway`, `auth-otp`, `checkout`, `verify-payment`,
  `payments-webhook`, `comm-gateway`, `send-notification`, `storage`, `verify-gst`,
  `integrations`, `integrations-dispatch`, `admin-ops`, plus `_shared`.
- **Remote config** lives in `system_settings` rows (public RLS read): `mobile_app`,
  `feed_promo`, `app_update` — these let admins reconfigure both clients without a redeploy.
- Deploy scripts: `npm run db:push` (migrations), `npm run fn:deploy` (functions).

Backend detail: [docs/BACKEND.md](BACKEND.md), [docs/DATABASE.md](DATABASE.md),
[docs/ADMIN_RBAC.md](ADMIN_RBAC.md).

---

# WEB APP

## 3. Web — overview

- **Location:** repo root, source under [frontend/src/](../src/).
- **Config:** [next.config.ts](../next.config.ts), [open-next.config.ts](../open-next.config.ts),
  [wrangler.jsonc](../wrangler.jsonc), [postcss.config.mjs](../postcss.config.mjs).
- **Entry:** [frontend/src/app/layout.tsx](../src/app/layout.tsx) (Geist fonts, dynamic SEO metadata,
  JSON-LD, GA4, theme-init inline script, `PwaRoot`). [frontend/src/app/page.tsx](../src/app/page.tsx)
  redirects `/` → `/login` (**login-first entry**).

## 4. Web — route map (`frontend/src/app/`)

Four route groups plus a standalone `admin/` tree.

### `(app)` — signed-in application shell
Wrapped in `AuthGate → NavProvider → AppShell` ([frontend/src/app/(app)/layout.tsx](../src/app/(app)/layout.tsx)).

| Route | Purpose |
|---|---|
| `/home` | Main feed (`HomeScreen`) |
| `/explore` | Discovery (guest-allowed) |
| `/marketplace` | B2B products / suppliers / RFQs (guest-allowed) |
| `/product/[slug]` | Product detail + JSON-LD (deep-linkable) |
| `/directory` | Business directory + GPS/maps |
| `/business/[slug]` | Public business profile |
| `/businesses`, `/businesses/new`, `/businesses/[slug]/workspace` | Manage / create / per-business CRM workspace |
| `/communities`, `/community/[slug]` | Communities |
| `/events`, `/event/[slug]` | Events |
| `/learning`, `/course/[slug]` | LMS hub + course detail |
| `/leaderboard` | Reputation / points |
| `/refer`, `/i/[code]` | Invite & earn + invite landing |
| `/messages` | Direct messaging |
| `/notifications` | Notifications |
| `/post/[id]` | Single post (public share shell) |
| `/profile`, `/profile/[username]` | Own / public profile |
| `/ai` | "Unik AI" assistant |
| `/analytics`, `/workspace` | Analytics, workspace |
| `/content/[kind]/[slug]` | CMS-driven content |
| `/pricing` | Plans (guest-allowed) |
| `/settings/[[...tab]]` | General · Billing · Security · Language · Sync & offline |

### `(auth)` — authentication
`login`, `signup`, `otp` (**email OTP login**), `forgot`, `onboarding`
([frontend/src/app/(auth)/](../src/app/(auth)/)).

### `(public)` — legal / store-compliance (SEO-indexable)
`legal` (hub), `terms`, `privacy`, `refund`, `faq`, `delete-account` (Google Play
Data-Safety deletion). All render from [frontend/src/lib/legal-content.ts](../src/lib/legal-content.ts).

### `admin/` — platform ops console
Single catch-all `admin/[[...slug]]` renders sections from
[frontend/src/components/admin/nav.ts](../src/components/admin/nav.ts). Groups:
- **Platform:** Overview, Users, Businesses, Marketplace, Communities, Learning, Events
- **Trust & Ops:** Moderation, CRM, Support, Security, Staff & roles, Audit Logs
- **Growth:** Analytics, AI, Communications, Monetization, Invite & earn, Notifications
- **Config:** Mobile App, Feed showcase, Feature Flags, Database, Storage, CMS, SEO & AI
  discovery, Reports, API & Integrations

### API routes
Only **one** Next.js route handler: [frontend/src/app/api/translate/route.ts](../src/app/api/translate/route.ts)
(server-side Google translate proxy, 12 Indian languages, 8k-char cap). Plus dynamic
[robots.ts](../src/app/robots.ts), [sitemap.ts](../src/app/sitemap.ts), and
`llms.txt` (AI sitemap). Everything else is served by Supabase Edge Functions.

## 5. Web — component library (`frontend/src/components/`)

Organized by domain (~35 folders):

- **`ui/`** — primitives: avatar, badge, button (`btn()` helper), card, confirm-dialog, count-up,
  empty-state, modal, progress-ring, stat-tile, switch, tabs, toaster, username-field.
- **`layout/`** — app chrome: app-shell, auth-gate, sidebar, bottom-nav, topbar, right-rail,
  command-palette, global-search, create-fab/menu, floating-ai, account-menu, theme-toggle,
  store-hydrator, public-share-shell, pull-to-refresh, nav-progress.
- **`feed/`** — home-screen, post-card, composer(+modal), edit-post-modal, feed-video,
  feed-flip-rail (showcase), link-embed, personalized-rails, reaction-picker, share-sheet, stories.
- **`market/`** — marketplace-screen, product-detail, compare-bar, quote-modal, rfq-studio, rfq-quotes-modal.
- **`directory/` + `maps/`** — directory-screen, map-canvas (MapLibre), open-in-maps-menu.
- **`business/` + `business-profiles/`** — public profile, hours editor, location picker,
  workspace, catalogue/enquiries/locker panels, create-business-wizard.
- **`communities/`, `events/`, `learning/`, `leaderboard/`** — feature screens; LMS incl.
  lesson-player, native-media-player, persistent mini-player, booking-modal.
- **`messages/`** — full messenger: chat-thread/composer/header, messenger-dock, voice-note, popout.
- **`auth/`** — login/signup/otp/forgot cards, onboarding-*.
- **`admin/`** — admin-shell, admin-gate, sections dispatcher + 30+ per-domain panels.
- **Others:** `pwa/`, `seo/` (json-ld), `cms/`, `legal/`, `media/` (viewer, crop-editor),
  `billing/` (checkout-modal, pricing/billing screens), `crm/`, `people/`, `profile/`,
  `notifications/`, `settings/`, `i18n/`, `actions/`, `analytics/`, `ai/`, `explore/`.

## 6. Web — state & data layer

- **Central store — [frontend/src/lib/store.ts](../src/lib/store.ts) (~5,300 lines).** A dependency-free
  vanilla store via `useSyncExternalStore` with a stable-reference selector cache (built for
  React 19). Holds feed, products, businesses, events, communities, courses, RFQs, messaging
  (Messenger-style floating dock, max 3 windows), notifications, UI state, plan/billing, locale.
  - **Live-only policy:** `buildInitial()` starts empty; only UI prefs persist to
    `localStorage` (`ub-store-v5`), never content — avoids stale flashes on reload.
  - Optimistic actions (reactions, comments, polls, saves, share, edit/delete, create) that
    sync to Supabase; writes force sign-in (RLS ties `author_id` to `auth.uid()`).
- **Supabase clients — [frontend/src/lib/supabase/](../src/lib/supabase/):**
  - `client.ts` — single shared client, `null` when env missing (graceful degrade), realtime 20/s.
  - `auth.ts` — password sign-in, sign-up (handle/phone/country), local-scope sign-out, device register.
  - `live.ts` — the hydration engine: parallel slice fetch → row→UI mapping → one realtime
    channel over ~19 tables that debounce-refetch on change.
- **Boot** — [frontend/src/components/layout/store-hydrator.tsx](../src/components/layout/store-hydrator.tsx)
  connects `live.ts` once per tab, refetches on `pageshow`/visibility/online.
- **Server fetchers** — [frontend/src/lib/data.ts](../src/lib/data.ts) for detail routes (anon key + RLS
  public read, `generateStaticParams`).
- **Domain libs** — ~75 files in [frontend/src/lib/](../src/lib/) (auth, business, marketplace, feed,
  learning, messaging, monetization, media, maps/geo, i18n, integrations).

## 7. Web — key libraries

- **`maplibre-gl`** — directory map (OSM light / CARTO dark tiles), business logo pins;
  used only in [frontend/src/components/maps/map-canvas.tsx](../src/components/maps/map-canvas.tsx).
- **`lucide-react`** — the icon system across the web app.
- **`heic2any`** — iPhone HEIC/HEIF → WebP in the client upload pipeline ([image-compress.ts](../src/lib/image-compress.ts)).
- **`geist`** — GeistSans/Mono fonts.
- **Razorpay** — loaded via allowed CDN script (no npm package); paired with `checkout`/
  `verify-payment`/`payments-webhook` edge functions.
- **hls.js** — runtime-loaded for video playback.
- *Note:* `reicon-react` is a declared dependency but not imported in `frontend/src/` (icons are lucide;
  reicon is used by the mobile app).

## 8. Web — styling, PWA & security

- **Tailwind v4, CSS-first.** No `tailwind.config`; everything in
  [frontend/src/app/globals.css](../src/app/globals.css) (~4,100 lines): `@theme` token blocks, a
  `dark` variant on `[data-theme]`, and a "Color System v3.2" (light-first, WCAG-AA ink levels,
  feature-owned module colors, motion system).
- **Theming** — `data-theme` set by an inline boot script; runtime toggle via [theme.ts](../src/lib/theme.ts).
- **PWA** — [frontend/public/manifest.webmanifest](../public/manifest.webmanifest) (standalone, shortcuts,
  10 icons), [frontend/public/sw.js](../public/sw.js) (`unikbiz-pwa-v6`, network-first app shell,
  offline fallback, bypasses Supabase/auth), install prompt + standalone/offline detection via
  [frontend/src/components/pwa/](../src/components/pwa/).
- **Security** — full security-header set + Report-Only CSP in [next.config.ts](../next.config.ts)
  (allowlists Supabase REST+WS, map tiles, Razorpay, GA4, translate, jsDelivr).

## 9. Web — feature highlights

- **Feed** — posts (update/question/RFQ/achievement/poll), media, 5 professional reaction types,
  comments, polls, bookmarks, share, edit/delete, visibility scoping, video (hls.js), rich link
  embeds, post translation, admin-editable flip-card showcase, stories, personalized rails.
- **Store / checkout** — marketplace + RFQ studio + quotes + compare bar; plans, coupons,
  complimentary grants, Razorpay checkout.
- **Directory / maps** — MapLibre map with logo pins, business hours, GST/verified badges,
  "open in Google/Apple/Waze" chooser.
- **Learning / LMS** — course hub + detail, lesson & native media player, persistent floating
  mini-player, watch-progress, gamification, learning leaderboard.
- **Admin** — 30+ sections with RBAC, moderation queue, monetization, CMS, SEO, communications,
  security, staff/roles, mobile-app config, feature flags, storage, video config.
- **API & Integrations platform** — hashed API keys (live/test, scoped), signed webhooks with
  delivery logs, third-party connectors (n8n/email marketing), public REST gateway.
- **Auth** — login-first; email+password, **email OTP login**, forgot-password, signup with
  handle/phone/country, onboarding resume; `AuthGate` limits guests to Explore/Marketplace/
  Pricing + shareable deep links.
- **Cross-cutting** — realtime DMs with voice notes + floating dock; leaderboard/referrals;
  multilingual (3 UI locales, 12 translate targets); SEO (metadata, JSON-LD, sitemap, robots,
  llms.txt); command palette (⌘K) + global search.

---

# MOBILE APP

## 10. Mobile — overview

- **Location:** [mobile/](../mobile/). Native companion sharing the same Supabase backend,
  `system_settings` remote config, and feature parity with web. Path alias `@/*` → `mobile/*`.
- **Config:** [mobile/app.json](../mobile/app.json), [mobile/eas.json](../mobile/eas.json),
  [mobile/package.json](../mobile/package.json).
  - App name **Uniklife**, slug `uniklife`, scheme `uniklife`, iOS/Android package `com.uniklife.app`.
  - Portrait-locked at root; `typedRoutes` enabled; splash `#09111F`.
  - Android permission `REQUEST_INSTALL_PACKAGES` (for in-app APK updates); iOS `UIBackgroundModes: audio`.
- **EAS profiles:** `development` (dev client), `preview` (Android APK / internal),
  `production` (Android app-bundle, autoIncrement). `appVersionSource: remote`.

## 11. Mobile — navigation (`mobile/app/`)

Root [mobile/app/_layout.tsx](../mobile/app/_layout.tsx) nests providers:
`GestureHandlerRootView → SafeAreaProvider → MobileConfigProvider → ThemeProvider →
SessionProvider → LocaleProvider → FeedbackProvider → ThemedShell` (which renders `AppGate`
around a headerless `Stack` + always-on `GlassStatusCap`).
[mobile/app/index.tsx](../mobile/app/index.tsx) is the boot gate → `/(tabs)/home` or `/(auth)/login`.

**Five real tabs** ([mobile/app/(tabs)/_layout.tsx](../mobile/app/(tabs)/_layout.tsx), custom
frosted `GlassTabBar`): **home · explore · create · messages · profile**. Each tab's visibility
is driven by remote config (`config.screens[tab]`); disabled tabs get `href: null`.

```
app/
  _layout.tsx / index.tsx            Providers + boot splash → redirect
  (auth)/ login · signup · forgot    Email+password + reset-link
  (tabs)/ home · explore · create · messages · profile
  directory/index.tsx                List / Map / For You (GPS)
  marketplace/index.tsx              Products / Suppliers / RFQs
  communities/ · community/[slug]
  events/ · event/[slug]             (+ add to Google Calendar)
  learning/ · course/[slug]          LMS hub + course detail
  leaderboard/ · refer/ · ai/
  businesses/ index · new · [slug]/workspace
  business/[slug] · product/[slug] · profile/[key]   Public detail
  chat/[id]                          Realtime thread + voice notes
  notifications · search · settings
  legal/ index · [slug]
  [feature].tsx · [feature]/[id].tsx · [feature]/[id]/[subroute].tsx   Web-parity URL shims
```

The `[feature]` catch-all routes redirect legacy/web-style URLs to native hubs, so any web link
stays addressable in-app.

## 12. Mobile — screens & features

- **Home / Feed** ([(tabs)/home.tsx](../mobile/app/(tabs)/home.tsx)) — collapsing `XTopBar`,
  `SwipeTabPager` between **For You / Following / Trending / Latest / Saved**, `FeedFlipRail`
  showcase, inline composer shortcuts, event story rail, network shortcuts. Video autoplays only
  when the viewport "owns" it; deliberately tight `FlatList` window to protect Android decoders.
- **Video reels** ([components/video-reel-feed.tsx](../mobile/components/video-reel-feed.tsx)) —
  full-screen vertical pager (expo-video), active-only playback, scrubber, IG-style action rail,
  comments & share bottom sheets.
- **Explore** ([(tabs)/explore.tsx](../mobile/app/(tabs)/explore.tsx)) — animated hero,
  debounced universal live search across all entities (RLS-scoped), quick-launch grid, destinations.
- **Marketplace** — products/suppliers/RFQs, product detail with buy box & request-quote.
- **Directory (GPS)** ([directory/index.tsx](../mobile/app/directory/index.tsx)) — List / Map /
  For You. Real device fix via `expo-location` (instant last-known dot, then balanced fix);
  Map is OSM in a WebView with live pin injection, basemap toggle, near-me recenter, filters,
  and AI "For You" recommendations with reasons.
- **Learning** — LMS hub (Home/Explore/Mine/Wishlist/Certificates/Leaders), course detail +
  cinematic landscape `lesson-player`, gamification, leaderboard.
- **Profile** ([(tabs)/profile.tsx](../mobile/app/(tabs)/profile.tsx)) — cover hero, trust ring,
  profile-strength meter, tabbed sections, full edit modal.
- **Create / composer** ([(tabs)/create.tsx](../mobile/app/(tabs)/create.tsx)) — unified composer
  for all post kinds, media pick (≤10, 120s video cap), per-image editor, AI enhance, publish
  flow that writes posts/polls/RFQs/products and uploads media through the storage gateway.
- **Chat** ([chat/[id].tsx](../mobile/app/chat/[id].tsx)) — realtime thread, grouped bubbles,
  **voice notes** (expo-audio), swipe-to-delete.
- **Others** — notifications, Unik AI copilot, communities/events, refer, businesses manage +
  workspace, settings, legal hub (mini-markdown viewer).

## 13. Mobile — components & providers

- **Glass/chrome system** — `glass-surface`, `glass-header`, `glass-top-bar`, `glass-status-cap`,
  `glass-tabs`, `glass-tab-bar` (the real bottom bar), `x-top-bar` (collapsing home bar).
- **Feed/posts** — `post-card`, `post-media` (carousel + inline expo-video), `feed-flip-rail`,
  `post-poll`, `post-translate`, `reaction-*`, `link-embed`, `edit-post-sheet`.
- **Composer/media** — `composer/media-editor`, `photo-field`, `lesson-player`.
- **Sheets/overlays** — `enquiry-sheet`, `quote-sheet`, `report-sheet`, `share-choice-sheet`,
  `personalize-sheet`, `update-sheet` (in-app APK update), `locker-panel`.
- **Primitives** — `avatar`, `pressable-scale`, `ui/tint-icon`, `swipe-tab-pager`,
  `business-switcher`, `launch-splash`, `app-gate` (maintenance/force-update gate).
- **Providers** ([mobile/providers/](../mobile/providers/)) — `session-provider`,
  `mobile-config-provider`, `theme-provider`, `locale-provider`, `feedback-provider`.

## 14. Mobile — lib / data layer (`mobile/lib/`)

- **`supabase.ts`** — client with `react-native-url-polyfill` + an **expo-sqlite localStorage
  polyfill** ([storage.ts](../mobile/lib/storage.ts)) for the session store (not AsyncStorage);
  `null` when unconfigured.
- **`mobile-config.ts`** — single source of truth for remote config from
  `system_settings.mobile_app`: branding (appName/tagline/colors/logoLetter), feature flags
  (createFab/marketSearch/pushNotifications/haptics/blurEffects/liveBadge/trustScores/composer/
  profileTrustRing/pullToRefresh), per-tab `screens`, `minAppVersion`, `forceUpdate`,
  `maintenanceMode`, support & store URLs; with safe coercion + semver compare.
- **`app-update.ts`** — Android in-app APK update engine (reads `system_settings.app_update`,
  downloads R2 APK with progress, launches system installer via `expo-intent-launcher`).
- **`notifications.ts`, `device-register.ts`, `haptics.ts`, `legal-content.ts`** — shared-backend
  notifications (15-day TTL), device registration RPC, cross-platform haptics, native legal mirror.
- **Domain helpers** — feed(+rank/promo), profiles, businesses (+OSM map HTML/distance/open-now),
  directory-recs, marketplace, rfq, communities, events, chat, search, lms(+gamify), leaderboard,
  referrals, plans, reactions, locker, translate, ai(+recompose), composer.
- **Media/util** — image-upload/compress, storage-upload (gateway → R2/Bunny/Supabase),
  media-save, video-aspect/poster, themed-styles, theme, i18n.

## 15. Mobile — native / platform specifics

- **expo-video single-surface pattern** — every mounted video holds a MediaCodec decoder, so the
  feed shrinks its render window (`windowSize=5`, `maxToRenderPerBatch=4`) and plays only the
  viewport-owned post; reels pause all players on focus loss. Prevents Android black frames.
- **expo-location (GPS)** — foreground permission, last-known dot then balanced fix, distance
  calc, fallback to owner's pinned business / India center.
- **Haptics** — Android system haptics / iOS generators, globally toggled by remote-config flag.
- **In-app APK update** — Android-only, from Settings → App → Check for updates; progress bottom
  sheet + OS installer hand-off (needs `REQUEST_INSTALL_PACKAGES`). iOS routes to the store.
- **expo-screen-orientation** — portrait-locked app; lesson player temporarily goes landscape
  (with PiP) then restores.
- **expo-audio** — chat voice notes (record + variable-speed playback, single active player).
- **Permissions** — photos/camera/mic, contacts, media-library save, location when-in-use,
  install-packages; iOS audio background mode.

## 16. Mobile — feature highlights

- **Remote config** — `system_settings.mobile_app` drives live branding (brand color → theme),
  per-tab visibility, feature toggles, maintenance mode, and force-update. `MobileConfigProvider`
  paints from cache instantly and re-fetches on foreground; `AppGate` blocks the app with a
  branded "Under maintenance" or "Update required" screen.
- **In-app update** — Android APK self-update from Cloudflare R2 via `system_settings.app_update`.
- **Feed showcase parity** — `FeedFlipRail` reads the same `system_settings.feed_promo` config as
  web + admin (gated on the `mobileApp` surface).
- **Auth** — email/password sign-in/sign-up + reset-link forgot-password; "remember email";
  local-scope sign-out; device registration.

---

## 17. Notes & drift to be aware of

- **Web README says "Next.js 15"** but `package.json` pins **Next 16** — the code runs on 16.
- **Auth differs between clients:** web has an **email OTP login** flow
  (`auth-otp` edge function + MailerSend); the **mobile app is password + reset-link only**
  (no SMS/OTP screen in the current mobile source).
- **Mobile version drift:** `app.json` version `1.1.2`, Android `versionCode 4`, and
  `package.json` `1.0.0` can diverge — align these before a store release.
- **Push notifications (mobile):** the `expo-notifications` plugin and `pushNotifications`
  feature flag exist, but no client-side push-token registration/handler is wired yet;
  notification *data* already flows through the shared Supabase `notifications` table.
- **`reicon-react` (web)** is a declared dependency but unused in `frontend/src/` — web icons are lucide;
  reicon is the mobile icon set (`reicon-react-native`).
- **Web mock layer:** `frontend/src/lib/mock.ts` still defines types/seeds, but seeds are no longer
  injected into the store — both clients run **live-data first**.
