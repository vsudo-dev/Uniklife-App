# Uniklife — Platform Documentation (User Side)

> **One document, the whole platform.** Every user-facing feature on web and
> mobile, what each one is worth to a member, the complete free-vs-paid model as
> it is actually enforced, the end-to-end journeys through the product, and the
> Uniklife theme colour system.
>
> Companion documents: [USER_GUIDE.md](USER_GUIDE.md) (screen-by-screen guide) ·
> [FRONTEND_APPS.md](FRONTEND_APPS.md) · [BACKEND.md](BACKEND.md) ·
> [DATABASE.md](DATABASE.md) · [CHANGELOG.md](../CHANGELOG.md)
>
> **Verified against the code on 2026-08-19** (branch
> `feature/clubs-and-requirement-redesign`). Where marketing copy and the
> database disagree, this document reports both and says which one is enforced.

---

## Table of contents

1. [What Uniklife is](#1-what-unikbiz-is)
2. [Where it runs](#2-where-it-runs)
3. [The complete feature catalogue — web](#3-the-complete-feature-catalogue--web)
4. [The complete feature catalogue — mobile](#4-the-complete-feature-catalogue--mobile)
5. [Cross-cutting features (both apps)](#5-cross-cutting-features-both-apps)
6. [User benefits — what each part is worth](#6-user-benefits--what-each-part-is-worth)
7. [Free and paid — the whole model](#7-free-and-paid--the-whole-model)
8. [End-to-end journeys](#8-end-to-end-journeys)
9. [Uniklife theme colours](#9-unikbiz-theme-colours)
10. [Appendix — key file map](#10-appendix--key-file-map)

---

## 1. What Uniklife is

Uniklife is a **business operating system for Indian businesses** — one account
that carries the five jobs a business owner usually runs in five different
places:

| The job | Where it used to live | Where it lives on Uniklife |
|---|---|---|
| Being findable | Justdial / IndiaMART listing | **Directory** + **Business profile** |
| Buying and selling | WhatsApp groups, phone calls | **Marketplace** + **Requirements (RFQ)** + **Quotes** |
| Talking to people | WhatsApp | **Messages** + **Clubs** |
| Being known | LinkedIn | **Feed** + **Profile** + **Leaderboard** |
| Learning & meeting people | YouTube, random events | **Learning** + **Events** |

It is explicitly **not** a jobs board, a recruitment site, a student network or
a consumer shopping app. Everything is oriented around a business owner or a
founder: the feed is business updates, the marketplace is B2B, the clubs are
district business communities, and trust/verification is the connective tissue
that makes strangers safe to deal with.

**Who it's for:** entrepreneurs, founders, business owners, SMEs,
manufacturers, traders, service professionals (CAs, consultants, agencies),
mentors and investors — with Telugu-speaking districts as the home market and
first-class support for twelve Indian languages.

---

## 2. Where it runs

| Surface | What it is |
|---|---|
| **Web app** — `unikbiz.com` | Next.js app; desktop three-column shell, mobile-web five-tab bar, **installable PWA** (standalone display, app shortcuts, offline page) |
| **Android app** | Expo/React Native, package `com.uniklife.app`, current release **1.2.12 (versionCode 114)**; distributed as a direct APK with a built-in in-app updater |
| **One account, one data set** | Post from the phone, it is on the web a second later. Plans, limits, language and settings follow the account, not the device |

`unikbiz.com` links **open directly in the Android app** when it is installed
(verified App Links), and fall back to the web cleanly when it is not.

---

## 3. The complete feature catalogue — web

The web app has four route groups: frontend/public/marketing pages, auth, the member
app, and a staff-only admin console (out of scope here). Guests can browse
Explore, Marketplace, Pricing, and every public post, product, business, club,
event and course page; everything else asks them to sign in.

### 3.1 Getting in

- **Landing page `/`** — publisher-editable from the admin console (the layout
  is read from the database per request, so a publish changes the live page
  without a deploy). Signed-in members skip it and land on the feed.
- **Sign up `/signup`** — a fifteen-step wizard in two halves. The account half
  (name, public @username, email, password with a live strength meter, phone)
  and a 6-digit **email OTP** step (presented as skippable — verify later in
  Settings). The personalization half — role, goals, interests, industry,
  location (with optional GPS capture), experience, business details,
  expectations, topics to follow, businesses to follow, leaders to follow — is
  entirely skippable: every step has "Skip this step" and the header carries
  **"Save & continue later"** (mobile adds a one-tap "Skip all"). Progress is
  stored locally *and* in the cloud, so the wizard resumes exactly where you
  stopped, on any device, and never asks a question your profile already
  answers.
- **Log in `/login`** — four methods, each individually switchable by staff:
  email + password, **email OTP**, phone OTP (SMS, optional WhatsApp channel),
  and Google. **There are no magic links anywhere.** Repeated failures throttle
  rather than lock out.
- **Forgot password `/forgot`** — email → code → new password.
- **Invite links `/i/[code]`** — a landing page naming who invited you, then
  signup with the referral attached so both sides get credit.
- **Onboarding resume** — if you skipped personalization, the same wizard comes
  back later as a dismissible sheet over the feed (never a blocking screen),
  and a "Complete your profile" dialog appears only where missing information
  actually costs you something, naming the exact missing fields.

### 3.2 The shell around every page

- **Desktop:** sidebar (Home, Explore, then **Connect** — Messages,
  Communities, Events · **Deal** — Marketplace, Business Directory · **Learn**
  — Learning · **Grow** — Unik AI, Analytics · **Rewards** — Leaderboard,
  Invite & Earn · plus Profile, My Businesses, Settings) · content · a
  route-aware right rail (AI brief and open requirements on the feed, club
  discovery on Communities, your standing on Leaderboard, and so on).
- **Phone / PWA:** a five-slot tab bar — **Feed · Discover · ➕ Create · Inbox ·
  Workspace** — with the top bar hiding on scroll.
- **Create button, everywhere** — one button, eight things: Business update ·
  Requirement (RFQ) · Achievement · Question · Product · Event · Poll · Club.
- **Global search (⌘K / Ctrl-K)** — one field across people, businesses,
  products, clubs, events and courses, with recents and inline
  "Create…" / "Go to…" commands.
- **Floating Unik AI button** and a **Messenger-style chat dock** — up to three
  chat windows over whatever page you are on.
- Pull-to-refresh, sync status strip, free-access campaign banner, toasts with
  an optional sound, keyboard shortcuts, and a **learning mini-player** that
  follows you around the app while a lesson plays.

### 3.3 Social & discovery

- **Home feed `/home`** — five tabs (**For You · Following · Trending · Latest
  · Saved**); a composer with quick chips (Media, Requirement, Achievement,
  Poll, Event); an admin-curated **showcase rail** of flip-cards above the
  composer; personalized rails after onboarding; "Suppliers for you" and
  "People to know" rails mid-feed. A post counts as *seen* only after half of
  it has been on screen for a full second, so For You rotates instead of
  burning through content on a fast scroll.
- **Per-post actions** — five reactions (**Like · Celebrate · Support ·
  Insightful · Interested**) with a reactor summary, comments, poll voting,
  save, share (WhatsApp / LinkedIn / X / Email / copy link / QR code / native
  sheet), **Translate**, edit/delete your own, follow the author or business,
  report. Media posts carry images, GIFs, video with a real player, and
  documents; pasted links get automatic rich previews.
- **Single post `/post/[id]`** — public, shareable, with Article structured
  data; renders in a stripped share shell so the link looks like a real page
  to a stranger.
- **Explore `/explore`** — search across everything, browse by industry, and
  three curated strips (Businesses to watch · Communities for you · People to
  connect) that become live result sets as you type. Guest-browsable.
- **Notifications `/notifications`** — six filters (**All · Unread · Business
  · Marketplace · AI · Security**) and notices that are actionable in place:
  Accept/Decline, Send quote, Pay now, Review, Chat, Reply. The bell badge
  only counts notices that actually lead somewhere.

### 3.4 Trade

- **Marketplace `/marketplace`** — three tabs: **Products** (grid/list,
  filters, a compare bar for holding several items side by side), **Suppliers**
  (GST-verified / top-rated / exporter filters), **Requirements** (open buying
  requests, including a "No quotes yet" filter — the easiest deals to win).
  Search has three ways in on one bar: type (live suggestions), **speak**
  (voice input), or **Ask AI** — describe the need in a sentence ("basmati
  rice in Coimbatore, under ₹80 a kilo, 2 tonnes") and it parses quantity,
  city, budget and category, and shows why each result matched.
- **RFQ Studio** (inside Marketplace) — your quote desk: headline stats
  (requirements posted, quotes received, active deals, quotes sent, won, won
  value) and Received / Sent tabs with edit, revise and withdraw.
- **Product page `/product/[slug]`** — gallery, price, MOQ, specs, seller card
  with trust markers, delivery notes, deal reviews, related items; request a
  quote, enquire, chat with the product attached, share, save, report.
- **Requirement `/rfq/[id]`** — the deal room. Buyer side: receive quotes,
  compare, accept or decline with a reason, mark started, mark completed,
  review the counterparty. Supplier side: quote, revise, withdraw. Both sides
  see a **deal roadmap** (Posted → Quoted → Decided → Started → Completed)
  with a real date on every stage — a stage with no timestamp is drawn as
  pending, never given an invented date.
- **Posting a requirement — the four questions.** The composer asks only what
  a supplier cannot quote without: **what · how many · where · roughly what
  budget**, with everything else behind "Add more details". It first asks
  **Product or Service** and changes the form to match — a product requirement
  asks quantity and delivery address; a service requirement asks frequency and
  *where the work happens* (a CA works remotely, an electrician has to come to
  the shop). Categories follow that answer from one shared catalogue, so
  services get local-trade categories and products keep the industrial ones.
- **Business Directory `/directory`** — list, **map** (light/dark tiles,
  business-logo pins, open-in-Google-Maps/Apple-Maps/Waze) and **For You**
  (AI-recommended businesses *with the reason shown*). Your own listing is
  pinned first so you see what a buyer sees.
- **Public business profile `/business/[slug]`** — Overview · Products ·
  Reviews · Trust · Contact, a facts strip (years in business, response time,
  rating…), **business hours with a live open/closed state**, a location map,
  follow, enquire, request a quote, share, report. Public and indexable.

### 3.5 Your own business

- **My Businesses `/businesses`** — every business you own, with a switcher in
  the top bar so you can act *as* a business anywhere in the app. Creation is
  a four-step wizard (Basics · Brand · Marketplace · Publish). Included
  profiles are plan-scoped (Free 1 · Pro 1 · Max 3).
- **Business Workspace `/businesses/[slug]/workspace`** — the back office,
  with its own chrome. Four panels: **Home** (live stats and next actions),
  **Catalogue** (add, edit, reorder, retire products *and* services — photos,
  price, MOQ, specs, variants; caps per plan: Free 3 · Pro 50 · Max 250),
  **Inbox** (every buying signal in one queue — respond, convert to chat, or
  quote), and **CRM** (open enquiries, live requirements you can quote right
  now, quotes exchanged, leads with their source, your network, reviews,
  catalogue performance).
- **The Locker** — a **PIN-locked document store** inside the Workspace for
  GST certificates, MSME registration, ISO, bank letters, contracts,
  insurance. The lock is enforced in the database and storage policies, not
  just the interface: without an active unlock session the files cannot be
  read and a download URL cannot even be minted. Unlock sessions expire after
  30 minutes; failed attempts throttle and then lock out.

### 3.6 Identity, community, growth

- **Profile `/profile` and `/profile/[username]`** — cover, trust-score band,
  verification badges, connection count, and seven tabs: Overview · Business ·
  Posts · Products · Reviews · Analytics · Learning. Overview carries earned
  credentials — GST verified, Exporter, Responsive seller, deal reviews.
  Contact rows respect your privacy settings.
- **Uniklife journey** — five programmes in fixed order, **BOSS → UBM → MSGB →
  SIP → VKM**, drawn as a segmented rail on the profile header with a
  "Stage n of 5" readout and a YOU marker. The ordering is mirrored
  identically on web, mobile and in the database.
- **Communities / Clubs `/communities`** — All / My clubs / Discover, with
  **your official district club pinned** (one per district, verified badge).
  A club page has Overview · Group chat · Discussions · Events · Members ·
  About, with open or approval-required joining.
- **Events `/events`** — All · Going · Hosting · Community · Online · In
  person; an event page carries a countdown, attendee list, gallery, facts
  panel, one-tap RSVP, share, and message-the-organizer. Hosting includes
  registration management.
- **Learning `/learning`** — Home · Explore · My learning · Wishlist ·
  Certificates · Leaders. Watch progress follows you across devices; a
  floating mini-player follows you around the app; points, streaks and a
  learning leaderboard. Premium courses are marked on the card and gated per
  course by minimum plan — the course stays previewable, only Enrol becomes an
  upgrade prompt.
- **Unik AI `/ai`** — a conversational assistant with your business context
  loaded. Six modules — Business Advisor · Lead Generator · Profile Optimizer
  · Business Health · Content Generator · Idea Validator — plus named agents,
  renameable conversation history, and **reference cards**: when the AI cites
  a requirement, business or course, it renders the real card so you can act
  on it. Credits are plan-metered.
- **Analytics `/analytics`** — ranges Today/7D/14D/30D/90D, CSV export, charts
  switching between Views / Engagement / Posts. Tabs adapt to plan: basic gets
  Overview + Notes; full gets Overview · Traffic · Content · Network ·
  Insights.
- **Leaderboard `/leaderboard`** — ranked members, podium for the top three,
  five scopes (All · Verified · Market · Community · Learning), and your own
  standing with a published points guide beside it.
- **Invite & Earn `/refer`** — your personal invite link with one-tap sharing
  to WhatsApp / Email / LinkedIn, and four tabs: Leaderboard · Your referrals
  · Earnings (a ledger, in rupees) · Challenges. Referrals carry a visible
  state machine — Pending → Signed up → **Activated** → Rewarded — and rewards
  land on activation, not signup.

### 3.7 Messages

One responsive page (`/messages`): conversation list, thread, and a
collapsible counterparty profile rail on wide screens. Typing indicators, read
state, **voice notes with a live waveform**, photos/video/documents, emoji
picker, and **quotations inline in the thread** with Accept / Counter — the
negotiation and the document share one place. A compose sheet searches people
and opens or creates the DM.

### 3.8 Settings, billing, legal

- **Settings `/settings`** — six tabs: **General** (account, preferences,
  theme, support, sign out) · **Billing & plan** · **Security** (a scored
  security posture with passkeys, TOTP 2FA, login alerts, recovery codes,
  device sessions with per-device revoke, and privacy switches — private
  profile, show email/phone/location, searchable in directory) ·
  **Notifications** (per-category channel consent, quiet hours, and every
  push-enrolled browser listed and revocable) · **Language & region** ·
  **Sync & offline**.
- **Pricing `/pricing`** — public; see [section 7](#7-free-and-paid--the-whole-model).
- **Public & legal pages** — About, Contact, FAQ, Legal hub, Terms, Privacy,
  **Cancellation & Refund (14-day window)**, **Delete account** (works
  *without* signing in — a Play Store requirement and the honest answer to
  "how do I leave"), and **Unsubscribe** (token-linked from emails, no login
  needed). Policy text carries Telugu alongside English.

---

## 4. The complete feature catalogue — mobile

The Android app mirrors the web feature set with a native shape: five tabs
behind a frosted-glass bar — **Home · Clubs · ➕ Create · Messages · Profile**
— swipeable, remotely switchable per tab, with Android back always returning
to the primary tab instead of quitting.

### 4.1 Home: two panes

- **Explore pane** — a discovery home styled like a booking app: greeting with
  your name and city, live network search, a tile grid of destinations
  (Marketplace, Directory, Clubs, Events, Unik AI, Learning, Reputation,
  Invite), a next-event stamp beside a nearby-businesses map card, live cards
  for open RFQs and events, and a computed next-step nudge ("Add GST so buyers
  trust you", "List your first product").
- **Feed pane** — the same five reading modes as web, the inline composer
  card, upcoming-events rail, the admin-editable flip-card showcase rail, and
  mid-feed supplier/people rails. Reactions burst with particles; every post
  action from web is present, plus dwell-based seen-tracking and
  pull-to-refresh.

### 4.2 Native-first surfaces

- **Reels** — tapping any feed video opens a full-screen vertical reel that
  pages through every video in the current feed, Shorts-style, with react /
  comment / share / save overlaid. Images open a pinch-zoom viewer with a
  download-to-gallery button.
- **Create** — an X/Instagram-density composer: audience picker,
  post-as-business switch, type chips, media carousel (gallery, camera, video,
  GIF pack), an image editor with frame styles, a poll builder (up to 6
  options), **AI "recompose" of the draft**, draft autosave, and a publish
  progress bar. Heavier objects get focused screens: Requirement (two
  questions → four forms: I need vs I offer × Product vs Service), Product,
  Event, Club.
- **Marketplace, Directory, Business pages** — as on web, plus: real GPS
  distances, a live pin map, **call and WhatsApp buttons**, and **save the
  business and its owner to phone contacts**.
- **Business workspace** — Dashboard · Catalogue · Enquiries (with new-count
  badge) · Quotes · Audience · Edit (including an opening-hours editor and a
  map location picker) · **Locker** (PIN-gated, photo/video/document upload),
  plus an AI Business-insights sheet that separates measured metrics from a
  labelled AI read.
- **Clubs** — hub with All / Joined / Discover, your district club pinned, and
  a club page with a persistent identity header that condenses on scroll and
  five swipeable panes: **Overview · Chat · Ask · Events · People**. Threads
  are Reddit-shaped with oldest-first replies.
- **Events / Learning** — RSVP with attendee roster and add-to-Google-Calendar;
  the lesson player supports interactive embeds and a temporary landscape
  unlock.
- **Chat** — realtime, grouped bubbles, read receipts, typing indicator,
  **voice notes with recording meter and playback speed**, attachments, emoji
  quick-reactions, delete-for-everyone tombstones, tap-to-retry, and rich card
  kinds (quotes, product notes, meeting invites). Inbox is scoped Personal vs
  Business with per-scope unread counts, and Unik AI agent conversations pin
  to the top.
- **Profile** — cover hero, trust ring, completion tips, full edit modal with
  crop-and-upload, the Uniklife journey rail, and a public-profile variant
  with connect / message / share.

### 4.3 Mobile-only capabilities

- **In-app APK updates** — the app reads a published update manifest, compares
  versions, downloads the new APK from the CDN with a progress bar, and hands
  it to the system installer. Checked at launch, on foreground, and manually
  from Settings → Check for updates. Expo OTA is disabled — this *is* the
  update channel.
- **Deep links** — the app claims every `unikbiz.com` path (verified App
  Links) and maps web-only paths to native homes (`/pricing` → Settings →
  Plan, `/privacy` → Legal, and so on). Unimplemented paths land on an honest
  "not available on mobile" screen, never a fake page. Every outbound share
  link is a real, guest-viewable web URL.
- **Remote config** — an admin publish reaches devices without a restart:
  branding (app name, tagline, **primary colour override**), feature switches
  (haptics, blur, composer, rails…), per-tab visibility, a full-screen
  **maintenance gate** and a **force-update gate** with minimum version.
- **Offline behaviour** — a stale-while-revalidate cache with a memory tier
  and a persisted tier, so a cold launch opens on content; remote config and
  brand colour are cached; sections *fail open* (a dropped request never hides
  the marketplace). Sync settings expose background sync, Wi-Fi-only for large
  media, low-power mode and a conflict-strategy picker.
- **Notifications** — realtime in-app inbox with an app-wide unread badge,
  OS tray notifications while running, in-app toasts in the foreground, and
  auto-purge of rows older than 15 days. (Remote push is wired to activate the
  moment FCM credentials are added; it is deliberately a no-op today.)
- **Video on Android** — only the post owning the viewport plays (device
  decoder limits); every other card sits on a generated first-frame poster.
  Background playback and picture-in-picture are enabled.
- **Native touches** — an animated launch splash with time-aware greetings, a
  launch chime with synchronized haptics, eleven semantic haptic kinds,
  edge-to-edge layout, left-edge swipe-back, portrait lock with a landscape
  unlock for lessons, GPS distances, contacts write, and device registration
  so the session shows up by name in Settings → Devices.

### 4.4 Signup on mobile

**OTP-first, twelve steps, personalization fully skippable.** Account (name,
live username availability, email, password strength meter, optional mobile,
terms consent, invite-code confirmation) → **6-digit email OTP with autofill**
(verifying mints the session, so every later step writes straight to the
profile and the referral is credited immediately) → nine skippable
personalization steps (role, goals, interests, industry, location, experience,
business, expectations, topics) with a persistent "Skip all" → an animated
"Personalizing Uniklife" finish. Google sign-up skips the OTP step. Anyone who
skips is caught later by a three-question, resumable personalize sheet in the
feed. Login offers password or email-OTP plus Google; password recovery is a
three-stage OTP flow.

---

## 5. Cross-cutting features (both apps)

### Languages & translation

- **App chrome in three languages: English, తెలుగు (Telugu), हिन्दी (Hindi)** —
  applied live on selection and synced to the account. Telugu is first-class
  (the home market); a hard codebase rule keeps Telugu strings in the i18n and
  legal-content tables only, so no screen can override the language a member
  chose.
- **Post translation into twelve languages:** English, Telugu, Hindi, Tamil,
  Kannada, Malayalam, Marathi, Gujarati, Punjabi, Bengali, Odia, Urdu. Posts
  always render the author's original first; **Translate** converts on demand
  with a "See original" toggle.
- Currency (INR, USD, EUR, GBP, AED, SGD, JPY), timezone, date format, Indian
  vs international number grouping, metric vs imperial — all in Settings →
  Language & region.

### Trust & verification

Seven verification levels (Unverified → Email → Phone → Identity → **Business
Verified** → **Premium Verified** → Enterprise) and a 0–100 trust score shown
as a band (Excellent 85+ · Very Good 70+ · Good 55+ · Average 40+ · Needs
Improvement) — rendered consistently in feed bylines, marketplace cards,
directory rows, search results and chat headers. **GST verification is a
first-class chip** and the single largest one-time points award (+30), on
purpose.

### Safety, reporting & privacy

Report is available on posts, comments, products, businesses, clubs, events
and people, with explicit reasons (Scam or fraud · Spam · Fake business or
product · Inappropriate content · Copyright violation · Fake reviews ·
Something else). Block, mute, leave a club, delete your own content. Granular
privacy switches, device/session management with per-device revoke, and
account deletion from Settings **or** from `/delete-account` without logging
in.

### Media

Camera or gallery on phones, drag-and-drop on web. iPhone HEIC photos convert
automatically; images compress and crop client-side before upload; up to 10
files per post; a full-screen pinch-zoom media viewer with save-to-gallery on
the phone. All uploads go to Cloudflare R2 through the platform's storage
gateway. Per-file ceilings and total storage are plan-scoped
(see [7.3](#73-the-enforced-entitlement-matrix)).

### Notifications & push

In-app bell with six filters and inline actions on both apps; **web push**
per-browser (each browser is its own revocable device row); email, SMS and
WhatsApp mirrors governed by per-channel consent and quiet hours — quiet hours
silence the interrupting channels but never email, and a channel you switched
off is never overridden.

### Surface switches (platform-wide kill-switch)

Whole sections — **Products, Requirements, Learning**, and the act of posting
a product — are switchable platform-wide by staff. When one is off it
disappears cleanly: the nav row goes, the tab goes, the create tile goes, and
an emptied nav group heading goes with it. Sections **fail open** (an offline
entitlement fetch never hides the marketplace); product posting **fails
closed**. You never see a menu item that leads to nothing.

---

## 6. User benefits — what each part is worth

The short version of "why would a business owner use this", feature by
feature:

| Feature | The benefit in one sentence |
|---|---|
| **Business profile + Directory** | Be findable with proof attached — GST chip, trust band, live open/closed hours — instead of a listing anyone could have bought. |
| **Requirements (RFQ)** | Get quotes instead of chasing: post the four things a supplier needs and the request lands in every matching supplier's rail. |
| **Deal roadmap** | Every stage of a deal has a real date on it — no more "where are we on this?" phone calls. |
| **Quotes inline in chat** | The negotiation and the document live in one thread; Accept/Counter is one tap. |
| **Marketplace Ask-AI search** | Describe the need in one sentence, in plain words, and get parsed, explained matches — no filter gymnastics. |
| **Compare bar** | Hold several products side by side before enquiring — the B2B equivalent of a shortlist. |
| **Trust system** | You never have to leave what you're doing to decide whether to take a counterparty seriously — the level and band are visible everywhere they appear. |
| **The Locker** | Certificates and contracts in a PIN-locked store that even the platform's own interface cannot open without your PIN session. |
| **Clubs (district)** | Your district's business community, pre-built and official — the local network without the WhatsApp-group chaos. |
| **Events** | Host with real registration management, or find what's on nearby; RSVP is one tap and it lands in your calendar. |
| **Learning** | Courses with progress that follows you across devices, certificates, and a mini-player so a lesson doesn't stop you working. |
| **Unik AI** | An assistant that already knows your business context, cites real requirements and businesses as actionable cards, and never bills silently — credits are visible and plan-scoped. |
| **Analytics** | Engagement per view, traffic, content and network views — enough to know if the effort is working, exportable to CSV. |
| **Translation** | A Telugu-speaking fabricator and a Gujarati-speaking trader can do business without either writing in a second language. |
| **Leaderboard & points** | The highest-scoring actions are the ones that make you a better counterparty, not the ones that make you noisier. |
| **Invite & Earn** | Indian B2B runs on referral; this makes existing behaviour payable, with a visible state machine that tells you exactly who to nudge. |
| **Uniklife journey** | Your stage in the five-programme journey (BOSS → UBM → MSGB → SIP → VKM) is visible on your profile — progress reads at a glance. |
| **PWA + Android app + deep links** | One account everywhere; a link shared over WhatsApp opens in the app if you have it, in the browser if you don't. |
| **Security page** | Passkeys, 2FA, login alerts, per-device revoke — and a score that tells you what to fix first. |
| **Honest exits** | Unsubscribe without logging in; delete your account without logging in; a 14-day refund window in writing. |

---

## 7. Free and paid — the whole model

Three tiers — **Free, Pro, Max** — priced in INR and currently sold **yearly
only** (monthly pricing exists per-plan but is globally hidden by a billing
switch). Everything a plan includes is **data, not code**: a feature registry,
a plan × feature matrix, per-user overrides, and one database choke point
(`consume_entitlement`) called by triggers on every creatable row — so the
same limit behaves identically on web and phone, and an upgrade lands without
a logout.

A platform-wide **enforcement mode** (`off | warn | hard`) decides whether a
denial blocks or is merely logged. **The platform currently ships in `warn`
mode:** a member over a limit sees a soft notice ("We're not blocking this
yet"), the action still succeeds, and the denial is recorded so the impact of
flipping to `hard` is known in advance. Staff and service processes are never
metered.

### 7.1 Plans & prices

| | **Free** | **Pro** | **Max** |
|---|---|---|---|
| Price | ₹0 | **₹499/mo · ₹4,999/yr** | **₹799/mo · ₹7,999/yr** |
| Badge | — | MOST POPULAR | BEST VALUE |
| Pitch | Explore Uniklife and get your business online | For active founders, SMEs & professionals | Maximum functionality for serious businesses |
| Tier tag in the UI | none, by design | `PRO` (blue→violet gradient) | `MAX` (amber→orange gradient) |

Yearly saves ~17% on both paid tiers. Prices are GST-inclusive as charged.
GST percentage (18%) is stored per plan for future itemisation. An
**Enterprise** tier (custom pricing, contact sales) exists in the catalogue
but is not self-serve — checkout refuses plans without a listed price.

### 7.2 The marketed comparison (pricing page)

| | Free | Pro | Max |
|---|---|---|---|
| Posts / month | 10 | 100 | Unlimited |
| Connections / month | 10 | 100 | Unlimited |
| Quotations / month | ✗ | 100 | Unlimited |
| Catalogue items | 3 | 50 | 250 |
| Storage | 100 MB | 5 GB | 20 GB |
| Max upload size | 5 MB | 50 MB | 250 MB |
| AI requests / month | ✗ | 100 | 500 |
| Business analytics | ✗ | Basic | Advanced |
| Collaborations & city clubs | ✗ | ✓ | ✓ |
| Premium LMS & events | ✗ | ✗ | ✓ |
| Verification eligibility | ✗ | ✓ | Premium |
| Search visibility | Standard | Boosted | Highest |
| Support | Community | Priority | Priority |
| Business profiles | 1 | 1 | 3 |

### 7.3 The enforced entitlement matrix

What the database actually enforces, per feature key (— means the plan has no
row for that feature, which resolves to *not granted*):

| Feature | Free | Pro | Max |
|---|---|---|---|
| Posts / month | **10** | **100** | Unlimited |
| Images per post | **2** | **10** | **20** |
| Post types: update, question, achievement | ✓ | ✓ | ✓ |
| **Polls** | ✗ | ✓ | ✓ |
| **Video in posts** | ✗ | ✓ | ✓ |
| **Documents in posts** | ✗ | ✓ | ✓ |
| Comments & reviews | ✓ | ✓ | ✓ |
| Connections / month | **10** | **100** | Unlimited |
| **Direct messaging** | **✓** (kept free — see note) | ✓ | ✓ |
| Business directory listing | ✓ | ✓ | ✓ |
| **Buyer enquiries** | **✓** (kept free — see note) | ✓ | ✓ |
| Quotations sent / month | ✗ | **100** | Unlimited |
| **Requirements (RFQs) posted / month** | ✗ | **50** | Unlimited |
| Catalogue items (live count) | **3** | **50** | **250** |
| Business profiles (live count) | **1** | **1** | **3** |
| Clubs created (live count) | ✗ | **3** | Unlimited |
| Events created / month | ✗ | **5** | Unlimited |
| Event registration | ✓ | ✓ | ✓ |
| Standard events & courses | ✓ | ✓ | ✓ |
| **Premium events** | — | — | ✓ |
| **Premium courses (LMS)** | — | — | ✓ (per-course minimum plan, cumulative) |
| AI credits / month | ✗ | **100** | **500** |
| **Advanced AI** | — | — | ✓ |
| Business analytics | ✗ | ✓ Basic | ✓ + Advanced |
| Collaborations | — | ✓ | ✓ |
| City clubs | — | ✓ | ✓ |
| Storage (running balance, freed on delete) | **100 MB** | **5 GB** | **20 GB** |
| Max upload size per file | **5 MB** | **50 MB** | **250 MB** |
| Verification eligibility | ✗ | ✓ | ✓ (marketed as "Premium") |
| Priority support | ✗ | ✓ | ✓ |
| Search boost level | — | 1 | 2 |

> **The two deliberate free-tier reversals.** Direct messaging and buyer
> enquiries are **enabled on Free** in the database even though the pricing
> page marks them paid. The reasoning is recorded in the migrations: taking a
> feature away from existing accounts to create upgrade pressure costs more in
> churn and support than it earns — and the enquiry *is* the product a paying
> seller is buying, so the buyer's side of it must be free.

How the limits behave:

- **Monthly allowances** (posts, connections, quotations, RFQs, events, AI)
  reset on the calendar month. Deleting does not refund the month's count.
- **Live counts** (catalogue, business profiles, clubs created) free the slot
  when you delete.
- **Storage is a balance, not a monthly quota** — bytes come back when a file
  is deleted.
- When a limit bites, the message names the thing in plain words ("posts",
  "direct messaging", "catalogue items"), never an internal key, and the
  paywall names the plan that lifts it.

### 7.4 What paid gets beyond the numbers

- **A tier badge beside the wordmark** — `PRO` (blue→violet) or `MAX`
  (amber→orange), account-wide on web and mobile. Free deliberately has no
  badge. Labels and gradients are admin-editable, so renaming a tier is not a
  deploy.
- **Premium courses and events** — per-course minimum plan, cumulative (Max
  clears Pro and Free courses). The course stays previewable; only Enrol
  becomes an upgrade prompt.
- **Advanced AI + five times the credits** — genuinely metered per request by
  the AI gateway.
- **Advanced analytics** (Max) — the Traffic / Content / Network / Insights
  tabs.
- **Three business profiles** (Max) — enforced both at creation and in quota
  checks.
- Verification eligibility, priority support and the search boost exist as
  plan flags in the matrix (reserved perks — the ranking and support systems
  do not consume them yet; see [7.9](#79-where-copy-and-enforcement-disagree-today)).

### 7.5 Add-ons (as marketed)

| Add-on | Price |
|---|---|
| AI credit pack — 5,000 extra credits | ₹499 |
| Business verification — GST + premium trust badge review | ₹999 |
| Featured listing — homepage + trending, 7 days | ₹1,499 |
| Marketplace boost — priority in search & RFQ matching | ₹799 |

> Add-on purchase is not wired yet — the cards are display-only today
> (see [7.9](#79-where-copy-and-enforcement-disagree-today)).

### 7.6 Checkout, coupons & billing

- **The pricing page recommends before it sells.** It reads your *actual*
  usage — chats running, quotations raised, posts, connections, catalogue
  size, businesses, courses, exporter status — and recommends a plan **with
  the numbers as the reason** ("62 catalogue items — beyond Pro's 50"). If
  Free already fits you, it says so and does not upsell.
- **Checkout runs on Razorpay** — UPI, cards, net banking, wallets. Prices are
  always read server-side from the plan catalogue; the browser is never
  trusted with an amount.
- **Proration is shown before you commit.** Upgrading mid-cycle at the same
  billing cycle keeps your renewal date and charges only the difference for
  the days remaining; monthly-to-yearly credits your unused month against a
  fresh year. Proration applies first, the coupon second, so a percentage
  coupon discounts what is actually due.
- **Coupons** validate before payment (percentage or flat, per-plan
  applicability, start/expiry windows, global and per-user use caps, optional
  email whitelists) and redeem atomically — a retry or webhook race can never
  double-count a use. A **100%-off coupon activates the plan instantly** with
  no payment-gateway hop; that ₹0 path is the only self-serve grant that
  exists, and it can only ever grant zero rupees.
- **Payment confirmation is double-pathed** — the browser's verify call and
  Razorpay's signed webhook race to flip the same pending payment, and
  idempotent updates make sure the plan is granted exactly once even if the
  tab closed.
- **Billing screen** (`/settings/billing` · mobile Settings → Plan): current
  plan and status, cycle, usage meters, payment history, and change-plan.

### 7.7 Free-access campaigns & complimentary grants

- **Free-access campaigns** — staff can hand *every member* Pro or Max until a
  stated date with one setting. It is only ever an upgrade: a paying Max
  member during a Pro giveaway keeps Max, and their subscription is untouched.
  A banner says which plan and until when; it renders off your actual
  entitlement source, so someone already paying is never told they are
  receiving a gift. Dismissal is permanent and account-wide.
- **Complimentary memberships** — staff-granted plans (with duration) that
  outrank subscriptions in every resolver, and can even be attached to an
  email address before the account exists.
- **Per-user overrides** — staff can raise or lower any single limit for one
  account, with a reason, a grantor and an optional expiry.

### 7.8 Refunds & cancellation (policy)

- **14 days** from the charge date for a full refund of a subscription charge;
  request by email with the invoice reference; acknowledged within 48 hours,
  processed in 5–7 business days to the original method.
- Cancellation stops the next renewal; paid features run to period end.
- Paid courses are refundable within 14 days if not substantially consumed.
- A **pro-rated refund is promised** if Uniklife materially reduces what a paid
  plan includes mid-period.
- App Store / Play purchases go through Apple/Google; marketplace goods follow
  the seller's policy, not Uniklife's.

### 7.9 Where copy and enforcement disagree today

An honest snapshot for anyone writing user-facing copy or roadmaps — the
authoritative behaviour is the database's, and these are the known deltas:

1. **Self-serve downgrade/cancel is not wired.** The client-side plan-change
   write was locked to staff in migration 0051; the working path is the admin
   grant. The pricing page, FAQ, Terms and refund policy all promise "cancel
   anytime from Settings".
2. **Free's messaging and enquiries** are enabled in the database, ✗ on the
   pricing page (see the note under 7.3).
3. **Free's plan card blurb** says "2 GB storage / 100 AI credits" in the
   static fallback catalogue; the database gives Free 100 MB and 0 AI credits.
4. **"Unused AI credits roll over"** (pricing FAQ) has no roll-over logic —
   monthly counters reset on the calendar month.
5. **"GST invoices, auto-generated"** — no invoice generator exists yet; the
   billing export button says "coming soon", and GST% is stored but never
   itemised.
6. **All four add-on cards are display-only** — no product, payment or
   entitlement behind them yet.
7. **The billing screen's usage meters are placeholders** (AI 0, storage 0,
   seats 1) rather than live entitlement reads; "team seats" is not an
   entitlement at all.
8. **The "Save 20%" flash on the yearly toggle** is hardcoded; the real saving
   is ~17%.
9. **Verification eligibility, priority support and search boost** are matrix
   flags no runtime system consumes yet.
10. **`rfq.create` (Pro: 50/month)** is enforced but never shown on the
    pricing page; likewise events created (Pro: 5/month) and clubs created
    (Pro: 3) are enforced but unadvertised.

---

## 8. End-to-end journeys

Every journey below was traced through the code on the current branch, web
and mobile. A vocabulary note first: the product says **"Requirements"**, not
"RFQ" — the URLs and the database still say `rfq` because renaming a label is
a copy change and renaming a schema is a migration.

### 8.1 Joining: sign up → verified account → personalized app

1. **Arrive** — via the landing page, a shared link (post, product, business —
   all guest-viewable), or a member's invite link `/i/[code]`, which names who
   invited you and parks the referral.
2. **Create the account** — name, public @username (live availability check),
   email, password with a strength meter, optional phone, and a required
   Terms + Privacy consent. Nothing is written to the server yet.
3. **Verify with a 6-digit OTP** — email or mobile tab on web; email-first on
   mobile, where Google sign-up skips this step entirely. The account is
   actually created at this moment, the invite code is credited immediately,
   and — because verification mints a real session server-side — every later
   answer writes straight to your profile. **The member never receives or
   clicks a link**: codes are hashed, expire in 10 minutes, are rate-limited
   (max 5 per 15 minutes, 45 s between sends, 5 verify attempts), and are
   bound to the purpose that requested them, so a password-reset code can
   never act as a signup.
4. **Personalize (all skippable)** — role → goals → interests → industry →
   location (optional GPS) → experience → business details → expectations →
   topics; web adds follow-businesses and follow-leaders steps. Per-step
   "Skip this step" everywhere; mobile has a persistent "Skip all", web a
   "Save & continue later" that keeps a cursor. Steps whose answers already
   exist on your profile are skipped forward automatically.
5. **Finish** — an animated "Personalizing Uniklife" sequence writes the
   answers, generates a headline and about paragraph, follows your chosen
   topics and leaders, and **creates your first business profile
   automatically** if you named a company. Then you land in the feed.
6. **If you skipped** — the same wizard returns later as a dismissible sheet
   over the feed (never a blocking screen), resuming mid-flow; and it
   auto-opens right after a paid checkout if personalization is still
   pending.

**Logging in later:** password, email OTP, phone OTP or Google — each method
individually switchable by staff, so a disabled method never even appears.
Failed attempts throttle with a visible countdown rather than locking you
out. **Forgot password** is a four-stage flow (email → code → new password →
done) on both apps; an unknown email is told plainly that no account uses it.

### 8.2 Setting up shop: business profile → trust → catalogue

1. **Create the business** — the four-step wizard (Basics · Brand ·
   Marketplace · Publish), from My Businesses or automatically at signup.
2. **Complete it** — the "Complete your profile" gate appears only where a
   missing field actually costs you something: the posting gate names the
   exact missing pieces (business, name, category, location, about, logo) and
   links to each, instead of showing a disabled button.
3. **Get verified** — email and phone first, then GST verification (+30 trust
   points, the single largest one-time award). The trust band and GST chip
   follow you into every card, row and chat header on the platform.
4. **List the catalogue** — products *and* services, with photos, price, MOQ
   or pricing model, delivery area, working days. Plan caps: Free 3 · Pro 50
   · Max 250.
5. **Secure the paperwork** — certificates and contracts go in the Locker,
   behind a PIN the database itself enforces.
6. **Watch the inbox** — every enquiry, quote request and follow lands in the
   Workspace inbox and CRM; respond, convert to chat, or quote.

### 8.3 Posting content

1. Tap **Create** (any page, web or mobile) and pick the type — update, poll,
   question, achievement — or a focused object (Requirement, Product, Event,
   Club).
2. Choose the audience (public / connections / communities / followers) and
   whether to **post as one of your businesses** — the byline changes and the
   post reaches that business's followers, while accountability stays with
   the real person.
3. Write (2,000 characters; 280 for polls) and attach up to 10 items —
   photos, camera, video, GIFs, documents. Images compress client-side;
   uploads stream to Cloudflare R2 with a live progress bar. **✨ Enhance**
   rewrites the draft with AI, metered against your monthly credits.
4. Drafts auto-save, so closing the composer never loses work.
5. On publish, the profile-completeness gate, the plan allowance and the
   surface switches are all checked *before* the optimistic success — you are
   never shown "Posted 🎉" for something the database would refuse.

### 8.4 Buying: requirement → quotes → award → done

1. **Post a requirement** — two questions first: **I need or I offer?**, then
   **Product or Service?** The form reshapes to match: a product asks
   *what · how many · when · deliver-to*; a service asks *what · how often ·
   when · where the work happens* (at my shop / they come to me / online —
   the field whose absence used to lock every service business out).
   Categories follow the answer: 12 local-trade service categories, 7
   industrial product ones. Budget is optional; everything else hides behind
   "Add more details". Placeholders speak the member's language — "Monthly
   accounting", "Bridal makeup", "500 metres cotton twill" — no MOQ or GSM
   jargon.
2. **Quotes arrive** — on the requirement page with a count, *and* as quote
   cards in your Messages, so you can accept from the chat.
3. **Decide** — accept one (the others auto-decline and the requirement is
   awarded) or decline with a reason the supplier actually sees. Every
   mutation goes through a server-side RPC — the client never decides who may
   accept.
4. **Run the deal** — mark started, mark completed (or cancelled). The **deal
   roadmap** (Posted → Quoted → Decided → Started → Completed) shows the real
   timestamp of each stage and draws missing ones as pending rather than
   inventing dates.
5. **Close the loop** — rate the supplier, once per requirement. Your own
   open requirement can be edited within a narrow whitelist, but not after
   award — at that point the spec is what a supplier agreed to.

### 8.5 Selling: find demand → quote → win

1. **Find open requirements** — the Marketplace Requirements tab (including
   the "No quotes yet" filter — the easiest deals to win), the desktop right
   rail matching *your* catalogue, the mobile Explore live rail, or the
   For-You match shortcut.
2. **Quote** — item, total, lead time, terms, message, and which of your
   businesses is quoting. The quote lands on the requirement *and* in the
   buyer's Messages. Expired or closed requirements never offer the button —
   the app refuses politely before the database would.
3. **Track** — RFQ Studio / Workspace shows every quote you sent, its status,
   and the buyer's decline reason. Revise or withdraw while the buyer has not
   decided.
4. **Also sell without a requirement** — the "I offer" side of the same
   composer lists a product or service directly (photo required), and buyers
   reach you through product enquiries and business quote-requests, both of
   which open a conversation and land in your Workspace inbox.

### 8.6 Belonging: clubs

1. **You are already a member** — everyone is auto-joined to their district's
   official club, resolved from the city on their profile or business.
   Auto-join only ever *adds*: moving cities joins the new district but never
   removes you from the old one — leaving is your decision.
2. **Discover more** — the Clubs tab (mobile) / Communities gazetteer (web):
   your district first, then every district of Telangana and Andhra Pradesh
   grouped by state, plus topic clubs with cover art.
3. **Join** — Public, Approval-required, Invite-only or Paid; the button
   honestly reads "Join" or "Request to join".
4. **Participate** — five panes: Overview · **Chat** (live channel) · **Ask**
   (threaded discussions, Reddit-shaped) · Events · People. The club's
   identity header stays put and condenses on scroll, and a shared club link
   lands on the exact pane the sender was viewing.
5. **Run one** — create a club (Pro and above), set membership type, add
   members, moderate. Official district clubs are staff-designated — a
   verified badge nobody else can claim, one per district.
6. Every club shows the same five-line code of conduct, and Report/Leave are
   always one tap away.

### 8.7 Upgrading: the limit → the number → the payment

1. **Hit a limit** — today the platform runs in **warn** mode, so the action
   still succeeds and you see a soft notice; in hard mode the same moment
   becomes a plain-words wall: *"You've used all 10 posts this month"* or
   *"Direct messaging is on Pro"* — never an internal key, always naming the
   plan that lifts it.
2. **Visit `/pricing`** — the recommendation reads your *real* usage and
   shows the number behind the advice ("62 catalogue items — beyond Pro's
   50"). If Free fits you, it says so.
3. **Check out** — pick the cycle, enter a coupon (validated against what is
   actually due *after* proration, in the same order the server applies
   them), and see the exact total — list price, upgrade credit, coupon line —
   before committing. Payment runs through Razorpay (UPI, cards, net banking,
   wallets); the price is read server-side, never trusted from the browser. A
   100%-off coupon activates instantly with no payment step.
4. **After payment** — verification is double-pathed (browser verify +
   Razorpay's signed webhook) and idempotent, so the plan is granted exactly
   once even if the tab closed. Entitlements refetch immediately: the PRO or
   MAX tag appears by the wordmark, blocked actions stop refusing, and if you
   skipped personalization at signup, the onboarding sheet opens by itself.
5. **Mid-cycle upgrades prorate** — same cycle at a higher tier keeps your
   renewal date and charges only the difference; monthly→yearly credits the
   unused month. Comped or promo plans earn no credit — only money paid is
   credited against money due.

### 8.8 Leaving well: language, privacy, deletion

1. **Language** — Settings → Language & region: chrome in English, Telugu or
   Hindi applied live; native language for one-tap post translation into
   twelve languages; currency, timezone and number format alongside.
2. **Privacy** — private profile, show email/phone/location, searchable in
   directory; per-channel notification consent with quiet hours (which never
   silence email, and never re-enable a channel you switched off);
   transactional mail (security, billing, legal) plainly marked as
   non-optional.
3. **Devices** — every session listed by device name; sign out one, or all
   others. Every push-enrolled browser is its own revocable row.
4. **Unsubscribe** — from any marketing email, one click, no login, on any
   device; only the email channel changes, so your push and SMS choices
   survive.
5. **Delete the account** — from Settings (type "Delete my account" to
   confirm) or from the public `/delete-account` page **without logging in**.
   The request is recorded immediately and idempotently, the app shows
   "deletion pending", and the purge completes within the 30-day window the
   Privacy Policy promises.

---

## 9. Uniklife theme colours

Uniklife's brand is a **blue → violet pair**, not a single hue, applied over a
restrained neutral system with one owner-colour per product area.

### 9.1 The brand colours

| Role | Value | Where |
|---|---|---|
| **Primary brand blue (app, light)** | **`#3159c8`** | Web design token `--brand` — every primary button and link in the product shell |
| Primary brand blue (app, dark) | `#6f8ee8` (text) / `#4e6fd0` (button fills) | Dark theme counterparts |
| **Secondary / accent violet** | **`#6557c5`** | The second stop of every brand gradient; also owns Unik AI |
| **Marketing & mobile brand blue** | **`#1d4ed8`** (Tailwind blue-700) | Landing page, app icon, mobile app default brand |
| Marketing & mobile violet | `#7c3aed` (violet-600) | Landing page gradients, mobile secondary |
| Brand-on-dark accent | `#60a5fa` | Brand blue legible on dark photography |

**The signature gradient** — used on the logo mark, primary CTAs and the app
icon — runs blue → violet:

- App shell: `linear-gradient(105deg, #3159c8 → 70% #3159c8 + 30% #6557c5)`
- App icon / marketing: `linear-gradient(135deg, #1d4ed8 → #2563eb → #7c3aed)`

Plan tier badges have their own gradients: **PRO** `#2563EB → #7C3AED`
(blue→violet), **MAX** `#F59E0B → #F97316` (amber→orange).

### 9.2 Web design tokens (Color System v3.2)

Defined in `frontend/src/app/globals.css`; theme switching is attribute-based
(`data-theme` on `<html>`, light by default, persisted, applied before first
paint so there is no flash).

**Core surfaces & text**

| Token | Light | Dark | Role |
|---|---|---|---|
| `--bg` | `#f6f7f9` | `#0b0c0e` | Page background |
| `--panel` / `--card` | `#ffffff` | `#111315` | Panels & cards |
| `--card-2` | `#f1f3f5` | `#191c20` | Inset surfaces, inputs |
| `--line` | `#e3e6ea` | `#272b31` | Hairline borders |
| `--line-strong` | `#cdd2d9` | `#3b414a` | Strong dividers |
| `--ink` | `#14161a` | `#f6f7f8` | Primary text |
| `--ink-2` | `#4b515a` | `#b1b7bf` | Secondary text |
| `--ink-3` | `#66707a` | `#8b939d` | Tertiary text (AA-checked) |
| `--brand` | `#3159c8` | `#6f8ee8` | Brand / primary |
| `--action-brand` | `#3159c8` | `#4e6fd0` | Primary button fill |
| `--overlay` | `rgb(10 10 11 / .5)` | `rgb(0 0 0 / .72)` | Dialog overlay |

**Feature owner colours** (identical in both themes, deliberately, so colour
recognition survives the theme switch — Events is the one theme-aware
exception):

| Token | Value | Owns |
|---|---|---|
| `--color-market` | `#a96512` | Marketplace (brass) |
| `--color-learn` | `#b64a2b` | Learning (brick) |
| `--color-ai` | `#6557c5` | Unik AI (violet) |
| `--color-community` | `#287c68` | Communities (deep green) |
| `--color-msg` | `#237e9a` | Messages (teal-blue) |
| `--color-analytics` | `#326b8e` | Analytics (slate-blue) |
| `--color-events` | `#2b6f69` light · `#58a39a` dark | Events (teal) |
| `--color-gold` | `#a87918` | Ratings, trophies, achievements |
| `--color-success` | `#2d7d58` | Verification / live status |
| `--color-warning` | `#a96512` | Warnings |
| `--color-danger` | `#c83b3b` | Destructive actions |
| `--color-info` | `#2f6fa3` | Informational |
| `--color-admin` | `#475569` | Admin chrome |

The documented colour contract: `--brand` is *the* action colour (all primary
buttons); success green is verification/live only; the market brass is the
Marketplace section mark only; the AI violet is the assistant's glyph and
progress, never a filled button.

**Geometry, elevation, motion, type**

- Radii: 8 / 12 / 16 / 18 / 20 px; minimum hit target 44 px.
- Exactly two shadow levels (`--shadow-soft`, `--shadow-lift`) plus a
  brand-tinted focus glow.
- Motion: emphasized ease `cubic-bezier(0.22, 1, 0.36, 1)`, spring
  `cubic-bezier(0.34, 1.4, 0.5, 1)`; durations 75–450 ms.
- **Web typography: Geist Sans + Geist Mono** (Inter first fallback); body
  15 px / 1.45, tight letter-spacing (−0.014em body, −0.032em headings).

### 9.3 Browser / PWA chrome

| | Light | Dark |
|---|---|---|
| Meta theme-color | `#ffffff` | `#0c0c0e` |
| Background | `#f5f5f7` | `#000000` |
| Top bar / bottom nav | `#ffffff`, border `#e8e8ed` | `#0c0c0e`, border `#222228` |

PWA manifest: `theme_color #ffffff`, `background_color #f5f5f7`, name
"Uniklife — India's Business OS".

### 9.4 Landing-page palette (marketing)

The signed-out landing page runs the marketing pair rather than the app
tokens: brand blue `#1d4ed8`, violet `#7c3aed`, headline ink `#0f172a`, body
`#64748b`/`#475569`, borders `#e2e8f0`, washes `#fafbff → #eef3ff`. The hero
emphasis words carry a `#1d4ed8 → #7c3aed` text gradient; the dark closing
card sits on `#09101e` with `#60a5fa`/`#93c5fd` accents; feature accent set:
green `#059669`, cyan `#0891b2`, amber `#d97706`, rose `#e11d48`.

### 9.5 Mobile palette

`mobile/lib/theme.ts` — dark mode is OLED pure black.

| Token | Light | Dark |
|---|---|---|
| Background | `#F5F5F7` | `#000000` |
| Surface / card | `#FFFFFF` | `#0C0C0E` |
| Inset card / input | `#F0F0F3` | `#16161A` |
| Text | `#000000` | `#FFFFFF` |
| Muted text | `#666666` | `#999999` |
| Border | `#E8E8ED` | `#222228` |
| **Brand blue** | **`#1D4ED8`** | **`#3B82F6`** |
| Green / success | `#10B981` | `#34D399` |
| Orange / market | `#F59E0B` | `#FBBF24` |
| Danger | `#EF4444` | `#F87171` |
| AI | `#7C3AED` | `#A78BFA` |
| Learn | `#4F46E5` | `#818CF8` |
| Events | `#0D9488` | `#2DD4BF` |
| Tab bar | `rgba(255,255,255,0.96)` | `rgba(12,12,14,0.98)` |

Soft tint set for chips and stat tiles: `softBlue #EAF2FF/#0F1C33`,
`softMint #ECFDF5/#052E24`, `softOrange`/`softGold #FFFBEB/#2A1F0A`,
`softPurple #F5F3FF/#1A1230`, `softTeal #F0FDFA/#042F2E`,
`softRed #FEF2F2/#2A0F0F`.

- **Mobile typography: Inter** (400/500/600/700); body 14, emphasis 16,
  title 18.
- **The brand blue is remotely overridable**: an admin-published
  `branding.primaryColor` in the mobile remote config replaces the theme's
  blue at runtime — recolouring tabs, links and CTAs live, no app update.
  Gradient shades and readable text-on-colour are derived mathematically, so
  any brand colour stays accessible. Defaults: mobile ships `#1D4ED8`,
  secondary `#7C3AED`.

### 9.6 Brand assets

| Asset | Colour |
|---|---|
| Web app icon (512px SVG) | Gradient `#1d4ed8 → #2563eb → #7c3aed`, white "U" glyph |
| In-app logo mark | Gradient `#3159c8 → #6557c5`, white "U", 11px radius |
| Wordmark | "Unik" in ink, "**biz**" in brand blue |
| Expo splash background | `#09111F` |
| Android adaptive-icon background | `#07111f` |

### 9.7 Known palette drift (for whoever unifies it)

- Web app token (`#3159c8`) vs. landing page and mobile (`#1d4ed8`) — two
  brand blues ship today; mobile's own comments say it mirrors web v3.2 but it
  is one revision behind.
- The admin remote-config default is `#2563EB` while the app ships `#1D4ED8`
  — publishing from admin without touching the colour field would shift the
  app's brand.
- Mobile's accent set (AI `#7C3AED`, learn `#4F46E5`, events `#0D9488`,
  market `#F59E0B`) is the pre-v3.2 ramp; web has moved to the
  de-genericised set (`#6557c5 / #b64a2b / #2b6f69 / #a96512`).

---

## 10. Appendix — key file map

| Area | Key paths |
|---|---|
| Web routes | `frontend/src/app/(public)`, `frontend/src/app/(auth)`, `frontend/src/app/(app)`, `frontend/src/app/admin` |
| Feed & posts | `frontend/src/components/feed/*`, `frontend/src/lib/feed-rank.ts`, `frontend/src/lib/reactions.ts` |
| Marketplace & RFQ | `frontend/src/components/market/*`, `frontend/src/lib/rfq.ts`, `frontend/src/lib/requirement-catalog.ts` |
| Businesses & workspace | `frontend/src/components/business-profiles/*`, `frontend/src/components/crm/sections.tsx`, `frontend/src/lib/locker.ts` |
| Clubs, events, learning | `frontend/src/components/communities/*`, `frontend/src/components/events/*`, `frontend/src/components/learning/*`, `frontend/src/lib/lms.ts` |
| AI & analytics | `frontend/src/components/ai/*`, `frontend/src/lib/ai-services.ts`, `frontend/src/components/analytics/*` |
| Plans & billing | `frontend/src/lib/plans.ts`, `frontend/src/lib/monetization.ts`, `frontend/src/components/billing/*`, `backend/supabase/functions/checkout`, `verify-payment`, `payments-webhook` |
| Entitlements | `frontend/src/lib/entitlements.ts`, `frontend/src/lib/surfaces.ts`, `frontend/src/components/ui/upgrade-gate.tsx`; migrations `0052`, `0108`, `0109`, `0124`, `0131` |
| Theme (web) | `frontend/src/app/globals.css`, `frontend/src/lib/theme.ts`, `frontend/public/manifest.webmanifest` |
| Theme (mobile) | `mobile/lib/theme.ts`, `mobile/lib/design.ts`, `mobile/providers/theme-provider.tsx` |
| Mobile app | `mobile/app/*` (expo-router), `mobile/lib/*`, `mobile/components/*` |
| i18n & legal | `frontend/src/lib/i18n.ts`, `frontend/src/lib/legal-content.ts`, `mobile/lib/i18n.ts`, `mobile/lib/legal-content.ts` |
| Onboarding | `frontend/src/components/auth/signup-card.tsx`, `frontend/src/lib/onboarding.ts`, `mobile/app/(auth)/signup.tsx`, `mobile/lib/onboarding.ts` |
