# Uniklife — Complete Platform Guide

> **One document for the whole platform:** what every section is, what options it
> has, who can use it, and how it works underneath — member web app, Android app,
> admin console, backend, database and integrations.
>
> **Written from the code on 2026-10-02** (branch `feature/clubs-and-requirement-redesign`,
> latest changelog entry 2026-10-02). Where this guide and an older document disagree,
> this guide wins. In particular, [PLATFORM_DOCUMENTATION.md](PLATFORM_DOCUMENTATION.md)
> and [BACKEND.md](BACKEND.md) / [DATABASE.md](DATABASE.md) / [TECH_STACK.md](TECH_STACK.md)
> describe things that **no longer exist** (paid plans, pricing page, marketplace, RFQ/quotes,
> Razorpay checkout for subscriptions). See [section 20](#20-stale-documents-and-known-gaps).
>
> Companion records: [CHANGELOG.md](../CHANGELOG.md) (the project memory) ·
> [ADMIN_RBAC.md](ADMIN_RBAC.md) · [PARTNER_SYNC.md](PARTNER_SYNC.md) ·
> [lms-batches-and-validity.md](lms-batches-and-validity.md) ·
> [secure-lesson-video.md](secure-lesson-video.md) · [USER_IMPORT_GUIDE.md](USER_IMPORT_GUIDE.md)

---

## Table of contents

1. [What Uniklife is today](#1-what-uniklife-is-today)
2. [Architecture and where it runs](#2-architecture-and-where-it-runs)
3. [Members, levels and access](#3-members-levels-and-access)
4. [Getting in: signup, login, gates](#4-getting-in-signup-login-gates)
5. [The member web app — every section](#5-the-member-web-app--every-section)
6. [The Android app — every section](#6-the-android-app--every-section)
7. [Learning (LMS) in depth](#7-learning-lms-in-depth)
8. [Events and tickets](#8-events-and-tickets)
9. [VKM 90-day tracker](#9-vkm-90-day-tracker)
10. [Money: sales, memberships, affiliate](#10-money-sales-memberships-affiliate)
11. [Admin console — every section](#11-admin-console--every-section)
12. [Staff roles and permissions (RBAC)](#12-staff-roles-and-permissions-rbac)
13. [Backend: edge functions and workers](#13-backend-edge-functions-and-workers)
14. [Database](#14-database)
15. [Notifications, email, SMS, WhatsApp, push](#15-notifications-email-sms-whatsapp-push)
16. [API, webhooks, automations, partner sync](#16-api-webhooks-automations-partner-sync)
17. [Security model](#17-security-model)
18. [Switches that change the product](#18-switches-that-change-the-product)
19. [Releases and operations](#19-releases-and-operations)
20. [Stale documents and known gaps](#20-stale-documents-and-known-gaps)

---

## 1. What Uniklife is today

Uniklife is a members' platform for Indian entrepreneurs (home market: Telangana and
Andhra Pradesh districts). One account gives a member:

| Job | Where |
|---|---|
| Being known | **Feed**, **Profile**, **Leaderboard** |
| Being findable | **Business profile** and **Business Directory** (≈4,900 businesses, map view) |
| Talking | **Messages** (DMs) and **Channels** (programme rooms) |
| Learning | **Learning (LMS)** courses, certificates, XP; **VKM tracker** |
| Meeting | **Events** with tickets, QR and door scanning |
| Earning | **Affiliate (partner) programme** |
| Getting help | **Unik AI** assistant |

**Important current-state facts** (each is explained later):

- **Nothing is sold as a subscription.** The Free/Pro/Max plans and the pricing page were
  removed on 2026-09-11. A member's **level** (BOSS → UBM → MSGB → SIP → VKM) replaced
  the plan as the thing that decides what they can reach.
- **Levels and courses are sold offline.** The member requests; staff confirm payment.
  Only **event tickets** still use an online gateway (Razorpay).
- **The B2B marketplace, RFQs and quotes are gone** (migration 0151). "Requirement" survives
  only as a kind of feed post.
- **Signup is invitation-only.** Public registration is switched off; staff add members
  one at a time or by bulk import.
- **Communities are hidden by default** on web, mobile web and the app (backend untouched,
  switch-on is a staff decision). **Channels** are the live group-chat surface.
- **Android only.** There is no iOS build yet.

---

## 2. Architecture and where it runs

| Layer | What |
|---|---|
| **Web app** | Next.js (App Router) on Cloudflare Workers via OpenNext. Served on `unikbiz.com` / `app.uniklife.com`; `lms.uniklife.com` is a Cloudflare Pages reverse proxy to it. Installable PWA. |
| **Android app** | Expo SDK 57 / React Native 0.86, package `com.uniklife.app`. Latest sideload APK **1.6.1 (215)**; Play build 1.6.1 (216) submitted. Updates three ways: Play, in-app APK updater, Expo OTA. |
| **Backend** | Supabase project (Mumbai, Postgres 17): Postgres + RLS + Realtime + Auth + Deno Edge Functions. Most business logic lives in SQL (RPCs, triggers). |
| **Object storage** | Cloudflare R2 behind the `storage` edge function — every upload (web and mobile) goes through it. CDN host `storage.unikbiz.com`. |
| **Secure video** | Cloudflare Worker `unikbiz-media` (`media.uniklife.dev`) serving AES-encrypted HLS from private R2 buckets. |
| **Admin MCP** | Cloudflare Worker `unikbiz-admin-mcp`: read-only MCP server over admin data, gated by staff login. |
| **Email / SMS / WhatsApp** | Provider-pluggable (Resend, MailerSend, SendGrid, Brevo, Postmark · Airtel IQ, MSG91, Twilio… · AiSensy, Interakt, Gupshup…). Credentials live in the database, not env. |
| **AI** | `ai-gateway` edge function over many vendors (Anthropic, OpenAI, Google, xAI, Groq, Mistral, DeepSeek, Qwen…). Default model is a platform setting. |
| **Payments** | Razorpay for event tickets only (`events-payment-webhook`). |

Repository layout: `frontend/` (web + shared tracker packages), `backend/` (Supabase
functions and migrations, workers, scripts), `mobile/` (Expo app), `docs/`.
Run npm from inside each folder.

One account, one data set: a post made on the phone appears on the web immediately.

---

## 3. Members, levels and access

### 3.1 The five levels

`BOSS (1) → UBM (2) → MSGB (3) → SIP (4) → VKM (5)`, stored lowercase in
`profiles.uniklife_journey` (`NOT NULL DEFAULT 'boss'`). Every member has exactly one;
there is no "not enrolled" state. The profile header draws the five as a rail with a
"YOU" marker (web `JourneyRail`).

- **A member cannot change their own level.** The database refuses it (migration 0260).
  Only a confirmed purchase, a staff grant (`staff_grant_level`, needs `users.write`) or
  the service role (import, partner sync) can.
- A new member joins their level's cohort group and announcements channel automatically.

### 3.2 Audience gating

`courses`, `events` and `posts` carry `audience_all` + `audience_levels`.

- Membership is **exact, not a minimum**: `{sip}` means SIP only. The admin
  `AudiencePicker` has a "this level & above" helper that fills in the exact set.
- "Open to everyone" and "restricted, nobody ticked" are different facts. A restricted
  item with no level ticked shows **"No one can see this"** in admin.
- Events and posts are filtered in **RLS** (authors, hosts, staff still see their own),
  so web, mobile, public API and single-item pages cannot leak.
- The course catalogue **hides** what a member cannot take (no padlocked teasers).
  A course the member is already enrolled in never disappears.

### 3.3 Three independent course gates

A course can restrict by **level**, **membership tier** (Diamond / Gold / General) and
**batch**. A member must pass all that are set. Staff bypass. See [section 7](#7-learning-lms-in-depth).

### 3.4 Entitlements (limits) — kept, but not a plan system

`level_entitlements` (migration 0202) is a matrix of feature × level; metered cells carry
a switch plus a limit (`unlimited`, `none`, a number, or `5 GB`). `consume_entitlement`
is the one database choke point triggers call. Seeded post limits per month:
BOSS 10, UBM 30, MSGB 60, SIP 150, VKM unlimited.

An **enforcement mode** — `off | warn | hard` — decides whether a denial blocks or is only
logged. It was **`off`** at last report. Feature keys include `social.posts`, `post.poll`,
`post.media.video`, `post.media.doc`, `comments.create`, `events.create`,
`communities.create`, `business.catalogue`, `business.profiles`, `ai_assistant`,
`storage.bytes`, `upload.max_bytes`, `network.connections`, `messages.direct`.

Gates that can no longer be bought now say what is true: *"this isn't enabled on your
account"*, or *"For SIP"* — never "Upgrade to Max".

---

## 4. Getting in: signup, login, gates

### 4.1 Signup (invitation-only)

- Public registration is **off** (`platform_auth_config.public_signup_enabled`,
  migration 0229). `signup_open()` is readable by anonymous clients; web and mobile hide
  "Create account" and show **"Invitation only"** when it is false. `auth-otp` also
  returns 403 on a signup attempt.
- **Staff create members** one at a time (Admin → People → Members → Add) or in bulk
  ([section 11, People](#people-adminpeople)). A staff-created member can be given a
  temporary password and is forced to set their own on first sign-in
  (`profiles.must_set_password`, the **first-password screen** on web and app).
- When signup is open, the wizard is **three steps on web** (welcome → account → optional
  verify) and **two on the app** (account → 6-digit email code). Fields: name, @username
  (live availability check), email, password (≥8, strength meter), optional phone, required
  Terms + Privacy consent, optional referral code (`?ref=` / `?invite=` / `/i/<code>`).
  The long personalisation wizard was removed; old answers still feed feed ranking.
- **Invite links `/i/<code>`** (public) name the referrer and carry the code to signup.

### 4.2 Login

- Web login modes: password, email OTP, phone OTP (SMS or WhatsApp), Google. Each method
  is individually switchable by staff (Admin → Security → Auth policy); a disabled method
  does not appear. **No magic links anywhere.**
- App login: password or email code, plus Google.
- **Google can only sign in an existing account** (no Google signup).
- **Throttle:** five wrong passwords pause sign-in for 5 minutes, then 10, 20…; shared
  across web and app; fails open on error.
- **Forgot password:** email → code → new password → done (both apps).
- **OTP rules (`auth-otp`):** codes are salted-hashed, expire in 10 minutes, max 5 verify
  attempts, throttled per identity, and bound to their purpose — a password-reset code
  can never create an account. Only `purpose: signup` may create an account.
  Verifying mints a real session server-side.

### 4.3 Gates every signed-in member passes through

| Gate | What it does |
|---|---|
| **AuthGate** (web) | Redirects to `/login?next=…`. Guests are allowed only on `/explore`, `/post`, `/business`, `/community`, `/event`, `/course`, `/content`, `/i`, and `/profile/<handle>`. |
| **Device limit** | Check-in on sign-in and on return (≤ every 10 min). Over the limit: full "Too many devices" screen, sign out one, or auto-sign-out the oldest. Defaults 5 devices; per-level overrides; staff exempt. Fails open. |
| **First password** | Forced set-password screen for staff-created/imported members. |
| **Account status** | `account_status` of on-hold / deactivated / banned also sets an auth-level ban, so sessions end within about an hour. |
| **Maintenance / force update** (app) | Remote-config full-screen gates. |

---

## 5. The member web app — every section

Route groups: `(app)` signed-in shell, `(auth)`, `(public)`, plus API/SEO routes.

### 5.1 Shell and navigation

- **Top bar:** Channels, Learning, Events, Directory, Unik AI (Communities swaps out for
  Channels while hidden). Search icon, notifications, profile menu.
- **Sidebar:** Home, Explore · Connect (Messages, Channels) · Rewards (Leaderboard,
  Affiliate) · Profile, My Businesses, Settings.
- **Phone / PWA bottom bar:** Feed, Discover, Create, Inbox, Directory.
- **Create (+) menu:** four tiles — **Update, Photo, Video, Poll**. Photo/Video open the picker.
- **Command palette (Ctrl/⌘ K):** create actions, go-to links, theme toggle, live search
  across people, businesses, communities, events and courses.
- **Shortcuts:** `n` new post · Shift+N notifications · `m` messages · `h` home · `p` profile ·
  `a` AI · Shift+T theme.
- **Also:** pull-to-refresh, PWA with offline page, a **learning mini-player** that follows
  you while a lesson plays, a CMS **site banner**, affiliate link capture.

### 5.2 Home feed `/`

Order: site banner → promo banner → **showcase rail** (admin flip-cards) → composer → tabs.

- **Tabs:** For You · Following · Trending · Latest · Saved (count badge). State is in the URL.
- **For You** is ranked client-side from connections, profile keywords, personalisation
  topics, engagement-inferred topics, a per-visit jitter, and a decay for posts already
  seen (a post counts as seen after 1 s at 50 % visibility). "People you may know" is injected after the 4th post.
- **Composer:** rich text with formatting toolbar, up to 10 media (images, video,
  documents), GIF pack, **audience** (Anyone / Connections / Communities / Followers),
  **post as a business you manage**, community scoping, **polls** (2–6 options, optional
  multi-select; a poll locks once anyone votes), hashtags, edit with history (`post_edits`,
  "edited" label and diff). Text limit 2,000 (280 for polls). Drafts autosave.
- **Posting gate:** posting needs a complete business profile (name, category, location,
  about ≥ 40 chars, logo) — otherwise a dialog names exactly what is missing and links to it.
  Surface checks refuse in every mode; quota denials block only in `hard` mode.
- **Post card:** five reactions (Like · Celebrate · Support · Insightful · Interested),
  comments, save, share sheet (WhatsApp, LinkedIn, X, Email, copy link, QR, native),
  **Translate** into 12 languages (with "see original"), rich link previews (incl.
  Instagram covers), owner Edit/Delete, **Report** (Scam or fraud · Spam · Fake business or
  product · Inappropriate content · Copyright violation · Something else).
- **Post page `/post/<id>`:** public share shell with article structured data; `noindex`
  unless the post is public. **Hashtag pages `/hashtag/<tag>`** (noindex).
- **"Requirement" posts** exist as a post kind (structured text: quantity, budget, city,
  category, needed-by), gated by `surface.requirements`; there is no quote workflow.

### 5.3 Explore `/explore` (guest-OK)

Search box with quick chips, live stats strip (businesses, members), "Browse by industry"
tiles, a destination grid, suggested people. Search hits people, businesses, communities
(if on), events and courses.

### 5.4 Profile `/profile`, `/profile/<handle>`

- **Own profile tabs:** Overview · Business · Posts · Learning (if learning is on). Cover,
  avatar, trust ring, connection and post counts, **Journey rail**.
- **Edit:** name, role, company, city, headline, about, phone, email, website, available
  for work, skills, avatar and cover uploads.
- **Public profile:** About, Contact, Businesses, Connections, Posts. Contact details show
  only to connected members. **Connect** (none → requested → connected) and **Message**.

### 5.5 Businesses and Directory

- **My Businesses `/businesses`:** list with *Primary* badge, make-primary, slot quota
  (`user_business_slots`, extra slots purchasable by staff grant).
- **Create wizard `/businesses/new`:** Basics · Brand · Catalogue · Publish. Name (required),
  type, industry, city with map picker (lat/lng), GST toggle + GSTIN (15 chars), MSME,
  description, website, phone, email, address, logo and cover, "publish to directory".
- **Business settings `/businesses/<slug>/settings`:** details (incl. **opening hours**) and
  **catalogue** (sections and items; max 4 photos per item, 10 items per section, enforced
  in the database). The old Business Workspace/CRM was removed.
- **Public business page `/business/<slug>` (guest-OK, indexable):** tabs Overview ·
  Catalogue · Contact; follow, share, directions / open in maps, hours with live
  open/closed, map, verification badges (GST, exporter), trust ring, "Ask AI" panel
  (deterministic sentence parser), `LocalBusiness` structured data. The enquiry button is a
  toast only — nothing is persisted.
- **Directory `/directory`:** Directory list or Map views; browse **by category** (18
  industries) or **by district** (tiles with icons); chips All · Verified · Exporters · On
  map; universal search over name, owner, mobile, category, city (`search_directory`);
  own listing pinned first; URL-shareable filters. Only `status=active AND published≠false`.

### 5.6 Messages `/messages` and Channels `/channels`

- **Messages:** direct messages only. Filters All / Unread / Online; pinned threads;
  search; delete-for-me. Composer: text, emoji, **voice notes**, photo / file / business
  card / location. Bubbles: reactions, reply, delete own, inline maps. Realtime read
  receipts and typing. Collapsible counterparty rail. New message → DM or group.
- **Channels:** a room is a `conversations` row. A **channel** is read-only broadcast
  (`post_policy='admins'`); a **group** lets anyone post. Slack-style layout: Joined | Discover,
  collapsible sections per level (own level first), search, pinned posts, replies, an
  **About** panel. Discover lists only rooms the member's level is allowed to see; join via
  `join_room`, leave via `conversation_leave`. Each of the five levels has a cohort group and an
  announcements channel.

### 5.7 Communities `/communities`, `/community/<slug>` — hidden by default

When switched on: filters All / Districts / Manufacturing / Tech / Trade / Services /
Joined; 58 official district communities (one per district, staff-designated, verified badge);
a community page with Overview, Chat, Events, Members; membership Public or Approval
Required; roles owner / admin / moderator / member; creation needs `communities.create`.
Currently the pages render nothing and redirect to `/` because the surface is off. The
backend (district auto-join, memberships, posts) keeps running underneath.

### 5.8 Events `/events`, `/event/<slug>`

See [section 8](#8-events-and-tickets).

### 5.9 Learning `/learning`, `/course/<slug>`; Tracker `/habits` `/progress` `/board`

See [section 7](#7-learning-lms-in-depth) and [section 9](#9-vkm-90-day-tracker).

### 5.10 Leaderboard `/leaderboard`

Hero, podium (top 3), your own card, ranked list, "How you earn points". Filters All ·
Verified · Community (if on) · Learning, plus search. **Reputation 0–1000** is a weighted
sum of eight pillars: Business Growth 24 %, Business Influence 20 %, Trust 20 %, Community
12 %, Learning 8 %, Followers 6 %, Events 6 %, AI Contribution 4 %. **Fan levels:** Explorer
→ Contributor → Professional → Influencer → Leader → Business Icon → Legend. Achievement
badges (Top Mentor, Top Exporter, …) and a detail drawer. Computed client-side with realtime refetch.

### 5.11 Unik AI `/ai`

Conversational assistant with the member's account context loaded (`ai_member_context`) and
platform search; persistent threads, named agents, personas (e.g. a Tenglish "Venu Kalyan"
persona), reference cards when it cites real items. Metered per request (`ai_assistant`
entitlement), history kept 30 days. Mobile has the same launchpad, agents, chat, history and
markdown rendering with an offline fallback.

### 5.12 Notifications `/notifications`

Tabs All · Unread · Business · AI · Security. Mark all read, dismiss, snooze. Inline
actions (Accept/Decline connection, Reply, View, Chat…). Notices leading to a switched-off
surface are hidden. Auto-purged after 15 days.

### 5.13 Membership `/membership` and Partner programme `/refer`

See [section 10](#10-money-sales-memberships-affiliate).

### 5.14 Settings `/settings` (single page)

Sections: **Account** (member ID, email with verify, phone link via OTP) · **Security**
(login alerts, passkeys, TOTP 2FA where enabled, security score, **devices** list with
per-device sign-out) · **Preferences** (theme, app language English/Telugu, translate-into
language, timezone, notification channels per push/email/SMS/WhatsApp, toast sound) ·
**Privacy & data** (Help, Privacy, Terms, Refund, **Delete account**) · **Sign out**.
Legacy sub-URLs (`/settings/language`, `/settings/sync`…) still resolve to an anchor.

### 5.15 Public, legal and SEO pages

`/about`, `/contact`, `/faq`, `/terms`, `/privacy`, `/refund` (courses and event tickets —
membership is free), `/legal` hub, `/delete-account` (works without signing in; completes
within 30 days), `/unsubscribe` (token link, asks confirmation, only the email channel
changes), `/content/<kind>/<slug>` (CMS pages: page, blog, help, legal, banner, email).
Policy text carries Telugu alongside English.

SEO: dynamic `robots.ts`, `sitemap.xml` index with paged section files (5,000 URLs each),
`llms.txt`, IndexNow key, Apple association file (404 until the Team ID is set).
`POST /api/translate` (≤ 8,000 chars, 12 languages) and `GET /api/ig-cover`.

### 5.16 Cross-cutting

- **Languages:** app chrome in English and Telugu (Hindi exists in the type); posts
  translatable into English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Gujarati,
  Punjabi, Bengali, Odia, Urdu.
- **View state in the URL:** tab, filter, mode and query live in the query string so links share exactly what you see.
- **Uploads:** camera/gallery; HEIC converts; images compress client-side; everything goes
  to R2 through the storage gateway.
- **Theme:** light default, dark (X "Lights Out" style), set before first paint. Brand
  colour is navy and gold family (see the changelog for the 2026-09-10 brand refresh); the
  mobile brand colour can be overridden remotely.

---

## 6. The Android app — every section

### 6.1 Structure

- **Four tabs** (floating glass bar): **Feed** (`home`), **Learning**, **Directory** (route key
  `clubs`, kept as the remote-config key), **Profile**. Each tab can be hidden remotely;
  at least one is always kept. Android back returns to the primary tab, not out of the app.
- **Provider order → gates:** maintenance/force-update/APK prompt/OTA bar → device limit →
  first password → app. A **mini player** and status bar overlay are always mounted.
- **Boot:** animated splash with time-aware greeting and chime, then straight to Home or Login;
  after 4 s without navigating it shows "Taking longer than expected" with Try again.

### 6.2 Home (two panes)

- **Feed pane:** modes For You · Latest · Following · Trending · Saved; client ranking with
  seen-demotion (~3 days); showcase flip-card rail; "Businesses to know" and "People" rails;
  post cards with reactions burst, translate, report, edit-with-diff.
- **Explore pane:** greeting with name and city, search, a grid of "doors", one featured
  item (event or business), "Happening now", a courses rail, a next-step nudge.
- **Reels:** tapping a feed video opens a vertical full-screen reel over all videos in the feed
  (react / comment / share / save overlays). Images open a pinch-zoom viewer with save-to-gallery.
  Only the post owning the viewport plays (Android decoder limit); others sit on a poster.
- **Home menu sheet:** Profile, Businesses, Directory, Channels, Tracker, Leaderboard, Unik AI, Affiliate (some hidden by flags).

### 6.3 Create `create/post`

Kinds: update, question, achievement, poll, event, community (community is a stub: admins manage them).
Audience picker, post-as-business, media carousel (gallery, camera, video, GIF), image editor
with frame styles, poll builder (up to 6 options), draft autosave cleared on sign-out,
publish progress. Posting is blocked until the profile is complete. AI rewrite was removed.

### 6.4 Pushed screens

| Screen | What it does |
|---|---|
| **Search** | Grouped results: people, businesses, events, learning (communities hidden). |
| **Notifications** | Realtime inbox; tap opens destination and deletes; 15-day purge. |
| **Messages** | DMs only, Unread filter, new-message sheet, swipe-to-delete. |
| **Channels** | Ten level rooms (cohort + announcements per level) joined via `join_room`. |
| **Chat** | Realtime bubbles, read ticks, typing, **voice notes** with waveform and speed, attachments, emoji reactions, delete-for-everyone tombstones, tap-to-retry. Read-only channels explain why you cannot post. |
| **Directory** | Filters All · Verified · Near Me · Exporters · Open Now; sorts Recommended · Top Rated · Closest · Recent; list or **map** (standard/satellite/dark); GPS distances. |
| **Business page** | Today's hours highlighted, catalogue, call/WhatsApp, **save business and owner to phone contacts**. |
| **Businesses / new / settings** | Switcher, create, edit including hours editor and map location picker, AI insights sheet. Locker (PIN-gated files) component. |
| **Profile** | Tabs Overview · Business · Posts · Learning; trust ring; full edit with crop-and-upload; Journey rail; public profile with connect/message/share. |
| **Learning hub** | Tabs Catalog · Mine (All/In progress/Completed) · Wishlist · Certificates · Board; streak pill; XP burst. |
| **Course** | Lessons and the player; buy flow for paid courses. |
| **Events / Event / Tickets / Scan** | See [section 8](#8-events-and-tickets). |
| **Tracker** | VKM only; tabs Today · 90 days · Program · Ranks; step counter. |
| **Leaderboard, AI, Refer, Membership** | As on web (refer = affiliate partner programme only). |
| **Settings** | One screen: Account, Security, Devices, Appearance/Theme, Language (English/Telugu), Translate-into, Privacy & data (FAQ, Terms, Privacy, Refund), **App & Updates** (check for updates). Live-synced with web. |
| **Legal** | Text bundled natively. |
| **Invite landing `i/<code>`** | Stores the code for signup attribution and affiliate clicks. |

No native screens exist for Marketplace (redirects to Directory), Requirements, or Communities (gated).
Unknown web paths show an honest "not available on mobile" screen with "open on web".

### 6.5 Mobile-only capabilities

- **Updates:** (1) **In-app APK updater** reads `system_settings.app_update`, downloads with
  progress, hands to the system installer (sideload build only); (2) **Expo OTA** for JS-only
  changes (runtime version guards native changes; "Update ready" bar with Later/Restart);
  (3) Play Store (`androidOnPlay` flag decides where "Update" sends people).
- **Two Android flavors:** `play` (AAB, no install-packages permission) and `sideload` (APK on R2).
- **Remote config** (`system_settings.mobile_app`): branding (name, tagline, primary/secondary
  colour), 12–15 feature switches (haptics, blur, composer, createFab, suppliersRail, peopleRail…),
  per-tab visibility, **maintenance gate**, **force-update gate** (min version), support
  contact, store URLs, `androidOnPlay`. Refetched on foreground; safe defaults if it fails.
- **Deep links:** `unikbiz.com`, `www`, `app.uniklife.com`, `lms.uniklife.com` claim every path
  (Android App Links, auto-verify) plus `uniklife://`. Web-only paths map to native homes
  (`/privacy`→Legal, `/delete-account`→Settings, `/habits`→Tracker, `/workspace`→Businesses).
- **Lesson player:** native cinema mode and WebView embeds; speeds 0.5–2×, 10 s skip,
  double-tap seek, brightness gesture, landscape unlock; background playback and
  picture-in-picture (off for secure lessons); **stream-limit overlay**.
- **Mini player** above the tab bar: swipe sideways to dismiss, up/tap to expand.
- **Offline:** stale-while-revalidate cache (memory + persisted) so cold launch shows content;
  sections fail open. There is no offline write queue.
- **Haptics:** eleven semantic kinds; full-amplitude vibration on Android; admin switch.
- **Permissions:** notifications, camera/photos/microphone (posts, tickets), contacts,
  media library, foreground location, activity recognition (steps).
- **Push:** Expo push token registered per device; local notifications from the realtime
  stream work; remote delivery depends on FCM credentials (not confirmed).

---

## 7. Learning (LMS) in depth

### 7.1 Member experience

- **Hub:** Discover (featured hero, "Continue learning", popular, category groups, level
  filter Beginner/Intermediate/Advanced), My Learning, Saved, Achievements (certificates),
  learning leaderboard.
- **Course page:** player modes Watch / Listen / Read; tabs About · Resources · Notes (notes
  stored locally); sleep timer; lesson types video, article, quiz, worksheet, assignment,
  certificate.
- **Progress, XP, streaks:** watch position follows the member; XP is claimed idempotently
  at 25/50/75/100 % of a lesson, 50 % of a chapter, and course completion (`claim_learning_xp`,
  staff-tunable). A fire "+XP" burst plays on both apps.
- **Certificates** are issued on completion (staff can issue/revoke).
- **Concurrent streams:** the player takes a lease (`stream_start`/heartbeat every 30 s).
  Over the limit it pauses with "Stop it and watch here". Defaults: 2 at once; slot freed after
  5 idle minutes.

### 7.2 Access rules (all must pass; staff bypass)

1. **Level** (`audience_all`/`audience_levels`).
2. **Membership tier** (`audience_tiers`): General (never expires), Gold (6 months), Diamond
   (12 months) — staff-editable; General cannot be deleted.
3. **Batch** (`audience_batches`): cohorts with a start date.

Enforced by `course_audience_block()`, the enrolment trigger and `lesson_access_state()`
(the single decider). Paid courses cannot be self-enrolled (`tg_enrollment_paid_gate`).

### 7.3 Batches, memberships and LMS validity (migrations 0276–0279)

- `member_batches` (code, name, start, validity months or fixed end), `membership_tiers`,
  `member_memberships` (one row per member: `lms_valid_until`, `validity_source` = batch /
  tier / batch+tier / manual / import). Every member has a row (4,914 backfilled).
- **Which end date wins:** the later of batch end and membership end; a manual/import date is
  kept until changed; recalculation leaves hand-set dates alone. Dates are "valid through the
  end of that day IST". A rule that would give a past date sets nothing and reports the skip.
- **When expired:** lessons are hidden by RLS, new enrolments refused, learner sees "Your LMS
  access ended on …". Existing members stay unlimited until staff set dates.
- **Bulk updating** in Admin → People → Members ("Select all N matching"): Level / Batch /
  Membership / LMS end — audit-logged per member.

### 7.4 Release / drip (migrations 0236, 0252, 0258)

Modes: **all at once**, **in order** (lesson-by-lesson), **chapter by chapter**, **drip after
enrolment** (days), **cohort** (start date/time). Optional minimum-watch % to complete (enforced in
the apps only). `lesson_access_state` order: preview → not signed in → author/staff → not enrolled
→ scheduled → previous lesson → previous chapter → open. Locked lesson content is withheld by the DB.

### 7.5 Video

Providers: YouTube, Vimeo, Google Drive, Loom, Wistia, Dailymotion, Bunny, Cloudflare Stream,
Vidyard, MP4/URL/upload, HLS — and **Secure** (`video_provider='secure'`, migration 0275):
AES-128 encrypted adaptive HLS (360–1080p) on private R2, served only by the `unikbiz-media`
Worker with short-lived JWTs minted by `lesson-stream` (playlist ≤ 1 h, segment/key ≤ 5 min,
re-checked ~every 4 min on web, ~23 min on mobile). Drifting email watermark; no download,
right-click or PiP. Removing an enrolment cuts web playback in ~5 min. **Status:** built and
deployed; no real lesson uses it yet; the secure-player app update is not published. Embedded
providers have no watch-progress — the learner marks complete. Duration is auto-detected
(`video-meta`).

---

## 8. Events and tickets

- **Authoring is staff/host-run** (member "Host an event" was removed). Hosts and staff see a
  single **Manage** button.
- **List:** Upcoming | Past, filters All / Going / Online / In person, search, grouped by day;
  filtered by level audience.
- **Event page:** cover, host (message host), "N going" faces, gallery with photos and videos,
  timeline, add-to-calendar (.ics), share, bookmark, markdown description, **one register card**.
- **Registration is unified:** if the event has ticket types, the ticket flow *is* registration;
  otherwise RSVP. A confirmed ticket also marks RSVP "going" (migration 0198). A holder can
  cancel their own **free** ticket (0199); paid refunds are a staff action.
- **Ticketing (0183–0185):** integer-paise prices, GST rate with inclusive/exclusive pricing,
  Razorpay payment link per ticket type, max per order (default 5), held orders with expiry,
  refusal reasons (sold out, closed, not yet open, ended, cancelled…), recurrence via
  `event_occurrences`. Webhook `events-payment-webhook` matches payments by order id,
  reference, or heuristically (amount + last 10 phone digits); unplaceable payments wait for
  an admin "Mark as paid".
- **Tickets:** `my_event_tickets`; the QR carries only an opaque 128-bit token; single-use
  check-in by one conditional UPDATE. Mobile has **My tickets** and a **door scanner**
  (camera, torch, manual entry, full-screen colour verdict + haptics). Web has no check-in.
  *Known gap:* imported guests hold an RSVP, not a ticket, so the scanner cannot scan them.
- **Admin → Learning & Events → Events:** tabs Upcoming / Past / Drafts. Manager tabs
  Overview · Details · Tickets & dates · Guests. Details cover host, category, visibility,
  community, dates, registration window, recurrence, format (in person/online/both), link,
  venue, map coordinates, banner, sponsors. A new event starts as a draft with a free "General
  entry" ticket. **Guests:** one row per person (Going / Checked in / Awaiting payment /
  Interested) with mark paid / release / remove; **guest import** by member search or pasted
  CSV of emails/handles (unknown keys are reported, never invented).

---

## 9. VKM 90-day tracker

A habit and coached-programme module, **visible only to VKM-level members** and only when
`surface.tracker` is on (opt-in).

- **Web:** `/habits` (Today), `/progress` (Program), `/board` (Ranks). **App:** one Tracker
  screen with tabs Today · 90 days · Program · Ranks.
- **Programme preset:** 16 weeks, 14 scoring weeks, 90 habit days. Phases Ignite (w1–4), Build
  (5–8), Grow (9–12), Lead (13–16). Weekly proof = 250 points, habit = 10 points. Stages Starter
  0 / Mover 750 / Builder 1,750 / Leader 3,000. Milestones for first week, 7/30/90 habit days,
  21-day streak, halfway, graduate. 3 exemptions ("days off") a month.
- **Habits (ten defaults):** Body (wake before 6, 8,000 steps, 8 glasses water, 30 min move),
  Mind (read 10 pages, journal, no phone first hour), Business (reach three prospects, update
  numbers, one lesson). Steps count automatically on the app (pedometer with manual correction).
- **Proofs:** weekly and daily submissions reviewed by coaches. A "coach" is a *permission*
  (`tracker.review`, `tracker.manage`), not a table.
- **Leaderboard:** same-programme cohort, top 100, aggregates only.
- **Admin → Learning & Events → Tracker:** Weekly proofs · Daily proofs · Days off · Members · Programme.
- **Data:** schema `tracker` (migrations 0208–0214); points stay with the host (`public.xp_ledger`,
  events to `domain_events`). Packaged as reusable `@uniklife/tracker-*` workspace packages.
  VKM has *not* been migrated onto the module's own ledger (plan decision).

---

## 10. Money: sales, memberships, affiliate

### 10.1 What is sold and how

| Item | How it is paid | Who confirms |
|---|---|---|
| **Membership level** (BOSS…VKM) | Offline (UPI, bank, cash, card machine, other) | Staff |
| **Paid course** | Offline, same flow | Staff |
| **Event ticket** | Online via Razorpay payment link | Webhook / staff "Mark paid" |
| Free membership / free courses | — | — |

### 10.2 Member flow (`/membership`, app Membership screen)

Shows the current level and all five levels with prices. **"Get <level>"** sends a request
(price snapshotted from the active offer); the team contacts the member with payment details.
States: Pending → Confirmed / Not approved / Cancelled / Refunded. Pending requests can be
cancelled; "My purchases" lists history. Paid courses show **"Buy course · ₹X"** then "Payment
pending". A member cannot request a level they hold, a course they are enrolled in, or a second
pending request for the same item.

### 10.3 Staff flow (Admin → Money → Affiliate & sales)

- **Pricing & commission:** one row per level and per course — price, commission (% or flat),
  optional cap, hold days (0–180), on/off. Saving a course price also sets the course's own
  price; ₹0 makes it free and switches the offer off.
- **Sales:** pending queue with **Mark paid** (amount, method, reference) or **Reject**;
  **Record a sale** for walk-ins; **Refund**. Needs `finance.write`.
- **On confirm, in one database step:** grant the level (with history and programme-group
  updates) or enrol in the course; book the referrer's commission (pending → released after hold;
  capped; never for the buyer's own code; never twice, idempotent on `purchase:<id>`).
- **Refund** reverses an unpaid commission and deliberately **does not** revoke the level/course.
- Buying a lower level is allowed.

### 10.4 Affiliate (partner) programme (`/refer`, app Refer)

One-time commission per sale (no renewals). States: not joined → pending ("Under review") →
active / rejected / suspended. **Application** collects identity, PAN (validated), payout
destination, promotion plan. **Active portal:** Offers (apply per offer; copy code and links;
calculator "Earn ₹X when someone you refer buys UBM"), Earnings ledger (Pending, Approved, Paid,
Reversed), Payouts (UPI/bank; **minimum ₹1,000**, settled by hand). Attribution: `?ref=` on any
landing stored as `ub-aff` (default 60 days) plus a visitor id, re-validated server-side.
Admin tabs: Pricing & commission · Sales · Offers · Applications · Partners · Ledger · Payouts ·
**Plan with AI** (one prompt drafts prices and commissions; a review table must be applied —
commission capped at 50 %) · Old referral scheme (settle-only).

### 10.5 Removed or dormant

Subscription plans, pricing page, billing screen, checkout, member coupons, wallet, revenue/MRR
tabs, `checkout` / `verify-payment` / `payments-webhook` functions. The tables
(`subscription_plans`, `billing_coupons`, `user_subscriptions`…) still exist but nothing reads
them. `grant_plan` exists in `admin-ops` with no UI caller.

---

## 11. Admin console — every section

`/admin` is one catch-all page; ten sections in three groups. Access needs `admin.access`
(bootstrap owner email is always allowed). Tabs show only what the viewer's permissions allow;
a tab missing from the permission map fails closed.

**Shell:** sidebar by group · breadcrumb · **Ctrl/⌘ K palette** (jump to any permitted page, run
actions like Add a member / Import / Members waiting for approval / Add a batch, find a member by
name/email/phone/handle) · **`g` shortcuts** (`g o` Overview, `g p` People, `g c` Community, `g b`
Business, `g l` Learning, `g n` Content, `g m` Communications, `g f` Money, `g s` Settings,
`g a` Security, `g x` back to the app; `?` cheat sheet) · pending-approvals bell · 60 s polling ·
legacy URL redirects.

### Overview (`/admin`)
- **Overview:** range 7/30/90 days; growth chart (Active users, Signups, Posts, Views, Messages,
  Revenue); KPIs (DAU/WAU/MAU, stickiness, totals, retention, engagement, verified businesses, AI
  spend/error/latency); Activation, What people view, Top content, System health; CSV export.
- **Analytics:** reach, impressions, engagement, creators, cities, industries, roles, weekly
  cohort retention grid, activity heatmap.
- **Reports:** CSV-only exports (≤ 10,000 rows), each gated by its own permission — Members,
  Businesses, Revenue, Learning enrolments, Communities, Support, CRM pipeline.

### People (`/admin/people`)
- **Members:** segments (All, Pending Review, Business Owners, SIP & VKM, Restricted, AI Power
  Users); filters (district, batch, membership, LMS access); CSV export/import; **Add member**
  (name, email, phone, role, level, batch, membership, LMS end, city, district); **bulk change** of
  level / batch / membership / LMS end with audited reason; per-row approve, course-wise LMS
  access, quick-view drawer (email / call / WhatsApp / copy ID); an "Allow public signup" switch.
- **Member detail (360° view)** — tabs: Overview · Profile (edit modal: name, handle, email, phone,
  city, district, company, industry, website, bio, verified, trust score) · Posts · **Member level**
  (immediate, audit-logged move; membership/batch/LMS panel) · Payments · Security · Devices ·
  Activity (audit timeline with before→after) · AI usage · Businesses (edit) · **Account control** ·
  **Notes** (private, pinnable, audit-logged).
  Several header quick-actions (Login as, Reset password, Reset MFA, Grant credits, Notify, Report)
  are **placeholders that only show a toast**.
- **Account control** (migration 0272): **Approve**, **Restore**, **Put on hold**, **Deactivate**,
  **Ban** — each lists its effects and requires a reason when it blocks sign-in; sets an auth-level
  ban so sessions die within ~1 hour. Staff accounts and your own account are refused. **Delete
  permanently** (danger zone): needs `users.delete`, a reason and the typed email; removes the
  sign-in, profile and content; keeps businesses (owner cleared) and payment records (unlinked).
  Members cannot change their own status (`trg_profile_status_lock`).
- **Bulk import** (`admin-import`): dry run → import, chunks of ≤ 200 driven from the browser,
  idempotent by email, blank cells never overwrite. 26–27 columns (only name + email required):
  level (blank = BOSS; misspelling fails the row), groups, communities, district, batch,
  membership tier, valid-until / validity months, profile and business details (GSTIN, MSME,
  exporter…). Automatic clean-up (email typos, `+91` phones, title-case names) with a "see every
  change" CSV. Optional **welcome email** with a temporary password (off by default, ≈50/min).
  "Valid names" downloads live lists.
- **Batches & plans:** create/edit batches and membership tiers; recalculate validity; show a
  batch's members; counts coloured by status.
- **Staff & roles:** see [section 12](#12-staff-roles-and-permissions-rbac).
- **CRM:** lead pipeline board with due items (`crm.write`); win rate "—" until a lead closes.

### Community (`/admin/community`)
- **Communities:** filters (All, District Hubs, Manufacturing, Tech & IT, Trade & Retail,
  Services & Logistics, Official/Verified, Suspended); create **official** channel (district
  assignment lets the importer tag people); edit; add/remove members; official/verified and
  visibility toggles; invite link; soft-delete.
- **Groups & channels:** group vs channel differ only in `post_policy`; archive (no delete);
  member removal is a soft leave.
- **Moderation:** tabs All content · Analytics · Reports. Queue filters (type, status Live /
  Hidden / Removed / Reported, media). Actions **hide / unhide / remove / restore** with note,
  audit-logged. Full-screen review mode with keys ← → A (keep) H (hide) R (remove) Esc. Reports
  queue: Open / Reviewing / Closed; Dismiss, Reviewing, remove content.
- **Support:** real tickets; filters Open / Pending / Resolved / Closed (`support.write`).

### Business & Directory (`/admin/business`)
- **Businesses:** KPIs; search name/category/city/phone/GSTIN/slug; tabs Overview · Activity ·
  Notes · **Business control** (draft / active / on hold / deactivated / hidden; reasons required;
  restore; hard delete with typed name; an owner cannot lift a hold or self-verify, 0273); edit
  modal (name, category, city, phone, email, GSTIN).
- **District icons:** manage directory district artwork.

### Learning & Events (`/admin/learning`)
- **Courses:** list KPIs + analytics (enrolments, completions, plays, watch time, wishlists). Course
  builder, five steps: **Curriculum** (chapters/lessons, quick episode bar, resources, learner
  preview, AI quiz/description studio, thumbnail picker, media library) · **Settings** (title,
  mentor, description, level, category, duration, price/free, audience, outcomes, requirements) ·
  **Access & drip** · **Students** (grant/bulk/remove enrolment) · **Certificates** (issue/revoke).
  Header: Preview as learner, Publish/Unpublish, Delete. Lesson editor tabs Overview & Notes,
  Assessment/Quiz, Resources. Secure-video panel has a "check" that proves access → Worker → R2.
- **Progression:** XP rewards (25/50/75/100 % lesson, 50 % chapter, course complete) and the
  **level matrix** (`settings.view`).
- **Tracker:** [section 9](#9-vkm-90-day-tracker). **Events:** [section 8](#8-events-and-tickets).

### Content & Engagement (`/admin/content`)
- **CMS pages:** Landing pages, Blog, Help center, Legal, Banners (draft/published).
- **Home showcase (feed promo):** edit in memory, **Publish** to `system_settings.feed_promo`.
  Banners (design or image, 3:1, placements home/events/directory/learning) and Cards (280×168 flip
  cards, link kinds page/blog/video/event/community/learning/external). Per item: publish target
  (all / web / mobile web / only app) and **user levels**. Settings: master enable, auto-slide
  speed, auto-flip, per-surface visibility. Empty cards hides the rail everywhere.
- **SEO & AI discovery:** site name, indexing and AI-crawler toggles, links to sitemap, robots,
  `llms.txt`, directory.

### Communications (`/admin/communications`)
- **Providers & logs:** add/delete email, SMS, WhatsApp providers; test connection; delivery logs.
- **Email templates (Email Studio):** Design / Subject / Theme / HTML / Settings editor.
- **Templates (WhatsApp & SMS):** DLT template IDs, segment counter, "Send test SMS".
- **Send (Notification center):** KPIs (in-app, unread, reached, failures), per-channel
  sent/failed (30 days), audience picker (by level, course, membership).

### Money (`/admin/money`)
**Gateways** (payment gateway setup, webhook secrets) and **Affiliate & sales**
([section 10](#10-money-sales-memberships-affiliate)).

### Platform & Settings (`/admin/platform`)
- **Branding:** replace the logo with no deploy (`system_settings.branding`).
- **Mobile app:** publish `mobile_app` — Branding & icons · Hero slideshow · Gallery · Features &
  tabs (≈15 toggles, 4 tabs) · Publish guide; maintenance mode + message; force update + min
  version; store URLs; `androidOnPlay`; support email/phone.
- **Analytics:** Google Analytics 4, Meta Pixel (+ Graph token in Vault, never returned), PostHog;
  each with switch, format check, **Test connection** (`settings.configure` to save).
- **Feature flags:** kill-switch per feature, enforcement mode off/warn/hard, level matrix,
  **Denials** log.
- **AI platform:** Services (providers, default model for everyone) · Usage (requests, tokens).
- **Storage:** per-kind routing (Images, GIFs, Videos, Documents) to Built-in / R2 / Bunny; secrets stay server-side.
- **Database:** informational, largely static (no controls).
- **API & webhooks**, **Partner sync**, **Automations:** [section 16](#16-api-webhooks-automations-partner-sync).

### Security & Audit (`/admin/security`)
- **Auth policy:** member methods (Email+password, Email OTP, Mobile OTP, WhatsApp OTP, Google,
  Passkeys, Authenticator 2FA) — enable/require each; staff policy (require 2FA, passkeys,
  device approval, session timeout default 480 min, IP allow/blocklist, force logout on role change).
- **Devices & streaming:** master switch, staff exempt, devices per account (1–20, default 5),
  videos at once (1–10, default 2), slot freed after N minutes, on-limit behaviour (ask / sign out
  oldest), **per-level overrides**, live counts. View `security.view`, change `security.write`.
- **Audit log:** paginated (time, actor, action, subject, path/device), search, CSV of current page.
  "Rollback" only records a rollback — it does not undo the change.

---

## 12. Staff roles and permissions (RBAC)

- **Model:** Platform → Department → Team → Role → Permission Group → per-user overrides.
  ≈546 permission keys across ≈30 roles. Super Admin and Platform Owner are the only unrestricted roles.
- **Role templates:** super_admin, platform_admin, support, community, learning, finance, analytics,
  developer, read_only, custom (unlimited custom roles, no deploy).
- **Staff & roles tabs:** Dashboard · Staff directory · Roles & matrix · Teams · Analytics ·
  Approvals · Activity. Actions each have a permission: invite/create (`staff.invite|create|write`),
  assign role (only roles below yours), reset password / MFA, force logout, revoke/suspend,
  per-user overrides (`permissions.override`).
- **Dangerous permissions** (deletes, exports, configure, refunds, bans) are excluded from
  permission-group bundles and must be ticked one at a time.
- **Enforced at the database** since 2026-09-21: write RLS needs the matching permission
  (`finance.write`, `settings.configure`, `security.configure`, `moderation.write`, `users.write`,
  `businesses.write`, `communities.write`, `learning.write`, `events.write`, `cms.write`,
  `communications.write`, `ai.write`…). **Reads** still use the coarse `is_platform_staff()`.
- **Approvals tab:** workflows with ordered steps; the "Submit request" modal is a demo.
- **Audit:** every admin action writes `audit_logs` (actor, action, subject, reason, before/after).
- **Known gap:** permission *groups* are not resolved by `has_platform_permission()`; enabling it
  would widen 20+ roles, so it needs an audit first.
- **Many admin edge checks also pass with `admin.access`**, so any staff holding it clears them.

---

## 13. Backend: edge functions and workers

All edge functions run with the service role and check permissions themselves
(`verify_jwt=false` in config).

| Function | Purpose |
|---|---|
| `auth-otp` | send / verify / change_password OTP over email, SMS, WhatsApp; mints sessions; enforces signup gate and account guards. |
| `send-notification` | Delivery fan-out: in-app row → push (Expo + web) → email → SMS → WhatsApp; consent, quiet hours, logging; broadcasts. |
| `comm-gateway` | Test connection, send test, send templated event; honours consent/unsubscribe. |
| `ai-gateway` | Multi-vendor LLM gateway with streaming, context injection, personas, metering. |
| `storage` | R2 gateway: upload, delete, sign-get, GC of orphans, per-kind routing, quota checks (402). |
| `admin-ops` | Staff operations: create member, update details, set account state, delete user, bulk member updates, batches/tiers, notes, business control, LMS enrolment/certificates, signup policy. |
| `admin-import` | Bulk member import (start / chunk / finish). |
| `api-gateway` | Public REST API with hashed Bearer keys, scopes, 120 req/min/key. |
| `integrations` | Staff CRUD for API keys, webhooks, connectors. |
| `integrations-dispatch` | Event-bus worker (cron every minute): webhooks, connectors, automations, signed retries. |
| `user-sync` | Two-way member sync with a partner platform (signed webhooks, mapping, conflicts, dead letters). |
| `mock-partner` | Test stand-in for the partner. |
| `lesson-stream` | Mints short-lived JWTs for secure video after `lesson_access_state`. |
| `video-meta` | Duration/title lookup for lesson videos (SSRF-guarded). |
| `events-payment-webhook` | Razorpay → event orders. |
| `verify-gst` | GSTIN regex + checksum (+ optional provider); stamps the business. |
| `analytics-connect` | Test GA4 / Meta / PostHog connections. |

Workers: **`media-worker`** (`media.uniklife.dev`, deny-by-default routes, JWT types playlist /
segment / embed); **`mcp-admin`** (read-only MCP: tools `list_tables`, `list_rows`, `get_row`,
`platform_stats` over an explicit table/column allowlist, staff OAuth); **`lms-proxy`** (Pages
reverse proxy for `lms.uniklife.com`).

Scripts (`backend/scripts`): `apply-sql.mjs` (apply a single migration via Management API —
`db push` is not used), `import-courses.mjs`, `switch-storage-domain.mjs`, `lms-video/*`
(transcode, upload, R2 setup).

---

## 14. Database

279 migrations (0001–0279). Row-level security is on for every table; the client uses the
member's JWT so RLS is the authorisation layer. Domains:

| Domain | Main tables |
|---|---|
| Identity/social | `profiles`, `connections`, `follows`, `user_settings`, `user_devices`, `access_devices`, `account_deletion_requests`, `admin_notes`, `locker_*`, `referral_*` |
| Businesses | `businesses`, `business_members`, `business_followers`, `catalogue_categories/items`, `verifications`, `place_centroids` |
| Feed | `posts`, `post_media`, `post_polls`, `poll_options`, `poll_votes`, `reactions`, `comments`, `post_edits`, `saved_entities`, `reports` |
| Communities | `communities`, `community_members`, `community_channels`, `discussions`, `post_communities` |
| Messaging | `conversations`, `conversation_participants`, `messages`, `message_reactions` |
| Notifications | `notifications`, `notification_prefs`, `devices`, `comm_providers/templates/logs/events` |
| LMS | `courses`, `course_modules`, `lessons`, `enrollments`, `lesson_progress`, `certificates`, `learning_scores`, `learning_xp_events`, `stream_leases`, `member_batches`, `membership_tiers`, `member_memberships` |
| Events | `events`, `event_registrations`, `event_occurrences`, `event_ticket_types`, `event_orders`, `event_tickets`, `event_payment_events` |
| Sales/affiliate | `purchase_requests`, `affiliate_partners/offers/enrollments/clicks/conversions/payouts` |
| Tracker | schema `tracker` (programme, habits, steps, water, workouts, submissions) |
| AI | `ai_threads`, `ai_messages`, `ai_memory` (pgvector), `ai_agents`, `ai_services`, `ai_usage_events`, `ai_personas` |
| Platform | `platform_roles/permissions/staff…`, `audit_logs`, `system_settings`, `cms_documents`, `storage_settings`, `support_tickets`, `crm_leads` |
| Integrations | `api_keys`, `webhook_*`, `connectors`, `automations`, `domain_events`, `sync_*` |
| Legacy (present, unread) | `subscription_plans`, `billing_coupons`, `user_subscriptions`, `plan_entitlements` |

Notable mechanisms:

- **`domain_events`** is the outbox. Triggers emit `user.created`, `business.verified`,
  `post.created/published`, `payment.succeeded`, etc.; `integrations-dispatch` drains it.
- **`system_settings`** (key/value JSON) holds remote config: `mobile_app`, `app_update`,
  `feed_promo`, `branding`, `analytics`, `seo`, `entitlements`, `lms_xp`.
- **Key RPCs:** `resolve_user_access`, `consume_entitlement`, `audience_allows`, `lesson_access_state`,
  `claim_learning_xp`, `event_register`, `request_purchase`, `staff_confirm_purchase`,
  `staff_grant_level`, `device_checkin`, `stream_start`, `browse_rooms`, `join_room`,
  `search_directory`, `ai_member_context`.
- **pg_cron:** dispatch (every minute), purge notifications (daily, 15-day cutoff), AI history sweep,
  retention sweep, login-throttle sweep, IndexNow (every 15 min), user-sync (inbound/outbound every
  minute, pull every 15).
- **Migration practice:** apply one file at a time (`apply-sql.mjs`); verify RLS with real sessions.
  Supabase grants new tables/functions to `anon` and `authenticated` by default — every new object
  must explicitly enable RLS and revoke.

---

## 15. Notifications, email, SMS, WhatsApp, push

- **Pipeline:** a trigger or caller writes the in-app `notifications` row (Realtime streams it), then
  `send-notification` mirrors it to channels subject to per-category consent, quiet hours (which never
  silence email) and a channel switched off never being overridden. Every attempt, including
  suppressed ones with a reason, is in `comm_logs`.
- **Types:** connection, business, event, community, system, security, payment, learning, ai.
- **Email:** default provider Resend (`info@uniklife.com`, domain verified 2026-09-23); MailerSend
  also enabled; adapters for SendGrid, Brevo, Postmark. Starter templates are in the database
  (Email Studio). Unsubscribe links are HMAC tokens.
- **SMS:** **Airtel IQ** is a full provider (India DLT: customer ID, sender ID, DLT entity ID,
  per-template DLT IDs). A send counts only with a `messageRequestId` and no error; sends time out at
  15 s and are **never retried** (no duplicate detection). OTP codes are masked in logs.
- **WhatsApp:** template-based adapters (AiSensy, Interakt, MSG91, Gupshup, Twilio); whether one is
  connected was not confirmed.
- **Push:** Expo push (app) and Web Push (VAPID, each browser a revocable device row).
- **Broadcasts:** audience by level, course, membership or all.

---

## 16. API, webhooks, automations, partner sync

- **API keys** (`ub_live_…` / `ub_test_…`, SHA-256 hashed, shown once): scopes `businesses:read`,
  `posts:read`, `users:read`, `users:pii`, `plans:read`, `settings:read`, `analytics:read`,
  `events:write` (`*:write` reserved). Routes: `GET /v1/ping`, `/v1/businesses`, `/v1/posts`,
  `/v1/users`, `/v1/plans`, `/v1/platform`, `/v1/stats`; `POST /v1/events`. Email/mobile masked
  without `users:pii`. 120 req/min/key; every call logged.
- **Webhooks:** signed (HMAC), delivery log, backoff retry (max 6). Topics `user.created`,
  `business.verified`, `post.created`, `post.published`, `payment.succeeded`, `subscription.updated`.
- **Connectors:** n8n, Zapier, Make, Slack, generic webhook, email-marketing contact sync (Brevo,
  Mailchimp, SendGrid). Scope presets for CRM sync, billing, public directory, automation.
- **Automations:** canvas of trigger → conditions → actions. Triggers Member joins, Business verified,
  Requirement posted, Quote accepted, Payment succeeded, Post published. Actions call a webhook, send
  to a connector, notify a member, send an email, tag the member.
- **Partner user sync:** two-way member sync with a partner platform. Matching is on a stable external
  member ID, **never email**. Level vocabulary BOSS/UBM/MSGB/SIP/VKM (case-insensitive); anything else
  is rejected, not guessed. Field ownership decides who wins; a Uniklife-owned field is never
  overwritten. Inbound is HMAC-verified with a 5-minute timestamp window and dedupe; outbound retries
  six times. Configure in Admin → Platform → Partner sync (create connection → paste sample → mapping →
  value map → ownership → test → turn on). **Built, but the connection is inactive until go-live.**
- **Admin MCP:** see [section 13](#13-backend-edge-functions-and-workers).

---

## 17. Security model

- **RLS everywhere**, with `security definer` helpers to avoid recursion; client never decides who
  may approve or what level a member holds.
- **Locks:** level writes (0260), paid-course enrolment, `account_status` self-edit, business
  verified/status self-edit.
- **Staff:** per-permission write RLS (122 policies narrowed in 0219); sensitive reads narrowed (0221–0222);
  `decide_approval` and `write_audit_log` holes fixed (0217).
- **Secrets:** AI vendor keys in env; email/SMS/WhatsApp credentials in `comm_providers` (service-role
  only); Meta token in Vault; service-role-only tables have RLS on with no client policies.
- **The Locker:** PIN-gated document store enforced in the database and storage policies (30-minute
  unlock sessions, throttled attempts).
- **Secure video** and **device/stream limits** as above.
- **Past audits:** the 2026-09-18 pass found and fixed four real vulnerabilities (two anon-readable tables,
  a critical `decide_approval` bypass, `write_audit_log` missing a staff check, a JSON-LD stored XSS).
  Run `supabase db advisors` to re-check.
- **Account-creation outage 2026-09-26→28** ("Database error creating new user") came from a shared
  trigger referencing a missing column; fixed in 0263.

---

## 18. Switches that change the product

| Switch | Where | Effect |
|---|---|---|
| **Public signup** | Admin → People → Members / Security | Open vs invitation-only |
| **Auth methods** | Security → Auth policy | Which login methods exist |
| **Kill-switch / surface flags** | Platform → Feature flags | `surface.communities`, `tracker` (opt-in: off unless the server says yes); `products`, `requirements`, `learning` (opt-out: absent reads as on). A disabled section disappears everywhere (nav, tab, create tile, search). Communities is currently **off**. |
| **Enforcement mode** | Feature flags | off / warn / hard |
| **Device & stream limits** | Security → Devices & streaming | Limits per level |
| **Mobile remote config** | Platform → Mobile app | Branding, tabs, features, maintenance, force update |
| **APK manifest** | `system_settings.app_update` | Which APK the in-app updater offers (published by script) |
| **Feed showcase** | Content → Home showcase | Cards/banners, per surface and level |
| **SEO indexing / AI crawlers** | Content → SEO | robots, sitemap, llms.txt |
| **Analytics connections** | Platform → Analytics | GA4 / Meta / PostHog |

---

## 19. Releases and operations

- **Web:** deployed to Cloudflare Workers; no CI. After shipping, verify as a throwaway member.
- **Android:** version comes from `android/app/build.gradle` (not `app.json`; bare workflow).
  A release is one command: upload APK to R2, prune the old one, publish the `app_update` manifest
  (`mobile/scripts/publish-apk.mjs`). Play builds come from EAS, which ignores `android/` — `app.json`
  and config plugins are the truth. JS-only fixes ship by `npm run ota` (needs `--environment production`).
- **Latest:** sideload **1.6.1 (215)**; Play build 1.6.1 (216) submitted (status unconfirmed); runtime 1.6.0.
  `app.json` says versionCode 216 while `build.gradle` says 215 — that mismatch is intentional-looking
  but worth knowing.
- **Not yet in users' hands (as of 2026-10-02):** the batches/validity learner views, the secure-video
  player and link recognition on mobile.
- **iOS:** not built; EAS one-line scripts exist but Apple certificate/Team ID setup is pending.
- **Process rule:** every change is recorded in CHANGELOG.md (newest first); documentation lives in
  markdown, and PDFs are built only on request.

---

## 20. Stale documents and known gaps

### 20.1 Documents that no longer match the code
- **PLATFORM_DOCUMENTATION.md** (verified 2026-08-19): sections on plans, pricing, Razorpay checkout,
  marketplace, RFQ, quotes, 12-step signup, and the free/pro/max matrix are **historical**.
- **BACKEND.md / DATABASE.md:** original Phase-1 plan (≈55 tables, `payments-webhook`, `ocr`, `events` outbox
  that is actually `domain_events`).
- **TECH_STACK.md:** lists 183 migrations / 14 functions including deleted ones; says do not run `db push`
  (still true in spirit).
- **tracker-ux-redesign.md §§4–6:** built then reversed.
- **mobile/README.md:** says five tabs and remote push is a TODO; the app has four tabs.
- **LAUNCH-DESIGN.md:** covers only the splash and login hero.

### 20.2 Known gaps and unverified items
- Several admin member-header actions are toast-only placeholders; Staff Approvals "Submit request" is a demo;
  Admin → Database is static.
- The business-page enquiry button persists nothing.
- Imported event guests cannot be scanned at the door; web has no check-in.
- Minimum-watch % is enforced in the apps only; embedded-provider video cannot be recalled once a URL is copied.
- Mobile Drive embeds cannot be paused by the stream limiter.
- FCM remote push not confirmed; partner sync not switched live; no real lesson on secure video yet;
  Android assetlinks fingerprint and APK-signing debt (sideloads debug-signed) still open.
- Entitlement enforcement is `off`; moving to `warn`/`hard` is a staff decision.
- Web dead references: tracker route "submit" and `/businesses/<slug>/workspace` no longer exist.
- The web Razorpay client checkout for tickets was not located (the payment link URL is returned and opened).
- Read-side RBAC still coarse; permission groups unresolved.

### 20.3 Where to look next
CHANGELOG.md for the "why" of any change; `docs/` for the specialised runbooks listed at the top;
`frontend/src/lib/nav.ts`, `surfaces.ts`, `uniklife.ts`, `entitlements.ts` for gating; `backend/supabase/functions`
and `migrations` for behaviour.
