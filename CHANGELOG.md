# Changelog

All notable product and engineering changes for Unikbiz.

Format: **newest first**. Dates use the project session day. Every session adds
its entry at the top — see [`CLAUDE.md`](CLAUDE.md) for the rule.

---

## 2026-08-04 — Showcase cards can drop their text layer

**Release 1.1.91 (93)** — the mobile half.

### Added
- **A per-card "Text layer" switch on the feed showcase.** Every card wore the
  overlay — badge, title, subtitle, darkening gradient, "tap to flip" — which
  is right for copy-driven cards but fights designed artwork: an event poster
  already carries its own typography, and the white text landed on top of it.
  With the layer off the card is the image alone, edge to edge, and tapping it
  opens the card's link directly instead of flipping. Same behaviour on web
  (desktop + mobile web) and in the Expo app, driven by the one shared
  `feed_promo` config.

  Defaults chosen so nothing changes until an admin asks: the field is absent
  in every stored card, and every reader treats absent as ON — the layer is the
  behaviour all existing cards were built on. The admin preview mirrors the
  choice (no layer = no darkening gradient either), the auto-flip teaser skips
  cards that no longer have a back on both clients, and on web the plain card's
  link is drag-guarded and `draggable={false}` so the rail's scrub gesture
  doesn't fire navigations.

  Review catch before the APK shipped: the mobile plain card had borrowed the
  flip faces' `position: "absolute"` style as its root, which took the card out
  of the FlatList's layout flow — its slot collapsed and neighbouring cards
  overlapped it. It now carries its own in-flow style with the same chrome; the
  first APK build was discarded and rebuilt with the fix.

### Key files
- `src/lib/feed-promo.ts`, `mobile/lib/feed-promo.ts` — the `overlay` field
- `src/components/feed/feed-flip-rail.tsx`, `mobile/components/feed-flip-rail.tsx`
- `src/components/admin/feed-promo-admin.tsx`

---

## 2026-08-04 — Audit round two: the structural items

**Release 1.1.90 (92)** — the mobile half of the fixes below.

### Fixed — the cold-load request chain (web)
`doRefetchAll` — the fetch that fills the whole app on boot — ran as a serial
chain of ~6–8 round trips: content wave, then saved-post ids, then comments,
then the 7-query user slice, then polls, then reactions, each waiting on the
previous for no data reason. Every fetch now STARTS as early as its inputs
exist and is awaited where its result is consumed: saved-ids and the user slice
launch in parallel with the content wave; comments, polls and reactions launch
together the moment the post list is known. Wall-clock for a cold feed drops
from the sum of the chain to roughly two waves. (One subtlety recorded in the
code: PostgREST builders are lazy and only fire on `.then()`, so the hoisted
builders are wrapped in `Promise.resolve()` — a bare builder would have
quietly kept the old serialization.)

### Fixed — keyboard access (web)
- **`Modal` now implements the trap `aria-modal` was already promising.** Focus
  moves into the dialog on open, Tab cycles inside it, and focus returns to the
  trigger on close — previously Tab walked the page underneath, for all 39
  consumers.
- **Tab strips answer to arrow keys.** `Tabs`/`SegmentTabs` declared the ARIA
  tab pattern with no keyboard half: every tab was its own Tab stop and arrows
  did nothing. Roving tabIndex + Left/Right/Home/End now, selection follows
  focus.
- **Review catch: dialogs mounted already-open received no focus.** The trap
  effect keyed on `[open]` alone, but the portal's mount-gate means a dialog
  open from its first render has no DOM when that effect fires — and it never
  re-ran. `mounted` joined the dependencies, so the trap engages on the render
  where the panel actually exists. User-triggered dialogs were unaffected,
  which is exactly why it slipped through: the broken case was auto-opened
  dialogs, the ones a keyboard user cannot re-trigger.

### Fixed — the palette's own rule (web)
`--color-gold` was byte-identical to `--color-market`, so every rating star,
trophy and achievement chip wore the Marketplace's section mark — the "amber
marks the Marketplace and nothing else" rule violated by the token table
itself. Gold is now a true yellow-gold (#eab308); one token, ~20 surfaces
follow.

### Fixed — loading states (web)
Learning, Events and the workspace Catalogue replace their spinner-in-a-void
with layout-matched skeletons (the catalogue one sat below already-rendered
stat tiles, guaranteeing a shift when rows landed).

### Fixed — mobile
- **34 transparent sheets across 26 files gained `statusBarTranslucent`** — on
  Android the scrim stopped at the status bar, leaving an undimmed strip above
  every bottom sheet.
- **Five mutating actions got their double-tap guard back** (connect ×2,
  business chat ×2, sign out, delete thread): they passed `() => void fn()` to
  `Touchable`, whose single-flight guard only engages when it receives the
  promise. Passing the async function itself restores it. The same pattern
  remains at ~100 read-only call sites — harmless there, listed for cleanup.

### Still open, deliberately
The web persisted-store tier (paint from disk like mobile does) is the one
structural item from the audit not attempted: it touches auth-correctness
(the store deliberately clears content on hydrate so a sign-out can never leak
a previous user's rows), and rushing it in the same pass as everything above
is how that kind of bug ships. It needs its own session with real multi-account
testing. Mobile's six `.map()`-in-ScrollView hubs are behind it in line, and
the smaller sweeps (#fff literals, radius normalization, mobile skeleton
rollout) remain listed in the audit transcripts.

### Key files
- `src/lib/supabase/live.ts` — the parallelized boot fetch
- `src/components/ui/{modal,tabs}.tsx` — focus trap, arrow keys
- `src/app/globals.css` — gold token
- `src/components/{learning/learning-screen,events/events-screen,business-profiles/catalogue-panel}.tsx`
- Mobile: 26 files (statusBarTranslucent codemod), `app/profile/[key].tsx`,
  `app/business/[slug].tsx`, `app/settings.tsx`, `app/community/thread/[id].tsx`

---

## 2026-08-04 — A platform-wide UX and speed audit, and the first fix pass

**Release 1.1.89 (91)** — the mobile half of the fixes below.

Three parallel audits swept both clients against the platform's own design
rules (the globals.css palette contract, the mobile press/skeleton primitives)
and its request patterns. They surfaced ~200 findings; this pass fixed the
ranked top of each list. What remains is recorded under "Known gaps" so the
next pass starts from a list, not a fresh sweep.

### Fixed — feedback users literally could not see
- **Error toasts rendered BEHIND modals.** The toaster sat at z-90, modals at
  z-95/100 — so "Give the product a name", fired from inside the product modal,
  was invisible and Save appeared to silently do nothing. Confirm dialogs had
  the same bug: invoked from a modal (delete listing), the prompt rendered
  behind the sheet that asked for it, unreachable, with scroll locked by both.
  The stack is now modal 95/100 → confirm 105 → toast 110: the feedback layer
  is the top layer, always. Error toasts also hold ~7s instead of 3.6s and
  announce as `role="alert"` — a failure is not a confirmation.
- **Phone users could not delete a chat.** The delete button was hover-reveal
  only. Same for community-reply delete, event-photo remove and product-image
  actions — all now visible on touch (`max-sm`), the rule the locker already
  followed.

### Fixed — dishonest states
- **The home feed told returning users it was empty while it loaded.** An empty
  store before hydration rendered "Your feed is ready — create a post", then
  swapped in the real feed. It now shows a feed-shaped skeleton until live.
- **Enquiries could be sent completely blank**, and the sheet closed before the
  request resolved. One filled field is now the floor, and the buttons carry
  `type="button"` + a disabled state.
- **Learning enroll/wishlist double-submitted** on slow networks — every extra
  tap was another write. Single-flight guards added.

### Fixed — the design system's own rules
- `.page-title` moved into `@layer components`: it was unlayered, so the
  `text-xl` overrides ten screens wrote were silently discarded — the designed
  and shipped titles differed. Settings tabs also each rendered a second `h1`
  under the shell's; demoted to `h2`.
- One `--topbar-h` token (notch-aware) replaces four invented sticky offsets;
  the marketplace toolbar no longer pins 4px under the topbar, and the
  messages viewport stops overflowing by the notch height.
- Marketplace's page title was 16px — smaller than its own card titles.
- Filter chips are neutral when active again (events, learning); the Learning
  primary button dropped its `!bg-learn` override; resting `shadow-glow`
  removed from the create FAB and decorative badges (glow is for focus/drag,
  never resting elevation).

### Fixed — speed, web
- `fetchSeoSettings` (28 call sites, zero caching — at least one Supabase round
  trip in front of every page's TTFB, three on some) now carries a 60s memo.
- `useEntitlements` had no in-flight dedupe: eight app-wide components each
  fired the same `resolve_user_access` RPC on every cold load. One shared
  promise now.
- `<link rel="preconnect">` to the Supabase origin and media CDN — the TLS
  handshake moves into the HTML-parse window.
- `FastLink` no longer forces `prefetch={true}`: the sidebar put ~20 links to
  force-dynamic routes in the viewport at first paint, fanning out dozens of
  RSC requests against the feed hydration — the exact fan-out a previous fix
  had already removed once through another door.
- The eight overlay chunks (composer 1.8k lines, media viewer 1.3k, sheets,
  palette…) downloaded on every page load to render null; they now load on
  first open and stay mounted after. The 1400-line lesson player left the
  shared layout chunk the same way — it loads only while a lesson is playing.
- `Avatar` — the most-instantiated image in the app — gained
  `loading="lazy" decoding="async"` and intrinsic dimensions.

### Fixed — speed and correctness, mobile
- **Cold start:** the splash held the app 640ms after auth was ready (now 120ms
  — the fade just needs a clean frame), and the theme provider started at
  "light" then corrected itself one tick later, which — because the subtree is
  keyed on the mode — REMOUNTED the entire app for every dark-mode user on
  every launch, white flash included. The saved theme is now read synchronously
  in the initializer.
- **Scroll smoothness:** `PostCard` (1700 lines, media subtree) was not
  memoized, and the feed re-renders on every scroll viewability change — every
  mounted card re-rendered each time. `memo()` narrows that to the two cards
  whose active-video flag flipped. The session context value was also rebuilt
  every render, re-rendering all 40 `useSession()` consumers on every token
  refresh.
- **1:1 chat** got windowing config (it had none, as the most media-heavy list
  in the app) and stopped double-insetting its top on iOS.
- **Keyboard-covered sheets:** the report sheet and the create-community modal
  had text fields with no keyboard avoidance — typing hid both the field and
  the submit button. The community modal's scrim also wasn't dismissible.
- The profile hero's cover fade was hardcoded white — a pale band across the
  cover photo in dark mode. It now fades into the card colour.
- Three `react-native` Image imports (explore search rows, home events rail,
  search screen) moved to `expo-image` with cache policy and recycling keys.
- Two broken template literals in directory accessibility labels (" map
  style", "Search ") repaired; marketplace tabs gained the selection contract
  (haptics, `selected`, labels); notifications' error state gained a retry
  button.

### Known gaps — found, not yet fixed
Web: skeletons still missing on learning/events/catalogue (spinner-in-nothing);
`Modal` has no focus trap; `Tabs` lack arrow-key support; ~20 sub-44px touch
targets; the gold-vs-market palette collision (~20 surfaces); card radius drift;
five rating-star treatments; four search-field implementations;
`doRefetchAll`'s serial request chain (the single largest remaining latency
item — needs a careful progressive-paint restructure); no persisted store tier
(mobile paints from disk, web cold-loads every time). Mobile: six hub screens
render lists via `.map()` in a ScrollView; `void fn()` still defeats the
single-flight guard at ~100 call sites; ~38 sheets lack `statusBarTranslucent`;
~60 hardcoded `#fff`; skeleton rollout. All with file:line in the audit
transcripts.

### Key files
- Web: `src/components/ui/{toaster,confirm-dialog,avatar}.tsx`,
  `src/app/globals.css`, `src/components/layout/{overlays,app-shell,nav-progress}.tsx`,
  `src/lib/{seo,entitlements}.ts`, `src/app/layout.tsx`,
  `src/components/{feed/home-screen,learning/learning-screen,events/events-screen,messages/conversation-list,messages/messages-screen,actions/enquiry-modal}.tsx`,
  settings screens, `src/components/market/marketplace-screen.tsx`
- Mobile: `components/{launch-splash,post-card,report-sheet}.tsx`,
  `providers/{theme,session}-provider.tsx`, `app/chat/[id].tsx`,
  `app/(tabs)/{home,profile,explore}.tsx`, `app/{communities,directory,marketplace,notifications,search}*`

---

## 2026-08-04 — Gated pages were shipping blank documents

### Fixed
- **`SurfaceGate` rendered nothing until the flags resolved, so every page it
  wrapped shipped empty.** `useEntitlements` starts with `loading: true`, and the
  gate returned `null` while `!ready` — so `/learning`, `/course/[slug]`,
  `/product/[slug]`, `/rfq/[id]` and the workspace's Products and RFQ panels
  produced a document with no content at all, and only filled in after a client
  round trip. A crawler saw an empty page, a slow connection saw a gap, and a
  failed resolve saw nothing ever. Confirmed by fetching `/rfq/<id>`: 152 KB of
  shell with no "Requirement details", no "Posted by", no quote button, while
  the un-wrapped `/marketplace` rendered its content normally.

  The gate now renders its children until the server positively says the section
  is off. Waiting had also contradicted `sectionOn`, which deliberately treats an
  unresolved flag as ON so a failed lookup cannot take the app away; the content
  flash it was avoiding was much the smaller problem.

- **Requirement card titles lost their clamp in a restyle.** `line-clamp-2` and
  the wrapper's reserved height were both dropped while the comment explaining
  why they must be separate elements stayed. A requirement title is a whole
  sentence of sourcing detail, so cards grew to eight lines and the grid rows
  stopped lining up.

- **The hover underline on requirement cards.** With the title clamped to two
  lines, an underline lands mid-sentence and reads as a rendering fault rather
  than a link. Colour carries the affordance instead, as it already did on the
  product and business cards. Same for the buyer's name beneath it.

### Key files
- `src/components/ui/surface-gate.tsx`, `src/components/market/market-cards.tsx`

---

## 2026-08-04 — The last mobile surfaces close, and a badge that could never be cleared

**Release 1.1.88 (90)**, plus a web deploy for the notification fix below.

### Fixed
- **Notifications still led into switched-off sections — on both clients.** The
  first pass filtered only Learning notices, but `noticeHref` routes by
  `entityType`, and `product` goes to `/product/…` while `rfq` goes to the
  marketplace whose Requirements tab may be gone. Those destinations already
  turn a visitor around, so the rows offered a tap that bounced — worse than not
  listing them, because it reads as something the member failed to open.

  Both clients now share one `noticeLeadsSomewhere` check, keyed on
  `entityType` first because that is what the router switches on, with the path
  as a backstop. The RFQ case needs the entity test specifically: its href is
  `/marketplace`, which survives, so a path test alone would never catch it. The
  web notifications screen had no gating at all and now uses the same rule.

- **…and hiding those notices left an unread count nobody could clear.** Filtering
  the inbox without filtering the badge is its own bug: the topbar bell and the
  sidebar row counted straight off the store, so they still totalled rows the
  list no longer showed. With, say, only product notices unread and Products
  switched off, the badge sat at 3 over an empty inbox, and "Mark all read" —
  guarded on the *visible* count — never appeared to clear it.

  The helper therefore lives in `src/lib/notice-links.ts`, beside the routing it
  mirrors, because three places must give the same answer: the inbox that lists
  notices and the two badges that count them. "Mark all read" now answers to the
  full set rather than the visible one, since `markAllNoticesRead` clears
  everything anyway and a notice nobody can act on should not stay unread. The
  same guard was applied on mobile, where the badge is a server-side count that
  cannot be filtered client-side at all.

### Fixed
- **The remaining Expo surfaces now follow the section switches.** These were
  logged as known gaps in the previous entry and are now closed: universal
  search on the dedicated `search.tsx` screen (its result-count header now
  counts only visible groups, so it can no longer promise twelve results and
  show four); the For-You recommendation cards in the directory, which
  resurfaced products, RFQ leads and courses; learning notifications and the
  rows deep-linking into `/course/…`; the Marketplace and Learning leaderboard
  boards, which drop out of the filter row and fall back to "All" rather than
  leaving someone on an empty board; and the product and requirement attachment
  cards on feed posts, along with their Enquire and Quote sheets.

- **A notification badge that could never be cleared.** Filtering learning
  notices out of the list made "mark all read" guard on the *visible* unread
  count, but the bell badge is `countUnreadNotices` — a server count that knows
  nothing about surface flags. With Learning off and only learning notices
  unread, the screen showed an empty list, the button never appeared, and the
  badge sat there permanently with nothing behind it and no way to clear it.
  Mark-all now works on the true unread set; the header still displays the
  visible count.

### Key files
- `mobile/app/search.tsx`, `mobile/app/directory/index.tsx`,
  `mobile/app/notifications.tsx`, `mobile/app/leaderboard/index.tsx`,
  `mobile/components/post-card.tsx`
- `src/lib/notice-links.ts` — `noticeLeadsSomewhere`, shared by the inbox and
  both badges
- `src/components/notifications/notifications-screen.tsx`,
  `src/components/layout/topbar.tsx`, `src/components/layout/sidebar.tsx`

---

## 2026-08-04 — The section switch actually saves now, and stops leaking

**Release 1.1.86 (88)** — the mobile half of the fixes below.

### Fixed
- **Switching a section off silently did nothing and reported success.**
  `platform_features` is protected by `p_features_write`, which is
  `using (is_platform_staff())`. PostgREST applies a policy like that as a
  *filter*, not a rejection: an UPDATE the policy excludes matches zero rows and
  returns 200 with no error. `saveFeature` read only `error`, so it returned
  `{ error: null }`, the screen toasted "killed across every plan", reloaded,
  and redisplayed the old value. The switch appeared to work and the database
  was never touched — `updated_at` on all four flag rows still equalled
  `created_at`.

  All three writers now ask for the row back and treat an empty result as the
  real failure it is: "this account isn't platform staff, so the flag tables are
  read-only for it." Same fix in `saveEntitlement` and `setEnforcementMode`,
  which had the identical hole.

- **Products kept showing after being switched off.** The first pass gated
  navigation, the marketplace tabs and the detail routes, but a section has more
  front doors than its nav row. Now also gated: the Products tab and product
  stats on a member's profile and on any public profile; the Products tab,
  hero stat and featured-products block on a business page; the workspace
  Products and RFQ nav rows, and the `?tab=` panels behind them; the combined
  Catalogue panel, which the Catalogue and Services tabs reach without passing
  the Products route; the command palette's product and course results and its
  Create commands; the app-wide product compare bar, which is mounted from
  `AppOverlays` and so outlived every page; and the For You recommendations,
  which resurfaced products, RFQ leads and courses on a route nobody had gated.

- **Two mobile routes had no guard at all.** `/product/[slug]` and `/rfq/[id]`
  were the only screens with a web `SurfaceGate` and no mobile counterpart, so a
  shared link, a notification or the back stack walked straight into a switched-
  off section. Both now turn around, as Learning and the create screens already
  did.

- **Hiding Products still allowed product posting, into a section nobody could
  reach.** `surface.products` and `product.create` were independent, so the
  combination "section hidden, posting on" was reachable — and a listing made in
  that state lands nowhere: no marketplace tab, no product page, no search hit.
  Neither the seller nor the staff who hid the section would ever see it again.

  Posting is now a child of the section it fills, checked in three places that
  have to agree: `surfacesOf()` on both clients, the create pre-flights, and
  `product_posting_enabled()` on the server. Deliberately a rule rather than a
  cascading write — `product.create` keeps whatever value staff gave it and
  simply has no effect while Products is hidden, so switching the section back
  on restores posting to the exact setting it already had. A cascade would have
  destroyed that. Verified across all four flag combinations on the live
  database: posting is allowed only when both are on.

- **Universal search bypassed the switches on both clients.** Search is a side
  door into every section — typing a product name still listed products and
  opened a product page. `SEARCH_KIND_GATE` maps each result kind to its surface
  and both search paths filter on it.

### Changed
- **Admin → Plans & features → Feature flags leads with Sections.** The four
  switchable sections are what someone opens this tab to find, so they sit in
  their own panel above the plan features rather than being sorted into the same
  flat list by category. A switched-off row is tinted and carries a "hidden from
  everyone" pill, the toggle shows a spinner and is disabled while the write is
  in flight, and it only moves once the reload confirms it — an optimistic flip
  that quietly flips back is how the silent failure went unnoticed. The rollout
  slider is gone from section rows: a section is on the platform or it is not.

### Database
- `supabase/migrations/0132_product_posting_needs_products.sql` —
  `product_posting_enabled()` now requires `surface.products` as well as
  `product.create`. **Pushed to the live project** and verified there.

### Key files
- `src/lib/surfaces.ts`, `mobile/lib/surfaces.ts` — the parent-child rule
- `src/lib/plan-features.ts` — the three writers, and `NOT_STAFF`
- `src/components/admin/plan-features-admin.tsx` — the Sections panel
- `src/lib/search.ts`, `mobile/lib/search.ts` — `SEARCH_KIND_GATE`
- `src/components/layout/command-palette.tsx`, `src/components/market/compare-bar.tsx`
- `src/components/profile/profile-screen.tsx`, `src/components/profile/profile-page-client.tsx`
- `src/components/business/business-profile.tsx`,
  `src/components/business-profiles/{business-sidebar,business-workspace,catalogue-panel}.tsx`
- `src/components/recommend/recommend-screen.tsx`
- `mobile/app/product/[slug].tsx`, `mobile/app/rfq/[id].tsx`,
  `mobile/app/business/[slug].tsx`, `mobile/app/businesses/[slug]/workspace.tsx`,
  `mobile/app/(tabs)/explore.tsx`

### Known gaps
Product, RFQ and course references still appear un-gated in places the sweep
found but this pass did not reach: the leaderboard's Marketplace and Learning
boards, the analytics dashboard's product metrics, the chat composer's "Product"
attachment row, the AI screen's catalogue copy, and mobile's `search.tsx`,
`directory/index.tsx` recommendations and notification categories. None of them
create data; they are counts, filters and copy. Listed here so the next pass has
a starting point rather than a fresh sweep.

---

## 2026-08-04 — Whole sections became switchable, and product posting ships off

**Release 1.1.85 (87)** — carries the surface flags to the Expo app. An installed
build cannot read a flag it has no code for, so the mobile half of this change
only reaches members through this APK. Published to
`r2://unikbiz-media/app/android/unikbiz-1.1.85-87.apk` and
`system_settings.app_update`; the web app is deployed to the `unikbiz` Worker.

### Security
- **Known, unchanged: the Android release is signed with the React Native
  template's debug keystore.** `mobile/android/app/debug.keystore` is the
  keystore that ships in the React Native repo — `CN=Android Debug`, alias
  `androiddebugkey`, password `android` — so its private key is public, and
  `build.gradle` points the `release` buildType at it (the template's own
  "Caution! In production, you need to generate your own keystore file" comment
  is still above the line). `public/.well-known/assetlinks.json` pins the same
  key's SHA-256.

  Because the app self-updates from an APK on R2, anyone can build a
  `com.unikbiz.app` APK, sign it with that key, and have Android accept it as a
  legitimate update over the real install — same package identity, same verified
  deep links, same app-local data.

  This predates 1.1.85 and every one of the 86 releases before it, and holding
  this release would not have reduced the risk: the vulnerable binary is already
  on every device. **Not fixed here, deliberately** — a real keystore is a
  different signing identity, so Android refuses it as an update and every
  member would have to uninstall and reinstall. That is its own planned release:
  generate the key, update `assetlinks.json`, redeploy the web app, and tell
  members to reinstall before the switch.


### Added
- **Products, Requirements and Learning are now switches, not deploys.** Three
  new flags on Admin → Plans & features → Feature flags —
  `surface.products`, `surface.requirements`, `surface.learning`. Turning one
  off removes that section from every menu, tab row, rail and recommendation on
  both the web app and the Expo app, and the URLs behind it stop rendering their
  content too. Until now the only way to take a section off the platform was to
  ship a build.

  The flag registry had only ever described what a *plan* buys — how many posts,
  how much storage, whether AI is included. A whole section had no key at all,
  which is why "hide Learning for now" was a code change. These four keys are
  seeded enabled for Free, Pro and Max on purpose: a section is not a plan perk,
  so the global kill-switch is the only control, and one toggle means one
  outcome.

- **A "Product posting" flag — `product.create` — and it ships OFF.** Product
  posting is not ready to be put in front of members, so nothing offers it until
  staff turn it on: the Product tile is gone from the Create menu, the "List a
  product" and "Add product" buttons are gone from the marketplace header, the
  business workspace, the mobile workspace commands and the profile catalogue,
  and the sell-side banner on the marketplace products tab is gone with them.
  Existing listings stay readable and editable throughout — only the ways to add
  another are withdrawn, so no seller is left holding a catalogue they cannot
  manage.

### Changed
- **The Create menu now hides what it cannot deliver, instead of failing at the
  end.** Every tile rendered unconditionally and the only check happened on
  submit, so a member could fill in a whole product and be refused on the last
  tap. Tiles for switched-off surfaces no longer render at all.
- **Switched-off sections fail closed on the server, in every enforcement
  mode.** `consume_entitlement` honours the platform's `warn` mode, where a
  denial is recorded and the write still succeeds — right for a quota, because
  nobody should lose a draft over the eleventh post of the month, and wrong for
  a switch that says the feature is not available. Product posting is therefore
  checked on its own terms and refuses regardless of mode, with the same
  service-role and staff exemptions the rest of the platform grants so imports
  and staff testing are unaffected. The metered catalogue count is untouched.
- **A surface is visible unless the server has positively said otherwise.**
  `resolve_user_access` resolves to an empty entitlement map when it fails, so
  treating "absent" as "hide" would have taken the marketplace off the app every
  time a phone lost signal. Missing keys therefore read as on. Product posting is
  the deliberate exception — absent reads as off, because it ships disabled and
  an offline launch is the last place it should appear.

### Database
- `supabase/migrations/0131_surface_flags.sql` — the four `platform_features`
  rows, their `plan_entitlements` across all three plans,
  `product_posting_enabled()`, and `tg_entitle_product()` rewritten to enforce
  the switch before metering the catalogue. **Pushed to the live project** and
  verified there: the three surfaces resolve on, `product.create` resolves off,
  and the trigger reads the new guard.

### Key files
- `supabase/migrations/0131_surface_flags.sql`
- `src/lib/surfaces.ts`, `mobile/lib/surfaces.ts` — the shared gate hook
- `src/lib/entitlements.ts`, `mobile/lib/entitlements.ts` — the four new keys
- `src/lib/nav.ts` — `NavGate`, `visibleNav`, `visibleGroups`
- `src/components/ui/surface-gate.tsx` — the route guard
- `src/components/layout/create-menu.tsx`, `src/lib/store.ts` — Create gating
- `src/components/layout/sidebar.tsx`, `src/components/layout/right-rail.tsx`,
  `src/components/workspace/workspace-screen.tsx`,
  `src/components/feed/home-screen.tsx`
- `src/components/market/marketplace-screen.tsx`,
  `src/components/business-profiles/catalogue-panel.tsx`
- `src/app/(app)/learning/page.tsx`, `src/app/(app)/course/[slug]/page.tsx`,
  `src/app/(app)/product/[slug]/page.tsx`, `src/app/(app)/rfq/[id]/page.tsx`
- `mobile/app/marketplace/index.tsx`, `mobile/app/(tabs)/home.tsx`,
  `mobile/app/(tabs)/explore.tsx`, `mobile/app/(tabs)/profile.tsx`,
  `mobile/app/(tabs)/create.tsx`
- `mobile/app/businesses/[slug]/workspace.tsx`, `mobile/app/create/product.tsx`,
  `mobile/app/create/requirement.tsx`, `mobile/app/learning/index.tsx`,
  `mobile/app/course/[slug].tsx`

---

## 2026-08-04 — An editable landing page, Instagram covers, and the PageSpeed audit cleared down

### Added
- **A drag-and-drop builder for the public homepage, at Admin → CMS → Landing
  page.** The landing page was a hand-written server component: fourteen
  sections of prose compiled into the bundle, so changing a headline needed a
  developer, a commit and a deploy. It is now an ordered list of typed blocks an
  admin can drag into order, hide, duplicate, delete, add to from a palette, and
  rewrite field by field.

  **Blocks, not a blank canvas.** Each block is a whole designed section — the
  cinematic hero, Why Unikbiz, the network flow, the district marquee, the stat
  strip, the editorial band, owner outcomes, seven product feature sections, the
  support trio, the mobile showcase, the closing card, the footer links. This is
  the model WordPress's own block editor uses. The alternative — an Elementor
  style free-form grid of rows and text widgets — was considered and rejected:
  it cannot express the hero, the 3D scroll or the reveal animations, and its
  real effect would have been to let a non-designer produce a homepage worse
  than the one already live.

  **Content only; the design system keeps the rest.** Headings, body copy,
  bullets, CTA labels and links, stat values, spec-sheet entries and photograph
  descriptions are editable. Colour, spacing and typography are not. Where a
  field names an accent or an icon it is choosing between slots the design
  system already defines, not inventing one — so a published page cannot come
  out looking broken.

  **Editing is never live.** Work sits in a draft until Publish is pressed.
  Preview renders that draft through `LandingRenderer`, the exact component the
  public route uses, so there is no second implementation that can disagree with
  production. Reset returns the draft to the page as it shipped.

  Drag-and-drop is not the only way to reorder: every row also carries up/down
  buttons, because HTML5 drag events do not fire on touch screens at all. A
  builder that needs a mouse is one nobody can use from a tablet.

- **A canvas view — edit the landing page on the landing page.** The list is the
  right tool for restructuring: every section on one screen, easy to drag a long
  way. It is the wrong tool for writing, because a headline in a text input
  beside eleven other text inputs tells you nothing about how it reads at 38px
  over a photograph. The canvas is the other half: the real page on the left,
  the selected section's fields docked on the right, kept in sync.

  Click any section to select and edit it. Drag it on the page to reorder, with
  the drop target outlined where it will land. Hover chrome gives each section a
  name tag and up / down / hide / edit buttons. Desktop, tablet and phone widths
  — the three the layout actually branches at, not a resize slider. Hidden
  sections collect in a tray at the bottom, one click to bring back.

  **This is not the free-form canvas that was ruled out earlier.** There is no
  grid to drop text boxes onto and no absolute positioning. It edits exactly the
  same blocks the list edits — same content, same order, same stored JSON — so
  the design system still owns how the page looks. "See it while you write it"
  should not have to mean "and you may also wreck the layout".

  Both views share one piece of state, so a change made in either is already
  there when you switch. Two views, never two copies.

- **`npm run landing:check`** — 40 behavioural checks over the block schema,
  in the style of the existing `scripts/*-check` files. Most of them are about
  damage, because that is what decides whether the homepage renders at all.

### Changed
- **The homepage now renders per request instead of prerendering at build.**
  Found while building the above, and it would have made the whole feature a
  no-op: `next build` printed `/` as `○ (Static)`, so the layout would have been
  read once during the build and frozen into the deployed HTML. An admin
  pressing Publish would have changed nothing a visitor could see until the next
  deploy — a CMS that appears to work and quietly does not.

  ISR is not an escape hatch here. `open-next.config.ts` uses the static-assets
  incremental cache, which reads prerendered pages out of the deployed assets
  bundle; that bundle is immutable between deploys, so a `revalidate` window has
  nothing to write back into.

  The cost is real and worth stating: the homepage goes from an edge-cached
  document to a worker render plus two settings reads, which are issued in
  parallel. **Side effect worth knowing:** changes made in Admin → SEO also only
  reached this page on the next deploy while it was static. They take effect
  immediately now.

- **`src/lib/landing.ts` holds the page that ships.** Not sample content — the
  exact copy that was in `src/app/page.tsx`, moved across verbatim. With nothing
  published, or on any failed read, the homepage renders this. Verified: the
  rendered markup before and after the refactor differs only in a dev-mode chunk
  query string.

- **Stored layouts are repaired, never trusted.** `normalizeLayout` merges saved
  JSON against the shipped defaults — a missing field renders the shipped value,
  a wrong-typed list falls back whole, an enum that was never valid is replaced,
  and a block type this build does not know about is dropped rather than guessed
  at. A list an editor deliberately emptied stays empty, because that is an edit
  and not damage.

- **No stored markup ever reaches the page.** Editors write `*emphasis*`, parsed
  into real `<em>` elements. There is no `dangerouslySetInnerHTML` anywhere in
  the landing path — a rich-text field here would be stored XSS on the
  highest-traffic page on the domain.

### Fixed
- **Every page in `npm run dev` logged a CSP violation for `eval()`.** Promoting
  the CSP to enforcing closed a hole in production and broke a debugging feature
  in development: React's dev build calls `eval()` to reconstruct call stacks
  across the server/client boundary — which is how a server-component error
  arrives in the console pointing at the line that actually threw — and
  `script-src` had no `'unsafe-eval'`. The console filled with the browser
  telling us so, and the stack traces it was complaining about were lost.

  `'unsafe-eval'` is now added in development only, gated on `NODE_ENV`, which
  `next dev` sets to `development` and `next build` sets to `production`.
  **Production must never get it:** React never calls `eval()` in a production
  build, so allowing it there would widen the XSS surface to buy nothing, on a
  policy whose entire value is that it is enforcing. Verified against both
  servers — the dev header carries `'unsafe-eval'`, the production header does
  not, and the violation is gone from the dev log.

- **A comment in `next.config.ts` claiming the homepage is a prerender HIT.** It
  was true when written and the landing-page CMS made it false in the same
  session. It was load-bearing, not decorative: it is the argument for keeping
  `'unsafe-inline'` rather than moving to per-request nonces. That argument still
  holds for the rest of the app and no longer holds for `/`, which now renders
  per request and would pay nothing for nonces. Corrected rather than deleted,
  so the next person to weigh that trade sees the real state.

- **The renderer silently threw away any reorder that crossed a full-bleed
  section.** Caught in review before this shipped. The first version filtered
  the block list into full-bleed blocks (hero, why, network flow, district
  marquee) and centred blocks, then rendered the two groups one after the other.
  On the shipped layout — four full-bleed sections, then the rest — that
  produces identical output, so it looked correct and the homepage verification
  passed. But drag the stat strip above the district marquee and the builder
  showed the new order, the preview agreed with the page, and the page rendered
  the old order anyway. A reorder accepted, saved, published and then discarded
  with nothing reporting it is the worst failure this feature could have: the
  only signal an editor gets is that their drag apparently did not register.

  Blocks are now grouped into *consecutive runs* that share a width treatment,
  so every block renders where it sits and each stretch of centred blocks still
  shares one 72rem column. The page keeps exactly one `<main>` — closing and
  reopening it around each full-bleed section is what would have produced two,
  which is an accessibility error rather than a layout choice.

  `blockRuns` lives in `src/lib/landing.ts` rather than in the renderer, because
  the full-bleed classification is a fact about block types and because a pure
  function is one the check script can cover. Nine checks pin it, including the
  exact case that broke and a hidden block collapsing its neighbours into one
  run. Verified end to end against a deliberately inverted layout: requested
  `stats → hero → closing → districts → editorial`, rendered the same, with one
  `<main>` and three column wrappers. The visible text of the shipped homepage
  is byte-identical to before the refactor.

- **Every Instagram post and reel in the web feed showed the fallback gradient
  instead of its cover.** The card was doing nothing wrong and neither was
  Instagram: the cover redirect (`/p/<code>/media/?size=l`) still resolves, and
  the JPEG still arrives with a 200. But the CDN serves it with
  `Cross-Origin-Resource-Policy: same-origin`, which is a browser-enforced
  instruction to download the bytes and then throw them away on any site but
  Instagram's own. So the `<img>` fired `onError`, `coverFailed` flipped, and
  every reel rendered as the brand gradient with a play button — which looked
  like a broken thumbnail because it effectively was one.

  That header binds browsers only, so the fix is to put the bytes on our own
  origin: a new `/api/ig-cover?code=<shortcode>` route fetches the cover
  server-side and re-serves it, where the policy no longer applies. A redirect
  from that route would not have worked — the browser would still have ended up
  reading the CDN response — so the image genuinely passes through. Successes
  cache for a week at the edge (a post's cover never changes) and failures for
  five minutes, so a busy feed makes at most one Instagram request per post and
  a momentarily unreachable post is not remembered as broken.

  The mobile app was never affected and is deliberately left pointing straight
  at Instagram: `Cross-Origin-Resource-Policy` is a browser mechanism, and
  native has no reason to take a detour through the website. Both copies of
  `link-embed.ts` now say so, so the divergence does not get "corrected" later.

  Private, deleted and geo-blocked posts still fall back to the gradient, which
  is the honest outcome — there is no cover to show.

- **The landing page's spec sheets were not description lists, whatever the tags
  said.** A `<dl>` accepts `<dt>`/`<dd>`, or a `<div>` wrapping them, and
  nothing else in between. Each entry had put a `<span>` for the counter and a
  second `<div>` inside that wrapper, which pushed the term and its description
  one level too deep to be read as a pair. The markup validated to the eye and
  failed in the place it mattered: the accessibility tree carried twenty
  orphaned terms with no structure, which is what a screen reader announced and
  what made the agentic-browsing audit report the page as malformed. The counter
  moved inside the `<dt>` and the wrapper flattened to one level; the two-column
  look is now CSS on the `<dt>` rather than a shape built out of extra elements.

- **Three pieces of text on the landing page were below the readable contrast
  floor.** The section index numbers were ink at 36% opacity, which resolves to
  roughly #a0a0a1 on the light shell — 2.4:1, and no better in dark; they use
  `--ink-3` now, the token that exists for de-emphasised text and is already
  documented as clearing AA in both themes. The "biz" half of the wordmark in
  the hero was brand blue on a dark photograph at 2.2:1 — the brand half of the
  brand name was the least legible thing on the page — so the wordmark takes an
  accent colour, and the hero passes the lifted blue the headline gradient
  already opens on. The two smallest strings on the demo post card were
  gray-500 on a near-white panel at 4.37:1, missing AA by a hair; gray-600 now.

- **Every signed-out visitor got two red 401s in the console before the page had
  finished loading.** The wordmark asks `my_plan()` for the subscriber badge,
  and that function is `security definer` on `auth.uid()` — an anonymous caller
  gets a 401, not an empty row. The wordmark renders on the landing page, the
  login screen and shared post pages, so the request was guaranteed to fail for
  exactly the people most likely to be looking at those pages, in service of a
  badge that was never going to be drawn. Two fixes, because there were two
  causes: the plan lookup now reads the local session first and answers Free
  without a round trip when there is none, and the wordmark only mounts the
  badge subscriber when `showTier` is on — it could not skip the hook before,
  because hooks cannot be called conditionally.

- **`llms.txt` listed thirteen URLs and validated as containing no links.**
  llmstxt.org defines a section as a list of Markdown links; the document was
  written as `- Marketplace: https://…`, which reads perfectly to a person and
  is invisible to every parser. Because the body is admin-editable and the
  stored value wins, correcting the default alone would have changed nothing
  live — so the route checks the thing that actually matters, whether the body
  contains at least one Markdown link, and serves the generated document when it
  does not. The document itself was rewritten: every entry is a
  `[title](url): description`, the "Home" entry points at `/` instead of the
  `/login` that robots.txt disallows, and the `{slug}` URL patterns are gone in
  favour of the index pages and the sitemap — a crawler follows a pattern
  straight to a 404.

### Security
- **The Content-Security-Policy is enforcing.** It had shipped Report-Only,
  which is the same as not having one: the browser logs the violation and loads
  the resource anyway. That is what an audit means by "no CSP found in
  enforcement mode" — the header was there and inert.

  Promoting it meant first making the allowlist match what the site actually
  loads, because under Report-Only a missing host is a console line and under
  enforcement it is a broken feature. Three were missing and would have broken
  on the day of the switch: `static.cloudflareinsights.com`, the RUM beacon
  Cloudflare injects into every response after the app has finished rendering;
  `nominatim.openstreetmap.org`, the reverse geocoder behind every business
  address; and `translate.googleapis.com`. Media and storage hosts are matched
  by pattern rather than literal, because those hostnames are admin settings —
  and hls.js pulls manifests and segments over XHR, so a pinned literal would
  break video the first time storage was pointed somewhere new.

  A review pass caught the trap in this. `www.youtube.com` and
  `player.vimeo.com` were already in `frame-src`, which covers the player iframe
  and reads exactly like it covers the player. It does not: the YouTube iframe
  API and Vimeo's `player.js` are injected by `native-media-player.tsx` at
  runtime and execute in *our* page, before either iframe exists. With only
  `frame-src` set, every course lesson carrying a YouTube or Vimeo video would
  have gone dark the day enforcement went on — and because those URLs are
  assembled at runtime, they appear in neither the bundle nor the served HTML,
  so nothing would have pointed at the cause. Both are in `script-src` now,
  along with the `s.ytimg.com` and `f.vimeocdn.com` chunks they pull in
  second-stage and the origins their config and playback-state calls reach.

  Verified two ways: a browser pass over the homepage, login, directory,
  marketplace, pricing and about with no violations and no console errors; and a
  targeted probe that injects all four runtime-loaded scripts — hls.js, the
  YouTube API, Vimeo's player, Razorpay checkout — and then constructs a real
  YouTube player, against the enforcing header. All four load, and every
  violation raised is `disposition: report`, i.e. Trusted Types only.

  `'unsafe-inline'` in `script-src` stays, and it is a real weakness rather than
  an oversight. Removing it needs per-request nonces, nonces force every route to
  render dynamically, and this site is served from the edge cache — the homepage
  is a prerender hit. That trade costs more than the surface it closes.

- **`Cross-Origin-Opener-Policy: same-origin-allow-popups`.** Not plain
  `same-origin`: Razorpay opens a payment window for bank and UPI flows and needs
  the opener reference back to report the result, and severing it produces a
  payment that succeeds at the bank and never returns to the app.

- **HSTS now carries `preload`.** Safe to commit to because every subdomain the
  platform uses — api, storage, private, cdn — is already HTTPS-only. The header
  does nothing on its own: the domain still has to be submitted at
  hstspreload.org, which is a separate and deliberate step.

- **Trusted Types are advisory, on purpose.** `require-trusted-types-for
  'script'` turns `innerHTML` into a hard error unless every write goes through
  a registered policy, and React's `dangerouslySetInnerHTML` does not — the app
  uses it for the theme bootstrap, the JSON-LD blocks and the GA snippet, so
  enforcing it today takes the site down at first paint. The usual shortcut, a
  pass-through `default` policy that returns its input unchanged, would satisfy
  the audit while mitigating nothing, so it is not used. It ships in the
  report-only header instead, which produces the inventory of sink writes that
  any real migration has to start from — 22 of them on the homepage alone, which
  is also the measure of how badly enforcing it today would have gone. This
  audit will keep failing until that work is done, and that is the honest state.

### Key files
- `src/lib/landing.ts` (new) — block schema, the shipped page as data, and
  `normalizeLayout`.
- `src/lib/landing-store.ts` (new) — two settings keys: `landing_page`
  (published, anon-readable) and `landing_page_draft` (staff only).
- `src/components/admin/landing-builder.tsx` (new) — the block list, drag and
  drop, palette, preview overlay, save/publish/reset.
- `src/components/admin/landing-fields.tsx` (new) — one editor per block type.
- `src/components/marketing/landing-renderer.tsx` (new) — shared by the public
  route, the preview and the canvas. The canvas hangs its selection chrome on
  each section through an optional `wrap` render prop, which defaults to
  identity: the public DOM is unchanged **by construction** rather than by an
  `if (editing)` branch that would put admin-only markup one typo away from the
  page whose whole job is to rank. Verified — zero canvas attributes reach `/`.
- `src/components/admin/landing-canvas.tsx` (new) — the canvas workspace:
  selection, on-page drag, device widths, docked inspector, hidden tray.
- `src/components/marketing/landing-atoms.tsx` (new) — icon/accent/preset
  resolution and `<Emphasis>`.
- `src/components/marketing/landing-blocks.tsx` (new) — the four sections that
  used to be inline in the page.
- `src/app/page.tsx` — reduced to metadata plus the renderer; `force-dynamic`.
- `src/components/marketing/{cinematic-sections,why-unikbiz,landing-sections}.tsx`
  — copy now arrives as props; nothing about the design changed.
- `src/app/globals.css` — `.lp-need-amber` / `.lp-need-rose` added so all six
  accents render, `.lp-revealed` for the preview, and the `.lb-canvas*` chrome
  (all scoped so none of it can reach the public route).
- `next.config.ts` — `'unsafe-eval'` in `script-src` for development only, and
  the stale prerender claim in the nonce trade-off comment corrected.
- `src/lib/landing.ts` — `blockRuns` / `FULL_BLEED_TYPES`, so render order is
  decided by a pure function the checks can cover.
- `scripts/landing-check.mts` (new), `package.json` — `npm run landing:check`,
  40 checks.
- `supabase/migrations/0130_landing_page_builder.sql` — public read policy for
  `landing_page`. **Not yet pushed.** Until it is, publishing saves but the live
  page keeps serving the shipped default, because the anon read returns nothing.
- `src/app/api/ig-cover/route.ts` (new) — server-side cover proxy, shortcode
  validation, size cap, timeout, cache policy.
- `src/lib/link-embed.ts` — Instagram `thumb` now points at the proxy.
- `mobile/lib/link-embed.ts` — comment only; behaviour unchanged.
- `next.config.ts` — CSP promoted to enforcing with the three missing hosts and
  pattern-matched media origins; COOP added; HSTS `preload`; Trusted Types in a
  separate report-only header.
- `src/components/marketing/landing-sections.tsx` — spec sheet `<dl>` flattened.
- `src/app/globals.css` — spec-sheet layout moved onto the `<dt>`; three
  contrast fixes; `--color-brand-on-dark` added.
- `src/components/layout/logo.tsx` — `accentClassName`, and the tier badge split
  into a child so the RPC is not issued for public chrome.
- `src/components/marketing/cinematic-sections.tsx` — hero wordmark accent.
- `src/lib/tier-tag.ts` — session check before `my_plan()`.
- `src/lib/seo.ts`, `src/app/llms.txt/route.ts` — Markdown-link llms.txt, with a
  shape check on the stored body.

No migration.

**Left alone, deliberately.** Render-blocking CSS (the 57 KiB stylesheet, and
the largest single performance item at ~510 ms) needs the landing page's styles
split out of the global sheet — a restructure, not a header change. The hero
photograph is served larger than a phone needs; fixing that means regenerating
the marketing images with an extra breakpoint through
`scripts/publish-marketing-images.mjs`, which needs R2 credentials. The
Cloudflare beacon's one-day cache lifetime is Cloudflare's to set, not ours.

---

## 2026-08-03 — The changelog rule now enforces itself

### Added
- **A `pre-commit` hook that refuses any code commit without a CHANGELOG.md
  change.** The rule has been in `CLAUDE.md` since the project started and was
  still missed twice in a single session — the Ask AI dialog rewrite and the
  `.ub-solid` button treatment both shipped without a line, and were only
  caught on a later read-through. A rule that lives only in a document depends
  on whoever is committing having read it recently, which is not a mechanism.

  Any commit touching `src/`, `mobile/`, `scripts/`, `supabase/`, `workers/` or
  `public/` must stage `CHANGELOG.md` alongside it. Docs-only and config-only
  commits pass untouched. Genuine exceptions — a revert, a merge, a typo in a
  comment — use `git commit --no-verify`.

  Installed automatically: `npm install` runs a `prepare` script that points
  `core.hooksPath` at `.githooks`, so it arrives with a fresh clone rather than
  needing a setup step somebody has to remember. Which was the whole problem.

### Fixed
- **The hook let deletions through.** It read the staged list with
  `--diff-filter=ACMR`, which excludes `D` — so a commit that only *removed*
  code produced an empty match and committed unrecorded. That is the worst case
  to miss: removing a component or an endpoint is precisely what the changelog's
  `### Removed` heading exists for, and precisely what someone comes looking for
  months later asking where it went and why. The filter is gone; every staged
  path counts.

- **And it was blind to code renamed out of the tree.** With git's default
  rename detection, `--name-only` prints only the *destination* of a rename —
  so `git mv src/lib/thing.ts docs/thing.ts` reported just `docs/thing.ts`,
  matched no watched path, and moved code out of `src/` unrecorded. Reading the
  staged list with `--no-renames` reports a rename as a delete plus an add, so
  the source is visible again.

- **`scripts/changelog-hook-check.sh`** — the hook now has its own tests, run
  with `sh scripts/changelog-hook-check.sh`. Both holes above were invisible
  from outside: the hook did not error, it *approved*. A gate that silently
  stops gating looks exactly like a gate that works, which is why this one
  needed something exercising it rather than a reading of the script.

  Thirteen cases in a throwaway repo under the temp dir — code deleted,
  modified, added, renamed within `src/`, moved out of `src/` and moved into
  it, each with and without the changelog, plus docs-only, changelog-alone and
  a docs rename that must never be blocked. Confirmed to fail when either fix
  is reverted.

### Key files
- `.githooks/pre-commit`
- `scripts/changelog-hook-check.sh`
- `package.json` (`prepare` script)

---

## 2026-08-03 — One colour per job, and two shadows

A UI review found the marketplace running five accents at the same visual
weight — indigo, amber, blue, green and the avatar gradients — with none of
them owning a job, so a reader could not tell "press this" from "this is a
status" from "this is decoration". **No colour values changed.** What changed
is that each one now does one thing, and the rule is written down at the top of
`globals.css` so the next screen inherits it.

### Changed
- **Brand is the action colour, everywhere.** `btn()`'s `market`, `events`,
  `learn`, `ai` and `community` variants filled with their section's accent, so
  the button colour told you which part of the product you were in rather than
  what the button was. On one screen that produced four primary buttons in four
  colours: Create indigo, List a product amber, Call and Connect blue, Grow my
  business purple. All solid buttons are `--brand` now; `danger` keeps its own
  fill, because destructive is a genuinely different action.
- **One gradient for standing actions.** Create used `from-brand … to-ai` and
  the floating "Grow my business" pill used `from-ai to-brand` — the same two
  colours reversed, which is why they read as two different primaries. Both,
  plus the dock pill, now point at a single `.ub-action-grad`.
- **Amber marks the Marketplace section and nothing else**: the section icon
  and the active tab. Off the header CTA, the filter chips, the RFQ status
  rail, the compare toggle and the link hovers. One deliberate exception is
  documented in the code — awarded / in-progress in the requirement status
  ramp, where collapsing it to neutral would make an awarded requirement
  indistinguishable from a dead one.
- **Green means verified or live, only.** Pulled off the decorative product
  tiles in "Fresh in the market" (now neutral), off the "Exporter" badge, and
  off the WhatsApp button's tinted border. It marks GST verification, the Live
  dot, and an open requirement's rail.
- **AI purple stays a glyph and a progress bar** — the search sparkle, the
  dialog's icon, its progress fill — and is no longer a filled button. "Filter
  the page to my trade" was the one purple CTA in the product and sat inches
  from brand ones.
- **Filter chips are neutral on and neutral off.** `Place · Hyderabad` against
  `Place · Anywhere` already says which is on, in words; a solid amber chip
  gave that the same weight as the page's real call to action.
- **"This is your business" is said in words.** The own-listing card carried a
  brand border, tint, ring and left rail — which a review read as a stray focus
  state, reasonably, since a coloured edge on one card and not its neighbour is
  what focus looks like. Replaced with a neutral "Your business" chip.

### Fixed
- **The marketplace header's amber bled past its own corner.** Two radial
  gradients faded out inside the card radius, so the tint did not follow the
  border and read as a stray box-shadow. Now one flat `color-mix` with the
  existing 1px border containing it.
- **Two shadow systems collapsed into two levels.** Cards sat on a light, tight
  shadow while the floating pill used a heavier brand-tinted one. `--shadow-soft`
  (resting) and `--shadow-lift` (floating) are now the only two, neither
  tinted; `--shadow-glow` is documented as focus/emphasis only.

### Key files
- `src/app/globals.css` (palette + elevation rules, `.ub-action-grad`)
- `src/components/ui/button.tsx`
- `src/components/market/marketplace-screen.tsx`, `market-cards.tsx`,
  `ask-ai-panel.tsx`
- `src/components/layout/floating-ai.tsx`, `floating-dock.tsx`, `sidebar.tsx`,
  `rail-modules.tsx`

---

## 2026-08-03 — Ask AI answers, legible filters, and a marketplace that gets out of the way

### Fixed
- **Card titles were sliced through the middle.** `line-clamp-2` and
  `min-h-[2.5rem]` sat on the same element. The clamp turns the box into a
  legacy `-webkit-box`, and that layout mode treats an explicit height as the
  clamp rather than the line count — so a three-line requirement title rendered
  all three lines and had the third cut in half by the `overflow: hidden` the
  utility brought with it. No ellipsis, just half-glyphs bleeding into the
  poster row below. The reserved height moved to a wrapper in all three places
  it occurred (requirement titles, supplier blurbs, people cards). Verified
  live: every clamped box now ends on a whole number of lines.

### Added
- **Ask AI opens as a centred dialog on desktop, and shows its working.** It
  was a drawer pinned to the right edge, which on a laptop reads as a settings
  panel — something docked and secondary — when the thing it does is the
  opposite: you asked a question and it is answering. It is a centred dialog
  from `sm` up, and stays a bottom sheet on a phone, where a centred box is a
  drawer with worse ergonomics. Three named steps run while it works —
  "Reading your words" → "Applying filters" → "Matching listings" — with a
  determinate bar and the filters appearing one at a time as each lands. The
  parse is instant (a regex, not a round trip), so the pacing is a deliberate
  choice for legibility: four constraints appearing at once is a wall people
  skip. About a second in total; longer and it stops being an explanation and
  becomes a wait. The intent is handed to the page only at the END, so the list
  behind does not rearrange itself mid-sentence.
- **Ask AI shows the matches, not a count of them.** It ended on "2 matches on
  the page behind this" and stopped — a receipt, not an answer. It now lists
  the matched rows with their price or budget, each a link straight to the
  listing, plus "Show all N on the page" when there are more.
- **"For my business" mode in Ask AI.** A second tab answers the question an
  owner actually opens the marketplace with — is there anything here for me —
  from their trade and city rather than a sentence they have to compose. Built
  on `lib/suggestions`, so every row carries the reason it was chosen, and a
  "Filter the page to my trade" button applies the same match as a page filter.
- **Filters for Requirements**, which had none: open for quotes, no quotes yet,
  closing soon. On the tab where "which of these can I still quote on" is the
  whole question, twenty-four unfilterable rows is a list, not a marketplace.
- **`matchesIntent` in `lib/market-intent`** — one shared rule for "does this
  listing match", replacing three copies across the marketplace grid, the
  directory grid and now the assistant's own result list. The dialog prints a
  count and then the rows behind it; two rules would eventually disagree in
  front of a reader being asked to trust the number. 12 new checks.

### Changed
- **Filter controls read as settings, not commands.** "Everywhere" and
  "Filters · 1" told you neither the state you were in nor the rule that was
  on. Both chips now read `axis · value` — "Place · Anywhere", "Show · No
  quotes yet" — and every option in the dropdown carries the rule underneath
  it: "Sellers rated 4 stars and up", not "Top rated".
- **The marketplace header lost about 40% of its height.** Three stacked
  surfaces stood between opening the page and seeing a listing — hero card,
  toolbar card, section heading — and all three stated the same count. Gone:
  the "B2B MARKETPLACE" eyebrow, the display-sized title, the boxed segmented
  tabs (now underlined, so navigation stops competing with the orange primary
  action), the section headings, and the duplicate "post a requirement" banners
  the page header already carried. The result count moved onto the filter row,
  where it is the answer to the filters beside it.
- **Empty requirement lists name the filter that emptied them** and offer to
  clear it, instead of suggesting a different search term.
- **Solid buttons got the depth the sidebar's Create button already had.** The
  marketplace buttons read as flat and slightly blurry beside it — flat fill,
  no edge, and a hover that *darkened* them to 92% opacity, so they appeared to
  recede exactly when they were being pointed at, while every premium control
  in the product brightens. A new `.ub-solid` gives every solid button one
  treatment: a top-light gradient overlay, a hairline ring and a soft drop
  tinted by `--btn-tint`, `brightness(1.06)` on hover and a settle on press.
  One rule serves every accent because the tint is a variable rather than a
  gradient written out per colour. The marketplace tab pill and city pill were
  put on the same treatment so the row stopped mixing two button qualities.

### Key files
- `src/components/market/ask-ai-panel.tsx`
- `src/components/market/marketplace-screen.tsx`
- `src/components/market/market-cards.tsx`
- `src/components/directory/directory-screen.tsx`
- `src/components/people/person-card.tsx`
- `src/components/ui/button.tsx`, `src/app/globals.css` (`.ub-solid`)
- `src/lib/market-intent.ts`, `scripts/market-intent-check.mjs`

---

## 2026-08-03 — Marketplace UI/UX redesign (web + mobile)

### Fixed
- **Soft / blurry type and images on the marketplace page.** Sticky search used
  `backdrop-blur` over a translucent card, and the tab shell did the same.
  That compositing path softens everything scrolling under the toolbar (and
  often the toolbar itself) on Chrome and mobile Safari. Toolbar and tabs are
  fully opaque now; card badges dropped the micro-blur; hero wash stays
  gradient-only with no `filter: blur`.

### Changed
- **Marketplace screen rebuilt for Framer/Figma product density** on web and
  mobile. Products, suppliers and requirements now share one visual system:
  brass-tinted hero, full-width segmented tabs with equal columns, sticky
  glass search toolbar on phone, section heads above each grid, and prompt
  banners with icon + single primary CTA.
- **Product catalogue** defaults to a true 2-up grid on mobile web (4 columns
  only on wide desktops), with a grid/list toggle for side-by-side price and
  MOQ compare. Card images use cover crop so tile rows align; chat demotes to
  an icon button in grid so the quote CTA never truncates.
- **Supplier and requirement cards** tightened for equal-height grids: trust
  badges stay first on suppliers; requirements get a status rail, fixed
  two-line title block and three figure chips that no longer throw neighbour
  cards out of alignment.
- **Mobile native marketplace** matches the same hero, tab shell, banner icons,
  cover product heroes and requirement status rail so web and app do not read
  as two products.

### Key files
- `src/components/market/marketplace-screen.tsx`
- `src/components/market/market-cards.tsx`
- `src/app/globals.css` (`.ub-market-hero-glow`, `.ub-market-product-grid`)
- `mobile/app/marketplace/index.tsx`

---

## 2026-08-03 — Requirements you can open; the full build report

### Added
- **`/rfq/[id]` on web and `rfq/[id]` on mobile.** A requirement could not be
  opened on either platform: `RfqCard` offered one button ("Send quote") and the
  title was not a link, because there was nothing to link to. A supplier was
  being asked to price work they could not read, from a buyer they could not
  identify, posted on a date they could not see. The detail page now carries the
  full description, quantity, budget, delivery city, category, closing date with
  days remaining, quote count, real status, and who posted it (avatar, name,
  company, linked profile).
- **`Unikbiz-Platform-Build-Report.pdf`** — a 52-page record of the whole
  platform: product, architecture, database, edge functions, both clients, every
  feature module, monetization, admin, security, the migration index, and a
  day-by-day build log.
- **`CLAUDE.md`** — two standing working agreements, loaded every session:
  1. **Every change is recorded in this file** before the work is reported done,
     newest entry at the top, without being asked.
  2. **Markdown is the record; PDFs are built only when explicitly asked.**
     Corrections to something already delivered as a PDF go here, in the
     changelog — the PDF is left alone until a fresh one is requested. Same for
     docx / pptx / xlsx.
- **`CHANGELOG.md` backfilled** for 2026-07-17 → 2026-08-03 from git history. The
  file had stopped at 2026-07-16 while 244 commits landed, so the written history
  no longer matched the repository. Each day's migrations were mapped by
  `git log --diff-filter=A -- supabase/migrations` rather than inferred from
  their numbering, since commit order and file numbering do not always agree
  (0104 is numbered before 0105–0107 but was committed a day later).

### Corrected
- **The migration count is 129, not 128.** There are **130 migration files**
  numbered 0001–0129, with two sharing the number `0113`
  (`0113_ai_member_context.sql` and
  `0113_business_quota_reads_real_entitlement.sql`). The build report's first
  pass said 128 and its index stopped at 0128, having missed `0129`, which was
  added by today's commit.

### Fixed
- **The data was already there and was being dropped.** Web carried two `Rfq`
  types — the real DB shape in `src/lib/rfq.ts` (with `buyerId`, `description`,
  `status`, `createdAt`) and an impoverished UI shape in `src/lib/mock.ts` with
  none of them. `mapRfqs()` discarded those four fields on the way from row to
  screen, which is also why the card hard-coded an "Open" badge on every
  requirement including cancelled ones. Mobile had already solved half of it:
  `mobile/lib/rfq.ts` carried `buyer` and `postedAt` and a `postedLabel` helper,
  all unused because there was no screen to show them on.
- Both platforms now share **one row mapper and one select shape**
  (`src/lib/marketplace-rfq.ts`), so they cannot drift apart again. The buyer
  join falls back to plain attribution when the named relationship is missing —
  a join quirk should not turn a readable requirement into a 404.

### Database
- `supabase/migrations/0129_rfq_close_enforcement.sql` — **expired requirements
  must stop accepting quotations.** `send_quote` checked `status <> 'open'` and
  nothing else, and nothing moves a row out of `open` when its closing date
  passes (no job, no trigger, no cron) — so an RFQ that closed in March was still
  `open` in August and still taking quotes. That breaks the promise in both
  directions: the buyer keeps receiving quotations they have stopped reading, and
  the supplier prices work that was awarded months ago and is never told why
  nobody replied. Enforced in the RPC rather than in the apps, because it is a
  `SECURITY DEFINER` function callable by anyone with a session — client-side
  gating is a courtesy to the person using the UI, not a rule, and with two
  clients plus a public API, "every caller remembers to check" is an assumption
  that fails.

- **0129 applied to production**, verified before and after:
  `position('closes_at' in prosrc)` was `0` and is now non-zero, with
  `SECURITY DEFINER`, the chat-message side effect and the `quote_count`
  increment all intact. **One requirement was live in the broken state** —
  `status = 'open'`, closing date already passed, still quotable.
- Applied with `supabase db query --linked -f`, **not `db push`**, and the
  difference matters: the CLI's migration ledger stops at **0111** because
  everything since has gone through the Management API, which does not write to
  it. `db push` trusts that ledger and would have re-run eighteen already-applied
  migrations, `create table` and cron scheduling among them. **`db push` is
  unsafe on this project** until the ledger is backfilled for 0112–0128.

### Changed — marketplace for the people who actually use it
Acting on a review of the live product against how MSME owners in Andhra Pradesh
and Telangana work.

- **Trust leads.** GST and Verified were 10px grey pills in a row with
  everything else — a fair rank for decoration, the wrong one for the single
  thing a buyer is weighing. GST verification is now a badge, years-in-trade
  moved up out of the footnote row it shared with "Mapped", and an unverified
  business says **"Not yet verified"** rather than staying quiet: silence reads
  as verified to anyone not looking closely.
- **Call and WhatsApp lead the actions.** Call was last, small and grey, with
  our in-app "Enquire" as primary — ranking channels by how much we own them
  rather than how much this audience uses them. Enquire stays for when a written
  record is wanted; it stops pretending to be the obvious first move.
- **`contact-links.ts` (web + mobile, new).** The existing WhatsApp links were
  wrong: `wa.me/91${digits.slice(-10)}` is right for a bare Indian mobile and
  wrong for everything else — a number already stored as `+91…` became `91` plus
  its own last ten digits, and a non-Indian number was silently relabelled
  Indian. Both open WhatsApp on a contact that does not exist, which reads as a
  broken app rather than a bad record. The helper resolves trunk/country
  prefixes and **returns null when the number cannot be trusted**. Live: 13
  suppliers, 12 Call links, 9 WhatsApp, three correctly withheld.
- **"Requirements", not "RFQs".** Procurement jargon borrowed from global B2B
  platforms; three letters that mean nothing to a first-time owner, and a tab
  nobody can decode is a tab nobody presses. Each tab also gained one plain line
  naming the outcome. Schema, URLs and RPCs still say `rfq` — renaming a label is
  a copy change, renaming a schema is a migration.
- **Your district first**, on by default when the city is known, because the
  default is the setting nobody changes. It **yields rather than emptying the
  screen**: most cities have a handful of listings and some none, so a strict
  filter would hand a new user in Nizamabad an empty marketplace with no clue the
  rest of the state was one toggle away. When the city has nothing the list
  widens *and says so* — a filter that silently ignores itself is its own kind of
  confusing.
- **A price unit of "1" is no unit.** Sellers routinely leave the field at `1`,
  which rendered as a bare digit beside the price — `₹12,344 1 MOQ 100` — where
  it reads as part of the number. Numeric units are dropped, real ones prefixed
  "per".

**Not done, deliberately.** The review also proposed Hindi labels
("Khareedo-Becho", "Kaam ki Zaroorat") and a Buy/Sell fork on entry. These two
states are Telugu-speaking and the app already says "EN + తె", so Hindi would
read as foreign in Vijayawada — the instinct to drop jargon is right, the
specific words are not. The fork asks owners to pick one hat when the review
itself notes they wear both; tabs handle that without a mode to escape from.

- **Posting a requirement asks four questions, not nine.** The sheet demanded
  business, title, details, category, quantity, budget, city, closing date and
  photos all at once — paperwork before you have typed anything, and an owner who
  is not a fast typist on a phone abandons it. A requirement never posted is
  worth nothing to either side of this marketplace. The four kept are the ones a
  supplier cannot quote without: what, how many, where, roughly what budget.
  Everything else has a working default and waits behind **Add more details**.
  Nothing was removed. Two exceptions: the business picker stays up front when
  you run more than one, because posting under the wrong company is an expensive
  mistake to make silently; and *Deliver to* prefills from your profile city.

### Changed — the second review pass (A1–A3)
- **Requirement cards are role-aware.** Every viewer was shown "Send quote",
  including the person who posted the requirement — a buyer looking at their own
  listing was invited to quote on it, and told to "be first" while waiting for
  replies. The detail page already drew this distinction; the card, which is what
  people actually see, never did. Owners now get "View N quotes", wired to the
  `RfqQuotesModal` that already existed for the workspace.
- **Directory vs Suppliers, named rather than merged.** They list the same
  businesses with the same card, but they are not equals: the directory is
  strictly richer — map with live pins, For You, and filters the tab lacks. The
  tab now says it is the shortcut and links across, instead of leaving people to
  discover the fuller surface by accident. Deleting a tab somebody may be using
  is a product decision to take deliberately, not a side effect of a cleanup.
- **The right rail follows the tab.** "Post a requirement" and "Requirements
  near you" sat beside you while you browsed products — an action from a
  different job competing with the one you came for. Products and Suppliers get
  browsing modules; the post prompt appears only on Requirements.
- **The marketplace tab lives in the URL** (`?tab=suppliers`, `?tab=rfqs`). Two
  reasons: you could not link anyone to the Requirements tab, so every share of
  the page landed on Products — odd for a marketplace whose pitch is "post what
  you need". And the rail is rendered by the layout, not the screen, so tab state
  in `useState` was invisible to it — that is *why* the rail could not follow the
  tab. `replace`, not `push`, so back leaves the marketplace rather than walking
  through every tab glanced at.
- Verified live at all three URLs: correct tab active, correct rail modules, the
  post prompt only on Requirements, and no horizontal overflow.

### Fixed — the third review pass
- **The "dead" link was never dead — it was underneath a button.** The floating
  dock is `z-[55]`; the Ask AI panel was `z-50`. The dock sat on top of the
  panel's footer, covering "Ask Unik AI a full question" and swallowing the
  click. The order that has to hold is dock (55) < panel (60/65) < toasts (90) <
  modals (95/100) — below the toasts so confirmations stay readable, and below
  the modals so the requirement sheet this panel opens appears *over* it.
- **`/ai` never read `?q=`.** The panel linked there with the question attached
  and the parameter was dropped, so you arrived at an empty chat having just
  typed your question. It is now sent on arrival — someone who wrote a question
  and pressed a link asking for an answer has already made that decision — with
  the parameter stripped afterwards so a refresh cannot replay it.
- **The false empty state, which was the identity flash.** Before the first
  payload the marketplace and directory rendered a complete-looking page saying
  "0 · products" and "No products found". "My listings disappeared" and "I am
  in the wrong account" are the two most alarming things this product can say to
  an MSME owner, and it was saying both, incorrectly, on every cold load.
  `SkeletonGrid` now holds that window and the count reads "Loading…" — a
  skeleton asserts nothing about how many, or whose.
- Only treated as loading while the lists are genuinely empty, so a slow
  revalidation never blanks out results already on screen.

### Fixed — supplier card "Manage" went to the wrong page
- Making the card clickable meant its handler ran for clicks on everything
  inside it. Call, WhatsApp and Enquire got a `stopPropagation`; the three
  `Link`s did not, and **Manage** was one — it navigated to /profile while the
  card pushed to the business page in the same tick.
- Per-child guards are the wrong shape: they must be remembered every time
  anyone adds a link, and forgetting is silent — which is what happened, in the
  same commit that introduced them. One check at the source now covers every
  child present and future: `if (event.target.closest("a,button")) return`.
- Verified by destination rather than markup, because the markup looked fine —
  both handlers existed and each was correct alone.

### Changed — marketplace layout: seven controls down to two
- **One field for search, voice and AI.** They were three stacked entry points
  implying three different tools; they are three ways of saying the same thing.
  One 48px field now, with the mic and an icon-only purple sparkle *inside* it.
  Purple stays AI, orange stays "do the main thing on this page" — which is why
  the AI control is not an orange button.
- **One location pill, one Filters button.** Location stays visible because it
  decides relevance and trust for this audience. The rest moved into Filters
  with a count — bottom sheet on a phone, dropdown on desktop, full-width rows
  rather than chips, because a chip small enough to fit seven across is too
  small to read and too small to hit. Nothing removed.
- **Two actions per card.** Supplier cards carried Call, WhatsApp, View profile
  and Enquire across two rows. The two kept are the two this audience uses to
  reach a stranger; the whole card now opens the profile, and Enquire lives one
  tap further in. Cards with no usable number fall back so they are never left
  with nothing to press.
- The card is an `article` with a click handler, not an anchor wrapping
  everything: it contains its own links, and nesting interactive elements in an
  anchor is invalid and unpredictable for keyboard and screen-reader users.
- **`src/lib/use-voice-input.ts` (new).** The mic now appears twice, and getting
  it right took a fix invisible from outside — `stop()` finalises rather than
  cancels. Copying it would have copied the trap somewhere it must be found
  again. One lifecycle, correct once.
- **Not done, deliberately:** a persistent bottom-anchored CTA on mobile. Bottom
  nav, floating dock and the For You bubble already live there; a fourth would
  crowd the space this change was clearing, against the same principle that took
  seven controls to two. The inline prompt is already full-width.

### Fixed — the profile gate no longer eats an in-progress create
- `openCreateSheet` returned early on an incomplete profile and dropped its
  arguments. With a prefill that destroys work: type a sentence, press the
  button, complete your profile, come back to a **blank form** and retype it.
- The request is kept and replayed once the gate clears. `refreshPostGate`
  already runs on every hydration, so returning from the profile page triggers
  it — no new plumbing.
- The two exits mean different things now: **Complete profile** keeps the
  request, **dismiss** forgets it. A form appearing days later holding a
  sentence nobody remembers typing is worse than retyping it.
- `closeProfileGate` deliberately does not clear it — `refreshPostGate` calls
  that on its way to reopening the sheet.
- **`scripts/pending-create-check.mjs`, 14 checks.** Models the branch rather
  than importing the store, because the thing worth protecting is the decision:
  gated remembers, completed replays, dismissed forgets. The failure is silent —
  a lost prefill throws nothing and renders a perfectly good empty form.

### Fixed — the query survives sign-in
- The footer fix only held for readers already signed in. Signed out sent them
  to /login and back to an **empty** marketplace, losing exactly what the button
  promised to use — the same failure spread across a round trip.
- The sentence now rides in `post` and the marketplace opens a pre-filled
  requirement on arrival. Consumed once and stripped from the URL, so a refresh
  or back-navigation does not reopen the sheet.
- It waits for the session rather than dropping it: after sign-in the store
  fills a moment later, and acting early would hit the profile gate with nothing.
- `safeNext` already returns the whole decoded path, so a nested query survives
  — checked rather than assumed, since encoding is the part most likely to be
  quietly wrong.

### Fixed — the suggest footer discarded the query
- "Turn this into a requirement" opened an **empty** Ask AI panel, throwing away
  the sentence just typed — a button that loses your work, under a label
  promising to use it. Both footer cases called the same handler.
- With matches, **Refine with AI** now opens the panel with the query already in
  the box and already run.
- With none, it **fills the requirement form** — sentence as title, plus the
  budget, quantity and city the parser lifted out. It still does not post.
  Signed out it offers sign-in, since the sheet would otherwise land on "you
  need a business workspace".
- Seeding is keyed on opening, not on the query, so a re-render cannot re-ask,
  and it clears on close so the next opening starts fresh.

### Changed — search answers, and the For You bubble is gone
- **Removed the "For you" floating bubble.** Three AI entry points were already
  one too many; a second floating button beside the first was the crowding the
  rest of this work has been clearing.
- **Search replies with rows, not a shorter list.** Products with their price,
  suppliers with their trust badge, requirements with their budget — each a link
  straight to the thing, arrow keys to move, Enter to open. The grid still
  filters underneath.
- It reads money, place and quantity via the same `lib/market-intent` the Ask AI
  panel uses. Two parsers would drift, and the one place a user would notice is
  where they compare what the box did with what the assistant did.
- It **says what it understood** above the results, so a reader who disagrees
  can see which word to change.
- No match offers to turn the sentence into a requirement, at the point the
  reader already is, rather than dead-ending.

### Added — "For you" suggestions bubble
- A proactive, **no-typing** shortcut into matching that already existed inside
  Unik AI's Lead Generator. Press it, get shown things — no text field.
- **Named "For you", not "Ask AI".** There is already an Ask AI pill on the
  search bars doing the opposite job (you type, it filters). Two features
  sharing a name while behaving differently on one screen is what made
  Suppliers-vs-Directory confusing, so this has a different name, position,
  icon, and a popover rather than a drawer.
- **A shortcut, not a third engine.** Rules live in `src/lib/suggestions.ts`.
  `RecommendView` still repeats its own version inline and should be migrated
  onto it — noted in the file, not done here, because rewriting a working
  recommendation surface to prove an architectural point is a poor trade.
- Two sections, three cards each, every card carrying **why it was chosen** in
  the reader's terms. Each section links to the already-filtered tab rather
  than duplicating listings. Nothing to suggest gives one line and one button,
  not an empty box.
- **`scripts/suggestions-check.mjs`, 16 checks.** Two are the point: never
  suggest a business its own listing, and drop unrelated items rather than
  padding three slots — a section that fills itself with noise teaches people
  to stop looking, which is unrecoverable and invisible from a bug report.

### Fixed — "For you" could suggest a business its own products
- Ownership compared `product.id` to `userBusiness.id`. Those identify
  different things — the product, and its seller — so the guard never matched.
  The same wrong field drove the "add a product" prompt, so a business with a
  full catalogue was told to create its first one.
- **The test passed anyway.** The fixture gave the viewer's own product
  `id: "biz-1"`, the same value as the business id, because that is what the
  code compared — so sixteen checks went green against broken behaviour. A test
  written from the same wrong model as the code proves only that the author was
  consistent.
- Fixtures now look like real rows, and the fix was verified by reintroducing
  the old comparison: the new checks fail on it where the old ones passed.
- Ownership is one exported predicate shared by both callers, and the field is
  `ownBusinessIds` so it cannot be compared to a product id unnoticed. 22 checks.

### Fixed — "0 products" with the real identity already loaded
- Not a paint flash. `live: true` is set unconditionally the first time **any**
  payload lands, but each collection is only merged when that payload happened
  to include it — so a hydration carrying businesses but not products left
  `live === true` and `products === []`, which the UI read as "loaded, and
  there are none".
- One flag could not tell *arrived and empty* from *not arrived*. The store now
  records which collections have actually landed, and each surface asks about
  the one it is showing. Sticky, so a later partial payload cannot make a
  loaded list look unloaded again.

### Fixed — dismissing the Ask AI panel no longer submits what it half-heard
- Closing the panel mid-sentence called `stop()`, and stop() is not cancel: it
  ends the capture and then **finalises** what it heard, firing `onresult` with
  `isFinal`. That reached `run()` and filtered the page — seconds after
  dismissal, the marketplace rearranged itself for no visible reason. For an
  audience already uneasy about software acting on its own, close to the worst
  bug this feature could have. Closing something is never a request to act on it.
- `abort()` discards rather than finalising, so cancel uses that — on dismissal,
  on unmount, and on a second press of the mic button, which had the same flaw:
  tapping it to cancel still submitted.
- Handlers are detached and a generation counter bumped on every cancel, so a
  callback from an abandoned session can tell it is speaking for a listener
  nobody is waiting on. Belt and braces on purpose: browsers differ on whether a
  queued event still arrives after `abort()`, and correctness must not depend on
  which engine the owner happens to have.
- Verified against a deliberately hostile recogniser that still delivers a final
  result 300ms *after* `abort()`. It fired; the page did nothing — no filter, no
  chip, no search state.

### Added — the third review pass
- **Voice input in the Ask AI box.** The one place in the product where the ask
  is a whole sentence, and the input most tolerant of a rough transcript — the
  parser only takes words, a city and a number out of it, so a misheard article
  changes nothing. Web Speech with `en-IN`, because the vocabulary is place
  names and Indian number words. No fallback service: where it is missing the
  button is not rendered rather than appearing and failing.
- **GST badge on the "Posted by" card.** A supplier deciding whether to spend an
  afternoon pricing a requirement needs the same signal about the buyer that a
  buyer gets about them. Trust is not a one-way requirement, and a small tick
  beside a name is not the same claim as the badge every other card carries.
- **Message and Save on the requirement detail.** A quotation is a commitment —
  price, lead time, terms — and a supplier one question away from giving one had
  no way to ask without leaving the page. Buyers here compare a few
  opportunities before answering any, so shortlisting is part of the work.

### Added — Ask AI on the marketplace and the directory (B + C)
- **One assistant, not a fourth.** The platform already had three routes to the
  AI — the Unik AI nav item, the floating "Grow my business" bubble, and the
  agents pinned in Messages. This panel does one narrow job (turning a sourcing
  sentence into filters) and hands anything conversational to `/ai`, carrying
  the question with it.
- **It fills the form and stops.** The highest-value move is "nothing matched —
  post this as a requirement", with title, quantity, budget and city already in
  place. It never posts. A requirement is public and carries the owner's
  business name; an assistant that publishes one unasked is exactly the
  software-deciding-for-me that this audience is wary of, and one bad surprise
  costs more trust than the convenience earns back. `openCreateSheet` gained a
  `prefill` argument for this.
- **`src/lib/market-intent.ts` (new) — deterministic, not a model call.** Three
  reasons, and the third decides it: latency (filtering a list you are already
  looking at should be instant), cost (every query, for free users), and
  *explainability*. The panel promises to show what it used; a regex that found
  "Hyderabad" can say so with certainty, a model that inferred it can only
  claim it. When the promise is "no black box", deterministic is not the cheap
  option — it is the correct one.
- Handles the money people actually type: `2 lakh`, `2L`, `₹2,00,000`, `5k`,
  `2 crore`. A quantity is never mistaken for a budget — without a ceiling word
  ("under", "max", "budget") there is no budget, however many numbers appear.
- **`scripts/market-intent-check.mjs` (new), 22 checks.** Written because a
  quiet mistake here is invisible: a budget read as ₹4 instead of ₹4,00,000
  does not throw and does not look broken — every listing passes, so the
  feature appears to work while doing nothing. That exact bug existed:
  `budgetCeilingOf("₹4-6L")` returned `4`, because the scale suffix in a range
  applies to both numbers and a naive scan read the leading "4" as bare rupees.
- Listings with no stated budget are **not** excluded by a budget filter.
  Absence of a price is not evidence of being too expensive, and dropping them
  would hide exactly the suppliers worth asking.
- Signed out, the requirement CTA reads **"Sign in to post this"** rather than
  opening a sheet that immediately lands on "you need a business workspace" —
  from the panel that reads as the button being broken.
- The launcher is an outline pill, deliberately **not** a second filled colour.
  The marketplace accent is orange and already means "do the main thing on this
  page"; a filled AI button beside it would put two primary-looking actions
  side by side and make the page argue with itself.

### Fixed — the assistant's city was being overwritten
- The requirement sheet had **two** effects setting *Deliver to*: the prefill,
  and a separate "default to your profile city". Both run in the same commit, so
  the default's closure still saw `city` as empty even though the prefill had
  just set it — and being later, it won. Someone in Guntur who asked the
  assistant for cotton in Hyderabad got a form addressed to **Guntur**.
- Wrong in the field that decides which suppliers can serve the requirement, and
  wrong *silently*, because the form looked correctly filled in — the worst way
  for this to fail.
- Collapsed into one effect that states precedence once, in reading order: what
  you asked for, then where you are. That removes the ordering question rather
  than answering it, which is the only fix that stays fixed when somebody adds a
  third source later.
- Found by a stop-time review. The intent-parser checks could not have caught
  it: nothing threw, and both cities are valid strings.

### Changed — plainer recommendation language (A4)
- "Tuned from your live data" → **"Picked for your business"**. The old line
  described our pipeline rather than the reader's benefit.
- "88% match" → **Strong match / Good match / Worth a look**. A percentage
  nobody can check implies a rigour the score does not have.

### Key files
- `src/lib/marketplace-rfq.ts` (new), `src/lib/rfq.ts`, `src/lib/mock.ts`
- `src/app/(app)/rfq/[id]/page.tsx` (new), `src/components/market/rfq-detail.tsx` (new)
- `src/components/market/market-cards.tsx`, `marketplace-screen.tsx`
- `src/lib/contact-links.ts` (new), `mobile/lib/contact-links.ts` (new)
- `src/components/business/business-profile.tsx`, `mobile/app/business/[slug].tsx`
- `mobile/app/rfq/[id].tsx` (new), `mobile/lib/rfq.ts`, `mobile/lib/marketplace.ts`,
  `mobile/lib/navigation.ts`, `mobile/app/+native-intent.ts`

---

## 2026-08-02 — The site gets a homepage; data retention

### Added
- **A real public homepage.** `/` had been `redirect("/login")` — and robots.txt
  disallows `/login`, so the sitemap submitted the most important URL on the
  domain and Googlebot followed it into a blocked page. Google was left with
  nothing describing what Unikbiz is; only `/faq` and `/terms` had been indexed,
  because they were the only reachable pages with prose. The new page is
  server-rendered marketing content with `HomeGate` moving members to the feed as
  soon as a session is confirmed, so login-first behaviour is preserved for
  everyone who has an account.
- Built up across the day: the **quotation desk** section, a **cinematic
  redesign**, the **district marquee**, **store badges**, and a **"Why we built
  Unikbiz"** section (written, then moved to where it was asked to go).
- **Structured data and metadata** telling Google what Unikbiz is.

### Changed
- **Marketing images**: the pipeline made reproducible and cache-safe
  (`scripts/publish-marketing-images.mjs`), which also stopped the page shipping
  ~8 MB of photographs.

### Fixed
- **The reveal animation was hiding the page from crawlers.** The 3D scroll is
  now CSS layered on top of content that is already in the HTML, never a
  condition of it appearing.
- The hero's dark band on wide displays; the mobile section heading breaking one
  word per line; colour stacking on the landing sections.

### Database
- `0126_retention.sql` · `0127_retention_schedule.sql` · `0128_retention_tiers.sql`
  — **one registry, one sweeper, one schedule.** Entity data grows with member
  count and is permanent; event and audit data grows with *time* and is
  disposable. Measured at ~143 rows/day against 29 members. 0126 installed
  machinery that deleted nothing, so it could be applied and inspected with no
  consequence; 0127 put it on a nightly timer and adopted the orphans; 0128 split
  the tiers — **15 days for noise** (view events, request logs, delivery logs),
  **90 days for evidence** (audit logs, subscription audit, payment records),
  because "no use" is not a property of the word *log*, it depends on what the row
  is evidence of.

### Key files
- `src/app/page.tsx`, `src/components/marketing/*` (cinematic-sections,
  landing-sections, product-frames, quote-desk, why-unikbiz, district-marquee,
  store-badges, reveal, home-gate, photo-manifest)
- `src/lib/seo.ts`, `scripts/publish-marketing-images.mjs`

---

## 2026-08-01 — Free access for everyone; feed ranking; workspace editing
### Release 1.1.83 (85) · 1.1.84 (86)

### Added
- **Platform-wide free access campaign** — "everyone gets Max until the 14th" as
  *one row*, not a complimentary membership per member. Migration 0124 folds
  `system_settings.free_access` into `effective_entitlement`,
  `resolve_user_access`, `my_plan` and `entitled_plan_key`, so limits, badges and
  quotas all move together. Nothing in the client grants anything — it only edits
  the row and explains what is running and until when.
- **Edit and delete your own requirements and quotations** from the workspace.
  A buyer could not correct a wrong quantity or withdraw a requirement already
  sourced elsewhere; a supplier could not fix a wrong price or pull a quotation
  back.

### Changed
- **Feed ranking now ranks the whole pool**, so the same posts stop coming back.
  Nothing is filtered — posts are tiered, with the last 7 days forming the
  primary pool and older ones appended behind, and seen-state decaying what has
  already been shown.
- **Profiles**: a section bar that pins as you scroll, with the identity
  shrinking into it.
- Community members and the people rail fitted to one line each, with names
  intact rather than truncated.

### Database
- `0123_rfq_manage.sql` — `rfqs.deleted_at` has existed since the original schema
  and nothing ever set it, so a requirement posted by mistake stayed on the
  marketplace permanently.
- `0124_platform_free_access.sql`
- `0125_quote_manage.sql` — the other half of 0123, for suppliers.

### Key files
- `src/lib/free-access.ts`, `mobile/lib/free-access.ts`,
  `src/components/admin/free-access-switch.tsx`,
  `src/components/billing/free-access-banner.tsx`
- `src/lib/feed-rank.ts`, `src/lib/feed-seen.ts`
- `src/components/profile/sticky-profile-nav.tsx`

---

## 2026-07-31 — Venu Kalyan: an agent you can actually talk to
### Release 1.1.82 (84)

### Added
- **Named AI personas.** The four "agents" on the Unik AI screen were prompt
  shortcuts — tapping one sent a sentence as the member's own message. That works
  for "plan my week"; it cannot produce a character. A persona has to own the
  **system** prompt — the voice, the language rule, the guardrails — for every
  turn of the conversation.
- The agent is remembered **per conversation**, so reopening a thread a day later
  still answers in the same voice.

### Fixed
- The agent introduced himself twice: the screen seeds the conversation from
  `ai_personas.greeting` the instant you tap the card, and the prompt's
  "first reply" rule was telling the model to open with the same greeting.

### Database
- `0117_ai_platform_search.sql` — what Unik AI can see *of the platform*, not just
  of you. Asked "who makes packaging in Hyderabad", it previously had no rows to
  answer from and could only speak in generalities, or invent.
- `0118_ai_search_synonyms.sql` — asked for "software / IT businesses", literal
  matching found nothing while the businesses sat there categorised
  "Technology / IT & SaaS". Nobody writes their category the way the platform
  stores it.
- `0119_post_requires_business_profile.sql` — a complete business profile is the
  price of posting. A post from an account with no category, city or description
  gives a reader nothing to act on.
- `0120_ai_personas.sql` · `0121_ai_thread_agent.sql` · `0122_venu_greeting_dedupe.sql`

### Key files
- `src/components/ai/ai-screen.tsx`, `src/lib/agent-chat.ts`, `src/lib/ai-history.ts`
- `mobile/app/ai/index.tsx`, `mobile/lib/agent-chat.ts`
- `supabase/functions/ai-gateway/index.ts`

---

## 2026-07-30 — Links that work; the journey rail drawn properly

### Added
- **Links in posts are clickable, and playable where we can play them** — YouTube,
  Instagram and Vimeo embeds render inline, with the CSP `frame-src` extended to
  match.
- **Link cards with real cover art**, replacing a card that printed the URL twice.
- **The Uniklife journey rail** drawn as nodes and connectors with Reicon icons,
  the palette ascending cool-to-warm (slate → blue → teal → amber → violet) so
  "further along" reads as "hotter" before anyone reads a label.

### Changed
- The link rule refined: **strip a link only when it stands alone**, and card the
  one worth carding. A link with a sentence around it is left in the text.
- **Marketplace: one call to action per tab**, instead of a button that changed
  shape depending on which tab you were on.

### Database
- `0112_auth_otp_account_guard.sql` — stops "Forgot password" being a back door
  into the product. The `auth-otp` function used to create an account for any
  address that could receive a code, so someone who had never registered could
  land inside the app on a freshly minted account, skipping signup, onboarding
  and terms.
- `0113_ai_member_context.sql` — the facts Unik AI is allowed to know about the
  member asking. Until now it was a bare LLM with no idea who was asking or what
  they sell, so every answer was plausible-sounding generic advice.
- `0113_business_quota_reads_real_entitlement.sql` — a Max member was being given
  the Free plan's business allowance, because `user_business_quota()` resolved the
  plan itself instead of asking the same source everything else asks.
- `0114_community_state.sql` — every district community gets its state as a
  column. Inference from the name is fine as a fallback and wrong as a
  foundation: Hanumakonda, Krishna and Jagitial all failed to match the old
  city-keyed list.
- `0115_community_peers.sql` — "you're both in 3 communities", computed from
  shared membership and ranked by overlap.
- `0116_ai_history_retention.sql` — Unik AI keeps 30 days of conversation, then
  forgets it. Chat history is where people paste their margins, their buyer names
  and their problems; keeping it forever because deleting is work is not a
  decision anyone made.

### Key files
- `src/lib/link-embed.ts`, `src/components/feed/link-embed.tsx`,
  `src/components/ui/linkified-text.tsx`, `next.config.ts` (frame-src)
- `mobile/components/link-embed.tsx`, `mobile/lib/link-embed.ts`
- `src/components/profile/journey-rail.tsx`, `mobile/components/journey-rail.tsx`,
  `src/lib/uniklife.ts`, `mobile/lib/uniklife.ts`

---

## 2026-07-29 — Plan limits that actually hold
### Release 1.1.77 (79)

### Added
- **The Uniklife journey on every profile** — BOSS → UBM → MSGB → SIP → VKM as a
  stage on `profiles`. Which programme a member has reached is part of who they
  are on this platform, and it is the first thing members look for on someone
  else's page.
- **A public API that answers real questions** — `/v1/users` gained filters
  (q, city, plan, status, verified, since), `/v1/plans`, `/v1/platform` and
  `/v1/stats`, with member email and mobile masked unless the key carries the
  `users:pii` scope.

### Changed
- **APK release no longer needs a Management API token** — `publish-apk.mjs`
  reads its credentials from the environment.

### Database
- `0108_entitlement_enforcement.sql` — **make the plan matrix actually bite.**
  0052 built the whole entitlement model and seeded it with a real policy, and
  none of it had ever been enforced: nothing wrote `subscription_usage`, so
  `used` and `remaining` came back null for every user. Triggers on every
  creatable row now call `consume_entitlement`, in `off` / `warn` / `hard` mode.
- `0109_entitlement_coverage.sql` — every creatable thing gets a flag. 0108 gated
  the six headline actions; this closes the gaps, splitting post types so
  "Free can post updates but not polls" is expressible.
- `0110_login_throttle.sql` — five wrong passwords locks sign-in, with escalating
  locks (5 → 10 → 20, capped at 30 minutes). The counter lives in Postgres, not
  in the browser: a lockout kept in `localStorage` is bypassed by clearing site
  data or opening a private window — it stops an honest user who mistyped and
  nobody else.
- `0111_uniklife_journey.sql` · `0104_peer_contact_phone.sql` — the chat panel's
  one-tap Call and WhatsApp, but only for numbers the other person publishes.
  `profiles` is `select using (true)`, so building the button straight off that
  column would quietly turn every member's number into a one-tap action for
  strangers.

### Key files
- `src/lib/entitlements.ts`, `src/lib/plan-features.ts`,
  `src/components/admin/plan-features-admin.tsx`, `src/components/ui/upgrade-gate.tsx`
- `supabase/functions/api-gateway/index.ts`, `scripts/publish-apk.mjs`

---

## 2026-07-28 — The largest day: design system, auth, billing, import, composer, region
### Releases 1.1.53 (55) → 1.1.76 (78)

### Added
- **Google sign-in on both clients**, with the real Google mark. The sign-in tab
  is kept in the same task, and the callback is caught if it escapes.
- **Bulk user import — 10,000 rows for real**, each with the business page and
  district that goes with them, driven from the browser in resumable chunks with
  a progress bar. It deliberately sends nothing: ten thousand unsolicited emails
  from a domain with no sending history is how a domain gets blocked.
- **Official communities** — real verification, districts, and a badge members can
  trust.
- **Prorated upgrades** — Pro → Max charges the price *difference* for the days
  that remain and keeps the renewal date; monthly → yearly credits the unused
  monthly value against a full new year. The pricing FAQ now says what upgrading
  actually costs.
- **Requirement, Product, Event and Community got real mobile screens**, matching
  the web.
- **A sitemap index that grows with the platform** and stops hiding member
  profiles, plus **IndexNow** — announcing new content to Bing, Yandex, Seznam and
  Naver the moment it publishes instead of waiting to be crawled.

### Changed
- **The mobile UI blueprint applied as a design system.**
- **The composer split up.** Requirement, Product and Community left the composer
  for their own screens; events are hosted from the events page and nowhere else;
  create-a-post creates posts; the marketplace offers both sides of a trade; the
  mobile create screen opens focused and business-only kinds require a business.
- **Yearly-only billing**, with one switch that brings monthly back. The shown
  cycle is now derived, so a stale persisted preference cannot break the page.
- **Both clients point at `api.unikbiz.com`** now that it routes to Nagpur — API
  calls stopped detouring through Amsterdam.
- Checkout gained brand marks for the payment methods and colour on the selector.
- The platform stopped showing customers the name of its database vendor.

### Fixed
- **Glass, four times.** Immersive system UI removed the white band above the
  feed; real native glass replaced the white bar; `glass-top-bar` was deleted for
  the same stacked-white defect; then the whole rework was **reverted** and
  replaced with glass on the safe area only, over the original chrome.
- **Deleted things stay deleted** — caches purged, reads filtered.
- The login page no longer strands on a config fetch that never comes back.
- Sign-in keyboard, status bar and code entry, with password leading; the grey
  band over the status bar traced to the app-wide glass overlay; keyboard resize
  set in `app.json` rather than only in the generated manifest.
- Messages keeps the conversation you were in.
- Headings got their weight back after the page had flattened to one layer.
- Google sign-up showed the name the Google account has rather than the one the
  person chose here.
- **Community chat and threads** made to work, then made worth using.
- **Efficiency**: 4 MB of chunks and two N+1 queries — then the bundle finding
  publicly corrected, because the two big chunks turned out to be lazy, not dead.
- Razorpay webhook moved onto unikbiz.com.

### Security / Database
- `0093_soft_deleted_rows_stay_hidden.sql` and `0094_revert_0093_restore_delete.sql`
  — an attempt to stop `FOR ALL` write policies granting `SELECT`, **reverted the
  same day** because the two halves together made soft delete impossible on every
  table they touched.
- `0095_billing_monthly_visibility.sql` — one switch that removes monthly billing
  from every front end.
- `0096_coupon_redeem_atomic.sql` — three code paths redeemed a coupon with the
  same read-modify-write, and could double-spend a last use.
- `0097_coupon_check_rpc.sql` — the coupon table's read policy was `true`, so
  anyone signed in or not could read **every** row: unreleased codes, their
  discounts, and the email addresses private coupons were issued to.
- `0098_district_and_verified_communities.sql` — districts as a real column,
  because `city` cannot stand in (Kochi is a city in Ernakulam district, and
  several districts contain a city of the same name).
- `0099_import_user_row.sql` — one imported member as **one transaction**: five
  writes, all of them or none. With 10,000 rows, "some are half-imported and I
  don't know which" is the worst outcome available.
- `0100_official_communities_guard.sql` — only staff can mark a community official
  or claim a district. The write policy authorised the **row** and said nothing
  about the **column**, so any signed-in owner could have set the flag.
- `0101_rewrite_legacy_media_host.sql` — legacy URLs still naming the storage
  vendor to every visitor who opened dev tools or copied an image address.
- `0102_community_chat_threads.sql` — three defects, two of which look correct on
  paper, found by running the app's own queries as a real signed-in member. There
  was no DELETE policy on `community_messages`, so RLS filtered the row out and
  PostgREST returned success for zero rows affected.
- `0103_post_audience_and_business_rfq.sql` — **"Who can see this?" made real.**
  Two of the four audiences were decoration: *Followers* resolved to
  `is_connected()`, so it never consulted the `follows` table and behaved
  identically to *Connections*. Requirements also gained a business owner.
- `0105`–`0107` — IndexNow submission, public read of the SEO settings row (it had
  always been blocked, so `fetchSeoSettings()` silently fell back to compiled-in
  defaults for every anonymous request), and watermarks that only advance once
  IndexNow has **accepted** the submission — pg_net is asynchronous, so the
  original code recorded "we tried" while claiming to record "they know".

### Key files
- `src/components/admin/user-import.tsx`, `supabase/functions/admin-import/index.ts`
- `src/components/billing/checkout-modal.tsx`, `src/lib/plans.ts`,
  `supabase/functions/checkout/index.ts`
- `src/components/feed/composer-modal.tsx`, `mobile/app/(tabs)/create.tsx`,
  `mobile/app/create/*`
- `src/app/sitemap/[file]/route.ts`, `src/app/sitemap.xml/route.ts`,
  `src/app/indexnow-key.txt/route.ts`, `src/lib/sitemap-sections.ts`
- `mobile/components/glass-*.tsx`, `mobile/lib/design.ts`

---

## 2026-07-27 — App-native rebuilds; notifications that fire
### Releases → 1.1.52 (54)

### Added
- **Leaderboard and Events rebuilt app-native** on mobile — the standings screen,
  then the events list and detail.
- **Global search overlay** on mobile, reachable from Home and Explore.
- **Referral screen redesigned** around what you actually land on.
- Working **chat attachment viewer**, plus live card and location messages.

### Changed
- One verified badge across the app; a search icon that means search; a hamburger
  on Profile; scrollable tab strips that show their edges; back navigation that
  steps through workspace sections.
- Event reservations can be undone, the schedule stays in step, and hosts can
  manage the room.
- `publish-apk` retries the upload instead of needing a manual re-run; R2 keeps
  one APK.

### Removed
- A drawn icon set was tried for the tab bar, feed filters and post actions, then
  **reverted** wholesale.

### Security / Database
- `0089_notification_triggers.sql` — **notifications for the things that actually
  happen.** Exactly one database function had ever inserted a notification
  (`on_connection_changed`), so a connection request was the only event on this
  platform that ever produced one. Nothing notified you about a message, a new
  follower, a quote on your RFQ, or an enquiry. Seven triggers added.
- `0090_advisor_security_fixes.sql` — five Supabase Advisor findings: partitions
  and views that bypassed RLS and let an **anonymous** caller read protected data.
  Verified against production before and after, inside a rolled-back transaction.
- `0091_notify_display_name_fallback.sql` — every one of 0089's triggers built its
  text by concatenating a display name, so any notification involving a deleted
  account silently sent nothing at all.
- `0092_event_host_can_remove_attendees.sql` — a host could see who registered but
  could not remove anyone.

### Key files
- `mobile/app/leaderboard/index.tsx`, `mobile/app/events/index.tsx`,
  `mobile/app/event/[slug].tsx`, `mobile/app/refer/index.tsx`,
  `mobile/app/(tabs)/messages.tsx`, `mobile/app/search.tsx`
- `mobile/components/chat-media-viewer.tsx`, `mobile/components/ui/verified-badge.tsx`
- `public/.well-known/assetlinks.json`, `docs/FRONTEND_APPS.md`

---

## 2026-07-26 — Reactions with weight; admin dashboards that tell the truth
### Release 1.1.34 (36)

### Added
- **Reactions got fill, a spring pop and a randomised particle burst** on web and
  mobile.
- **Chat**: delete a whole thread, real photo and file attachments, attachments
  that open in-app; Saved posts and theme moved into the home menu.
- The **PRO / MAX tier badge** beside the wordmark, with real plan controls.

### Changed
- **Feed media standardised to a 4:5 frame**, opening to full aspect in the
  viewer. Tapping the letterbox black now closes the viewer.

### Fixed
- The 4:5 frame was being clamped back to ~1.17:1.
- Mobile back navigation; chat flicker; the empty Learning page; the dead Saved
  posts link.
- An RLS leak closed in the monetization path.

### Database
- `0083_admin_overview.sql` — the Platform overview was a **mock**: every KPI was
  the literal string "0", the growth chart a hardcoded array of zeroes, and
  "System health" claimed a flat 100% for four services without measuring
  anything. Four staff-gated aggregate RPCs replace it — necessary because the
  console holds only the browser publishable key, so a platform-wide
  `count(*)` from the client is narrowed by RLS to the staff member's own rows
  and returns a *plausible wrong number* rather than an error.
- `0084_admin_analytics.sql` — the Analytics page was entirely fabricated: a
  hardcoded activation funnel reading 100k / 46k / 34k / 21k / 9.1k on a platform
  with 14 users, and KPIs whose value was an em-dash decorated with invented
  deltas. Five RPCs replace it with real growth, retention, reach and content.
- `0085_chat_delete_and_media.sql` — there was no way to delete a conversation at
  all, so a chat stayed in the list forever and its media stayed on R2 with it.
- `0086_plan_controls_and_tier_tag.sql` — per-cycle billing switches,
  admin-editable plan fields, and `my_plan()` behind the badge.
- `0087_my_plan_comps.sql` — `my_plan()` read `user_subscriptions` only, but paid
  access has a second source: comps keyed by user id *or* email.
- `0088_rls_close_any_signed_in_user.sql` — the sidebar said MAX while Billing
  said "Pro · ₹499/mo" for the same account. The badge was right; the billing page
  was reading **somebody else's** subscription row, because the policy was
  `(user_id = auth.uid()) OR (auth.uid() IS NOT NULL)`.

### Key files
- `src/components/feed/reaction-picker.tsx`, `reaction-summary.tsx`,
  `src/lib/reaction-burst.ts`, `mobile/components/reaction-*.tsx`
- `src/lib/admin-overview.ts`, `src/lib/admin-analytics.ts`,
  `src/components/admin/analytics-admin.tsx`, `widgets.tsx`
- `src/lib/tier-tag.ts`, `mobile/lib/tier-tag.ts`

---

## 2026-07-25 — The mobile app stops feeling like a port
### Releases 1.1.16 (18) → 1.1.33 (35) — 18 releases in one day

### Added
- **Canonical press primitives**, then migrated across the whole app in six
  passes — home feed and settings, shared chrome, profile and directory (55
  sites), chat thread (21 of 24), lesson player (18 of 23), composer, community
  and business detail (62) — finishing at **429 of 460 call sites**.
- **Instant navigation** — an SWR cache, a cached session and parallel fetches;
  then extended to every remaining screen.
- **Reel swipe paging** — the reel pages through the feed's videos, opens on tap,
  and opens unmuted.
- **Share links** producing real URLs from the app, with rich preview cards on
  every shared route; **deep links** with real `/post` and `/i` screens and an
  honest catch-all fallback.
- **Notifications** — realtime delivery, an unread badge, OS notifications and
  real push send.
- **Businesses as social actors** — real follow, business posts, business inboxes.
- **Full business-profile editing with a map pin** in the mobile workspace, and
  the workspace RFQ & quotes screen with a stage roadmap on tap.
- **Quoting insights** in RFQ Studio and on mobile; **real business insights**.
- A home top bar with a hamburger account menu and notifications on the right.

### Changed
- **All remaining mock and local data removed** from web and mobile — the platform
  became live-data only.
- The composer's attachment rail moved from the bottom dock to a pinned top rail.
- Business page cut from **8 tabs to 4**, with real reviews instead of invented
  ones; Events cut from four shape-shifting tabs to two fixed ones; Marketplace
  given a real 2-up product grid with a grid/list switch.

### Fixed
- **Memory leaks, cross-user data leaks and unbounded caches** in the mobile app.
- **Logged-out visitors were being shown the owner's profile-editing UI.**
- Dark-mode colour bugs and stale-theme palette reads; the reel comment and share
  sheets themed; the last hardcoded accents removed.
- The reaction summary count, which drew emoji on same-hue discs.
- The menu-sheet flicker; the bottom bar's profile tab now shows the user's photo.
- A fabricated date on the roadmap's "quotations received" stage.

### Database
- `0079_referral_attribution.sql` — attribution had **always** been rejected. Web
  had called `attachReferralOnSignup()` since the programme shipped, but 0040's
  insert policy is `with check (referrer_id = auth.uid())` and at signup
  `auth.uid()` is the *invitee*. Two payout holes closed with it.
- `0080_business_social.sql` — `posts` had only `author_id → profiles`, so "show
  business posts in the Following feed" had nothing to select, and
  `conversations` had no business concept at all. `business_followers` had existed
  since 0032 and nothing read or wrote it — the Follow button was
  `useState(false)`.
- `0081_rfq_transparency.sql` — decline reasons, and quotes that cannot be
  rewritten: the `quotes` UPDATE policy had `USING` and **no** `WITH CHECK`, so
  Postgres applied `USING` as the check and either party could rewrite a quote
  after the fact.
- `0082_rfq_stage_timestamps.sql` — a timestamp for `in_progress`, so the deal
  roadmap has a date for every stage it draws rather than an empty one that looks
  like a bug.

### Key files
- `mobile/components/ui/press.tsx`, `mobile/lib/query-cache.ts`,
  `mobile/lib/use-cached.ts`, `mobile/components/video-reel-feed.tsx`
- `mobile/lib/share-links.ts`, `mobile/lib/push.ts`, `mobile/lib/notifications.ts`
- `src/lib/business-social.ts`, `mobile/lib/business-social.ts`,
  `src/components/market/rfq-studio.tsx`, `src/lib/rfq-insights.ts`

---

## 2026-07-23 — API & Integrations platform; mobile remote config

### Added
- **The API & Integrations platform** — hashed API keys (live/test, scoped),
  signed webhooks with delivery logs and backoff retry, third-party connectors
  (n8n / email marketing / generic), and a public REST gateway, all riding the
  `domain_events` outbox.
- **Admin user profile view** — a member's real posts, products, RFQs, payments,
  devices, security and activity, with a direct plan grant.
- **Mobile remote config** — admin Mobile-app settings drive the Expo app live:
  branding, per-tab visibility, feature flags, maintenance mode, force update.
- **Mobile edit-post** with a polished confirm sheet, **directory GPS**, and the
  **app-update channel**; **web** feed video, link embeds and search.

### Database
- `0076_app_update.sql` · `0077_api_integrations.sql` · `0078_integrations_cron.sql`
  — all integration tables are service-role only (RLS on, no client policies, no
  grants); every read and write goes through an edge function that gates on staff
  permissions. The dispatcher runs every minute via pg_cron + pg_net with a
  shared secret held in Vault.

### Key files
- `supabase/functions/integrations/`, `integrations-dispatch/`, `api-gateway/`,
  `_shared/integrations.ts`
- `src/lib/integrations.ts`, `src/components/admin/integrations-admin.tsx`,
  `src/components/admin/user-detail.tsx`, `src/components/admin/mobile-config.tsx`
- `mobile/lib/mobile-config.ts`, `mobile/providers/mobile-config-provider.tsx`,
  `mobile/lib/app-update.ts`

---

## 2026-07-22 — LMS restructure; the image pipeline; store compliance

### Added
- **LMS restructure Phase 1** — a Tutor-style course page with what-you'll-learn,
  requirements, audience and instructor bio, plus wishlist, certificates and
  reviews; then the admin side to manage students, reviews, certificates and
  wishlist.
- **Legal & session compliance** — Terms, Privacy, Cancellation & Refund (14-day
  window) and FAQ from one canonical source mirrored into the mobile app;
  self-service device/session management; in-app account deletion.
- **Feed showcase** and **mobile video + Learning parity**.

### Changed
- **Images compressed to downscaled WebP on upload** (video stays MP4), and
  iPhone **HEIC/HEIF decoded to WebP** in the browser.

### Fixed
- Broken R2 media URLs — a bare host had been saved as the public base URL, so the
  browser resolved `<img src="storage.unikbiz.com/…">` **relative to the page**.

### Database
- `0069_lms_p1.sql` · `0070_storage_base_url_fix.sql` ·
  `0071_feed_promo_seed_surfaces.sql` (per-surface visibility, plus starter cards
  seeded because 0009 had seeded `"cards": []` and the rail rendered nothing) ·
  `0072_legal_pages_cms.sql` · `0073_account_deletion.sql` (Apple 5.1.1(v) and
  Google Play Data Safety) · `0074_user_sessions.sql` · `0075_user_device_names.sql`
  (`auth.sessions.user_agent` is useless for native apps — it arrives as
  "okhttp"/"CFNetwork" — so real device metadata is captured at sign-in).

### Key files
- `src/lib/lms.ts`, `src/components/learning/course-detail.tsx`,
  `src/components/admin/lms-admin.tsx`
- `src/lib/image-compress.ts`, `src/lib/media-upload.ts`,
  `mobile/lib/image-compress.ts`, `mobile/lib/storage-upload.ts`
- `src/lib/legal-content.ts`, `mobile/lib/legal-content.ts`,
  `src/app/(public)/*`, `src/components/security/security-screen.tsx`

---

## 2026-07-21 — Next 16; glass chrome; storage moves to R2

### Changed
- **Next.js 15.5 → 16.2** upgraded.
- **Mobile expo-native-ui migration** — app-wide glass chrome and a chat overhaul.
- **Platform storage routed through the R2-capable gateway**, with category and
  per-user folders; a private-R2 presigned path added for the Locker; the private
  bucket exposed in admin Storage Settings.

### Fixed
- Real **WCAG AA violations on `/events`**, found with axe-core.
- The clipped, washed-out date badge on the event hero; the hidden badge on the
  listing; the year removed from the date badge.
- Business card name overlapping the cover photo; duplicated sidebar identity;
  the cramped Learning subnav on mobile web.
- A Cloudflare Turbopack outage worked around.

### Added
- A **directions picker** for shared locations; **message soft-delete**.

### Database
- `0066_message_soft_delete.sql` — keep the row, set `deleted_at` and
  `body.deleted`, so clients show "This message was deleted" instead of removing
  the bubble.
- `0068_storage_private_bucket.sql` — a second, **private** R2 bucket with no
  public access, read only through short-lived presigned GETs minted by the
  `storage` edge function.

### Key files
- `supabase/functions/storage/index.ts`, `src/components/admin/storage-settings.tsx`
- `src/components/maps/open-in-maps-menu.tsx`, `src/components/events/*`
- `mobile/components/glass-*.tsx`, `mobile/app/chat/[id].tsx`

---

## 2026-07-20 — The Locker; messaging; maps; server-derived learning

### Added
- **The Locker** — a PIN-locked business file manager in the workspace, with a
  themed prompt dialog. The PIN is a real access boundary, not a UI curtain: it is
  bcrypt-hashed, `locker_pins` has RLS on with **no** policies, and both file RLS
  and the storage-object policies require an active unlock session.
- **Preview every file type in-app**, in the feed and the Locker.
- **Community events** — post an event into a community.
- **Delete for everyone** on chat messages.
- **Business logos as map pins**, in the nearby list and the detail card.

### Changed
- **Learning points and streak derived in the database.** `learning_scores` was
  client-writable with no server derivation, so the browser was the source of
  truth — every row in production read `points=0, streak=0, lessons_completed=0`
  even for users with 1,500+ seconds of real watch history, because a client with
  empty local state simply wrote zeroes. TagMango orange-red theme applied.
- **Notifications expire after 15 days** — a purge function plus a nightly cron,
  and a user-scoped purge on load.

### Fixed
- "New message" made to work; the emoji picker dismisses on outside click; the
  attachment double-send.
- Notifications no longer offer "Accept" for a connection that already exists.
- Saved posts persist across reloads, and old posts stop crashing the feed.
- The compare sheet's run-together price, blank cells and false "AI pick".
- Feed carousel affordance, tap targets and FAB clearance.
- A failed token refresh no longer aborts the whole content refetch.
- The invisible tab-count badge and the `@`-prefix overlap.
- The right rail: Unik AI shown from ~1120px rather than only xl, and no longer
  squished by flex. `SiteBanner` dismissal made permanent via `localStorage`.

### Database
- `0060_message_delete.sql` · `0061_conversation_preview_trigger.sql` (deleting the
  newest message left its text sitting in the inbox preview — deleted content must
  not linger anywhere, and doing it in the DB makes it authoritative for every
  client) · `0062_community_events.sql` · `0063_notifications_ttl.sql` ·
  `0064_learning_scores_server_derived.sql` · `0065_locker.sql`

### Key files
- `src/lib/locker.ts`, `src/components/business-profiles/locker-panel.tsx`,
  `src/components/media/file-preview.tsx`
- `src/lib/chat.ts`, `src/components/messages/*`
- `src/components/maps/map-canvas.tsx`, `src/lib/lms-watch-progress.ts`

---

## 2026-07-19 — Proactive moderation; database performance; the icon system

### Added
- **Proactive content moderation** — a live queue streaming **every** post,
  requirement and product, not only reported ones, with media thumbnails, a
  fast review modal, and enterprise moderation analytics aggregated in the
  database (content mix, media coverage, top authors, action totals, a 14-day
  timeline from the audit log).
- The **reicon icon system** (2,700+ icons) for web and Expo, plus its MCP server.
- **Product media across the marketplace**, and auth polish.

### Fixed
- **Silent enquiry loss.** The card carried the wrong id for the RPC write, so
  enquiries went nowhere. `product.dbId` now flows through live hydration, the
  compare-bar quote modal was wired up, and the dead entity tree removed.
- Marketplace cards carry `dbId` through live hydration so enquiries persist.
- The desktop login panel and form dissolved into one canvas.

### Database
- `0056_lms_analytics.sql` · `0057_db_performance.sql` (indexes derived from a live
  audit of every FK without a covering index, cross-referenced against every
  `.from()`/`.eq()`/`.order()` in `src/`; `is_platform_staff()` split into two
  indexed `EXISTS` probes after 355k+ sequential scans were observed) ·
  `0058_content_moderation.sql` · `0059_moderation_analytics.sql`

### Key files
- `src/lib/moderation-queue.ts`, `src/components/admin/moderation-admin.tsx`,
  `moderation-review.tsx`
- `src/components/market/market-cards.tsx`, `src/components/market/compare-bar.tsx`

---

## 2026-07-18 — Subscriptions and the RFQ lifecycle

### Added
- **Subscription V2** — Free / Pro / Max with a dynamic entitlement engine: the
  feature registry, plan entitlements, usage tracking and `resolve_user_access`.
  Built **on** the existing monetization schema, not beside it.
- **Razorpay Standard Checkout** — real server-side order creation, the client
  modal and signature verification; then branded, opening on the method chosen in
  our own UI.
- **The RFQ lifecycle**, across five commits: the database model (quotation →
  messages → award → work → complete → rate), the client layer, the seller
  Enquiries page and the buyer award/track/rate command centre, every enquiry and
  quote entry point wired to the real backend, and the two-sided **RFQ Studio**
  with analytics and corrected stage ownership.
- **Services separated from products** in the business workspace — a product is
  priced per unit with an MOQ and ships; a service is an engagement with a pricing
  model, turnaround, delivery mode and deliverables. One table, a `kind`
  discriminator, so media, specs, enquiries, marketplace and search keep working
  for both.

### Changed
- Onboarding personalization moved **in-app over Home**, fixing a redirect loop to
  login; the same sheet added to mobile for parity.
- Post-card header decluttered to two clean lines on both clients, with the type
  shown once.
- **Edge-caching for prerendered pages** via the OpenNext incremental cache.

### Fixed
- Dev-server 500s, by isolating the Turbopack dev cache from the production build.
- Explore category counts not summing to the business total.

### Database
- `0052_subscription_v2.sql` · `0053_rfq_lifecycle.sql` (quotations are `quotes`
  rows that **also** post a `kind='quote'` chat message, so the negotiation happens
  where every other conversation happens) · `0054_business_enquiry.sql` ·
  `0055_products_services.sql`

### Key files
- `src/lib/entitlements.ts`, `src/lib/monetization.ts`, `src/lib/plans.ts`
- `supabase/functions/checkout/`, `verify-payment/`, `payments-webhook/`
- `src/lib/rfq.ts`, `src/components/market/rfq-studio.tsx`,
  `src/components/business-profiles/enquiries-panel.tsx`, `src/lib/catalogue.ts`

---

## 2026-07-17 — Repository initialised; security hardening

### Added
- **Initial commit** — the Next.js web platform, the Expo mobile app and the
  Supabase backend committed as one tree, with migrations `0001`–`0049` already in
  place (core schema, RLS, architecture upgrades, LMS, CMS, AI services,
  communications, monetization, analytics, RBAC v1–v3, business profiles,
  usernames, events, referrals, user settings, auth config, onboarding,
  connections and messaging RPCs).

### Security
- `0050_security_hardening.sql` — RLS lockdown on secret-bearing and sensitive
  admin tables. Several had been created with the **"any authenticated user =
  admin"** antipattern (`for all to authenticated using (auth.uid() is not null)`,
  or `for select using (true)`). Because the public anon key lets anyone sign up
  and obtain an authenticated JWT, this exposed provider API keys.
- `0051_lock_client_billing_writes.sql` — **the free-upgrade hole.** 0050 had
  tightened `payments` and `user_subscriptions` to
  `user_id = auth.uid() OR is_platform_staff()`, which still let a regular user
  write **their own** rows — so the browser could insert
  `payments{status:success}` and upsert `user_subscriptions{status:active}` for
  itself and grant any paid plan. Both tables are now writable only by staff or
  the service role, and every grant flows through the server-authoritative
  `checkout` function.
- Edge-function authorization, an XSS sanitizer, security headers and leak fixes
  applied across the app.

### Fixed
- The business switcher, by portalling the dropdown out of the sidebar's stacking
  context.

### Key files
- `next.config.ts` (security headers + report-only CSP), `src/lib/sanitize-html.ts`
- `supabase/functions/_shared/staff.ts`, `supabase/functions/checkout/index.ts`
- `src/components/business-profiles/business-switcher.tsx`

---

## 2026-07-16 (late+) — Signup UX re-review (type + fields first)

Hard reset after noisy motion made type/placeholders feel broken.

### Fixes
- **Unified auth field system** (`.ub-auth-input` / textarea / select / username) — same font, size, weight, placeholder treatment.
- Placeholders: weight 400, inherit font, real copy (not “Comma-separated”).
- Labels: sentence-case product type (not tiny uppercase).
- Removed blur/stagger/letter-spacing animations that made fonts look wrong.
- Phase rail simplified to 4 clear bars + readable labels.
- Username field `variant="auth"` matches account form geometry.
- Welcome/trust/card chrome calmed for business readability.

### Key files
- `src/app/globals.css` — `.ub-auth-*`, cleaner `.ub-ob-*`
- `src/components/auth/onboarding-ui.tsx`, `auth-card.tsx`, `signup-card.tsx`
- `src/components/ui/username-field.tsx`

---

## 2026-07-16 (evening) — Signup & personalization flow

### Sign-up: account first
- Account step requires **username**, **email**, and **password** (full name + country; phone optional).
- Username uses live availability (`UsernameField`) and is stored on `profiles.handle` at signup.
- Personalization steps run only **after** the account exists (post-verify / Google resume).

### Skip all personalization
- **Skip all steps** on every personalization step (and header control).
- Skip marks local + cloud onboarding as incomplete (`user_onboarding.onboarding_completed = false`, clears `profiles.onboarding_completed_at`).
- User lands on Home and can resume anytime.

### After subscription payment
- Successful checkout checks `needsPersonalization()` and routes to `/onboarding?after_payment=1`.
- In-app Home banner: “Personalize your business experience” with Continue → `/onboarding?force=1`.

### Key files
- `src/components/auth/signup-card.tsx`, `onboarding-resume.tsx`, `onboarding-ui.tsx`
- `src/lib/onboarding.ts`, `src/lib/supabase/auth.ts`
- `src/components/billing/checkout-modal.tsx`
- `src/components/feed/home-screen.tsx`

---

## 2026-07-16

Production-quality fixes for **connections**, **messages (realtime + persistence)**, **profile Message CTA**, and **profile photos (DPs)** across feed, messages, communities, and explore.

### Connections (requests, notify, revoke)

**Problem:** Sending a connection request showed “Requested” locally, but the other person never received it. No clear revoke control or status bars.

**Fixes:**
- Resolve targets by **profile id → name → handle → loose name** (not exact name only).
- Prefer `profileId` on profile pages so remote upserts don’t silently fail.
- Connection states from the signed-in user’s perspective: `none` | `requested` | `incoming` | `connected`.
- **Revoke request**, **Accept / Decline**, and disconnect from Connected.
- Accept/decline from the **Notifications** inbox persists to Supabase.
- **Connection status bar** on public profiles (connected / pending + Revoke / incoming / not connected).
- Toasts on send, revoke, accept, decline; errors roll back optimistic UI.

**Database:** `supabase/migrations/0047_connection_notifications.sql` (pushed)
- Trigger `on_connection_changed` creates in-app notifications for request, accept, withdraw, decline, and disconnect.
- `connections` added to Realtime publication.

**Key files:** `src/lib/store.ts`, `src/lib/supabase/live.ts`, `src/components/actions/buttons.tsx`, `src/components/notifications/notifications-screen.tsx`, `src/components/profile/profile-page-client.tsx`, `src/components/crm/sections.tsx`

---

### Messages (persist + realtime)

**Problem:** Messages only appeared for the sender; after refresh they disappeared. Other party never saw them.

**Root cause:** Creating a DM used `insert().select("id")`. RLS only allows **reading** conversations once you are a participant, so INSERT…RETURNING failed, no real conversation UUID was stored, and sends stayed local-only.

**Fixes:**
- Security-definer RPCs (preferred path) + client UUID fallback.
- Never mark a message “sent” until Supabase confirms; failed bubbles support **retry**.
- Flush messages typed while the chat shell was still opening (local → real id).
- Hydrate history on open; conversation list + realtime bus kept intact.
- Supabase client: stable session + realtime params for DMs.

**Database:** `supabase/migrations/0048_messaging_rpcs.sql` (pushed)
- `create_or_get_dm(peer_id uuid)` — create or reuse 1:1 DM.
- `send_chat_message(conversation_id, kind, body)` — insert as auth user when participant.
- Replica identity full + realtime publication for messages / conversations / participants.

**Verified on remote:** A→B send, B reads + unread, B replies, A sees both; second `create_or_get_dm` returns same id.

**Key files:** `src/lib/chat.ts`, `src/lib/store.ts`, `src/lib/supabase/client.ts`, `src/components/messages/*`

---

### Profile “Message” button → Messages screen

**Problem:** Message on another profile only updated store state; did not open Messages.

**Fixes:**
- Profile Message → `startChatWith` **and** `router.push("/messages")`.
- Messages screen opens the **thread** (including mobile) when `activeConvId` is set.
- Stronger `startChatWith`: focus new chat, resolve by profile id, migrate temp shell → real conversation id.

**Key files:** `src/components/profile/profile-page-client.tsx`, `src/components/messages/messages-screen.tsx`, `src/lib/store.ts`

---

### Profile photos (DPs) everywhere

**Problem:** Own DP showed (from `userProfile.avatarUrl`); other people’s photos did not, because `avatar_url` was not loaded or not passed to `<Avatar src={…} />`.

**Fixes:**
- `Person.avatarUrl` on the shared type.
- Load `avatar_url` for posts, comments, suggestions, chat peers, profile lookups.
- **Feed:** post author + comment avatars; own posts use profile DP when author is you.
- **Messages:** list, header, popout, profile rail.
- **Communities:** members, group chat (all sides), discussions list/detail/replies.
- **Explore:** people cards use avatars; live people search includes `avatar_url`.
- Uploading/updating your DP immediately patches your posts/comments in the client store.
- Avatar component: client-side, falls back to initials if image fails to load.

**Key files:** `src/lib/mock.ts`, `src/lib/supabase/live.ts`, `src/lib/posts.ts`, `src/lib/chat.ts`, `src/lib/community-ops.ts`, `src/lib/store.ts`, `src/components/ui/avatar.tsx`, `src/components/feed/post-card.tsx`, `src/components/people/person-card.tsx`, `src/components/messages/*`, `src/components/communities/community-profile.tsx`, `src/components/explore/explore-screen.tsx`, `src/components/media/media-viewer.tsx`

---

### Migrations applied today (remote)

| Migration | Purpose |
|-----------|---------|
| `0047_connection_notifications.sql` | Connection notify trigger + connections realtime |
| `0048_messaging_rpcs.sql` | DM RPCs + message realtime hardening |

Push was done via `supabase db push` (Docker cache warning on Windows is harmless for remote apply).

---

### How to verify tomorrow

1. **Connections:** User A connects to B → B gets notification → Accept/Decline; A can Revoke while pending; both see status bars.
2. **Messages:** Message from B’s profile → land on `/messages` with thread open → send → hard refresh → history still there → B sees live/reply.
3. **DPs:** Account with `profiles.avatar_url` set appears with photo in feed, messages list/header, community chat/discussions/members, and Explore people.

---

### Notes / follow-ups (optional)

- Profiles without `avatar_url` still show initials until they upload a photo.
- Community/business host avatars on some event/product surfaces may still use name-only initials (out of today’s primary scope).
- No separate Next.js production deploy was required for local `npm run dev`; hosted environments need a normal app redeploy to ship client changes.
