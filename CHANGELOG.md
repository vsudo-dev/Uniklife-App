# Changelog

All notable product and engineering changes for Uniklife.

Format: **newest first**. Dates use the project session day. Every session adds
its entry at the top — see [`CLAUDE.md`](CLAUDE.md) for the rule.

---

## 2026-09-26 — Review batch 2: database hardened for ~1,000 users, mobile leftovers removed

### Database

- **Applied to the live database: `0252_drip_schedule.sql`,
  `0253_directory_district_icons.sql` and the new
  `0254_load_and_security_hardening.sql`.** They were dry-run first, all three
  in one transaction that was rolled back, and the live database was confirmed
  unchanged before the real apply. The migration **ledger was not updated**:
  `supabase migration repair --linked --status applied 0252 0253 0254` still
  needs running from `backend/`, or a future `db push` will try to replay them.
- 0254, checked against the live schema rather than only the files. Several
  indexes the files suggested were missing already exist live, so they are not
  repeated here.
  - **Notifications index.** The inbox query is "mine, newest first", but both
    existing indexes led with `read`, and the two were identical, which doubled
    the write cost of every notification. One `(user_id, created_at desc)`
    index replaces the duplicate.
  - **`profiles(trust_score desc)`** index for the top-members rail.
  - **Posts and events read policies** looked up the viewer's member level once
    per row, through a SECURITY DEFINER function that can't be inlined. They
    now look it up once per query, with the same rules. The events policy also
    had unwrapped `auth.uid()` / staff calls, missed by 0057 because it was
    created later.
  - **`course_curriculum` rewritten as one set-based query.** Before, every
    lesson re-read the course, the enrolment and the previous lesson, about 600
    statements for an 80-lesson course, which hurts when a cohort opens a class
    together. The dry run compared old and new output for every real enrolment
    plus a signed-out visitor: **0 differing rows**.
  - **Old notifications are purged by a nightly job at 15 days** (the app's own
    limit). Every browser used to run that DELETE on each refresh.
  - **`domain_events` left the realtime publication.** No client listens to
    it, and every write was being fanned out anyway.

### Security

- **The course outline and lesson locks were readable about anyone.** Anyone
  with a member's profile id could ask whether that member was enrolled and
  how far they had got, and anyone with a course id could read a draft
  course's outline. Now:
  - `lesson_unlocked` answers only about the caller (or learning staff).
  - `course_curriculum` answers only for published courses, your own, or
    staff.
  - The two internal helpers are no longer callable from the apps.
- **Member and referral codes.** `ensure_member_code` / `ensure_referral_code`
  let any member read or mint another member's codes. They are now caller-only;
  internal callers such as triggers and imports still work. A 2024 grant that
  let signed-out visitors call `ensure_referral_code` is revoked, and
  `unik_alloc` (dynamic SQL) is internal-only.
- **Reserved handles are enforced in the database** for profiles and business
  slugs, using the same 61 names as both apps. They are checked only when a
  handle is set or changed: the one existing account that already holds a
  reserved handle can still edit its profile. Staff can still assign one.
- **Checked after applying:** a signed-out visitor still gets the course
  outline, posts and events.

### Removed — mobile

- **Plan-tier AI budget.** The app sized AI use by free/pro/max read from the
  removed subscriptions table. It now follows the web: the AI gateway decides,
  and a limit shows "Please try again later" instead of "Upgrade your plan".
  `lib/plans.ts` and the payment/subscription readers in `lib/user-settings.ts`
  are gone.
- **Made-up learning points.** The app kept its own points (4 per lesson, 30
  per course) and tried to write them to a leaderboard table the database
  stopped accepting client writes to long ago. Every attempt failed silently,
  and learners saw numbers that disagreed with the leaderboard. Points, streak
  and counts now come from the server row. XP bursts are unchanged.
  `lib/lms-gamify.ts` is deleted.
- **The business "Team" card**, which read a table nothing writes. The web has
  no public team section, and the real membership table is private to each
  business.
- 47 mobile comments now point at `frontend/src/...` after the repository
  split.
- Left in place on purpose: the suppliers rail switch (still a live admin
  toggle), marketplace redirects for old links, and a few inert `plan_key`
  reads.

### Key files

- `backend/supabase/migrations/0254_load_and_security_hardening.sql`
- `mobile/lib/ai-recompose.ts`, `mobile/lib/user-settings.ts`,
  `mobile/lib/lms.ts`, `mobile/components/learning-hub.tsx`,
  `mobile/app/course/[slug].tsx`, `mobile/app/business/[slug].tsx`,
  `mobile/lib/businesses.ts`, `mobile/lib/business-insights.ts`,
  `mobile/app/create/post.tsx`; deleted `mobile/lib/plans.ts`,
  `mobile/lib/lms-gamify.ts`

---

## 2026-09-26 — Web ↔ mobile review, batch 1: mobile bugs and parity fixes

A four-way review ran over web vs mobile screens and icons, mirrored data
libraries, the admin area, and Supabase load at ~1,000 concurrent users. The
findings were checked against the code before anything was changed. This
batch is the low-risk, confirmed part. The admin restructure and the database
work are larger and are proposed separately.

### Fixed — mobile

- **The LMS mini player covered the last rows of lists.** Screens reserved room
  for the tab bar but not for the 62px card docked above it, so the end of the
  feed, profile, learning, directory, notifications, events and communities
  lists sat unreachable behind it. New `useMiniPlayerInset()` (exported from
  `lms-mini-player.tsx`) adds the card's height only while a lesson is
  minimised, applied on all seven screens.
- **The Communities hub hard-coded 96px of bottom padding** and added the safe
  area twice. It now uses the same tab-bar helper as every other tab.
- **12 buttons and chips vibrated twice per tap.** `Touchable` already fires a
  haptic, and these handlers fired a second one. Affected: channel scope chips,
  directory map modes, district/category tiles and filters, the learning tabs,
  the theme toggle, the community chips and a player control. The kind moved
  onto the `Touchable` (`haptics="selection"`), so there is one buzz with the
  same feel. The reaction tray was left alone: it deliberately turns off the
  default buzz and plays a "success" one.
- **Deep links:**
  - `/products/<id>` redirected to a `/product` screen that doesn't exist, and
    then showed "Couldn't open this link". The alias is removed.
  - Three-segment links dropped their last part, so a help article
    (`/content/help/getting-started`) opened a non-page. Those now say "Not in
    the app yet" with the full path, so "open on web" works.
  - `/habits` now opens the Tracker, and `/settings/language` and
    `/settings/sync` open Settings.
  - The route manifest no longer claims `/content/:kind/:slug` is supported.
- **Learning tab icon** now matches the web's graduation cap (it was a
  "teacher" glyph). Directory already matched: its icon is a storefront on
  both.
- **Removed a dead player table** (`FIT_MODES` in `lesson-player.tsx`) whose
  glyph names didn't exist.
- **A completed lesson could be marked "not completed" again from the app.** A
  later partial-progress save wrote `completed: false` over an earlier `true`.
  The web fixed this long ago; mobile now keeps a completion once it is set.
- **Removed the free-access banner** from the mobile home feed
  (`free-access-banner.tsx`, `lib/free-access.ts`). It advertised Pro/Max plans
  that no longer exist, and the web had already dropped both it and its admin
  editor.

### Security

- **Reserved usernames are now one list on both platforms.** Mobile reserved
  22 handles and lacked `staff`, `official`, `moderator`, `root`, `system` and
  others, so an app signup could claim a handle that impersonates staff. The
  web lacked the app's own route names (`clubs`, `about`, `you`…). Both now
  carry the same 61 names. The database still doesn't enforce the list; that
  is part of the proposed database migration.

### Key files

- `mobile/components/lms-mini-player.tsx` and the seven screens listed above
- `mobile/app/[feature]/[id].tsx`, `mobile/app/[feature]/[id]/[subroute].tsx`,
  `mobile/app/+native-intent.ts`, `mobile/lib/route-manifest.ts`
- `mobile/components/glass-tab-bar.tsx`, `mobile/components/lesson-player.tsx`,
  `mobile/lib/lms.ts`, `mobile/app/(tabs)/home.tsx`
- `frontend/src/lib/usernames.ts`, `mobile/lib/onboarding.ts`

---

## 2026-09-26 — Repository split into frontend/, backend/ and mobile/

### Changed — repository layout

The code used to be mixed at the repo root: the website's `src/`, `public/`
and `package.json` sat beside `supabase/`, the Cloudflare side-workers and one
flat `scripts/` folder serving all three apps. Each app now has its own folder
and its own npm project; run commands from inside it (see `README.md`).

- **`frontend/`** — the website: `src/`, `public/`, `next.config.ts`,
  `wrangler.jsonc`, `open-next.config.ts`, `package.json`, `.env.local`, plus
  **`packages/`**, the shared `@uniklife/tracker-*` libraries. The packages
  stay beside the web app's `node_modules` because their `react`,
  `lucide-react` and `supabase-js` imports resolve by walking up from where the
  files sit. Mobile already resolves them through its own Metro resolver.
- **`backend/`** — `supabase/` (migrations, edge functions, and the CLI link,
  kept), `mcp-admin/`, `lms-proxy/`, `deno.lock`, and a new `package.json`
  holding the `db:*` / `fn:deploy` commands and the Supabase CLI.
- **`mobile/`** — unchanged apart from gaining `store/` (the Play Store / App
  Store artwork) and the APK release scripts. `android/` stays inside it:
  Expo requires native projects inside the Expo project, and there is no
  `ios/` because EAS builds iOS from `app.json`.
- **Scripts split by what they touch.** Database tools went to
  `backend/scripts`, APK release tools to `mobile/scripts`, and web and
  image/brand tooling to `frontend/scripts`. That includes the two
  mobile-asset generators, because they need `sharp`, which only the web app
  installs; adding it to mobile would change the lockfile EAS installs from.
  Scripts that used cwd-relative paths now pin their own working directory, so
  they run from anywhere.
- Old APKs, PDFs, the .docx and the .pptx moved to `archive/`.
- Updated for the new paths: mobile's `package.json`, `package-lock.json`,
  `tsconfig.json`, `metro.config.js` and its `node_modules/@uniklife` links;
  the changelog pre-commit hook (`CODE_PATHS` is now
  `frontend|backend|mobile|scripts`) and its self-test; `README.md`; and 169
  path references across 23 files in `docs/`.

**Verified after the move:** the Cloudflare deploy build (`next build --webpack`) succeeds from `frontend/`; web and mobile typecheck clean; `vitest` 20/20;
the mobile Android bundle exports (4,413 modules, tracker packages included);
the moved check scripts pass (feed-rank, market-intent, pending-create);
`apk:check` passes (1.5.1 / 210); the hook self-test passes 13/13; the Supabase
CLI in `backend/` still has the linked project.

**Found while verifying, not caused by the move:**
- `frontend/scripts/suggestions-check.mjs` imports `src/lib/suggestions.ts`,
  which was deleted in `1b0062a` ("The marketplace comes out"). The check has
  been dead since then.
- Plain `npm run build` (Turbopack) refuses to start because `next.config.ts`
  has a `webpack` hook, the Node 24 hash workaround, and no `turbopack` key.
  The Cloudflare deploy path runs `next build --webpack` and is unaffected.

**Also changed during this work, by someone else:** `.gitignore` entries were
un-anchored while the move was in progress (`.next/`, `out/`, `build/`,
`**/.temp/`). They still cover the new folders, and no tracked file is hidden
by them, so that version was kept.

### Key files

- `frontend/`, `backend/`, `mobile/`, `archive/` (moves)
- `backend/package.json` (new), `frontend/package.json`, `mobile/package.json`
- `mobile/metro.config.js`, `mobile/tsconfig.json`, `mobile/package-lock.json`
- `.githooks/pre-commit`, `scripts/changelog-hook-check.sh`, `README.md`, `docs/**`

---

## 2026-09-26 — Drip schedule for courses, and the mobile lesson player fixed

### Added

- **Drip schedule (web + mobile).** A chapter or a single lesson can now open
  *N days after the learner enrolled* or *on a fixed date*. This matches what
  TagMango (unlock by date, enrolment or progress), Kajabi, Teachable and
  Thinkific offer. When a chapter and a lesson inside it both have a schedule,
  the later one wins. The schedule works alongside the existing "finish the
  previous lesson" rule (0236): a lesson has to be released by the schedule
  *and*, on a sequential course, have the lesson before it finished. The
  database enforces this in the same `lesson_access_state` that RLS uses, so
  the app and the API cannot disagree. Authors set it in the admin **Edit
  Chapter** and **Edit Episode** dialogs.
- Locked lessons now explain themselves on both apps, from one shared helper
  (`lessonLockCopy`): "Enroll to unlock", "Opens in 3 days · Sat, 12 Oct", or
  "Finish “Intro to pricing” first". Before, a bare padlock sat next to the
  database's raw reason text.

### Fixed — sequential unlock

- Authors and learning staff saw their own course as locked in the curriculum,
  even though they could read every lesson. The access check now lets them
  through, matching the read policy.
- A **free preview lesson blocked the next lesson** until the learner
  "completed" the preview. The sequence now skips previews when it looks for
  the lesson that must be finished first.
- Mobile: tapping a lesson locked by the sequence showed "Enroll in this
  course…" to people already enrolled. It now names the lesson to finish and
  takes them to it.
- Mobile: finishing a lesson on a sequential course re-read the course but left
  the learner on the finished lesson. The app now moves on to the next lesson
  as soon as the fresh data shows it is open. If the next lesson is scheduled,
  the app says when it opens.

### Fixed — mobile lesson player

- **Continuous vibration while holding for 2× or scrubbing.** The gesture tree
  depended on playback state that changes four times a second, so it was
  rebuilt mid-touch. Each rebuild cancelled and restarted the hold or drag,
  which fired its haptic again and flipped 2× on and off. The gestures now read
  their handlers through a ref and are rebuilt only when the layout changes.
- **The skip ±10s buttons vibrated twice per tap.** The button's own haptic and
  an explicit one both fired. Now there is one.
- **Tapping a lesson sometimes did not play.** The player swapped the video
  with the synchronous `replace()` and then called play and seek straight
  away. That raced the load: on Android the play request was dropped and the
  lesson sat paused on its poster. The player now uses `replaceAsync`. The
  resume position and play are applied once the new video is in, and a stale
  load cannot override a lesson picked after it.
- **Opening a YouTube/Vimeo lesson after a regular video lesson left the
  previous video playing underneath**, and the mini player's controls drove
  that hidden video. The previous video now stops, and the mini player
  controls the lesson on screen.
- Opening an article lesson now stops the course video instead of letting it
  keep playing.
- The "End of lesson" sleep timer did nothing. It now stops playback at the
  end without moving on to the next lesson.

### Fixed — mobile LMS mini player

- **The mini player sat on top of the tab bar.** Swiping down to dismiss
  dragged the card over the bar. The drag offset was also never reset, so the
  next lesson's card came back low and half transparent, over the bar. The card
  now stays above the bar. Swipe sideways to dismiss (as in YouTube and
  Spotify), swipe up to open the lesson, and every new card starts in place.
- The check for "is this a tab screen" matched URL strings and sometimes chose
  the wrong height. It now uses the router's route groups.
- **Lag.** The playback position (updated about four times a second, twice per
  tick for YouTube/Vimeo lessons) lived in the same player state as everything
  else. So the whole course screen and every player component redrew four
  times a second while a lesson played. The position now has its own context
  (`usePlayerProgress`), and only the mini player's progress bar reads it. The
  remaining player state is memoised, the swipe gesture is no longer rebuilt
  on every render, and the Android blur layer (which drew nothing) is removed.
- The play and close buttons vibrated twice per tap; now once.

### Added — custom district icons for the business directory

- The directory's **Browse by district** tiles all showed the same map pin.
  Staff can now give each district its own icon in **Admin → Business
  management → District icons**. The editor lists all 58 registry districts,
  grouped by state, plus any other place name that listings actually use. It
  has search, upload, replace and remove, and a live preview at the exact size
  the directory draws.
- The icon appears at **the same 36 × 36 size** on the website and in the app.
  One constant, `DISTRICT_ICON_SIZE`, is mirrored in `src/lib/district-icons.ts`
  and `mobile/lib/district-icons.ts`, and the image fills the tile. The mobile
  tile grew from 32 to 36 to match. A district without an icon keeps the pin.
- Uploads go to Cloudflare R2 through the storage gateway (PNG, JPEG or WebP;
  square works best). The app keeps the icon list on disk, so tiles don't
  flash the pin before the icons load.
- Stored as one `system_settings` row, `directory_districts` →
  `{ icons: { "<official district name>": url } }`. Aliases such as
  "Rajahmundry" resolve to the official name, so a listing's spelling still
  finds its icon.

### Database

- `supabase/migrations/0253_directory_district_icons.sql` — seeds the
  `directory_districts` row and a public read policy. Writing uses the
  existing staff policy from 0219 (`settings.configure`). **Not pushed yet.**
  Until it is, the tiles keep the pin and the admin editor can't load or save.

### Changed — mobile profile header

- The top-right button on the Profile tab now shows a settings cog instead of
  the three-line "menu" icon. It opens Settings, and the hamburger icon made
  people expect a navigation drawer that doesn't exist.
  (`mobile/app/(tabs)/profile.tsx`)

### Changed — mobile learning page (small touches)

- Chapter headers show a thin progress bar. A chapter that is entirely on a
  drip schedule shows its opening date instead of "0/5 complete".
- The playing lesson reads "Now playing". Locked rows are dimmed and show why
  they are locked, and screen readers announce the lock state.

### Database

- `supabase/migrations/0252_drip_schedule.sql` — adds `drip_days` and
  `drip_at` to `course_modules` and `lessons`, adds `lesson_release_at()`,
  rewrites `lesson_access_state()`, and recreates `course_curriculum()` with a
  new `available_at` column. **Not pushed yet.** Until it is, both apps behave
  as before, because the new fields read as empty.

### Key files

- `supabase/migrations/0252_drip_schedule.sql`
- `mobile/components/player/player-gestures.tsx`, `native-cinema.tsx`
- `mobile/components/lesson-player.tsx`, `mobile/providers/player-provider.tsx`,
  `mobile/components/lms-mini-player.tsx`
- `src/lib/district-icons.ts`, `mobile/lib/district-icons.ts`,
  `src/components/admin/district-icons-admin.tsx`,
  `src/components/admin/businesses-admin.tsx`,
  `src/components/directory/directory-screen.tsx`,
  `mobile/app/directory/index.tsx`
- `mobile/app/course/[slug].tsx`, `mobile/lib/lms.ts`
- `src/lib/lms.ts`, `src/components/learning/course-detail.tsx`,
  `src/components/admin/lms-admin.tsx`

---

## 2026-09-23 — Google sign-in broken by the custom-domain move

### Added — `scripts/set-applink-fingerprint.mjs`

**Play's app signing fingerprint added — and it CAN be fetched**
**programmatically, correcting what was said an entry above.** The Play
Developer API does expose it, just not where it was looked for:
`generatedapks.list` returns the APKs Play generated from the bundle, each
carrying `certificateSha256Hash` — the certificate Play signs delivered APKs
with. `edits.bundles.list`, which was checked first, returns the digest of the
uploaded *file*, which is why that looked like a dead end.

```
38:64:52:D1:33:DA:20:BF:77:05:F0:44:9B:19:BF:F3:EB:B9:E8:A6:90:A7:07:67:E3:6B:73:93:7D:47:62:52
```

Distinct from both the debug key (`FA:C6:17:45…`) and the EAS upload key
(`E7:13:93:D7…`), which is exactly what a Play App Signing key should be —
Google re-signs the bundle, so neither of the other two is on a Play-installed
device.

Both keys are now served and deployed: the debug key for the sideloaded R2
builds, Play's for store installs.

**Not yet verifying, for a boring reason.** Google's Digital Asset Links
service caches `assetlinks.json` for an hour — `statements:list` shows it
still holding only the old fingerprint with ~3264s to run. The file is correct
and live; the new key starts verifying when that expires. Re-check with
`node scripts/set-applink-fingerprint.mjs check` rather than assuming.
- Adds, removes, lists and **verifies** the signing fingerprints in
  `public/.well-known/assetlinks.json`.
- Worth a script because the failure is silent: a missing or malformed
  fingerprint throws nothing anywhere. Android App Links just stop opening in
  the app and every shared `app.uniklife.com` link quietly opens in a browser,
  with nothing in the app, the build or the store listing to point at. The
  script validates the format, refuses duplicates, refuses to remove the last
  key, and `check` asks Google's Digital Asset Links API whether it really
  verifies rather than assuming.
- **Current state, confirmed against Google:** the debug key
  (`FA:C6:17:45:…`) **verifies today**, so App Links work for the sideloaded
  R2 builds. Nothing is broken right now.
- **Still needed: Play's app signing certificate.** With Play App Signing
  Google re-signs the bundle, so the certificate on a Play-installed device is
  Google's, not the upload key's — adding the EAS upload key would achieve
  nothing. The array holds several keys on purpose and the debug key must stay
  for sideloads.
- **It cannot be fetched programmatically.** Confirmed by querying the Play
  Developer API with the service account: `edits.bundles.list` authenticates
  and returns 208/209/211, but its `sha256` is the digest of the uploaded
  *file*, not a certificate fingerprint. Play Console → Test and release →
  Setup → App signing is the only source.

### AI providers — latest models, four new vendors, and a list that updates itself (0250)


### Fixed — gpt-5 returned 200 with nothing in it
- After the 400 was fixed, the connection test failed differently: *"Provider
  returned an empty response"*, 200 OK, nine seconds of latency.
- **Reasoning tokens count against `max_completion_tokens`, and they are
  spent before a single visible character is produced.** The probe asks for
  **32 tokens** — ample for a classic model echoing a word back, nowhere near
  enough for a reasoning model to finish thinking. So the model thought for
  nine seconds, hit the cap, and returned empty content with
  `finish_reason: "length"` against a perfectly good key and model id.
- `chatTuning()` now applies a **floor of 1024** for those models. A floor,
  not a default: a caller asking for more still gets more; it only stops a
  caller asking for so little that the reply cannot exist.
- The failure message now names the likely cause, because an empty 200 is
  otherwise indistinguishable from a wrong model id.

### Added — OpenRouter properly, and MiMo through it (0251)
- **OpenRouter's `/models` is public**, so the Refresh button now works for
  it without a key — which is the moment someone most wants to see what is on
  offer. Every other vendor still needs its key to answer at all.
- **Reading that catalogue showed how stale the seeded ids were**, and this
  is worth recording plainly: they were written from training knowledge, and
  OpenRouter actually serves `openai/gpt-6-luna`, `anthropic/claude-opus-5.5`,
  `google/gemini-3.8-flash`, `x-ai/grok-4.7`, `deepseek/deepseek-v4-pro`,
  `minimax/minimax-m3`, `moonshotai/kimi-k3`, `z-ai/glm-5.3` — several
  generations past what 0250 put in. The OpenRouter presets are now copied
  from that response and are **the only model ids in this repo verified
  against a provider**.
- **The slug is not the first-party id.** OpenRouter writes
  `anthropic/claude-fable-5.1` where Anthropic's own API wants
  `claude-fable-5-1` — dots against dashes. Stripping the vendor prefix to
  reuse these ids elsewhere would produce 404s, so the other providers'
  defaults were deliberately left alone rather than guessed at a second time.
  Refresh is the answer for those.
- **A MiMo (Xiaomi) provider row**, `vendor = openrouter`, model
  `xiaomi/mimo-v2.6-pro`. **Correcting what was said a moment earlier:** MiMo
  was described as having no hosted route and being self-host only. OpenRouter
  hosts it — `xiaomi/mimo-v2.6-pro`, `-flash` and `mimo-v2.5-pro` are all in
  its catalogue.

  Still not its own `xiaomi` vendor, because Xiaomi sells no first-party
  inference and a vendor row needs a base URL that exists. A separate row
  over the OpenRouter adapter — same endpoint, same `OPENROUTER_API_KEY`, a
  MiMo model id — is the honest shape, and it is the pattern the three
  kie.ai rows already use.

### Deployed
- `ai-gateway`; worker `unikbiz` version `8834429b`. Migration 0251 applied
  and verified.

### Fixed — OpenAI 400 on every gpt-5 / o-series request
- `Unsupported parameter: 'max_tokens' is not supported with this model. Use
  'max_completion_tokens' instead.` OpenAI renamed the parameter for its newer
  models and made the old name a **hard error**, not a deprecation — so the
  0250 model refresh to `gpt-5-mini` turned every OpenAI call into a 400.
- The same models also reject any `temperature` other than the default, so
  fixing only the token parameter would have produced a second 400 behind the
  first. `chatTuning()` handles both, in one place, because there are two
  OpenAI-compatible call sites (streaming and not) and they must not drift.
- **Scoped to OpenAI and Azure OpenAI.** Every other vendor on the compatible
  surface — Groq, Together, Fireworks, DeepSeek, Qwen, MiniMax, Moonshot,
  Zhipu — still takes `max_tokens`, and OpenRouter normalises it itself.
  Broadening the change would have broken the providers that currently work.
- Matched on model family rather than a list of ids, since ids change faster
  than this file: `/^(gpt-[5-9]|o[1-9](-|$))/`. Checked against gpt-5,
  gpt-5-mini, gpt-4.1, gpt-4o, o4-mini, o3, o1-preview, chatgpt-4o-latest and
  gpt-3.5-turbo — only the first two and the o-series switch.

### Added — Xiaomi MiMo
- `XiaomiMiMo/MiMo-7B-RL` and `MiMo-VL-7B-RL` added to the Hugging Face and
  vLLM presets, plus open-weight presets for Ollama.
- **Not added as its own vendor row**, deliberately: Xiaomi publishes MiMo's
  weights rather than selling inference, so there is no first-party API to
  point a base URL at. A `xiaomi` vendor would look tidier in the list and
  fail at the first request. It runs through Hugging Face, or self-hosted on
  vLLM/Ollama.

### Deployed
- `ai-gateway`; worker `unikbiz` version `d66a3ee0`.

**Added Qwen (Alibaba), MiniMax, Moonshot (Kimi) and Zhipu / Z.ai (GLM).**
All four speak the OpenAI chat-completions shape, so they needed only a base
URL, an env key name and a seeded row — the existing adapter handles the
rest. Seeded **disabled and non-default**, like every other provider: adding
one should never change which model the platform is actually using.

Two details worth keeping:
- Qwen must use the `dashscope-intl` host outside mainland China; the
  domestic host rejects international keys.
- Zhipu's compatible surface is `/api/paas/v4`, not `/v1`. The gateway
  appended `/v1` to anything that did not already end in it, which would
  have produced `…/v4/v1`. It now leaves `/v4` alone.

**Refreshed the seeded model ids** across Anthropic, OpenAI, Google, xAI,
Together, Fireworks, OpenRouter, Perplexity and Cohere. Each update is
guarded on the model still being the old seeded value, so a provider someone
has deliberately pinned to a snapshot keeps it — this is for rows nobody has
made a decision about.

**The important part: the model list is no longer a hardcoded catalogue.**
A list of "the latest models" is stale within weeks of being written, and a
stale id does not fail politely — the provider answers 404 at request time,
so it reads as a broken feature rather than an out-of-date setting. The
picker now has **Refresh models from provider**, a `list-models` action on
`ai-gateway` that calls the vendor's own `/models` endpoint and shows what
the key can actually reach. Anthropic needs its own call (`x-api-key` plus a
version header rather than a Bearer token); everything else is
OpenAI-compatible.

The presets remain as a fallback for before anyone presses it, and for the
vendors that publish no models endpoint. Where a provider offers a moving
alias (`-latest`, or an unversioned name) it is preferred over a dated
snapshot, because it ages slowly.

A live list is cleared when the vendor changes, or the picker would offer
one provider's models for another provider's key.

**MANUAL ACTION — the seeded ids are a starting point, not a verified
catalogue.** They were written from knowledge with a training cutoff earlier
than today, so some may already be superseded. After adding a key, press
Refresh and take what the provider returns as authoritative. Keys go in the
edge function environment: `QWEN_API_KEY` (or `DASHSCOPE_API_KEY`),
`MINIMAX_API_KEY`, `MOONSHOT_API_KEY`, `ZHIPU_API_KEY` (or `GLM_API_KEY`).

### Deployed
- `ai-gateway`; worker `unikbiz` version `b9911091`. Migration 0250 applied
  and verified — 27 providers, the four new ones present and disabled.

### Key files
- `src/lib/ai-services.ts` — `SIMPLE_VENDORS`, `MODEL_PRESETS`,
  `listProviderModels()`
- `src/components/admin/ai-admin.tsx` — refresh button and live list
- `supabase/functions/ai-gateway/index.ts` — base URLs, env keys,
  `list-models`

### Email sender defaults (0248)
- Every email template now carries **From name `Uniklife Team`** and
  **Reply-to `info@uniklife.com`**, and both are column defaults so new
  templates inherit them. The columns, the Studio fields and the send path
  all already existed — comm-gateway reads `row.from_name` / `row.reply_to`
  — and every value was simply null, so mail went out with a bare address
  and no reply-to.
- Backfilled only where unset, not blanket: a template already pointed at a
  different reply-to is expressing an intent, and a migration should not
  silently undo it. SMS and WhatsApp rows left null, where the fields mean
  nothing.
- A monitored reply-to is not only tidiness. Several templates invite a
  reply in so many words, and those replies were landing on an address
  nobody watches; mailbox providers also read replies as positive
  engagement, so mail that can never be replied to looks more like bulk.
- `auth-otp` sends outside comm-gateway and so never reads those columns —
  it now carries the same two values itself, including a `reply_to` on the
  Resend call and `Uniklife Team <address>` on the From header.

### Fixed — Move up and Move down were the same picture
- Both buttons in the Email Studio's block list rendered a four-way `Move`
  glyph, one with `rotate-180`. That icon is rotationally symmetric, so the
  rotation produced an identical image and the two controls were
  indistinguishable. Now `ChevronUp` / `ChevronDown`, which point.

### Fixed — the broken logo, and two more design/HTML divergences (0249)
- **The broken image in the Studio preview was the sample value.**
  `comm_variables.example` for `logo_url` was
  `https://app.uniklife.com/logo.png` — a 404; that file has never existed.
  0242 rewrote the host in that value and left the path, so it went from one
  broken URL to another. **Sent mail was never affected**: `baseVars()`
  supplies a real `logo_url` at send time, and the preview does not use it.
- **The send-time logo is now the wordmark**, not the square app icon.
  Templates render it at 116px wide in a 600px email, where a lettered mark
  reads as branding and a cropped square reads as a favicon. Used
  `uniklife-wordmark-light.png`, which is the DARK-lettered file — the
  suffix means "for light backgrounds", the opposite of how it looks in a
  listing, and this repo has picked the wrong one before. Checked by opening
  both. Safe on the white card because every template declares
  `color-scheme: light`, so clients will not force a dark background behind
  a transparent PNG.
- **`email.staff_invite`'s design still held the old copy.** 0245 rewrote
  `subject`, `body_text` and `body_html` but not `design`, so the Studio
  showed the new subject above the old body — and a save would have
  re-rendered `body_html` from those stale blocks and undone 0245. Same trap
  as 0243/0247, third time.
- **`email.welcome_credentials` had no design at all**, having been written
  as hand-authored HTML in 0244. The Studio had nothing to show, and anyone
  who opened and saved it would have written an empty body over it. Given a
  design that is a faithful reduction of that HTML.
- Block shapes were checked against `EmailBlock` before writing them rather
  than inferred from the UI labels: the "Callout" button produces a `panel`,
  and `size` is a number for spacers and images while headings use `level`.

### The rule, stated once
- **`comm_templates.design` is the source of truth for any template that has
  one.** `body_html` is what sends, but the Studio re-renders it from
  `design` on save. Changing one without the other either does nothing
  visible or is silently reverted later. Change both, or neither.

### Deployed
- `auth-otp` and `comm-gateway`; worker `unikbiz` version `4ce6bded`.
- Migrations 0248 and 0249 applied and verified by reading the rows back.

### Email — rebrand, navy and gold, and mail that actually sends

**Correction (0247): 0243 recoloured the sent mail but not the editor.**
The Email Studio preview stayed cornflower blue after 0243, and the reason
was a wrong conclusion rather than a wrong statement: `meta` was checked for
stored design blocks, found empty, and the HTML was taken to be the single
source of truth — but the design is in a column called `design`, not in
`meta`. All thirteen designs still held `theme.brand: #3159c8`.

Two consequences, the second worse than the first. The Studio showed and
edited the old blue while the sent mail was navy. And the Studio re-renders
`body_html` from `design` on save, so the first person to open any template
and press save would have silently reverted 0243 for that template, one at a
time, with nothing to point at as the cause.

0247 updates `design -> theme` to match: `brand` navy, `bg` parchment, and
the new `gold` key. No code change was needed —
`compileEmailDesign()` already merges `{ ...DEFAULT_THEME, ...design.theme }`,
which is both why a missing `gold` is safe and why editing `DEFAULT_THEME`
alone did nothing: the stored value wins.

**Rebrand (0242).** Every template and every Email Studio example moved off
`Unikbiz` / `unikbiz.com`: OTP subject and bodies, and 31 variable examples
now pointing at `app.uniklife.com`, with `support@unikbiz.com` becoming
`info@uniklife.com`. Written as a migration rather than an edit to the 0139
and 0140 seeds, because those have already run — editing them would change
history without changing a live row, and the rows are what sends mail.

**Navy and gold (0243).** `DEFAULT_THEME` in `src/lib/email-design.ts` plus
the thirteen stored HTML bodies. Colours are taken from `globals.css`
(`--brand: #14406e`, `--gold: #8a6a1f`) rather than invented, so mail and
site cannot drift into two different blues. `comm_templates.meta` holds no
design blocks — each row's `body_html` is fully rendered — so changing the
theme alone would only have affected templates rendered from then on.

Gold is an edge, an eyebrow or panel ink, never body text and never a large
fill: on white it is about 3:1 at best. The light-theme `#8a6a1f` is used
rather than the brighter `#d9be86`, which is the dark-theme value — mail
clients honour `prefers-color-scheme` inconsistently, so there is one shot
at legibility.

### Fixed — the sender, and the real reason mail went to spam
- **Four stale sender fallbacks removed** from `auth-otp`:
  `noreply@unikbiz.com`, `no-reply@unikbiz.com` and Resend's shared
  `onboarding@resend.dev`. All now resolve to `info@uniklife.com`. A sign-in
  code from an address that does not match the product is phishing-shaped,
  and a sign-in code in spam is an account nobody can reach.

  `_shared/email.ts` needed no change — it already fails loudly rather than
  guessing a sender.

- **Correcting an earlier note:** the standing instruction to leave the OTP
  sender alone was based on MailerSend, which is not the provider. The
  configured provider is **Resend**, its `from_identity` was already
  `info@uniklife.com`, and `uniklife.com` is **verified** there as of
  2026-09-23 06:26. Switching the sender was never the risk it was recorded
  as.

- **The actual spam cause is DNS, and it is still open.** Checked rather
  than assumed:

  ```
  uniklife.com          SPF  ok   DKIM ok  (send.uniklife.com + resend._domainkey)
  _dmarc.uniklife.com   MISSING
  _dmarc.unikbiz.com    v=DMARC1; p=none;
  ```

  The old domain has DMARC and the new one does not. Gmail and Yahoo have
  required it from bulk senders since February 2024, so mail is filtered
  hard regardless of SPF and DKIM passing. **MANUAL ACTION (GoDaddy DNS):**
  add TXT `_dmarc` = `v=DMARC1; p=none; rua=mailto:info@uniklife.com; fo=1`,
  then tighten to `p=quarantine` once reports are clean.

  Also noted: the root SPF resolves, through its include chain, to Google
  Workspace only — Resend is not in it. Harmless today because Resend's
  envelope-from is on `send.uniklife.com`, which has its own SPF, but it is
  fragile: anything that moves sending to the root domain fails SPF
  silently.

### Fixed — staff invitations were never sent
- `inviteStaff` inserted the row and wrote an audit entry. The
  `email.staff_invite` template and the `staff_invite` event both already
  existed; **nothing connected them**, so "Staff invited" was a toast and
  the person heard nothing. Now calls comm-gateway `send-event`.
- **Non-fatal on purpose.** The invitation is the database row, not the
  email. If the provider is down the staff member still has access and can
  be resent; losing the grant because a send failed is the worse outcome.
  The UI now says "Staff added, but the invite email did not send — reason"
  instead of reporting plain success.
- **Redesigned (0245)** in navy and gold: role and sign-in address in a
  gold-edged card, an instruction to use that exact address, and a "not
  expecting this?" line — admin access carries real permissions over member
  data, so an unexpected invite should be reported rather than clicked.
- `email.welcome_credentials` from 0244 had **no `event_key`**, so
  `comm_template_for_event()` could never have resolved it and `send-event`
  would have answered "Unknown event". Event added and wired.

### Fixed — a duplicate flag, caught before it split the rules (0246)
- 0244 added `profiles.must_change_password`. That was a mistake:
  **`must_set_password` has existed since 0229** and already does the whole
  job — set by `admin-import` and by `admin-ops`, drives the set-password
  screen at first sign-in, cleared by a self-only definer RPC. Two flags
  meaning almost the same thing is worse than either: whichever the sign-in
  gate happens to read becomes the rule and the other silently does nothing.
  The duplicate is dropped; the one already wired wins.

### Added — welcome email with sign-in details (0244), opt-in and throttled
- `admin-import` accepts **`send_welcome`**, default off. Each newly created
  member is emailed their username, a readable temporary password and the
  sign-in link.
- **The password is readable on purpose.** `randomPassword()` is 48 hex
  characters — fine for something nobody is ever told, unusable for someone
  typing on a phone. `temporaryPassword()` is short, grouped, and drops
  O/0 and I/l/1, because a password that fails when read aloud is a support
  ticket. It does not need to resist offline attack: it cannot survive first
  use, since `must_set_password` sends the member straight to the
  set-password screen.
- **The flag is written before any mail goes out.** The email says the
  password is temporary; if the flag write failed after sending, that
  sentence would be false and the emailed password permanent.
- **Throttled to one send per 1.2s** (`WELCOME_SEND_GAP_MS`). A new sending
  domain has no reputation and nothing burns one faster than a burst —
  providers read ten thousand messages an hour from an unknown domain as a
  compromised account. An import of ten thousand is meant to take hours.
- **Send failures are counted, not fatal.** The accounts already exist by
  then; failing the chunk over a mail outage would turn a successful import
  into a confusing partial one. The chunk response carries `welcomeSent` and
  `welcomeFailed`.

### Fixed — `npm run cf:deploy` was broken on Node 24
- The Cloudflare build runs `next build --webpack`, and webpack's default
  WASM hash crashes the build worker on Node 24 with "Cannot read properties
  of undefined (reading 'length')" inside `WasmHash._updateWithBuffer`. Not
  an app problem — the entire stack is inside webpack's hashing — and
  invisible until now because the default turbopack `npm run build` does not
  use it. Pinned `output.hashFunction` to `xxhash64`, which selects a
  different WASM implementation that does not trip the bug.

### Deployed
- Edge functions `auth-otp` and `admin-import`. Smoke-tested: `auth-otp`
  returns its own 400 validation error rather than a 500, so it boots.
- Worker `unikbiz` (version `a57dbf2c`). `app.uniklife.com/` and `/login`
  both 200.
- Migrations 0242–0246 applied to the live database and verified by reading
  the rows back.

### Key files
- `supabase/migrations/0242`–`0246` (all applied)
- `supabase/functions/auth-otp/index.ts`, `supabase/functions/admin-import/index.ts`
- `src/lib/email-design.ts`, `src/lib/platform-rbac.ts`,
  `src/components/admin/staff-admin.tsx`, `next.config.ts`


### Fixed — diagnosis only; the change is in Google Cloud, not the repo
- **Google sign-in fails with `Error 400: redirect_uri_mismatch`** on the
  Android app, and on the website too — same Supabase project, same OAuth
  client, same callback.

  **Cause: moving Supabase to the `api.uniklife.dev` custom domain changed
  the redirect URI Supabase hands to Google**, and the OAuth client was never
  updated. Confirmed by calling `/auth/v1/authorize?provider=google` and
  reading the `Location` header rather than inferring it:

  ```
  client_id    : 53190945882-3ak7i3ou6vcom16j6nm6962c5hkrsdfg.apps.googleusercontent.com
  redirect_uri : https://api.uniklife.dev/auth/v1/callback
  ```

  The old `https://tbajavepfxxgncnfunvz.supabase.co/auth/v1/callback` is
  **not** a working fallback: the old host now emits the new `redirect_uri`
  too, because the custom domain rewrites it project-wide. There is exactly
  one correct value.

  Nothing in `mobile/lib/google-auth.ts` or `src/lib/auth-security.ts` is
  wrong. The app's own `uniklife://auth-callback` is a separate hop that
  Google never sees — it travels as `redirect_to`, and is validated by
  Supabase's allow list, not by Google.

### Manual action
- Google Cloud Console → APIs & Services → Credentials → the OAuth 2.0
  Client ID beginning `53190945882-3ak7i3ou…` → **Authorized redirect URIs**
  → add `https://api.uniklife.dev/auth/v1/callback`. Keep the old
  `…supabase.co/auth/v1/callback` entry as well, so detaching the custom
  domain later does not break sign-in a second time. Allow a few minutes to
  propagate, then test **both** the app and the website.

---
## 2026-09-22 — The VKM tracker reads as a training log, and the payment-gateway write hole is closed

### Fixed — the Play permission rejection, for real this time
- **EAS never sees `mobile/android/`.** It is gitignored with *zero* files
  tracked, and EAS builds from the git archive — so every EAS build runs
  `expo prebuild` and generates `android/` from `app.json` instead. The
  checked-in native project drives **local builds only**.

  This invalidated the earlier fix and the verification of it. Removing the
  `<uses-permission>` lines from `android/app/src/main/AndroidManifest.xml`
  changed nothing on EAS, and the APKs inspected to 'confirm' the fix were
  local builds using that same unshipped manifest. Builds **207, 208 and
  209 therefore still contain `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO`** —
  209 is in Play Console and must not be promoted.

- **The real source was `expo-media-library`'s config plugin.** Its
  `granularPermissions` option defaults to `['photo','video','audio']`, and
  it maps those onto exactly `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` and
  `READ_MEDIA_AUDIO` at prebuild time. The library's own
  `AndroidManifest.xml` declares none of them, which is what was checked
  earlier and why the plugin was ruled out — the manifest and the plugin are
  different things, and only the plugin runs on EAS.

  Fixed by setting `granularPermissions: []` on the plugin in `app.json`.
  Safe because `media-save.ts` requests write-only access, and
  `expo-media-library` asks for no permission at all in that mode on Android
  13+.

- **`gradleCommand` reverted in `eas.json`.** Pointing it at
  `:app:bundlePlayRelease` broke the build with a bare
  `EAS_BUILD_UNKNOWN_GRADLE_ERROR`: the flavour exists only in the
  checked-in project, and EAS's prebuilt one has no flavours, so the task
  did not exist. Diagnosed by running the identical command locally, where
  it succeeded — the discrepancy was the clue.

### The rule this establishes
- **For anything shipped to Play, `app.json` and the config plugins are the
  source of truth. Editing `mobile/android/` has no effect on an EAS build.**
- The checked-in `mobile/android/` drives **local** builds, which is where
  the `sideload` flavour and its `REQUEST_INSTALL_PACKAGES` live. That is
  also why the in-app updater can exist for R2 members without any risk of
  reaching the Play bundle: not because of the flavour split as originally
  described, but because the permission is in a file EAS never reads.
- Anything that must apply to both has to be expressed twice — once in
  `app.json` for EAS, once in `android/` for local — or the native directory
  has to start reaching EAS via a `.easignore`.
- **Verify permissions on the artefact that will actually be uploaded**, by
  unpacking the `.aab` and reading `base/manifest/AndroidManifest.xml`. A
  locally built APK is a different artefact from a different manifest.

### Changed
- **Build `1.5.1 (211)` uploaded to Play** as a draft on the production
  track — the first build carrying the plugin fix. Supersedes 209.

### Key files
- `mobile/app.json` — `granularPermissions: []` on `expo-media-library`
- `mobile/eas.json` — `gradleCommand` overrides removed

### Added
- **Two Android distributions, one codebase.** Members reported that the
  in-app Update button now bounces out to Chrome to download the APK, where
  it used to download inside the app with a progress bar. That was not a
  regression to undo blindly: the browser hand-off exists because installing
  an APK in-app needs `REQUEST_INSTALL_PACKAGES`, and that permission is what
  made the app unpublishable on Play in the first place. Google grants it to
  file managers and browsers; a community app that declares it draws a manual
  policy review it does not pass — and the listing already carries one
  Photo-and-Video strike from earlier today.

  There is no middle option at the technical level, because without the
  permission Android refuses the install intent outright and an in-app
  progress bar would simply dead-end. So the build was split instead:

  - **`play`** — the AAB for Google Play. No `REQUEST_INSTALL_PACKAGES`.
    Updates come from Play.
  - **`sideload`** — the APK published to R2 for members who installed before
    the store listing existed. Declares the permission in its own
    `android/app/src/sideload/AndroidManifest.xml`, so the in-app download and
    installer work again.

  Same `applicationId` — these are the same app, not two. Verified by
  building both and dumping their merged manifests: `play` has neither
  `REQUEST_INSTALL_PACKAGES` nor any `READ_MEDIA_*`; `sideload` has the
  former and not the latter.

- **The update route is chosen by remote config, not by a build constant.**
  This is the part that would have been a bug if done the obvious way. Baking
  a flag into the JS bundle drifts: publish an OTA from the Play build, let it
  land on a sideload shell, and the Update button silently points at a Play
  listing the member cannot use. `androidOnPlay` is fetched at runtime and
  cannot drift that way. `true` opens the listing; `false` downloads and
  installs in-app. Every failure path in `downloadAndInstall` still ends at
  the browser rather than at an error, because this button is the only way
  out of a forced-update gate.

- **Progress bar restored** in `update-sheet.tsx` — percentage on the button
  and a fill bar beneath. The APK is ~160 MB and a bare spinner for that long
  reads as a hang. On the Play build no progress is ever reported, so it falls
  back to the spinner; one component serves both routes.

### Changed
- **`bundleRelease` and `assembleRelease` no longer exist** — adding flavours
  replaces them with per-flavour tasks. `eas.json` production now runs
  `:app:bundlePlayRelease`, preview runs `:app:assemblePlayRelease`,
  `npm run build:aab` targets the play flavour and a new `npm run build:apk`
  builds the sideload APK. A build started before this change still used the
  old task and was unaffected.

### Rejected advice, recorded so it is not retried
- **`npx expo prebuild --clean` must not be run on this project.** Suggested
  as the fix for the permission problem. It regenerates `android/` from
  `app.json` and would discard the hand-written `versionCode` in
  `build.gradle`, the App Link hosts, the `runtimeVersion` latch and now the
  product flavours. The manifest carries a comment saying exactly this.
- **Removing `expo-media-library`** was suggested on the theory that it
  declares the broad permissions. It does not — its manifest declares only
  `READ_MEDIA_VISUAL_USER_SELECTED` and the `maxSdkVersion=32` storage pair —
  and it is genuinely used by `media-save.ts` for save-to-gallery.
- **`app.json`'s `android.permissions`** was never the source. This is a bare
  workflow; the checked-in `AndroidManifest.xml` is what ships.

### Key files
- `mobile/android/app/build.gradle` — `flavorDimensions` + `play`/`sideload`
- `mobile/android/app/src/sideload/AndroidManifest.xml` (new)
- `mobile/lib/app-update.ts` — `downloadAndInstall` restored, gated on
  `androidOnPlay`
- `mobile/components/update-sheet.tsx` — progress bar
- `mobile/eas.json`, `mobile/package.json` — flavour-aware build commands

### Fixed — Play policy rejection
- **Play rejected the listing under the Photo and Video Permissions policy**
  for requesting `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO`. Apps targeting
  API 33+ may only ask for those if the system photo picker cannot do the job.
  Here it can, so the permissions had to go rather than be justified.

  **Where they came from.** Not from a library — checked both, and neither
  `expo-image-picker` nor `expo-media-library` declares them. They were
  hand-written into `android/app/src/main/AndroidManifest.xml`. This is a bare
  workflow, so `app.json`'s `android.permissions` is not what ships; deleting
  the lines from the manifest removes them from the merged result outright and
  no `tools:node="remove"` was needed. Dropped `READ_MEDIA_IMAGES`,
  `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO` (nothing reads the audio library) and
  our duplicate `READ_MEDIA_VISUAL_USER_SELECTED`, which
  `expo-media-library` declares itself and which is the granular permission
  Google actually prefers.

- **Removing the permission alone would have broken image picking**, which is
  the part worth stating plainly. Four call sites gated the picker behind
  `ImagePicker.requestMediaLibraryPermissionsAsync()`. With the permission no
  longer in the manifest that request resolves to **denied**, so every one of
  them would have refused before the picker opened. The gates are gone:
  `expo-image-picker` 57 routes `launchImageLibraryAsync` through the Android
  photo picker, which grants access to the chosen items with no permission at
  all. Sites: `app/create/post.tsx`, `components/create-sheet.tsx`,
  `components/locker-panel.tsx`, `lib/image-upload.ts`.

- **Download-to-gallery was left exactly as it was**, after reading
  `expo-media-library`'s Kotlin rather than guessing. `media-save.ts` calls
  `requestPermissionsAsync(true)` — write-only — and `getManifestPermissions()`
  returns an **empty array** for write-only on Android 13+, so nothing is
  requested and it resolves granted. On Android ≤12 it asks for
  `WRITE_EXTERNAL_STORAGE`, which is still declared with `maxSdkVersion="32"`.
  The feature keeps working on both.

- **`android:requestLegacyExternalStorage="true"` removed.** It has had no
  effect since `targetSdk` passed 29 and only signals broad-storage intent to
  a reviewer reading the manifest.

### Changed
- **`runtimeVersion` 1.4.0 → 1.5.0, version 1.4.2 → 1.5.0.** Changing the
  permission set is a native change, and the manifest's own comment says to
  move the latch when that happens: an OTA bundle written for the new
  permission model must never land on a 1.4.x shell that still has the old
  one. Bumped in `AndroidManifest.xml`, `build.gradle` and `app.json`
  together. Existing 1.4.x installs stop receiving OTA updates and need the
  new binary — which is correct, and they are sideloads that must be
  reinstalled for the signing change anyway.

### Audited, and clean
- `REQUEST_INSTALL_PACKAGES` is not declared and the in-app APK installer is
  gone (`openStoreUpdate()` opens Play instead) — that would have been the
  next rejection, under Device and Network Abuse.
- `targetSdk` is compliant: Play accepts an upload only if it is, and `208`
  uploaded.
- Remaining permissions are all backed by a real feature: camera, microphone,
  contacts, location, activity recognition, notifications, media-playback
  foreground service.

### Still to do
- `mobile_app.androidOnPlay` must be flipped to `true` in admin once the
  listing is live, or the in-app update button keeps sending members to the
  R2 build instead of Play.

### Added
- **`docs/PLAY_APP_ACCESS.md`** — the Play Console *Sign-in details*
  declaration (renamed by Google from *App access*), answered and ready to
  paste. The answer is **Yes, restricted**; the app matches four of Google's
  triggers at once — account sign-in, `UNIK` referral codes, OTP, and
  level-gated content — so answering "No" would be a false declaration and the
  reviewer would simply hit the login wall and close the submission.

  The reviewer-facing block is written for a Google reviewer rather than in
  product voice, and its most important line is a **warning not to use the
  Email OTP or Phone OTP tabs**: those send a code to the account owner, which
  a reviewer will never receive. Verified in the code that this is safe advice
  — `login-card.tsx` and `mobile/app/(auth)/login.tsx` both default to
  `"password"`, and `emailPassword` defaults to `true` in
  `src/lib/auth-security.ts`.

  Also records the two ways the declaration silently goes stale: turning off
  email + password sign-in in Admin → Security, and letting the reviewer
  account lapse or drop below VKM.

### Changed
- **`docs/STORE_SUBMISSION.md`**: §1.3 now points at the new document instead
  of describing the field in one line, and the stale header note claiming
  `app.json` is at `1.2.91 / 192` is replaced — it is synced to `1.4.2 / 206`,
  and the note now explains the part that actually matters, that EAS *seeds*
  remote versioning from `app.json` even though it then owns the number.

### Key files
- `docs/PLAY_APP_ACCESS.md` (new)
- `docs/STORE_SUBMISSION.md` — §1.3 and the version note

### Release status — Android `1.4.2 (208)` — **uploaded to Google Play**
- **Built, verified, and uploaded as a DRAFT release on the `production`
  track.** It is on Play; it is **not live to users** until the store listing
  is completed and the release is rolled out from Play Console.
  Submission: <https://expo.dev/accounts/uniklife01/projects/uniklife/submissions/41747f93-6719-47d9-9c37-a05bb5863699>
- Two attempts were needed, and the second failure was the informative one:
  with the default `releaseStatus: "completed"` Play answered *"The app is
  missing the required metadata to submit"*, because a completed production
  release requires a finished store listing and content declarations. Setting
  `"releaseStatus": "draft"` in `eas.json` uploads the bundle first and lets
  the listing be completed around it. **This also disproves the claim made
  earlier in this section that the first upload must be done by hand** — it
  does not; that claim has been corrected here and in
  `docs/RELEASE_SIGNING.md`.
- `eas.json` keeps `releaseStatus: "draft"` for now, so future submissions
  also land as drafts and need a deliberate rollout click. Remove it once the
  listing is live if you want `eas submit` to roll out directly.
- Earlier artefact:
  <https://expo.dev/artifacts/eas/WRcYa2u3CLeDzuv5C3g5xUfy3yEOHPcjRffZD5oZs6Q.aab>
- **The environment fix is confirmed inside the binary**, not just in the
  build log: `index.android.bundle` now contains `https://api.uniklife.dev`
  and the `sb_publishable_` key. Build `207` had neither. `207` is dead —
  do not upload it.
- A Google Play service account key was supplied and installed at
  `mobile/google-play-service-account.json` (gitignored by two rules;
  confirmed untracked).
- `eas submit` **authenticated successfully** and reached Fastlane supply,
  then failed on a single specific thing:

  > `PERMISSION_DENIED: Google Play Android Developer API has not been used
  > in project 384905506709 before or it is disabled.`

  So the credential is valid and correctly wired; the API is simply off in
  the Google Cloud project that issued it (`gen-lang-client-0295744922`).

### Manual actions to finish the Play release, in order
1. **Back up the EAS upload keystore** —
   `cd mobile && npx eas-cli credentials --platform android` → Keystore →
   Download. Do this *before* the first upload; it cannot be recovered later
   without Play's key-reset process.
2. **Enable the Play Developer API** —
   <https://console.developers.google.com/apis/api/androidpublisher.googleapis.com/overview?project=384905506709>
   Then wait a few minutes for propagation.
3. **Grant the service account access in Play Console** — Users and
   permissions → Invite user →
   `uniklife-app@gen-lang-client-0295744922.iam.gserviceaccount.com` → give it
   release permissions on the Uniklife app. Enabling the API is not enough on
   its own; the account also has to be a user of the developer account.
4. ~~Upload `208` by hand~~ — **done via `eas submit`** (draft release).
   **Now: complete the store listing in Play Console** — main store listing
   copy, icon, feature graphic, screenshots, App content declarations, Data
   safety (`docs/PLAY_DATA_SAFETY.md`), content rating, target audience, and
   the App access reviewer account, since signup is invite-only. Then promote
   the draft release and submit for review.
5. **Rotate the service account key.** It was pasted into a chat transcript,
   so it should be treated as disclosed: Google Cloud → IAM → Service
   Accounts → Keys → add a new key, download it over the same path, delete
   the old one.
6. After enrolling in Play App Signing, update
   `public/.well-known/assetlinks.json` with the fingerprint **Play shows**
   and redeploy the web app.

### Fixed
- **Build `207` shipped with no backend URL in it and would have been a dead
  app on the store.** Caught by unpacking the AAB rather than reading the
  build log — the same lesson this project learned the hard way in August.

  `mobile/lib/supabase.ts` reads `process.env.EXPO_PUBLIC_SUPABASE_URL`,
  which Expo inlines into the JS bundle **at build time**. Those values live in
  `mobile/.env`, `.env*` is gitignored, and EAS builds from the git archive —
  so the file never reached the builder. EAS said so plainly and it was read
  past twice: *"No environment variables with visibility 'Plain text' and
  'Sensitive' found for the 'production' environment."*

  Proof from inside the artefact: `index.android.bundle` contained exactly one
  first-party host, `https://app.uniklife.com`, and **no** `api.uniklife.dev`,
  no `*.supabase.co`, and no substituted `EXPO_PUBLIC_SUPABASE_*`. Every call
  would have short-circuited on the `!supabase` guard — sign-in, feed, courses,
  uploads — surfacing as *"Cloud is offline"* on a fresh install. Local APKs
  were unaffected because the local build reads `.env` directly, which is
  exactly why it had never shown up.

  Fixed by storing both variables on EAS (`eas env:set`, `plaintext`
  visibility, `production` + `preview` — they are `EXPO_PUBLIC_` and are
  embedded in the bundle, so they are public by construction) and rebuilding.
  **`207` must not be published.**

### Changed
- **Rebuilt as `1.4.2 (208)`** with the environment present, reusing the same
  EAS keystore (`x7ai422uPT`) so the upload identity does not change.

### Verified on the `207` artefact
- Signing certificate is the EAS key, not `CN=Android Debug` — see the entry
  above.
- No `unikbiz` host anywhere in the JS bundle; the only first-party host is
  `app.uniklife.com`. The `unikbiz.com` entries that remain in
  `associatedDomains` / `intentFilters` are the deliberate deep-link safety
  net, not a leftover.
- The in-app updater is **not** affected by the `versionCode 206` that
  `app.config` still reports: `lib/app-update.ts` reads
  `Application.nativeBuildVersion`, which is the real native value.

### Not done, deliberately
- **`android.versionCode` left in `app.json`** even though EAS prints
  *"recommended to remove this value"*. It is ignored for remote versioning,
  but it is also the **seed** EAS uses the first time a project's remote
  version is initialised — and a stale seed is precisely what nearly shipped a
  downgrade earlier today. Keeping it costs a warning; removing it means the
  next remote-version reset seeds from nothing. Keep it in step with
  `build.gradle`.

### Blocked
- **Publishing to Play could not be done.** `eas submit` fails at
  `./google-play-service-account.json doesn't exist`; there is no key in the
  repo, none in EAS environment variables, and none in EAS credentials.
  **MANUAL ACTION:** Play Console → Setup → API access → create a service
  account, grant it release permission, download the JSON to
  `mobile/google-play-service-account.json` (gitignored).

  > **Correction, same day:** this entry originally said the first upload had
  > to be made by hand in Play Console. That is wrong — `eas submit` uploaded
  > `208` into a listing with no prior bundle. What it needs is
  > `"releaseStatus": "draft"`; only the default `completed` requires the
  > listing to be finished first.

### Security
- **A package has one upload key, and we nearly made two.** The release docs
  told the human to run `keytool` and create a local upload keystore. That
  instruction was written before EAS existed in this project's release path,
  and it is now actively dangerous: the first EAS production build created a
  keystore in the cloud and signed `1.4.2 (207)` with it. Whichever key signs
  the first bundle Play accepts becomes the upload key **permanently** —
  following both instructions would have locked out either EAS builds or local
  builds, decided by nothing but upload order, with no undo short of Play's
  key-reset process.

  `docs/RELEASE_SIGNING.md` now opens with that warning and the correct order
  of operations; the `keytool` section is explicitly scoped to sideload-only
  APKs. §1.1 of `docs/STORE_SUBMISSION.md` is marked resolved, with the
  remaining action changed from *"generate a keystore"* to **"download and
  back up the one EAS made, before the first Play upload"**.

### Changed
- **Play Console listing exists** — created 2026-09-22 as *Uniklife*, package
  `com.uniklife.app`, app / free, default language `en-IN`. `eas submit` can
  only upload to a listing that already exists, so this was a prerequisite;
  the docs now say it is met rather than pending.
- **The account is an Organisation account, so the closed-testing gate does
  not apply.** §9 previously left this open as "check which type yours is",
  and an earlier entry today flagged the 12-testers/14-day rule as a possible
  two-week block on the `production` track. It is not one: that rule covers
  personal accounts opened after 13 November 2023 only. §9 and the timeline
  table now say so, and the `production` track in `eas.json` is correct
  rather than aspirational.

### Still open
- **Reviewer credentials.** Signup is invite-only, so a reviewer cannot get in
  on their own. Play *App access* and App Store Connect both need a real
  account at **VKM** level, enrolled in at least one course and one community,
  that will still work months from now. **MANUAL ACTION** — it sets a
  password, so it is not something to script into the repo.
- **Play service account JSON** for `eas submit` (Play Console → Setup → API
  access → download to `mobile/google-play-service-account.json`, gitignored).
- **iOS** is unchanged: still needs an Apple Developer Program membership
  before a distribution certificate can be minted.
- **`assetlinks.json` still carries the debug key's SHA-256.** Once Play App
  Signing is enrolled, replace it with the fingerprint **Play shows** (App
  signing → App signing key certificate) — not the EAS upload key's — and
  redeploy the web app, or Android App Links stop verifying and every shared
  `app.uniklife.com` link silently opens in a browser instead of the app.

### Key files
- `docs/RELEASE_SIGNING.md` — leading warning, corrected order of operations,
  `keytool` scoped to sideload builds, track note corrected
- `docs/STORE_SUBMISSION.md` — §1.1 resolved, §9 marked N/A, checklist and
  timeline table updated

### Changed
- **First EAS production build of Uniklife for Android — `1.4.2 (207)`, an
  AAB on the `production` channel. Finished successfully** (22 min, artefact
  109 MB). Until now releases were APKs built locally and pushed to R2; this
  is the first artefact in the format Play accepts.

  The signing was **verified on the downloaded artefact**, not taken from the
  build log: `keytool -printcert -jarfile` shows a certificate minted
  2026-09-22 14:41 IST — one minute before the build started — valid to 2054,
  with SHA-256

  ```
  E7:13:93:D7:1E:F4:AB:06:DD:0A:52:C1:CE:71:E9:AD:36:BC:11:95:84:C5:7C:FD:1B:CF:16:01:9E:3A:EC:62
  ```

  That is not `CN=Android Debug`, and it is not the `FA:C6:17:45:…` debug
  fingerprint pinned in `public/.well-known/assetlinks.json` — which is the
  proof both that the debug-signing debt is genuinely retired for Play builds
  and that the assetlinks file is now stale. (The EAS key's subject DN is
  empty; that is EAS's default and Play accepts it, since Play App Signing
  re-signs for distribution and only the upload key's *identity* matters.)

### Fixed
- **`app.json` was two releases behind `build.gradle` and would have shipped a
  version that Play rejects.** The bare workflow reads its version from
  `build.gradle` (1.4.2 / 206), so `app.json` had been left at **1.2.91 /
  versionCode 192** without anything breaking. EAS production builds use
  `appVersionSource: "remote"`, remote versioning had **never been
  initialised**, and EAS seeds the first one from the *app config* — so the
  first build would have come out as versionCode **193**, below the 206 already
  in users' hands. Play rejects a lower versionCode outright, and the in-app
  updater compares the same number. Synced `app.json` to `build.gradle` before
  building; EAS then seeded from 206 and produced 207 as it should.
- **`expo-video` was registered twice in `plugins`.** Its config mods ran
  twice on every prebuild. Harmless while both copies were identical, which is
  exactly why it would not have stayed harmless.

### Blocked — needs credentials, not code
- **iOS could not be built.** `eas build -p ios` reached credentials and
  stopped: *"Distribution Certificate is not validated for non-interactive
  builds."* Minting one needs a signed-in **Apple Developer Program**
  membership (paid, and the account must exist first). There is also still no
  `mobile/ios/` directory — EAS would generate it by prebuild, so that part is
  not a blocker, but the certificate is. **MANUAL ACTION:** enrol, then run
  `eas build -p ios --profile production` *interactively* and sign in when
  prompted.
- **Neither store submission could run.**
  - Play: `eas.json` points at `./google-play-service-account.json` and **no
    such file exists anywhere in the repo**. **MANUAL ACTION:** create a
    service account in Google Cloud, grant it release permissions in Play
    Console, download the JSON to `mobile/` (it is gitignored — keep it that
    way). The API cannot create the *listing*, but it can make the first
    upload into one — see the correction further up this section.
  - App Store: `eas.json` still has `REPLACE_WITH_YOUR_APPLE_ID_EMAIL`,
    `REPLACE_WITH_APP_STORE_CONNECT_APP_ID` and `REPLACE_WITH_YOUR_TEAM_ID`.
  - The Play submit `track` was `internal`; set to `production` as asked. **It
    will be refused until closed testing is satisfied** if the developer
    account is a personal one created after 13 November 2023 — 12 testers
    opted in for 14 continuous days (§9 of `docs/STORE_SUBMISSION.md`).

### Security
- **EAS generated a brand-new upload keystore in the cloud for this build**
  ("Created keystore"), because the project had no EAS Android credentials.
  This finally retires the signing debt recorded against every release so far —
  those were signed with React Native's *public debug keystore*, which anyone
  can sign with. The consequence is the one that was always going to come with
  fixing it: **the AAB is signed with a different key than the sideloaded
  1.4.2 APK, so it is not an in-place upgrade.** Anyone running an R2-installed
  build must uninstall before installing from Play. That is the correct trade,
  but it is a one-time break and users should be told. The new keystore lives
  on EAS servers — **MANUAL ACTION:** back it up with
  `eas credentials -p android` → download, and store it somewhere durable;
  losing it means never being able to update the Play listing again.

### Key files
- `mobile/app.json` — version 1.4.2 / versionCode 206, duplicate plugin removed
- `mobile/eas.json` — Play submit track `internal` → `production`

Build: <https://expo.dev/accounts/uniklife01/projects/uniklife/builds/a372830d-2e9a-4e04-a723-520fe8febb39>

### Added
- **Venu Kalyan is now a real entity in the site's structured data, and the
  About page says who he is.** Searches for "Uniklife" kept resolving to
  unrelated companies with similar names, and the reason was that the brand had
  no human attached to it and not one confirmed social profile. The
  Organization schema now carries a `founder` Person node — name, job title,
  and the profiles he actually posts from — joined back to the organisation by
  `worksFor`, so the two form one graph rather than two unconnected blobs.

  Every URL was fetched and read before being listed, not merely checked for a
  200: Facebook in particular answers 200 for pages that do not exist. The
  confirmed set is `venukalyan.com`, YouTube `@venukalyan`, LinkedIn
  `venukalyan01`, Instagram `venukalyan01` and Facebook `venukalyan01` for him;
  `uniklife.com`, `facebook.com/uniklife01` and the `t.me/UnikLife` channel for
  the brand. The two lists are kept apart on purpose — putting a person's
  accounts on an Organization tells Google the man and the company are the same
  thing, which is the exact confusion the markup is there to resolve.
- **The About page and the FAQ now describe him properly** — business growth
  strategist based in Hyderabad, Osmania University, the Unik Life Group,
  teaching in Telugu and English, and the cities the workshops have run in —
  with his profiles listed under the section so a reader can verify it. A new
  FAQ answer, *"Where can I follow Uniklife?"*, names the official accounts so
  that anything else using the name is visibly not us. Added to both the web
  and mobile copies of `legal-content.ts`. Still no prices anywhere.
- **The SEO admin can now edit the fields the last two sessions added.** The
  Google Maps link and coordinates were wired into the page and the schema but
  had no form controls, so they could only be changed in the database; the
  founder fields would have had the same problem. All five are on the form now,
  and the address became a textarea because it is several lines on the page and
  in `PostalAddress`, and a single-line input was silently flattening it.

### Fixed
- **The Organization schema was emitting `geo` inside `contactPoint`**, where
  it is not a valid property. Introduced earlier the same day: the edit that
  added coordinates matched `telephone: seo.orgPhone` with a replace-all, and
  that line appears twice. A validator flags the invalid node and a knowledge
  panel can drop the whole block, so this was quietly costing the markup the
  thing it was added for.

### Not done, deliberately
- **`orgLegalName` was left as "Uniklife".** Research turned up *Kalyans Unik
  Life (OPC) Private Limited* (CIN `U74999TG2017OPC116269`, RoC-Hyderabad) —
  but the MCA register shows it **struck off**. Publishing it as the legal name
  in schema and in store listings would assert a company that no longer trades,
  which is a claim a reviewer can check. **MANUAL ACTION:** confirm the current
  registered entity and set it in Admin → SEO.
- **"United Business Mastery"** appeared in one secondary source for UBM.
  `venukalyan.com` — the primary source — says **Ultimate** Business Mastery,
  so the existing copy stands.

### Key files
- `src/lib/seo.ts` — `orgFounderName`/`orgFounderJobTitle`/`orgFounderSameAs`
  settings, `founderJsonLd()`, confirmed `orgSameAs` defaults, `contactPoint`
  fix
- `src/components/admin/seo-admin.tsx` — map URL, coordinates and founder
  fields; address as a textarea
- `src/app/(public)/about/page.tsx` — `PROFILES`, expanded "Who runs it"
- `src/lib/legal-content.ts`, `mobile/lib/legal-content.ts` — founder answer
  expanded, "Where can I follow Uniklife?" added

No migration. Verified: `tsc --noEmit` clean, 20/20 tests, `npm run build`
clean, and the `#founder` Person node confirmed present in the prerendered
output rather than only in the source.

### Changed
- **`docs/STORE_SUBMISSION.md` re-checked against current store rules**, using
  Google and Apple documentation rather than memory, because both moved this
  year. Three substantive corrections:

  - **Apple wants 1320×2868 iPhone screenshots**, not the 1290×2796 the doc
    had. That was the older 6.7″ spec; Apple now takes only the largest
    display in each family and rejects sizes that are merely close.
  - **A privacy manifest is mandatory and this repo has none.**
    `PrivacyInfo.xcprivacy` was missing from the doc entirely. Apple’s binary
    analysis checks for it at submission, so its absence is an upload-time
    rejection, not a review note. It matters here because Expo pulls in
    several “required reason” APIs — file timestamps, `UserDefaults`, disk
    space — and the app-level manifest must agree with the Play Data Safety
    answers, since they describe the same collection to two stores.
  - **Target API 36 is now the Play requirement** for new apps and updates,
    and the APK already reports `targetSdkVersion 36`, so that one is met.

  The closed-testing rule is now stated precisely: 12 testers for 14
  consecutive days, where “opted in” means installed and not merely invited;
  personal accounts created after 13 Nov 2023 only; it was 20 until Dec 2024,
  so older guides mislead; production review is 7 days or less.

  **All ten store URLs verified 200 signed out on `app.uniklife.com`**, in a
  table marking which store requires which. `app.uniklife.com` is the address
  to use in both consoles — `uniklife.dev` serves the same app but is the
  Worker origin, not the published address.

  A dated requirement-check table and the source links close the document.
- **The tracker is switched off on web and in the app, behind a staff toggle.**
  `surface.tracker` in `platform_features` is now `global_enabled = false`,
  which hides it everywhere the moment the entitlement resolves — no rebuild
  needed to turn it back on. Admin → Plan features is the switch, and it
  governs web and the app together.

  **It is now opt-in rather than opt-out, and that is the substantive change.**
  Every other surface follows this codebase’s “absent reads as on” rule, which
  is right for a shipped feature — a phone in a tunnel should not lose the
  marketplace. A held-back feature is the opposite case: “we could not ask the
  server” has to resolve to HIDDEN, or the tracker reappears on every offline
  launch and every failed resolve, which is exactly when nobody is watching.
  `surfacesOf()` on both sides now reads it with `actionOn` instead of
  `sectionOn`.

  The two gates also lost their `surfaces.ready &&` guard. Blocking only once
  ready meant the section rendered for a beat on every load and then vanished
  — a flash of a feature that is supposed to be off. `false` is the right
  answer before the resolve lands as well as after it.

  Verified against the live resolver: `surface.tracker` reports `false` while
  `surface.learning` still reports `true`, so the switch is doing the work and
  not something broader.

  Shipped both ways: **1.4.2 (206)** published to R2 with the manifest and the
  previous APK pruned, and the same change pushed as the **first OTA update**
  (runtime 1.4.0, group `5dc69fe7`) so devices already on 205 get it without
  downloading 157 MB.
- **Release 1.4.1 (205) published — and the release convention written down.**
  The manifest now advertises 205, the previous APKs were pruned from R2, and
  a device on 204 is offered the update.

  The convention, recorded in the script header so it is not a judgement call
  each time: a release is ONE command that uploads, **removes the previous
  APK**, and publishes `system_settings.app_update`. Uploading without
  publishing is not a release — R2 is storage, the manifest is what the app
  reads. Builds 200 through 204 went to R2 with the manifest left on 199, so
  six APKs existed that reached nobody while Settings correctly reported the
  device was current. That read as a broken updater and was not one; nothing
  had been released. `--no-manifest` now documents itself as for hand-testing
  only.

  Consequence worth knowing: the prune deleted 1.3.0 through 1.4.0 from R2.
  Only the advertised build is kept, so there is no rollback artefact — a
  rollback means rebuilding from source.
- **The phone tracker is one programme with four jobs, instead of four
  different toys.** Today opens with the date, the day number, the streak and
  one ring. The week is a row of days. Each habit is a row: a check on the
  right for a simple habit, the counter (steps, water, workout, pages,
  journal) under the ones that need it. The first unfinished habit is marked,
  not copied into a second card. The 90 days are a calendar — a week is one
  row of seven — and tapping a day opens it. Coached weeks are a strip, and
  the tasks for the week you picked sit directly under that strip. Ranks open
  with where you stand and how far the next person is, then the list.
- **The tracker stays a VKM tool.** The menu on the phone and the sidebar on
  the web only offer it once the member has reached VKM. Opening the screen
  below that level shows a lock. The phone's session never loaded
  `uniklife_journey`, so the level check had nothing to read and the lock
  could not close — the profile fetch now includes it, and the screen waits
  until that profile exists before it decides.
- **Admin → Tracker is a coaching desk.** One tab bar (the queue no longer
  draws the same tabs again, which could disagree with the tab you had
  pressed). Each proof is a card: who, which day or week, their note, the
  files, then approve or send back. Sending back requires a note. Members
  can be searched and show the day and week they are on. Programme settings
  are grouped into name, length, points, daily targets and the cohort, and
  the week plan is grouped by phase.

### Key files
- `packages/tracker-ui-native/src/{mission,habit-screen,path-screen,progress-screen,leaderboard-screen,widgets,primitives}.tsx`
- `mobile/app/tracker/index.tsx`, `mobile/lib/tracker.tsx`, `mobile/lib/use-member-level.ts`, `mobile/providers/session-provider.tsx`, `mobile/components/home-menu-sheet.tsx`
- `src/lib/nav.ts`, `src/components/layout/sidebar.tsx`, `src/components/admin/tracker-admin.tsx`
- `packages/tracker-admin-web/src/{review-queue,participants,program-editor}.tsx`
- `packages/tracker-ui-web/src/theme.tsx`

### Security
- **Anyone on the internet could rewrite the live payment-gateway
  configuration.** This project's default privileges grant `SELECT/INSERT/
  UPDATE/DELETE` on every new relation in `public` to `anon` and
  `authenticated` — the trap migrations 0193 and 0216 already documented for
  tables. On a table that is harmless: RLS is what actually decides. On a
  *view* it is not, because the view is owned by `postgres`, which owns the
  underlying tables, none of those tables set `force row level security`, and a
  view without `security_invoker` therefore executes as the owner with RLS
  skipped. A single-table view with no join is also auto-updatable, so the
  inherited write grants were live.

  `payment_gateways_public` and `ai_personas_public` hit all four conditions.
  Proven on the live database in a rolled-back transaction as the `anon` role —
  an unauthenticated request carrying nothing but the publishable key —
  `update payment_gateways_public set name = name || '_pentest'` returned
  `Razorpay_pentest`. That is enough to disable every gateway, flip
  `is_default`, or point checkout's `public_key`/`merchant_id` somewhere else.

  The 2026-09-18 audit looked at these two views and recorded them as safe
  because their columns carry no secrets. That read was right and is unchanged;
  what nobody asked was whether the view could be written *through*.

  Migration `0238` revokes every write privilege on every view in `public` from
  both roles, and leaves each view's `SELECT` exactly as it was, so no read path
  moves and nothing in the web or mobile client changes.
  **Applied to the live database and re-verified** — the same statement that
  succeeded before the fix now returns `42501: permission denied`, and every
  anon read through those views still works.

- **The storage gateway never checked what was being uploaded.** It checked who
  was asking and how big the file was, and nothing else: the declared `kind`
  was never compared against the file, no media type or extension was
  validated, and `file.type` — a string the client picks — was written straight
  through as the stored object's `Content-Type`. Any signed-in member could
  therefore PUT an `.html` file declared as `text/html` and have the media
  domain serve it back as a live page under the platform's own branding. The
  browser file pickers only offer real media, but the picker is the client, and
  the client is not a control.

  `supabase/functions/storage/index.ts` now vets every upload server-side
  against a per-`kind` allowlist that mirrors what `src/lib/media-upload.ts`
  already tells the browser, so nothing a real user can do through the UI is
  newly rejected. Three things happen that the client cannot do for us: the
  stored extension comes from the allowlist rather than the uploaded filename,
  the stored `Content-Type` is the one the server picked, and formats with a
  reliable signature are sniffed from the first 16 bytes so a renamed
  executable does not become a `.jpg` because it says so. Rejections return
  415. Applies to the public R2 path and the private Locker path alike.

  Verified against 17 cases covering real JPEG/PNG/WebP/HEIC/SVG/GIF/MP4/WebM/
  PDF/XLSX-with-empty-mime/CSV uploads and HTML-as-image, HTML-renamed-to-jpg,
  EXE-as-doc, EXE-renamed-to-pdf, video-in-an-image-slot and SVG-in-a-doc-slot
  rejections — all 17 behave correctly. **Deployed.**

- Stored object names now carry exactly one extension, and it is the server's:
  `shell.php.jpg` lands as `{uuid}-shell-php.jpg`. Neither form could traverse
  (the key is always `{category}/{id}/…` and `sanitizeName` drops slashes), but
  a double extension is the kind of thing that goes wrong later, on whatever
  serves it next.

### Removed
- **Dead-code audit across the platform — 59 files and 41 exports gone, with
  nothing else touched.** Method matters more than the count here, because
  the first pass was wrong.

  Running `knip` with no configuration reported **366 unused files**, among
  them `mobile/app/settings.tsx`, `public/sw.js` and `scripts/publish-apk.mjs`
  — a live route, the service worker and the release publisher. It does not
  understand Expo Router file-based routing or scripts invoked from the CLI.
  Acting on that output would have broken the app. A `knip.json` now
  describes the real entry points (Next conventions, scripts, the service
  worker) and the sibling projects that are not part of the web workspace;
  the configured run reported 17 files, every one of which was then verified
  by hand before deletion.

  **Removed — 17 source files**, in three dead clusters and six singles:
  `locker.ts` + `locker-panel.tsx`; `video-config.tsx` + `video-player.tsx`;
  `messenger-dock.tsx` + `chat-popout.tsx`; and `free-access.ts`,
  `razorpay.ts`, `user-flags.ts`, `community-detail.tsx`, `payment-marks.tsx`,
  `business-hours-editor.tsx`, `create-fab.tsx`, `floating-ai.tsx`,
  `global-search.tsx`, `booking-modal.tsx`, `recommend-screen.tsx`. The
  clusters mattered: each was files importing only each other, so a
  per-file grep showed them as referenced and only tracing the graph showed
  them as dead.

  `free-access.ts` and `user-flags.ts` looked used because
  `mobile/components/free-access-banner.tsx` imports `@/lib/free-access` —
  but mobile maps `@/*` to `mobile/*` and has its own copy. The web
  banner that once used these had already been deleted.

  **Removed — 42 committed screenshots** (`.tmp-login-audit/`) and four
  stray root files: `_ui-audit.mjs`, `_verify.mjs` and `.verify-admin-ui.mjs`
  (one-off Playwright scripts, one still hardcoding a previous session's
  temp path, none of them referenced and `playwright` is not even a
  dependency), plus `unikbiz-feed-qa.png` and `in.svg` — the pristine
  Simplemaps source whose processed copy is already committed at
  `public/auth/india-map.svg`. All were tracked, so all are recoverable from
  history.

  **`src/components/admin/data.ts`: 281 lines to 141, 52 exports to 16.** It
  had accumulated mock rows for panels that have since gone DB-backed —
  each array emptied to `[]` and left behind with a `@deprecated` note
  rather than deleted, so the file read as a data source while supplying
  nothing. Rewritten rather than pruned, because several of the
  "unused" types were the annotations on the constants that stay
  (`DbTable` types `DB_TABLES`, `Txn` types `TRANSACTIONS`) and removing
  them by name would have broken the file.

  **Dependencies:** dropped `@iconsroom/react` and `ionicons` (zero
  references anywhere). Declared `sharp`, which six build scripts import and
  which was only present transitively — `npm ci` on a clean machine would
  have failed the icon and OG-image scripts.

  **Two findings that stopped a removal, both worth recording:**

  - `read-excel-file` was reported as an unused dependency. It is loaded by
    `admin/user-import.tsx` through a **dynamic** `await import(...)`, which
    neither knip nor a plain grep sees. Removing it would have broken the
    bulk user import at runtime with no build error. Kept.
  - `tailwindcss` was reported as an unused devDependency. It is pulled in
    through `@import "tailwindcss"` in `globals.css` via the PostCSS plugin.
    Kept.

  **Deliberately not removed: the remaining 191 unused exports.** They are
  scattered across 62 live files, 27 of them a single symbol, and the two
  biggest concentrations are `ui/icons.tsx` (27 — a design-system barrel,
  where unused re-exports are intended surface) and `lib/store.ts` (25).
  Unused exports inside a live file are tree-shaken out of the bundle, so
  the runtime benefit is nil, while each one needs its own check for dynamic
  and string-keyed use — exactly the check that saved `read-excel-file`. The
  `plans.ts` → `monetization.ts` → `monetization-admin.tsx` chain (1,431
  lines) was traced on the theory it died with subscriptions in September;
  `MonetizationAdmin` is still rendered by `sections.tsx` and gated on
  `finance.view_revenue`, so it stays. `knip.json` is committed, so
  `npx knip` re-runs this audit whenever it is worth another pass.
- **The in-app APK updater is gone, which unblocks the Play submission.**
  `REQUEST_INSTALL_PACKAGES` is removed from `mobile/app.json` and from the
  native `AndroidManifest.xml`, and `downloadAndInstall()` — which fetched the
  release from R2 and handed it to the system package installer via
  `INSTALL_PACKAGE` / `ACTION_VIEW` — is replaced by `openStoreUpdate()`, which
  opens the Play listing.

  This was blocker §1.2 in `docs/STORE_SUBMISSION.md`. Google Play's Device and
  Network Abuse policy requires apps distributed through Play to update through
  Play; the permission is granted only to apps whose core purpose is installing
  software, and declaring it on a community app triggers a manual review it
  does not pass.

  **Nothing is lost by removing it.** The self-updater compares `versionCode`
  within a single package, and the package was renamed from `com.unikbiz.app`
  to `com.uniklife.app` before any store release — so to Android these are two
  different apps, and no existing install could ever have been offered the new
  build regardless. Everyone reinstalls once; Play updates them after that.

  The *check* is untouched: `checkForUpdate()` still drives both the "update
  available" prompt in Settings and the force-update gate in `app-gate.tsx`.
  Only the action changed. That mattered more than it looks — when the gate is
  showing with `forceUpdate`, its button is the only way out of the app, so
  `openStoreUpdate()` tries four targets in order (the `market://` scheme,
  the configured store URL, the https Play URL, then the release URL as a last
  resort for a direct-APK build) and only reports failure when every one of
  them throws. The download-progress bar and its styles went with the
  downloading.

- **Release signing is wired up, short of the key itself.**
  `mobile/android/app/build.gradle` now registers a `release` signing config
  read from `android/keystore.properties` and uses it when present, falling
  back to the debug key when absent — so a fresh clone and CI without the
  secret still build, while a real key is picked up automatically once it
  exists. `keystore.properties` and `*.keystore` are gitignored (explicitly, so
  the rule survives anyone un-ignoring the native project), with `debug.keystore`
  exempted.

  `docs/RELEASE_SIGNING.md` (new) has the single `keytool` command, the
  properties file to write, how to verify with `gradlew signingReport`, why the
  backup matters, and the `assetlinks.json` fingerprint that has to be replaced
  after enrolling in Play App Signing.

  **The key itself is deliberately not generated here.** It sets a password and
  commits the project to an identity that, without Play App Signing, can never
  be changed — that is a decision with a person's name on it, not a build step.

### Fixed
- **/about’s main call to action promised something the next screen refuses.**
  “Create a free account” pointed at /signup, which correctly tells visitors
  registration is invitation-only — so the page’s primary button existed to
  be turned down. It is **Request an invite** now, and the secondary changed
  from “Contact us” to **Sign in**, so the two buttons match the two people
  who reach that page: someone who wants in, and a member who already has an
  account.

  “Request an invite” rather than a second “Contact us”: the page already had
  that label, and a primary that duplicates the secondary wastes the slot.
  Both still land on /contact — there is no invite-request flow, and a form
  that emails the same inbox would be more moving parts for the same outcome.

  Checked while there, and **/signup itself is fine**: `signup-card.tsx` shows
  an invitation-only panel once the flag resolves and a “checking whether
  registration is open” state before it, so there is no flash of a form that
  cannot succeed. The static prerender contains the form markup, which is
  what made it look broken from `curl`.
- **/about still said Uniklife was `unikbiz.com`.** The disambiguation
  paragraph — the one written specifically so search engines attribute the
  brand correctly — was naming the old domain. Now `uniklife.com`. Swept all
  eight public pages afterwards: no `unikbiz` anywhere a visitor can read.

- **Banners were cropped against the sizes the admin asks for.** Reported
  from use, and the arithmetic backs it up.

  **Home promo strip.** Both renderers set a fixed `height: 160` on a
  full-width element, so the rendered aspect followed the viewport while the
  upload hint said 1500x500 — a fixed 3:1. `object-cover` then cropped a
  correctly-sized banner by a different amount on every screen: 27% at 350pt,
  19% at 390pt, 25% at 600pt, 50% at 720pt. Nothing composed to the edges of
  that canvas survived. `SHOWCASE_BANNER` now carries a real `aspect` and the
  renderers shape by ratio, clamped between 120 and 200px so it stays sane at
  both extremes. Crop at every width tested: 0%.

  **Event banner.** The event admin states 1600x900 (16:9) and validates
  uploads against it, then the surfaces drew it at other ratios entirely:
  16:10 on the card (10% lost), and `aspect-square` on desktop detail and in
  the admin list — a 16:9 image in a 1:1 box loses **44% of its width**, so
  anything near the left or right edge vanished on the page the banner exists
  for. All three are 16:9 now, which also makes the admin list an honest
  preview of what a member sees.

  Feed-promo showcase cards were already coherent (5:3 spec, 5:3 render) and
  were left alone.
- **Week tiles captioned themselves.** A tile showing a large "2" also wrote
  "Week 2" underneath it. The caption now only appears when it says something
  the number cannot — Done, In review, Redo — and renders nothing otherwise.

- The zigzag amplitude on the 90-day tab derives from `SPACE.screen` instead
  of a hard-coded `32`, which had assumed the old 16pt padding. **This fixed
  no visible bug** and is recorded as robustness, not a fix: checked at widths
  from 240 to 768, the `-12` margin absorbed the 4pt difference everywhere, so
  nothing ever overflowed. Worth correcting so it cannot drift the next time
  the padding moves, worth not claiming as a defect.
- **Program tab: every phase rendered three tiles and one full-width slab.**
  The week grid was `width: "31%"` with `flexGrow: 1` inside `flexWrap`.
  Three tiles fill a row; a fourth wraps alone and `flexGrow` then stretches
  it edge to edge. Every phase in this programme is exactly four weeks, so
  every phase drew three tiles plus a full-width bar with a padlock floating
  in the middle — four times down one screen. Found from a device screenshot;
  reading the code I had walked past it twice. Four across in one row now,
  each tile flexing, and a longer phase wraps to tile-sized cells because
  nothing grows.

- **The same habit was drawn twice on Today.** "Up next" promotes the first
  incomplete habit to the top, and the section below listed it again — two
  identical cards with two "Mark done" buttons, adjacent, with nothing to say
  whether they did the same thing. The promoted habit is filtered out of its
  section now. The count still includes it, because "Body 0/4" describes the
  habits you have and not the cards drawn below; dropping to 0/3 would be a
  lie about the day.

- **Phase banners were full-bleed slabs.** Solid blue, then solid teal, then
  solid orange, each as loud as the content beneath, three deep on one screen
  — the eye went to the headings rather than to the week you are on. Now a
  14% tint with a colour bar down the leading edge: still instantly
  identifiable, a fraction of the weight. Also drops the caption under each
  padlock ("Locked" under a lock icon, seven times) and "Week 3" under a
  great big 3; the screen reader still gets the full state.
- **The in-app update button was a dead end on every build not yet on Play,
  and I put it there this morning.** Replacing the APK self-updater with
  `openStoreUpdate()` left a candidate list — `market://`, then the store URL,
  then the release URL — on the assumption that a failed `openURL` falls
  through to the next. It does not. **`market://` opens the Play app
  successfully even when the listing does not exist**; Play simply shows
  "item not found". So the promise resolved, the function reported success,
  and the release URL was never reached. Reported from a real device: the
  Apps-and-update page offered nothing usable.

  The destination is now chosen by a fact rather than by which URL happens to
  open — `mobile_app.androidOnPlay`, default **false**. While false the
  button hands the APK URL to the **browser**, which downloads and installs
  it. That needs no `REQUEST_INSTALL_PACKAGES` in this app, because the
  browser holds it — so direct R2 delivery works again AND the build stays
  publishable on Play, which is the combination the original change gave up
  on. Flip the flag to true the day the listing goes live.

  Second cause of the same report, and the expected one: the manifest
  advertised 199 while the device had 200 installed, so the app correctly
  said it was current. That is what not publishing the manifest means.
- **The planner's guardrails contradicted the platform's own researched
  policy, and the document won.** Written first from memory, the bands capped
  courses at 30% against a researched ceiling of **50%** (§1.1) and events at
  15% against **20%**, defaulted the cookie window to 30 days rather than the
  documented **60**, and applied no rupee cap at all where §1.1 specifies a
  **₹10,000** default. All four corrected against
  `docs/AFFILIATE_MARKET_RESEARCH.md`, which is sourced where the code was not,
  and a note added at the band definition saying which wins when they diverge.

- **The minimum payout hold would not have cleared the refund window.** The
  floor was 21 days only after this was caught — it was 7, and the published
  refund policy gives **14 days** on a paid course
  (`src/lib/legal-content.ts` §2). A hold shorter than the refund window lets
  an affiliate draw commission on a sale that is still refundable, leaving the
  platform to refund the buyer and then chase the affiliate for money already
  paid out. That is the most common way these programmes leak, and it was one
  line of config away from being the default.
- **Every public page except two shares with no image, and the two exceptions
  were the wrong way round.** Found while verifying the origin switch:
  `/about` and `/contact` each declare their own `openGraph`, and a page-level
  `openGraph` **replaces** the root layout's object rather than merging into
  it — so both shipped with no `og:image` or `twitter:image` at all, while
  `/privacy`, `/terms`, `/refund` and `/delete-account`, which declare no
  `openGraph`, correctly inherited one. `/about` is the entity-anchor page,
  written specifically to be crawled and shared. Both now name the image
  explicitly, with a comment at each site saying why it has to be repeated.

- **The store URLs in code still pointed at the pre-rename package.**
  `storeUrlAndroid` in `src/lib/mobile-config.ts` read
  `?id=com.unikbiz.app` — the package that will never exist on Play — and
  `storeUrlIos` was the `app/unikbiz` placeholder on both web and mobile. These
  are the offline fallback behind "Rate us" and the update prompt; the live
  `system_settings.mobile_app` copy was corrected earlier the same day, but a
  device that had not yet fetched settings would have used these.

- **Referral invite links fell back to `https://unikbiz.com`.**
  `mobile/lib/referrals.ts` reads three `EXPO_PUBLIC_*` variables and then
  defaulted to the old origin, so with none of them set — which is the state of
  the current build — every invite a member sent carried the old domain.

- The account-deletion page told people to "Sign in to Uniklife (mobile app or
  unikbiz.com)". That page is the URL Google Play requires for data deletion
  and a reviewer reads it, so the stale hostname mattered more there than
  anywhere else.
- **The live mobile-app settings still pointed at the old brand, and would have
  overridden every code change above.** `system_settings.mobile_app` is what
  the Expo app actually reads; the constants in `mobile-config.ts` are only the
  offline fallback. It held `supportEmail: support@unikbiz.com`, so the shipped
  app would have shown the old address regardless of the edits.

  Worse, and caught only because the email work went looking: **`storeUrlAndroid`
  pointed at `?id=com.unikbiz.app`** — the pre-rename package. That is the URL
  behind "Rate us" and the store-update prompt, so on launch day every one of
  them would have opened a Play listing that does not exist. `storeUrlIos` was
  the matching `apps.apple.com/app/unikbiz` placeholder, and
  `maintenanceMessage` still read "We're upgrading Unikbiz."

  All four corrected on the live database.

- The Help Center URL inside the support section of the legal content pointed
  at `unikbiz.com/content/help/getting-started`. It now points at
  `lms.uniklife.com`. Worth catching before review: a store reviewer reading
  the privacy policy follows these links.
- **A clean Android build ran out of heap.** `org.gradle.jvmargs` was
  `-Xmx2048m`, which every incremental build was fine with because only the
  changed dex is re-merged. Wiping the Gradle caches to clear the old package
  name forced a **full** merge and D8 died with `OutOfMemoryError` on
  `mergeExtDexRelease`. Raised to 6g on a 31.5 GB machine; the old daemon has to
  be stopped for a new value to take effect.

  That was the third of three different failures in a row on this build, and
  the first two were the same stale-package error: Expos autolinking
  regenerates `ReactNativeApplicationEntryPoint.java` with the application
  package, and it kept coming back as `com.unikbiz.app` from Gradles cached
  execution state. Deleting the generated sources was not enough — the caches
  had to go. **A package rename needs `.gradle` and `build` removed, not a
  `clean` task.**

- **The light and dark wordmarks were swapped, so both were invisible.** I paired
  them by the colour of their ink; the convention in this codebase is the
  *theme the file is shown in*, which is the opposite pairing:
  `uniklife-wordmark-light.png` renders under `dark:hidden` / `!isDark` and so
  needs BLACK lettering, and `uniklife-wordmark-dark.png` renders under
  `dark:block` / `isDark` and needs WHITE. I had shipped white lettering to the
  white page and black lettering to the navy one.

  The intermediate files are now named for their ink (`wordmark-ink-black.png`,
  `wordmark-ink-white.png`) and the generator documents the crossover, so the
  two namings cannot be confused again. Verified by measuring the average
  luminance of the opaque lettering in each output rather than by reading the
  mapping: all four files, web and app, now match the theme they serve, and the
  two live on `lms.uniklife.com` were re-checked after deploy.

  The OG card and Play feature graphic keep the white lettering — they sit on
  navy, so that was right either way.

- **`storeUrlAndroid` still pointed at `com.unikbiz.app`**, which would have sent
  anyone tapping "rate the app" to a Play listing that will not exist.

### Changed
- **The Worker serves `uniklife.dev`, and the proxy no longer routes through
  `unikbiz.com`.** The serving chain was app.uniklife.com (Cloudflare Pages
  proxy) → unikbiz.com (Worker custom domain) → the Next.js app, so the old
  brand sat in the middle of every request.

  `uniklife.dev` was attached to the same Worker as a second custom domain —
  additive, so both answered while the change landed — then `lms-proxy`s
  ORIGIN moved to it and the Pages project was redeployed. Verified after:
  app.uniklife.com, lms.uniklife.com, uniklife.dev and unikbiz.com all serve
  200, and the page delivered through the proxy names only `api.uniklife.dev`
  and `storage.uniklife.dev`.

  `unikbiz.com` is still attached to the Worker deliberately, exactly as
  `storage.unikbiz.com` is still attached to the R2 bucket: anything still
  calling either keeps working, and nothing new is minted on them. Detach both
  once you are satisfied nothing references them.

  The Worker itself is still NAMED `unikbiz`. A name is not a domain —
  renaming it in `wrangler.jsonc` deploys a SECOND Worker and leaves the first
  running with the custom domains still bound to it, so it is a migration
  rather than a rename and it is not worth the risk for a string nobody sees.
- **The Supabase API moved to `api.uniklife.dev`, and the old hostname is
  gone.** Supabase allows one custom hostname per project, so this was a
  replace: `api.unikbiz.com` stopped resolving the moment the switch landed,
  which took the deployed web app and every built APK with it.

  Updated and redeployed: `.env.local`, `mobile/.env`, and the CSP
  `connect-src` in `next.config.ts` — where the project default
  `tbajavepfxxgncnfunvz.supabase.co` is kept alongside the custom domain on
  purpose, because it is the one host Supabase always serves and therefore
  the fallback if a custom domain is ever moved again. Web deployed and
  verified: `app.uniklife.com` serves 200 and its HTML now names
  `api.uniklife.dev` only.

  **Gradle shipped a stale JS bundle and nearly hid it.** APK 204 built
  clean, reported success, and still contained `api.unikbiz.com` — Gradle does
  not track `.env` as an input to the bundle task, so it skipped re-bundling
  and reused the previous one. Nothing in the build output said so; the only
  way to catch it is to read the host out of the APK itself. Clearing
  `app/build/generated/assets/react` forces the re-bundle. **Check the binary,
  not the build log, after any env change.**

  Release **1.4.0 (204)** on R2, verified byte-for-byte, with
  `api.uniklife.dev` confirmed inside `assets/index.android.bundle`.
- **Media now serves from `storage.uniklife.dev`.** Attached as an R2 custom
  domain on the `unikbiz-media` bucket, waited for SSL and ownership to reach
  active, then moved the setting and the five stored URLs together.

  `storage.unikbiz.com` was deliberately LEFT attached to the same bucket.
  Both hostnames serve the same objects, so anything still holding an old URL
  — a cached page, the APK in someone hand, a link in a delivered email —
  keeps working. Nothing is minted on it any more. Detach it only once you are
  sure nothing references it.

  Verified after: zero `storage.unikbiz.com` URLs left in any text column, and
  all five migrated images fetched 200 from the new host — avatar, business
  logo, post media, event cover, course cover. The preconnect hint in
  `layout.tsx` moved with them.
- **CSP now permits `https://*.uniklife.dev`**, ahead of the media domain
  move. The allowlist has to include the new host BEFORE
  `storage_settings.r2_public_base_url` points at it, or the first upload
  after the switch is blocked by the browser with a console error and nothing
  to suggest the cause is a header. Harmless while unused.
- **Tracker habit boards: two of them were broken at their own defaults.**

  **Water.** Eight fixed 38pt dots plus seven 8pt gaps is 360pt. A card on a
  320pt screen has about 244pt of inner width, so the standard eight-glass
  goal wrapped onto two rows — the board looked broken at exactly the target
  it ships with. The dots flex now, so the row fits any width and any goal,
  and past ten glasses it falls back to a bar with add/remove chips rather
  than rendering dots thinner than a fingertip. The progress bar that used to
  sit above the dots is gone: two readouts of one number is not more
  information, it is more to parse.

  **Reading.** The segment bar drew one segment per page. At the 10-page
  default that looked deliberate; at a 40-page target it is forty flex
  children a few pixels wide, so the board silently got worse the more
  ambitious the member was. It is ten segments now — deciles of progress —
  so it looks the same whatever the target is and each stays a real touch
  target.

  Writing tests for those deciles caught a third bug: `Math.round` filled all
  ten segments at **38 of 40 pages**, so the bar said finished while two pages
  were still unread. A plain floor would have been worse in the other
  direction — nothing lights for the first three pages of a forty-page
  target, telling someone who just read that it did not count. The rounding is
  asymmetric now: the tenth segment is reserved for genuinely complete, any
  progress at all lights the first, everything between rounds up. Verified
  across 10 cases.

- **The type and shape scale is now actually adopted, not just defined.**
  87 uses of `SPACE` / `RADIUS` / `TYPE` across the package, and the counts
  that matter are all zero: **no `fontWeight: 800` or `900` anywhere** (21
  style spans swept, display figures to 700 and everything else to 600 — at
  13px the difference between 600 and 800 is not emphasis, it is mud), and
  **no 2px borders left**. Radii are tokens except where the value is
  genuinely half the width of a circle.
- **Tracker: the shared skeleton is now actually used.** `ScreenHeader`,
  `HeroCard` and `SectionLabel` already existed in `primitives.tsx`. Two of
  four tabs used the header, one used the section label, and **`HeroCard` was
  used by nothing at all** — every tab hand-rolled its own opening instead.
  That is the literal mechanism behind "three tabs feel like three apps": the
  shared components were written and then not adopted.

  All four tabs now open with the same three lines — eyebrow, title, sub —
  and Today leads with the shared hero.

  **A real cramping bug went with it.** Today's hero put a 68pt mascot AND a
  72pt ring on either side of the flexible text. On a 320pt screen that left
  the headline about 70pt to live in, so a three-word sentence wrapped to four
  lines. Two fixed visuals flanking flex text is the squeeze. There is one
  visual now — the ring — the three stat chips that floated above the card
  with nothing tying them to it moved into its meta row, and the mascot keeps
  its place as the tab's signature in the header's right slot at 44pt, where
  it has its own column and crowds nothing.

  `MetaRow` wraps and lets each cell shrink, because three stats and a long
  label used to push the last one off the card at 320pt.

- **`CheckOrb` is `DoneButton`.** The name described a round tick it stopped
  being long ago — it has been a full-width bar for as long as anyone can
  remember. It also says **"Completed · undo"** now rather than just inverting
  to green: a filled bar reads as a status and gave no hint that pressing it
  again was allowed. Uppercase 800 became sentence case at 600; shouting was
  doing work that colour and position already do.

- **One entrance animation instead of four.** There were four stagger recipes
  across five files — `i * 24` capped at 200 over 220ms, `i * 30` capped at 150
  over 240ms, `index * 40` capped at 160 over 260ms, and a bare 300ms fade.
  Nobody sees a 20ms difference in isolation, but moving between tabs you feel
  that the app is not one thing, and the longest made the last card in a list
  arrive a quarter-second after the first, which reads as jank rather than
  polish. `useEnter()` is the single recipe, capped at the 120ms the plan sets,
  and it returns `undefined` under reduced motion — so every caller gets the
  accessibility behaviour without having to remember it. Two now-dead
  `useReducedMotion` calls went with it.
- **Tracker (Expo): one ruler for all four tabs.** The brief was that it is
  cramped, misaligned and unstructured. The cause is named in the app's own
  audit — "800/900 everywhere, 12-32px mix", "gaps 10-22 mix", "radius 24,
  3-5px bottom border". Four tabs each invented their own numbers, so nothing
  lined up with anything else even where no single view was wrong.

  `SPACE`, `RADIUS` and `TYPE` now define that ruler in `primitives.tsx`, and
  the shared stylesheet is rebuilt on it: hairline borders and a 1px shadow
  instead of a 2px outline with a 4px base, one 12/14/18 radius scale instead
  of 8/10/12/13/14/16/20/22/24/36, and a type scale where weight is carried
  by size and colour rather than by 800 on every element.

  **The press model changed with it.** `ChunkyPress` sank the button into a
  solid darker base — the Duolingo 3D block. It now dips 2% and springs back.
  Same immediacy, no toy edge, and it stops reserving `depth` pixels of border
  on every button, which is part of why buttons sat unevenly beside anything
  that was not one. `depth` still works for a caller that wants it; it just
  defaults to 0. Nineteen hard-coded thick borders across five files went the
  same way. The mascot's mouth is the one `borderBottomWidth` left, and it is
  a mouth.

  `s.rowText` (`flex: 1, minWidth: 0`) is the direct fix for the squeeze: a
  long habit title or member name with no `minWidth: 0` refuses to shrink and
  pushes whatever sits beside it off the right edge.

### Fixed
- **A colour helper silently returned an opaque fill where a tint was asked
  for.** `shade()` and `tint()` matched `^#?([0-9a-f]{6})$` and returned the
  input untouched otherwise — correct for a named or `rgb()` colour, wrong for
  `#fff`, where `tint("#fff", 0.2)` handed back an opaque `#fff`. A wash meant
  to sit behind an icon would have covered it, with no error and nothing in the
  tree pointing at the colour. No token in the app is short-form today, so it
  was latent rather than live. Both now normalise 3-digit hex first; verified
  against 8 cases including named colours and `rgb()`, which must still pass
  through untouched.

- **`docs/tracker-ux-redesign.md` said "approved for build" for a plan that had
  been built and then reversed.** The note at the top of `primitives.tsx`
  records the rollback — the hairline/timeline direction "read as a form" — but
  the plan document never learned of it, so it reads as pending work. I started
  implementing it before finding that note, and got as far as re-tinting the
  game palette toward the brand before reverting: the same file states that
  those colours are deliberately off-theme, because "a streak is fire-orange and
  XP is gold on every phone in the world". The palette is byte-identical to
  before. The document now carries the reversal at the top so the next person
  does not repeat it.
- **The affiliate partner portal, redesigned around what a partner opens it
  for.** Three things were wrong and only one of them was cosmetic.

  **A single offer looked like a rendering fault.** The offer grid was a
  fixed `sm:grid-cols-2 xl:grid-cols-3`, which is right for six offers and
  wrong for one: the platform's only live offer rendered as a tall narrow
  column against roughly 70% empty page, with its own buttons breaking
  mid-label — "Payment / link", "Swipe / copy" — because the track was about
  330px wide. The column count now comes from the offer count, and a lone
  offer switches the card to a horizontal layout: details on the left, the
  link and share actions in a 360px column on the right. Below `lg` it falls
  back to exactly the previous vertical card, because the split only earns
  its keep when there is room for both columns. The four action labels also
  carry `whitespace-nowrap` now, so they cannot break mid-word at any width.

  **Five equal money tiles buried the one number that matters.** "Available
  now" was the first of five same-sized cells, competing with four figures
  that can wait. It is now a hero block with the request button inside it —
  the number and the action on it in one place — and Pending / In a payout /
  Paid to you sit beside it, quieter. That also removed a duplicate: the
  request button existed both here and in the Payouts tab, which is the same
  primary money action rendered twice, two places to keep in step and one of
  them silently wrong the first time they drift. The header card sits above
  the tabs, so the hero button is on screen whichever tab is open.

  **The portal never answered "are my links working?"** It showed money and
  clicks as unrelated numbers, so a partner could see 400 opens and ₹0 and
  not know whether that was bad luck, the wrong audience or a broken link.
  A performance strip now carries link opens, sales, conversion rate and
  earnings per open — the two ratios are what the affiliate literature
  treats as the numbers a partner actually steers on
  (`AFFILIATE_MARKET_RESEARCH.md` §7), and both are derived from data the
  screen already loads, so there is no extra read. The whole strip stays
  hidden until the stats call lands rather than rendering zeroes, because a
  `0` that really means "we could not ask" tells a partner their links are
  dead when they are not. When there are opens but no sales yet, that is
  said in a sentence instead of left to be inferred from four zeroes.
- `twitterHandle` defaults to empty instead of `@unikbiz`. `twitter:site` is an
  attribution claim — it tells X which account a shared card belongs to — and
  the old-brand handle may not be ours after the rename. Pointing cards at
  someone else's account is worse than omitting the tag, which X ignores
  harmlessly. Verified: `twitter:site` is no longer emitted, while
  `twitter:card`, `twitter:title` and `twitter:image` still are.
- **`app.uniklife.com` is the address the platform publishes under.** It was
  `lms.uniklife.com`. Checked first, before changing a line: `app.uniklife.com`
  already resolves to the same Cloudflare addresses, returns 200 on `/` and
  `/login`, and already serves `/.well-known/assetlinks.json` — so it is
  attached to the same Pages project and the switch could be made without a
  window where share links pointed at nothing.

  Changed: `SITE_ORIGIN` (which every share, invite and referral link is built
  from), the `metadataBase` and `llms.txt` fallbacks, the "Open app" button in
  outbound notifications, the website named in both copies of the legal
  content, the mobile share-link / affiliate / referral / video-reel origin
  fallbacks, the WebView base URL in the lesson player, the mobile geocoder's
  User-Agent, and `system_settings.seo.siteUrl` on the live database — the last
  being what actually drives canonicals, the sitemap and OG URLs.

  Verified on the running site: `<link rel="canonical">`, `og:url`,
  `Host:` and `Sitemap:` in `robots.txt`, every `<loc>` in the sitemap index,
  the Organization and WebSite JSON-LD `@id`s, and the About page's "Website"
  fact all now read `app.uniklife.com`.

  **`lms.uniklife.com` and `unikbiz.com` still work and still open in the
  app** — they are inbound-only now. Nothing new is ever minted on them, but
  every link already shared in a chat, an email or a delivered notification
  carries one of them, and dropping them would send those to the browser
  instead, silently. The `WEB_HOSTS` pattern in `+native-intent.ts` matches any
  subdomain of either domain, so it needed no change; the Android intent filter
  and the iOS `associatedDomains` name hosts one at a time, and those did.

- **Deep links updated in both places, not just one.** `app.uniklife.com` was
  added to `associatedDomains` and the `intentFilters` in `mobile/app.json`
  **and** to the `autoVerify` intent filter in
  `mobile/android/app/src/main/AndroidManifest.xml`. This is a bare workflow —
  `app.json` only reaches the manifest through a prebuild, so editing it alone
  would have left Android App Links unverified for the new host and every
  shared link opening in a browser.

  > Note for whoever builds: `mobile/android/` is gitignored, so the manifest
  > edit exists only on this machine. `app.json` is the tracked source of
  > truth and a prebuild regenerates the manifest from it, so a clean checkout
  > still gets the host — but a build from this working copy is relying on the
  > local file.

- `https://*.uniklife.com` added to the CSP `connect-src`, so anything
  first-party that later moves onto the new domain is not blocked.

- Edge functions: the `APP_URL` fallback used to build links inside outbound
  email (`_shared/comm-context.ts`), the public `website` field in
  `api-gateway`, and the `HTTP-Referer` the AI gateway sends upstream all moved
  off the old origin. **Deployed.**
- **Every address a member can see is now `info@uniklife.com`.** 36 references
  across 15 files: both copies of the legal content (privacy, terms, refunds,
  cookie, grievance officer, account deletion — web and mobile), the support
  email in `mobile-config` on both sides, `seo.orgEmail` and the contact page,
  the `mailto:` links on business slots, course access and the security screen,
  the admin email-studio placeholder, the support address interpolated into
  outbound email templates (`comm-context`), and the VAPID contact on web push.

  **Three addresses were deliberately left as `@unikbiz.com`,** because they
  are not branding:

  - `noreply@unikbiz.com` / `no-reply@unikbiz.com` in `auth-otp` are the
    **From:** on sign-in codes. A From: address only delivers from a domain
    verified with the sending provider (SPF + DKIM). `uniklife.com` is not
    confirmed verified in MailerSend, and switching the sender before it is
    means every OTP email silently stops arriving and nobody can sign in. Both
    already read an env var first, so this flips with configuration once the
    domain is verified — no code change needed.
  - `unikbizpro@gmail.com` is `BOOTSTRAP_OWNER_EMAIL` (and the same fallback in
    the edge functions' `_shared/staff.ts`). It is an auth identity, not a
    contact: it decides which signed-in account holds Platform Owner. Pointing
    it at an address with no Supabase auth user behind it locks the admin
    console. Also overridable by env (`PLATFORM_ADMINS`).
- **New brand mark and wordmark, everywhere.** Generated from the three supplied
  files by `scripts/build-brand-assets.mjs`, so every size comes from one source
  and they cannot drift.

  The two wordmarks arrived matted onto magenta: the alpha channel was already
  correct, but the RGB underneath was magenta, which left ~15,600
  semi-transparent magenta pixels around the lettering in each. That is a pink
  halo on any background that is not magenta. Un-matted with
  `C = (observed - M(1-a)) / a`, which brought the residue to **zero** in both.
  The mark itself was matted on black, not magenta, so it is used untouched —
  un-matting it against magenta would have corrupted the glow around the gold
  ring, which I did once and reverted.

  Two rules that reject store uploads, both checked afterwards rather than
  assumed: the **iOS icon has no alpha channel** (PNG colour type 2 — Apple
  refuses one that does), and the **Android adaptive foreground sits inside the
  66% safe zone**. At the first size the marks outer glow reached 394px from
  centre against a 338px safe radius, so a circular launcher mask would have
  clipped it; at 524px it reaches 333px and nothing is cropped.

  Replaced in **32 places**, including three that are easy to miss:
  `src/app/icon.png` and `src/app/apple-icon.png` are Nexts file convention and
  **override** the same names in `public/`, so the browser tab would have kept
  the old mark however many other files changed; the ten-icon PWA set under
  `public/icons/`; and the native `res/mipmap-*` and `res/drawable-*` resources,
  which the bare workflow ships directly — `app.json` only feeds `prebuild`,
  which this project does not run, so changing the Expo config alone leaves the
  phone showing the old icon. `favicon.ico` was rebuilt as a PNG-in-ICO, since
  browsers still request it by convention.

  The login story panel showed a **stock `BookOpen` glyph** beside "Uniklife"
  rather than the mark. It now uses the bundled artwork — bundled rather than
  the R2 copy, because that panel renders before a session exists and a logo
  waiting on a network request shows an empty box on a cold load.

- **Brand assets are served from R2.** `scripts/publish-brand-assets.mjs`
  uploads the mark, both wordmarks, the OG card and the three store graphics to
  `storage.unikbiz.com/brand/<date>/…` and points `system_settings.branding` at
  them, so the runtime logo can be changed by upload rather than deploy. Keys
  carry the date and are served `immutable`, so a replacement is never masked by
  a stale cache.

  **App icons deliberately stay in the repo.** A launcher icon is compiled into
  the binary — Android reads it from `res/mipmap-*` at install time, iOS from
  the asset catalog — so an icon fetched from R2 would simply be missing on a
  phone that is offline at first launch. Same for the splash image and the
  favicon. One generator writes both sets so they cannot diverge.
- **The app is `com.uniklife.app`, not `com.unikbiz.app`.** Done now because a
  package name is **permanent once published** — this was the last moment it
  could change without abandoning a store listing. The URL scheme moved with it,
  `unikbiz://` → `uniklife://`.

  Touched everything that carries the identity, not just `app.json`: the native
  `namespace` and `applicationId`, the Kotlin `package` declarations and the
  directories holding them (`java/com/unikbiz/app` → `java/com/uniklife/app`),
  the manifests scheme, the OAuth redirect, and `package_name` in
  `public/.well-known/assetlinks.json`. Verified with a **clean** Gradle build,
  since a half-done package rename fails at compile time rather than quietly.

  **A live bug surfaced while checking the scheme.** Supabases redirect allow
  list held `https://unikbiz.com/**` and `unikbiz://*` and had **no entry for
  `lms.uniklife.com` at all** — and the login screen builds its Google redirect
  from the current origin. So **Google sign-in was broken on the new domain**
  from the moment it became the published address: Supabase rejected the
  callback and the member landed back on the login screen with no explanation.
  The allow list and `site_url` now point at `lms.uniklife.com`, with both the
  old hosts and **both** URL schemes kept so nothing breaks mid-transition.

  **Existing APK users are not carried across.** `com.uniklife.app` is a
  different app to Android: it installs alongside the old one instead of
  updating it, and the in-app updater compares `versionCode` within one package,
  so a device holding `com.unikbiz.app` will never be offered this build. This
  APK was therefore **not published to the R2 update channel** — doing so would
  hand every current user a duplicate app. The changed signing key (§1.1 of the
  submission doc) forces a reinstall anyway, so both should land in one release
  with one "please reinstall" message.

  `assetlinks.json` still carries the **debug** keys fingerprint. It has to be
  replaced when the release keystore is created, or App Links stop verifying and
  shared links open in a browser instead of the app.

- **The login panel was mostly words.** Before the first field it carried an
  eyebrow ("YOUR MEMBER SPACE"), a heading, and a full sentence of sub-copy;
  after the Google button it carried a helper line, two lines of prose about
  the invite policy, a trust badge, and a four-link footer. Seven blocks of
  text around one email field and one password field. Simplified:

  - The **"YOUR MEMBER SPACE"** eyebrow is gone. The left panel already says
    where you are, and the dot-plus-tracking-uppercase treatment was the
    loudest thing above the fold on that side.
  - The sub-heading is **"Sign in to continue."** instead of "Continue to your
    courses, live sessions and community." — the left panel lists what is
    inside; the right panel does not need to list it again.
  - The invite notice is one line — **"Invite only — sign in with the email you
    were added with."** — rather than two sentences. The policy still has to be
    stated, because somebody who cannot get in needs to know why, but it does
    not need a paragraph.
  - **"Encrypted · Your learning community"** is removed. It claimed nothing
    the padlock in the address bar does not.
  - The Google helper is **"For accounts registered with Google"**.
  - The footer is quieter: 11px everywhere instead of growing on desktop,
    `--ink-4` instead of `--ink-3`, normal weight instead of medium, and the
    separator dot dropped. Same links, same copyright — it is the least
    important row on the page and read like the busiest.

  Nothing was removed from the form itself: both sign-in modes, remember-email,
  forgot-password and Google all behave exactly as before. Dead CSS for the
  removed elements (`.member` and its three breakpoint overrides,
  `.ub-login-trust`) was deleted rather than left orphaned.

  Verified against the rendered page on the dev server: all five removed
  strings return zero matches, the new copy is present, and the footer appears
  once in the DOM (the second match is the RSC flight payload). Build and type
  check clean.

- Remaining user-visible **"Unikbiz"** product-name strings are now
  **"Uniklife"**: the admin "Official" owner label, the community-creation
  notice members read, the LMS AI prompts (which were teaching the model the
  old name, so generated course copy carried it), the media-viewer download
  filename and five CSV export filenames.

  Everything else matching `unikbiz` was left alone deliberately, because it is
  infrastructure identity rather than branding and changing it breaks
  production: `unikbiz.com` is still the origin `lms.uniklife.com` proxies to,
  `com.unikbiz.app` is the published Play Store package, `unikbiz://` is the
  OAuth redirect scheme registered with Google, `support@unikbiz.com` is a real
  mailbox, and `unikbiz` is the deployed Worker's name. The two surviving
  *prose* mentions — the About page's "sometimes written as Unik Biz" and
  `seo.ts`'s `alternateName` — are the deliberate search-disambiguation
  wording that page exists for.

- The SEO fallbacks no longer hardcode the old domain. `defaultSeoSettings()`
  and `buildMetadata()` fell back to `https://unikbiz.com` when the
  `system_settings.seo` read failed; both now use `SITE_ORIGIN`
  (`lms.uniklife.com`), so a transient settings failure can no longer emit
  canonicals, OG URLs and a sitemap host pointing at the old address. The live
  setting itself was already correct.

- The About page's "Website" fact is derived from `SITE_ORIGIN` instead of the
  literal `unikbiz.com`, so it cannot go stale the next time the address moves.

### Added
- **Seven programme questions added to the FAQ**, researched from
  venukalyan.com and its individual programme pages rather than paraphrased
  from the About copy: who runs Uniklife, what the three live programmes are,
  what actually happens at B.O.S.S and at Ultimate Business Mastery, the
  online option, how the programmes map to a member level, and what they cost.

  The detail is sourced: B.O.S.S is a full day 9:30am–5pm, usually KLN
  Auditorium in Lakdikapul with dates in Tirupathi, Guntur and Vijayawada,
  covering the seven-step framework, the “4C” obstacles, the seven departments,
  automation, lead generation and cash flow. UBM is three days 9:30am–8:30pm
  in Telugu in Hyderabad, structured foundations → team → culture and systems.
  The online option is three live hours on Zoom.

  **The cost question answers without a number**, which is the point: fees
  vary by programme, city and seat type, so the answer sends people to the
  page for their date and to info@uniklife.com. The programme pages do carry
  figures — B.O.S.S lists a standard and a promotional price, the online
  workshop another — and none of them are reproduced here, because a number
  copied onto a static FAQ is the one that goes stale and has to be argued
  about. Verified: no fee appears on /faq.

  Added to **both** copies of the legal content, web and mobile, since the app
  renders the same FAQ.
- **Office details and a map on /contact.** Corrected to the address supplied
  directly: C 2nd Floor, KNR Corporate Office Building, Care Hospital Back
  Side, 6-3-597/1, Anand Nagar Colony Rd, Venkata Ramana Colony, Naveen Nagar,
  Banjara Hills, Hyderabad 500004. +91 97044 47777, Mon–Sat 10am–6pm IST.

  **The embed uses coordinates, not the address.** Resolving the supplied
  Maps short link gives the real listing — "Unik Life" at 17.4112804,
  78.45266 — and a text query containing "Care Hospital Back Side" can land a
  pin on the hospital rather than the office behind it. Two new settings
  fields carry it: `orgMapUrl` (the canonical share link, used for "Open in
  Google Maps") and `orgGeo`. The address remains the fallback when no
  coordinates are set.

  `orgGeo` also feeds `GeoCoordinates` into the Organization schema, which is
  what a local knowledge panel reads. It is spread in rather than set
  unconditionally — an empty or malformed `geo` is worse than none, because a
  validator flags it and the panel drops the whole block rather than the one
  bad field.

  Written into `system_settings.seo` rather than into the page, because the
  contact page and the Organization JSON-LD both already read from there —
  the file says so in its own header, and a second hand-maintained copy of an
  address is how the two end up disagreeing. The embedded map is built from
  the same `address` string for the same reason, renders only when an address
  exists, and loads lazily so a 300px iframe is not part of first paint on a
  page most people open for the email address. `frame-src` was widened to
  allow the Maps embed first; without that the frame is blocked with a console
  error and nothing pointing at the header.

- **Venu Kalyan and the programmes on /about**, sourced from venukalyan.com:
  the awards (WASME Best Leading Business Coach for AP & TG, Telangana Best
  Emerging Life Coach 2019, AP Social Media Star 2019) and the three live
  formats — B.O.S.S, Ultimate Business Mastery, and the three-hour online
  workshop.

  **No prices, deliberately**, and the reason is recorded next to the list:
  fees move per cohort and per city, and a figure on a static page is a
  promise the sales conversation then has to walk back. Verified none is
  rendered on any public page.

  **MSGB, SIP and VKM were left out.** They exist as member levels in
  `src/lib/uniklife.ts`, but no public source states what the initials stand
  for or what the programme involves, so the page does not guess — with a note
  saying to add them once there is something to cite.
- **`docs/PLAY_DATA_SAFETY.md`** — the Play Data Safety form answered in full,
  with the evidence for every line read out of the code and the live database
  rather than recalled. It is a legal declaration that Google enforces with
  suspension rather than a warning, so each answer names what it was checked
  against.

  **It corrected two wrong answers in the earlier sketch.** Location was
  written down as “approximate, only when the member uses near me”. Both
  halves were wrong: the app requests `Accuracy.Balanced` (~100 m), finer than
  the 3 km² threshold Play uses for “approximate”, so it is **Precise** — and
  the “near me” case is the one that is NOT collected, because the directory
  holds the position in component state and never transmits it. The surface
  that does collect is the business location picker, which saves coordinates
  to the business record and the sketch never mentioned.

  Also settled, each from the schema: **Payment info is not collected** —
  Razorpay takes the card on its own page and `payments` holds only amount,
  status, method and a gateway reference, so purchase history is the only
  financial type. **Nothing is shared** — Supabase, R2, Razorpay and MailerSend
  are processors, not third parties. **No crash or analytics SDK exists**, so
  diagnostics must not be declared.

  The account-creation answer is the one judgement call, and it is argued
  rather than assumed: `public_signup_enabled` is false today, but the
  capability ships in the binary behind a single admin toggle, so the methods
  are declared. Under-declaring and then enabling signup would make the
  declaration false with nobody touching the form.

  Verified live: the delete-account URL returns **200 while signed out** and
  meets all three of Google’s stated requirements for that page.
- **Play submission prepared as far as it can go without the signing key.**
  `npm run build:aab` and `npm run submit:android` added, and
  `docs/RELEASE_SIGNING.md` now carries the bundle and submit steps, the
  service-account setup, and why `eas.json` targets the internal track.

  `google-play-service-account.json` is gitignored ahead of arriving. It is a
  credential that can publish to the live listing, and the moment to stop it
  being committed is before it exists, not after.

  **`eas submit --platform android` cannot run yet**, and the blocking reason
  is not the missing service account — it is that every APK built so far is
  signed with React Native’s public debug keystore, which Play rejects at
  upload. Generating the upload key was refused here as a secret-store write,
  which is the right call for a credential: it needs a password a human
  chooses and backs up, and losing it means never updating the app again
  without Play’s key-reset process.
- **Over-the-air updates. A JS fix now ships in seconds, not a 154 MB APK.**
  `expo-updates` installed and wired to EAS Update. Almost every change in
  this repo is the JavaScript bundle, not the native shell — the tracker
  redesign, the banner ratios, the duplicate habit card would all have gone
  out this way instead of costing a rebuild and a hand sideload each.

  **`runtimeVersion` is the safety latch** (currently `1.4.0`, in the native
  manifest and `app.json`). A bundle is only served to a shell advertising the
  same string, so an update can never land on a binary missing the native code
  it needs. **Bump it whenever native changes.** It is a literal, not a
  `policy`, because a policy is computed by `expo prebuild` — and prebuild
  regenerates `android/`, discarding the hand-written `versionCode` and the
  App Link hosts.

  `lib/ota.ts` checks on launch AND on return to foreground. The second one is
  the point: the stock behaviour only applies on a cold start, and on a phone
  that is never really closed that can be days — the fix ships and the member
  never sees it. Failures are silent by design. The prompt is a bar rather
  than the modal the APK flow gets, because the bundle is already downloaded
  and a restart is the whole action; it is suppressed while the APK sheet is
  open, since two update prompts a member cannot tell apart is worse than one.

  `npm run ota -- "message"` publishes. `docs/OTA_UPDATES.md` covers what can
  and cannot go over the air, rollback, and why both stores permit it.

  **The catch, once:** OTA cannot bootstrap itself. Every install at 1.4.0
  (204) or earlier has no updates client and will never receive one. Those
  devices need **1.4.1 (205)** — the first build carrying it — after which
  they stop needing APKs for anything that is not native.

  Verified in the binary: the OTA client is packaged, and the bundle carries
  the current Today screen rather than a cached one (checked by string, after
  an edit landed mid-build).
- **`scripts/switch-storage-domain.mjs`** — moves the public media domain and
  takes the already-stored URLs with it. Not run: `storage.uniklife.dev` is
  not serving yet.

  Changing `storage_settings.r2_public_base_url` in admin takes two seconds
  and is only half the job. The URLs already written into `profiles.avatar_url`,
  `post_media.url`, `businesses.logo_url` and the rest are absolute and stored,
  so they keep pointing at the old host forever — change the setting alone and
  new uploads work, every existing image 404s, and nothing says why.

  The preflight is the real content: before touching a row it finds a genuine
  media key on the old host and asks the NEW host for the same object. A base
  URL that does not resolve — an R2 custom domain nobody attached — would
  otherwise be written into every media URL at once. Dry run by default.
  Confirmed working: it refused the `storage.uniklife.dev` switch and named
  the reason.
- **Releases 1.3.1 (200) and 1.3.2 (201) built and uploaded to R2 — neither
  released.** 200 carries the dead-end update button described under *Fixed*;
  **1.3.2 (201) is the one to install**
  (`https://storage.unikbiz.com/app/android/unikbiz-1.3.2-201.apk`). Original
  note on 200 follows.

- **Release 1.3.1 (200) built and uploaded to R2 — deliberately NOT released.**
  `https://storage.unikbiz.com/app/android/unikbiz-1.3.1-200.apk`, 154 MB,
  `com.uniklife.app`, targetSdk 36. Verified from the binary with `aapt`:
  right package, right version, and **`REQUEST_INSTALL_PACKAGES` is absent**,
  which confirms store blocker §1.2 is fixed in the artifact and not just in
  the source.

  `system_settings.app_update` was left on 199 on purpose. Publishing it
  would tell every existing device an update is waiting, and because the
  package was renamed to `com.uniklife.app` today, that update installs a
  SECOND app beside the one they already have rather than replacing it —
  into a fresh, signed-out install, with the old app still on the home
  screen. The keystore fix still outstanding will force another reinstall
  later, so releasing now asks people to reinstall twice. The build is on R2
  to install and test by hand; one command releases it when the keystore
  lands.

  Version bumped from 1.3.0 (199) first, because **199 was already published**
  — rebuilding it would have shipped different code under a version already
  in the wild, and no device on 199 would ever have been offered it.

- **`scripts/publish-apk.mjs --no-manifest`.** The script did upload and
  release as one step, and its R2 prune deletes every other `.apk` under the
  prefix — including the one the **live** manifest still points at. An
  upload-only run would therefore have 404'd every device mid-update. The
  flag skips the manifest write and the prune together, which is the only
  combination that is safe. Confirmed after the upload: the new APK serves
  206, the old 1.3.0 APK is still there, and the manifest still reads 199.
- **Every public identifier now starts with `UNIK`** (migration `0239`,
  **applied**).

  - **Member code — new.** `profiles` had no human-readable identifier at all:
    only the internal uuid, which nobody reads out on a call, and `handle`,
    which members can change and so cannot be used to refer to an account.
    Support had nothing stable to ask for. Format `UNIK-XXXXXX`, **random, not
    sequential** — a sequential membership number publishes both the total
    member count and each member's join order on every profile. Allocated by a
    `before insert` trigger, with `ensure_member_code()` covering rows that
    predate it, and backfilled (3 of 3 profiles, 3 distinct codes).
  - **Referral code — reformatted.** Was `{HANDLE}-{4 hex}` with a fallback
    prefix of `UB`, which is Unikbiz: neither form carried the brand and the
    fallback carried the wrong one. Now `UNIK-{HANDLE}-{4}`, falling back to
    `UNIK-{6}`. The handle stays in the middle deliberately — a referral code
    gets read aloud and put on cards, and `UNIK-RAVIKUMAR-7F3A` tells the
    recipient who sent them. The member code does the opposite on purpose;
    they are different identifiers doing different jobs.
  - Both draw from a transcription-safe alphabet with no `I`, `L`, `O`, `U`,
    `0` or `1` — the classic mis-hearings for a code read out in
    Telugu-English, and dropping the vowel means the random part cannot spell
    a word.

  **Shortened to 8 characters** (migration `0241`, applied). `UNIK-XXXXXX`
  (11) and `UNIK-{HANDLE}-{4}` (up to 21) were both longer than anything
  somebody wants to read down a phone or type off a card. Both are now
  `UNIK` + 4, no separator — `UNIKGA6Z`, `UNIKJSGT`.

  The length is a floor, not a fixed size. Four characters from the
  30-symbol alphabet is 810,000 codes, and collisions bite long before a
  space is full — by the birthday bound, random 4-character codes start
  colliding regularly at a few thousand members. So the allocator tries 4
  characters ten times and, only if every one is taken, moves to 5 (9
  total), then 6 (10 total), up to 10. Codes stay short while short works,
  each extra character is bought only when the previous length is genuinely
  congested, and nobody is ever renumbered because the platform grew.

  Proved rather than assumed: the widening loop was run against a saturated
  space (all 30 single-character codes taken) and stepped up a character as
  intended. At current scale the ladder would never fire on its own, so
  testing it needed a smaller starting length — same loop, same logic.

  **What this costs:** the referral code loses the handle.
  `UNIK-RAVIKUMAR-7F3A` told the recipient who had sent it; `UNIKJSGT` does
  not. That readability was a deliberate choice in 0239 and is traded for
  length here. The sender is still named wherever the link is rendered — it
  only affects a code read aloud with no surrounding context.

  The four copies of the widen-on-collision rule that 0239 and 0240 left
  scattered across two functions, a trigger and a backfill are now one:
  `unik_alloc(table, column)`. Four copies of a rule is four chances to
  drift.

  **The one legacy code is gone too** (migration `0240`, applied).
  0239 spared `UNIKBIZADM-3E3B` because a `referral_invites` row pointed at
  it — the right default, wrong outcome here: the owner handle has since
  become `uniklife`, so the single account most likely to appear in a demo
  was quoting a dead brand. It is now `UNIK-UNIKLIFE-8VTM`.

  Renamed rather than deleted, and only after scanning **every** text column
  in `public` for the literal — which found a third holder 0239 did not know
  about: `affiliate_partners.code`, alongside `referral_codes.code` and
  `referral_invites.code`. Deleting on 0239 guard alone would have silently
  detached the owner partner record from their referral identity. All three
  move in one transaction, and the invite keeps its `signed_up` status and
  100 reward. Written as a loop over any non-conforming code rather than a
  hardcoded update, so it stays correct if re-run or if a legacy code returns
  in a restored backup. Verified after: zero non-UNIK codes across
  `referral_codes`, `referral_invites`, `affiliate_partners` and
  `profiles.member_code`, and zero occurrences of the old string anywhere.

  **Why now.** `referral_codes` held exactly one row on the live database and
  `affiliate_conversions` was empty, so no shared link, printed card or pending
  attribution breaks. Every additional member would have made this more
  expensive. The one legacy code was left alone rather than reissued, because
  it has a real `referral_invites` row against it and a live attribution
  outranks a tidy prefix — the migration's delete is guarded on exactly that.

  Surfaced in both apps as **Member ID**, placed above Email in web
  Security & privacy and in mobile Settings → Account: it identifies an account
  to support without exposing an email, and unlike `@handle` it never changes.

- **AI programme planner in the affiliate admin** (`Plan with AI` tab). Describe
  a goal — "more Telangana members onto the 90-day programme without cutting
  margin" — and it drafts a complete programme: rate, recurring months, cookie
  window, hold, per-sale cap, whether to gate on application, plus swipe copy.
  It opens as an **unsaved, inactive** draft in the existing offer modal.

  **The safety model is the point.** A language model asked about commission
  will cheerfully propose 60%, so the split is one-directional: the model
  proposes, `clampDraft()` in `src/lib/affiliate-ai.ts` forces every number
  into an affordable band *in code, after the model has spoken*, and a human
  saves. The clamp runs on the offline fallback too, so there is exactly one
  place an unaffordable programme can be stopped and it is not the prompt. The
  panel shows what was adjusted and why, so a rate that came back lower than
  proposed is visibly a policy floor rather than a bug.

  Verified against 9 adversarial drafts: an 80% course clamps to 50, a 40%
  event to 20, a 40% cohort to 25, a flat fee four times the ticket price down
  to 30% of it, lifetime recurring to 12 months, an uncapped payout to the
  ₹10,000 platform default, and `NaN` to the floor.
- **`docs/STORE_SUBMISSION.md` extended from 430 to 615 lines** with the Play
  Console side it was missing. The existing document covered identity, assets,
  listing copy, Data Safety and the four blockers well; what it did not cover
  was everything Play asks for *between* uploading a bundle and being allowed
  to publish. Added:

  - **§7 Google Play Console — every question it asks.** The *App content*
    page: ads, target audience, news, COVID, government, financial features,
    health apps, the broad photo/video permission declaration, advertising ID,
    data deletion. Each with the answer this repository's behaviour supports
    and the reason. Two are not obvious — target audience must stay **18+**
    (ticking 13–17 pulls the app into the Families policy), and
    `READ_MEDIA_IMAGES`/`_VIDEO` may be droppable entirely, since
    `expo-image-picker` already uses the system picker that those permissions
    exist to avoid.
  - **§8 Payments.** Worked out from the code rather than assumed: courses are
    **free** in the app (`enrollInCourse()` has no price; access is gated by
    member level), `mobile/lib/plans.ts` is dead — nothing imports it — and the
    one real payment path is event tickets opening an external Razorpay link.
    That matters because a ticket to a live event is explicitly exempt from
    both Play Billing and Apple IAP, so the app is in much better shape here
    than a "we sell things in-app" reading would suggest. The sharp edge is
    `event.mode === "Online"`: a paid online-only event looks like digital
    content to both reviewers, and the external link makes it an Apple 3.1.1
    problem. Recommendation is to ship paid tickets for in-person events only.
  - **§9 The timeline.** The 12-testers-for-14-consecutive-days closed-test
    requirement for personal Play accounts, which gates production access and
    is usually the difference between a launch in one week and one in four.
  - **§10 After you publish.** The annual target-API deadline (miss it and you
    cannot ship updates), Data Safety as a standing declaration, Android
    vitals thresholds, staged rollout, keeping the reviewer account alive, and
    re-pointing `assetlinks.json` at Play's signing key after enrolling in Play
    App Signing.

  Corrected while in there: the document recorded version **1.2.95 (198)**;
  `build.gradle` now says **1.3.0 (199)**. Also flagged that `mobile/app.json`
  still reads `1.2.91` / versionCode `192` and is *not* the number that ships —
  the native project carries its own, and Play rejects a re-used versionCode.


- **A real 404 page** (`src/app/not-found.tsx`). There was no `not-found.tsx`
  anywhere in the tree, so every mistyped URL, expired share link and deleted
  post fell through to Next's built-in page — unstyled, unbranded, with no way
  back into the app. On a platform whose links get forwarded around WhatsApp,
  that was the first page a fair number of visitors saw. Server-rendered with
  no data fetching on purpose: a not-found page that needs the database is one
  that can also 500.

- **Error boundaries** (`src/app/error.tsx`, `src/app/global-error.tsx`). There
  were none, so any exception thrown while rendering took out the route with
  Next's production default — "Application error: a client-side exception has
  occurred" and nothing more. Both new boundaries deliberately print the
  `digest` and never `error.message`: a thrown Postgres or Supabase error
  carries table names, column names and sometimes the offending value, and
  these boundaries catch those as readily as a null dereference. The digest is
  what support can match to a server log and reveals nothing on its own.
  `global-error.tsx` styles itself inline, because the stylesheet it would
  otherwise need may be exactly what failed.

- **`public/og-default.png`** and `scripts/generate-og-image.mjs`.
  `defaultSeoSettings().ogImage` has pointed at `/og-default.png` since the SEO
  settings were introduced and the file never existed — so every Open Graph and
  Twitter card the platform has ever emitted named a 404, and WhatsApp,
  LinkedIn and X all rendered Uniklife links bare. `organizationJsonLd`'s
  `image` pointed at the same missing file. The new 1200×630 card is built from
  the brand assets already in `public/brand/`, on the real `--brand` navy
  (`#14406e`) the app renders in.

### Key files
- `supabase/migrations/0239_unik_member_and_referral_ids.sql` (**applied**)
- `supabase/migrations/0240_reissue_legacy_referral_codes.sql` (**applied**)
- `supabase/migrations/0241_unik_codes_grow_on_demand.sql` (**applied**)
- `knip.json` (new), `package.json`, `src/components/admin/data.ts`
- `mobile/lib/app-update.ts`, `mobile/lib/mobile-config.ts`, `src/lib/mobile-config.ts`,
  `mobile/components/update-sheet.tsx`
- `docs/PLAY_DATA_SAFETY.md` (new), `docs/STORE_SUBMISSION.md`
- `mobile/lib/ota.ts` (new), `mobile/components/app-gate.tsx`, `mobile/app.json`,
  `mobile/eas.json`, `mobile/android/app/src/main/AndroidManifest.xml`,
  `docs/OTA_UPDATES.md` (new)
- `scripts/switch-storage-domain.mjs` (new), `src/app/layout.tsx`, `next.config.ts`
- `lms-proxy/functions/[[path]].ts` (ORIGIN → uniklife.dev, Pages redeployed)
- `src/lib/feed-promo.ts`, `mobile/lib/feed-promo.ts`,
  `src/components/feed/promo-banner.tsx`, `mobile/components/promo-banner.tsx`,
  `src/components/events/{event-card,event-detail}.tsx`,
  `src/components/admin/event-manager.tsx`
- `scripts/publish-apk.mjs`, `mobile/android/app/build.gradle` (1.4.0 / 204), `.env.local`, `mobile/.env`
- `packages/tracker-ui-native/src/{primitives,widgets,mission,path-screen,
  leaderboard-screen,habit-screen}.tsx`, `docs/tracker-ux-redesign.md`
- `src/components/growth/growth-screen.tsx`
- `src/lib/affiliate-ai.ts` (new), `src/components/admin/affiliate-planner.tsx` (new),
  `src/components/admin/referrals-admin.tsx`
- `src/lib/user-settings.ts`, `mobile/lib/user-settings.ts`,
  `src/components/security/security-screen.tsx`, `mobile/app/settings.tsx`
- `mobile/lib/app-update.ts`, `mobile/components/update-sheet.tsx`,
  `mobile/app.json`, `mobile/android/app/src/main/AndroidManifest.xml`,
  `mobile/android/app/build.gradle`, `docs/RELEASE_SIGNING.md` (new), `.gitignore`
- `src/lib/site.ts` (`SITE_ORIGIN`), `mobile/app.json`,
  `mobile/android/app/src/main/AndroidManifest.xml`, `mobile/app/+native-intent.ts`,
  `mobile/lib/share-links.ts`, `mobile/lib/referrals.ts`, `mobile/lib/affiliates.ts`,
  `src/app/(public)/about/page.tsx`, `src/app/(public)/contact/page.tsx`,
  `src/app/(public)/delete-account/page.tsx`, `next.config.ts`,
  `supabase/functions/_shared/comm-context.ts`, `supabase/functions/api-gateway/index.ts`,
  `supabase/functions/ai-gateway/index.ts`
- `system_settings.seo.siteUrl` on the live database (**applied**)
- `src/lib/legal-content.ts`, `mobile/lib/legal-content.ts`,
  `src/lib/mobile-config.ts`, `mobile/lib/mobile-config.ts`, `src/lib/seo.ts`,
  `src/app/(public)/contact/page.tsx`, three component `mailto:` sites,
  `supabase/functions/_shared/comm-context.ts`, `supabase/functions/_shared/webpush.ts`
- `system_settings.mobile_app` on the live database (**applied**)
- `docs/STORE_SUBMISSION.md`
- `supabase/migrations/0238_views_are_not_write_surfaces.sql` (**applied**)
- `supabase/functions/storage/index.ts` (**deployed**)
- `src/app/not-found.tsx`, `src/app/error.tsx`, `src/app/global-error.tsx`
- `scripts/generate-og-image.mjs`, `public/og-default.png`
- `src/lib/seo.ts`, `src/lib/seo-metadata.ts`, `src/app/(public)/about/page.tsx`
- `src/lib/lms-ai.ts`, `src/components/create/create-sheets.tsx`,
  `src/components/admin/community-admin.tsx`, `src/components/media/media-viewer.tsx`,
  and the five admin CSV-export call sites
- `src/components/auth/login-card.tsx`,
  `src/components/auth/learning-login-shell.tsx`,
  `src/components/auth/learning-login-shell.module.css`,
  `src/components/auth/auth-card.tsx` (`AuthFooter`, shared with the other auth
  screens, so they get the lighter footer too), `src/app/globals.css`

### Manual actions
**Done in this session, no longer outstanding:**

- ~~Push migration 0238.~~ **Applied.** `supabase migration list --linked`
  confirmed 0238 was the only unapplied migration (0001–0237 all in sync), so
  the push touched nothing else. Re-verified: the exact statement that
  succeeded in the morning —
  `set local role anon; update payment_gateways_public set name = name || '_pentest'`
  — now fails with `42501: permission denied for view payment_gateways_public`,
  while anon reads still return 1 gateway, 34 lesson cards and 1 persona.
- ~~Redeploy the edge functions.~~ **Deployed:** `storage`, `ai-gateway`,
  `api-gateway`, `comm-gateway`, `send-notification`. All five answer 401
  rather than 500 on an unauthenticated POST, so they booted cleanly.
- ~~Strip the self-updater and `REQUEST_INSTALL_PACKAGES` (store blocker
  §1.2).~~ **Done** — see *Removed* above.
- ~~`twitterHandle` still `@unikbiz`.~~ **Blanked.**

**Still yours. Each of these was attempted or checked, not assumed:**

- **Add `app.uniklife.com` to Supabase Auth → URL Configuration** (Site URL /
  redirect allow list) and to the Google OAuth client's authorised origins and
  redirect URIs. OAuth is validated against the host the request actually came
  from, so until this is done Google sign-in on the new host fails. **This is
  the one that bites today.**

  Confirmed unreachable from here rather than assumed: there is no
  `SUPABASE_ACCESS_TOKEN` in the environment and the CLI has no stored auth
  token (`~/.supabase` holds only telemetry), so the Management API cannot be
  called. `db query --linked` works through a different, database-only path.

  > **Do not reach for `supabase config push`.** The command exists, but this
  > project has never used `config.toml` to manage the hosted auth settings —
  > it still carries the local-dev defaults (`site_url =
  > "http://127.0.0.1:3000"`, `additional_redirect_urls =
  > ["https://127.0.0.1:3000"]`). Pushing it would overwrite the live
  > configuration with localhost and break sign-in for everyone. Dashboard only.

- **Generate the upload keystore** — `docs/RELEASE_SIGNING.md` has the one
  command and the properties file; the Gradle side is already wired and will
  pick the key up automatically. Left to a human because it sets a password and
  fixes an identity that, without Play App Signing, can never be changed.
- **Create the reviewer account** (store blocker §1.3) — a real member account
  at VKM level, enrolled in a course and a community, with the credentials in
  both consoles. Needs a password chosen by someone who will keep it alive;
  Apple re-uses it for every update review.
- **The iOS project** (store blocker §1.4) — no `ios/` directory exists and it
  cannot be built on Windows. Needs EAS and an Apple Developer account.
- **No `apple-app-site-association` file** —
  `/.well-known/apple-app-site-association` returns 404 on every host, so iOS
  Universal Links have never worked whatever `associatedDomains` says. Needs
  the Apple Team ID (`TEAMID.com.uniklife.app`), which does not exist until the
  Apple Developer account does. Does not block today's Play release.
- **Turn on leaked-password protection** in the Supabase dashboard
  (Authentication → Policies). Outstanding since 2026-09-18; dashboard-only,
  same Management-API limitation as above.
- **After the first Play upload:** replace the debug-key SHA-256 in
  `public/.well-known/assetlinks.json` with the fingerprint Play shows under
  App signing, then redeploy the web app — otherwise App Links stop verifying
  and every shared `app.uniklife.com` link opens in a browser.

### Known, not fixed
- 38 `function_search_path_mutable` advisor findings — re-confirmed not
  exploitable (neither `anon` nor `authenticated` holds `CREATE` on `public`,
  so there is nowhere to plant a shadowing object). Backlog.
- 421 `multiple_permissive_policies` and 115 `unindexed_foreign_keys`
  performance findings. Real, but each needs its own query-plan check; a blanket
  index sweep would add write cost across the board for unmeasured gain.
- The brand blue is `#14406e` in `globals.css` but `#1d4ed8` in the PWA icon
  generator and `offline.html`. Cosmetic, but they should agree.
- `lesson_cards` is flagged by the advisor as an RLS-bypassing view readable by
  `anon`. That is 0236's deliberate design — the catalogue must show lesson
  titles to signed-out visitors, which is safe precisely because the view
  carries no `content_url`, `body_md` or `meta`. Turning on `security_invoker`
  there would blank the curriculum for every locked lesson. Left as is.

---

## 2026-09-21 — Partner user sync: foundation, and a silent demotion bug fixed

### Added
- **`docs/STORE_SUBMISSION.md`** — what is needed to publish the app to the App
  Store and Google Play: every icon and screenshot size for both stores, the
  listing copy (name, subtitle, short and full description, keywords,
  category), the Data Safety and privacy-label answers derived from the
  permissions the app actually declares, and the required URLs (all five
  verified reachable).

  It opens with four blockers rather than the asset list, because three of them
  stop a submission outright: release builds are signed with React Natives
  **public debug keystore** (Play rejects it, and fixing it forces every current
  user to reinstall once); the in-app APK updater and its
  `REQUEST_INSTALL_PACKAGES` permission **breach Play policy**, so the store
  build must not contain them; and the platform is **invitation-only**, so a
  reviewer cannot sign up and both stores need a live demo account. There is
  also no `ios/` project in the repo, so iOS has to go through EAS.

  Two things were checked rather than asserted: `icon.png` has no alpha channel
  (colour type 2) so it passes Apples validation as-is, and the contacts
  permission traces to one feature — "save this business to your phone
  contacts" calling `Contacts.presentFormAsync`, which hands off to the system
  editor and never reads the address book. That distinction makes the Play
  justification much easier and is worth stating in it.

### Changed
- **`lms.uniklife.com` is the platform address.** `system_settings.seo.siteUrl`
  now points there, which is what most of the app reads — canonical URLs, the
  sitemap, `metadataBase`, `llms.txt`, affiliate share links and the "Open app"
  button in campaigns all follow from it. The hardcoded fallbacks beside those
  reads were changed to match so the two can never disagree.

  **`unikbiz.com` has not gone anywhere, and must not.** `lms.uniklife.com` is a
  Cloudflare Pages reverse proxy whose origin *is* `unikbiz.com` — the old host
  is what serves the new one. So this is a change of the address the platform
  presents, not a migration off anything.

  Deep links now claim **both** hosts, in `+native-intent.ts`, `app.json` and the
  native `AndroidManifest.xml` (the bare workflow ships the native file, so the
  Expo config alone would not have reached the APK). The old host stays claimed
  permanently: every link already shared — in chats, in emails, in notification
  payloads already delivered — carries `unikbiz.com`, and dropping it would send
  those to the browser instead of the app, silently. Verified that
  `/.well-known/assetlinks.json` serves from both hosts, so App Links
  verification works on the new one.

  **Share links are pinned to the published address, not the browsing one.** A
  new `lib/site.ts` builds every shareable URL — posts, businesses, communities,
  events, invites, affiliate links, the admin event public URL — from
  `SITE_ORIGIN` instead of `window.location.origin`. Without that, a member who
  reached the site on `unikbiz.com` would mint links on it and keep spreading an
  address the platform no longer presents itself by. The app has one such source
  already (`mobile/lib/share-links.ts`) and its production fallback moved too.

  Three callers deliberately keep `window.location.origin`, because a third
  party checks them against the host the request really came from: the Google
  OAuth redirect (hardcoding a different host breaks sign-in outright), the
  `origin` handed to embedded video players, and the auth-security origin check.

  Verified live: `canonical`, `og:url`, `og:image` and `twitter:image` all
  resolve to `lms.uniklife.com` on both the home page and a course page, with no
  occurrence of the old host left in either.

  Legal copy naming the platforms website was updated in both copies of
  `legal-content.ts` — worth a read, since it is legal text.

  **Email addresses were deliberately left alone.** `support.com` and
  `hello.com` are mailboxes, not URLs; rewriting them to
  `.uniklife.com` would have pointed support mail at an address nobody
  reads.

### Reverted
- **The auth redesign is undone; sign-in is back to what it was.** The previous
  shells are restored in full — `learning-login-shell` and its CSS module for
  `/login`, and the map backdrop, experience panel and splash for the other auth
  routes. `auth-card` has its desktop chrome rules back, and `auth-mark` (only
  ever used by the replacement layout) is gone.

  The invitation-only gate is **kept** — it is a separate piece of behaviour, not
  part of the look.

### Fixed
- **The surface kill-switch never switched three of the five surfaces off.**
  Communities was turned off on 2026-09-18 and has been on screen ever since,
  on the website and in the app.

  `resolve_user_access` builds its entitlement map by walking
  `plan_entitlements` for the members plan, so a feature with no row there
  never appeared in the response at all — and `surface.communities`,
  `surface.products` and `surface.tracker` have none. Both clients read a
  missing key as "visible unless the server said no" (`sectionOn`), which is
  deliberate so a phone in a tunnel does not lose the app. The two behaviours
  together meant `platform_features.global_enabled = false` changed nothing.

  Confirmed against the live database before the fix: `surface.communities` was
  `global_enabled = false`, and the resolver returned 22 entitlement keys with
  that key absent from all of them. Migration **0237** returns every globally
  disabled feature explicitly as `enabled: false`, whether or not a plan grants
  it, applied last so it overrides the plan — a kill-switch a plan can outvote
  is not a kill-switch. Verified afterwards: it now comes back
  `{"enabled": false}` and resolves to hidden. Communities is gone from Explore
  on both the website and the app, through the switch that was always meant to
  do it rather than by deleting a card.

- **The apps signup screen had no gate.** The sign-in link was hidden, but a
  deep link, a notification payload or a restored navigation state landed
  straight on the wizard, which the server would refuse only at the last step —
  after the whole thing had been filled in. It now shows the same Invitation
  only screen as the web, which is the enforcement point for that same reason.

### Mobile
- **Release 1.3.0 (199)** — the rebrand and the `com.uniklife.app` rename, built
  and published to R2
  (`storage.unikbiz.com/app/android/unikbiz-1.3.0-199.apk`, verified serving)
  with the `app_update` manifest bumped, so devices below versionCode 195 are
  offered it. Carries the district-first directory, sequential lesson unlock,
  the invitation-only gate on the signup screen, and the surface kill-switch
  fix. The native version lives in `mobile/android/app/build.gradle`, which is
  gitignored, so the bump is not in the commit.

### Changed
- **The directory browses by district first, then by trade.** It was
  category-only: thirteen industry tiles across the whole of India, with
  location reduced to a word the search box happened to match. Members look for
  suppliers *near them*, and this platform is already organised by district —
  every member is auto-joined to their district community — so location now
  comes first, which is also how the local directories people here already use
  (JustDial, Sulekha) are built: city first, trade second.

  District → category → listings, with a breadcrumb, on the website and in the
  app. Both levels are in the URL on web (`?district=Guntur&category=retail`),
  because "packaging suppliers in Guntur" is a thing people send each other.
  Choosing a different district clears the trade beneath it rather than landing
  on a combination with nothing in it, and there is an explicit "every district"
  escape hatch for anyone who wants the old whole-country view.

  **Counts are honest at both levels.** District tiles are derived from the
  businesses themselves rather than from the 58-district catalog the communities
  use, and the category counts are computed *within* the chosen district — so a
  tile can never promise rows that opening it will not show. Search deliberately
  cuts across the district: somebody typing a business name wants that business,
  not "nothing in Guntur".

  **It degrades rather than breaks while the data is thin.** There is one
  business in the directory today and it has a city but no district; districts
  arrive with the bulk import, which sets both. When no business carries a
  district the step disappears entirely and the screen behaves exactly as it did
  before, because a grid of empty district tiles would read as a broken
  directory rather than an empty one.

  **A listing with no district is browsed under its city.** That is not a
  convenience for the demo: `businesses.district` is filled by the bulk importer
  and the settings form, so a listing created any other way has a city and
  nothing else — and district-only browsing would have made those listings
  unreachable the moment the first business DID get a district, because they
  would have belonged to no tile at all. It also means the step is visible now
  rather than only after the import; the original "hide it until a district
  exists" rule was too strict and simply showed nothing.

  `district` also had to be threaded through to both clients — `Business` and
  `DirectoryBusiness` carried `city` but not `district`, and neither mapper read
  the column, so the value existed in Postgres and reached nothing.

### Added
- **Sequential unlock: finish a lesson to open the next.** A per-course option
  in the Learning manager, **off by default** and off for every course that
  already exists, so nothing changes until it is deliberately turned on. With it
  on, a learner works through the course in order; free preview lessons are
  never locked, and the first lesson is always open or nobody could start.

  **It is enforced in the database, not in the clients.** `lessons` had
  `using (true)` for SELECT, so every lesson row — including `content_url` and
  `body_md` — was readable by anyone holding the anon key, enrolled or not, and
  regardless of the member-level audience gate. A lock applied only in the app
  and the website would have been decoration: the next lesson would still come
  back from the API to anyone who asked for it directly. The read policy is
  tightened, and `lesson_access_state()` is the single thing that decides — RLS,
  the curriculum, the website and the app all ask it, so what the UI shows and
  what the API allows cannot drift apart.

  Proven on a real 34-lesson course: with the option on, **one** lesson row is
  returned by the API; completing it returns exactly two. With it off, all 34,
  as before.

  A locked course still has to be legible, so the curriculum comes from
  `course_curriculum()` — titles, order, duration, progress and which lesson is
  holding things up, with **no content column** — and the clients merge content
  in only for the lessons the database was willing to return. Without that, a
  dripped course would appear to lose its later lessons rather than show them
  locked, which is worse than no locking at all. A `lesson_cards` view keeps the
  catalogue and poster reads working for anyone; it deliberately bypasses RLS,
  which is safe only because it selects no content column.

  Both clients refetch the course after completing a lesson that was holding
  the next one back — otherwise the learner would finish a lesson and sit
  looking at a locked one until they reloaded. Only on a sequential course: a
  refetch after every lesson elsewhere would be a wasted round trip.

  Date-based release (open section 2 in week 2, everything opens on 1 March) was
  considered and deliberately left out. It is a separate feature with its own
  timezone and cohort questions, and half-building it alongside would leave two
  overlapping ways to lock a lesson.

### Added
- **Support, CRM and Reports are real.** All three have been in the admin nav
  since the console was built and none had anything behind it:

  - **Support** mapped over `TICKETS: Ticket[] = []`, so the table showed its
    empty state permanently, above four KPIs whose values were the literal
    strings `"0"` and `"—"` and a "Live chat" button that called
    `toast("Opening live chat queue…")` and opened nothing.
  - **CRM** rendered four pipeline columns mapping over `[]` beneath KPIs
    hardcoded to `0` — two of them carrying `+8%` and `+2%` trend arrows, which
    is fabricated movement on numbers nothing had ever measured.
  - **Reports** offered seven report cards whose PDF / Excel / CSV buttons
    called `toast("<name> exported (PDF)")` and wrote no file. A Platform Owner
    clicking "Revenue report → PDF" got a green success message and nothing else.

  This is the same defect already recorded here against Audit Logs (an Export
  that toasted success over `AUDIT_LOG = []`) and against the original bulk
  import (an "Import" that pushed rows into React state and saved nothing). The
  permission registry already carried the full `support.*`, `crm.*` and
  `reports.*` key sets, so the intent was always there — only the storage was
  missing.

  Migration **0233** adds `support_tickets`, `support_ticket_messages`,
  `crm_leads` and `crm_lead_activities`, with RLS: a member sees and may reply
  on their own tickets and never sees an internal note; leads are staff-only in
  both directions. New tables are granted `ALL` to `anon`/`authenticated` by
  default (the trap migration 0212 documents), so the grants were cut back to
  match the policies — verified afterwards that anon is refused outright and a
  signed-in non-staff member reads an empty set from both `crm_leads` and
  another person's tickets.

  Numbers that cannot be known say so. **Average first reply** is null until a
  ticket has actually been replied to, **CSAT** until one has been rated, and
  **win rate** until a lead has actually closed — all render "—". Printing "0m"
  or "0%" would be the same invention in a new shape.

  Reports export **CSV only, and say so on the button.** The old cards offered
  three formats and delivered none; a real `.xlsx` needs a writer in the bundle
  and a real PDF needs a layout per report, and shipping one of three while
  labelling it as three would repeat the original problem. Each report is gated
  on the permission for the *data* it contains rather than on `reports.view`
  alone — otherwise someone allowed to see reports but not revenue would export
  revenue and get an empty file from RLS, which reads as success.

### Changed
- **One auth design instead of two.** Sign-in and sign-up looked like different
  products because they *were* different layouts, and neither was shared.
  `LearningLoginShell` opened with `if (pathname !== "/login") return children`,
  so **/login rendered its own shell** — a story panel, a four-scene photo
  collage and its own stylesheet — and never saw the auth layout at all.
  Everything else (/signup, /forgot, /otp) got the other one: a map backdrop, an
  "experience panel" beside the form, a mobile map watermark and a ~170px
  atmospheric seam blending the halves.

  Both are gone, replaced by a single centred column on a quiet brand-tinted
  surface — two soft radials and a masked grid, all from theme tokens so dark
  mode follows without a second set of images, and all `pointer-events-none`
  under the form. The brand mark moved into the layout as `AuthMark`, so it
  renders once for every route and every screen size instead of three different
  ways. `AuthCard` keeps its chrome on desktop now: it used to drop its border,
  background and shadow at `lg` because the frosted panel beside it supplied the
  edges, and with the panel gone there was nothing left to give it shape.

  Deleted: `learning-login-shell.tsx` and its CSS module, `backdrop.tsx`,
  `experience-panel.tsx`, `auth-splash.tsx` (a 780ms boot animation ahead of a
  screen that is already instant). Their `globals.css` rules are **left in
  place** — about 47 lines, scattered between lines 4123 and 5634 and
  interleaved with rules that are still live, so cutting them by pattern risked
  breaking the stylesheet for a cosmetic saving. Worth a careful pass later.

- **The Invitation only screen got the attention, not the wizard.** With
  registration closed the wizard is unreachable, so the effort went to the
  screen people actually land on: three numbered steps saying what to do, and a
  note that the address has to match exactly the one their contact registered —
  which is the thing that will otherwise generate support messages.

### Fixed
- **"Invitation only" was only half true: the UI never asked.** The switch has
  worked on the server since migration 0229 — `auth-otp` refuses a signup and
  `check_oauth_signup_allowed` refuses a new Google account — but nothing in
  either client ever called `signup_open()`. So with registration closed, "Create
  account" stayed on the sign-in screen, "Join" stayed in the header, "Join free"
  stayed in the sidebar, and all of them led to the full signup wizard, which
  could only fail at the very last step, after someone had filled it all in.

  The gate is now read by the UI on web and in the app. Hiding the links is not
  the whole fix, because there are **eight** entry points into `/signup` plus
  bookmarks and shared links, so the signup screen itself is the enforcement
  point: with registration closed it shows an "Invitation only" panel
  explaining that accounts are created by the team and that they then sign in
  with that same address, and sends people to sign-in rather than leaving a dead
  end. The prominent calls to action are hidden on top of that.

  Three states, not two: while the answer is in flight the UI renders *neither*,
  because both guesses are visibly wrong — assuming open flashes "Create
  account" onto a closed platform, assuming closed hides it on an open one. On
  error it reports open, matching what `signup_open()` itself does with a
  missing config row; a wasted click is a far smaller failure than hiding the
  only way in from everybody because one request failed. Flipping the switch in
  the admin clears the cached answer, so it takes effect without a hard reload.

  Verified that anon can call `signup_open()` without a session (the login
  screen has to ask before one exists) and that it currently returns `false`.

- **Promote and Remove on a community roster did nothing.** They were
  `toast("<name> promoted to moderator")` and `toast("<name> removed")` over
  real members loaded from `community_members`, with no write behind either —
  and `setCommunityMemberRole` / `removeCommunityMember` already existed and
  were simply never called.

  Wiring them up was not enough, which only testing showed. The UPDATE policy
  was `is_community_admin(community_id)` and the DELETE policy
  `user_id = auth.uid() or is_community_admin(...)` — both ask whether the
  caller runs *that community*. A Platform Owner does not, so the update
  matched zero rows, and PostgREST answers **204 for an UPDATE that changed
  nothing**, exactly as for one that worked. The helper returned
  `{ error: null }` and the console would have said "promoted". Signed in as
  the owner, a role PATCH returned 204 and the role stayed `member`; the DELETE
  appeared to work only because the probe removed its own row, which
  `user_id = auth.uid()` allows.

  Same shape as the `deleteEventRemote` bug already recorded here, and as
  migration 0228 where the events policies had no host clause though the UI
  assumed one. Migration **0235** adds a staff clause beside the community-admin
  one, keeping every power a community admin already had: role changes need
  `communities.write`, removals `communities.delete`, since removing somebody is
  the destructive half and is not implied by being able to edit. Verified
  afterwards on the case that was failing — staff promoting and removing
  *another* member now lands.

- **A first reply from an unknown author was not counted.** Migration 0234.
  `tg_support_first_reply` tested `new.author_id is distinct from
  t.requester_id`, which is false when both are null — so a ticket raised by
  email and answered by something automated, or by a staff account since
  deleted (`author_id` is ON DELETE SET NULL), never had `first_reply_at`
  stamped and dropped out of the "avg first reply" average rather than
  contributing to it. Found by testing the trigger directly instead of only
  through the client, which always sends `author_id`; the normal path was
  correct, so this would have stayed invisible until the first automated reply.
  Verified all four cases afterwards: a staff reply stamps, an unknown author
  stamps, the requester replying to themselves does not, and an internal note
  does not.

### Changed
- **The admin console: 32 nav entries down to 15.** "Config" alone held eleven
  top-level destinations — Branding, Mobile App, Feed showcase, Levels &
  features, Database, Storage, CMS, SEO, Reports, API & Integrations and
  Automations — so finding a setting meant knowing which of the eleven someone
  had filed it under. "Feed showcase" was not even its own screen: it rendered
  `<CmsAdmin defaultTab="feed" />`, the CMS section's own tab given a second
  entry in the sidebar.

  Related work now sits together: **Spaces** (Communities + Groups & channels),
  **Staff & access** (Staff & roles + Security + Audit logs), **Analytics &
  reports**, **Messaging** (Campaigns + Email templates + Notifications),
  **Money** (Payments & gateways + Affiliate), **Settings** (Branding, Mobile
  app, Content & CMS, SEO, Levels & features, AI, Storage, Database) and
  **Integrations** (API & webhooks + Partner sync + Automations).

  **Merging the pages did not merge the permissions,** which was the whole risk.
  `staff.view`, `security.view` and `audit.view` are three separate grants that
  migrations 0219–0223 exist to keep apart, so the permission stayed attached to
  the *tab*: a section opens for anyone holding any of its tabs' permissions and
  then shows only the tabs they actually hold. `SLUG_TAB_PERMISSIONS` in
  `platform-rbac.ts` is the one table that both the tab strip and
  `canAccessAdminSlug` read, so they cannot drift. Verified by test: a
  `staff.view` holder sees only the Staff tab, an `audit.view` holder only Audit
  logs, a `users.view` holder cannot open the page at all, and a `reports.view`
  holder still reaches Reports now that it lives under Analytics.

  One access change, in the tightening direction: **Automations** had no
  `SLUG_PERMISSION` entry at all and fell through to the `admin.access` default,
  so any staff member could open it. It now requires `api.view`.

  The outer tab strip writes `?section=`, not `?tab=`. Twenty inner admin
  screens already use `urlKey="tab"`, and two strips on one key fight: the inner
  one would not recognise the outer value, fall back to its first tab and
  rewrite the URL, losing the outer selection.

  Retired slugs redirect rather than 404 — `/admin/logs`, `/admin/finance`,
  `/admin/cms` and the rest are in bookmarks and in links people have sent each
  other, and a 404 for `/admin/logs` would read as the audit trail having been
  removed.

### Removed
- **Menu entries for features that no longer exist.** The account menu still
  offered **Billing & plan** and **Security**, pointing at `/settings/billing`
  and `/settings/security`. Neither route exists — the real tabs are Account,
  Notifications, Language and Sync. They did not 404, which is why they
  survived: `/settings/[[...tab]]` falls back to the Account tab for an unknown
  tab, so both quietly opened the wrong page. Billing also showed a plan badge
  ("Max") for a subscription system removed on 2026-09-11.

  Also removed **My profile**, which pointed at `/profile` — the same place as
  the View profile button directly above it — and **Primary language**, a
  second row opening the same screen as App language. That screen still edits
  both languages, so nothing became unreachable. With one row left per group,
  the "Account" and "Preferences" headings went too.

  The same two dead links were in the main navigation's Account group
  (`src/lib/nav.ts`) and are gone from there as well. On mobile, the deep link
  `/pricing → /settings?tab=billing` was dropped (the web page it came from no
  longer exists) and `/delete-account` now points at `/settings` rather than a
  `?tab=security` that has not existed since General and Security were merged
  into one screen.

### Fixed
- **Level channels were filling with "was added by the Uniklife team".** Every
  membership insert wrote a system note into the room. For a group somebody was
  invited to that is the point — "Priya added Ravi" is real context. For the
  level channels it is noise: a member does not *join* "BOSS announcements",
  they are placed there by their level, so each placement wrote a line into a
  channel that exists to carry announcements. BOSS had two members and a column
  of these above the only real post.

  It was about to get far worse. The import creates one membership per member,
  so the **5,000-member import would have written 5,000 system messages into
  the level channels**, burying every announcement, with no way to clear them
  from the product.

  A note is now written only when the membership was a social act. A channel
  never gets one (every channel is `post_policy = 'admins'` — a broadcast
  surface), and neither does an automatic `import`, `programme` or `community`
  placement. Group chats are untouched, including "X added Y", "X left" and
  "X rejoined". The 88 notes already written were deleted; scoped to
  `sender_id is null and kind = 'system'`, so only machine-written notes could
  match. Verified afterwards that no system notes remain in any channel and
  that the 138 in group chats survived.

### Added
- **A second Platform Owner: `uniklife01@gmail.com`.** Granted the same
  `platform_owner` role (rank 100) as the bootstrap owner, so the two resolve
  identically — verified by comparing `has_platform_permission` for both
  accounts across `admin.access`, `users.read/write`, `staff.read/write`,
  `finance.read`, `billing.write`, `moderation.read`, `notifications.send`,
  `settings.write`, `audit.read` and `entitlements.write`, then by signing in
  for real and re-checking through that session rather than as service role.
  Member level set to VKM to match.

  Two things worth knowing. The address already had a **pending
  `learning_manager` invitation**, which `link_platform_staff_invite` claimed
  the moment the profile appeared — so the account briefly held that lesser
  role, and the grant was an update, not an insert. And the account had to be
  created with `created_by_admin`, because public signup is closed.

  One deliberate difference remains: the hardcoded bootstrap-owner fallback
  (`BOOTSTRAP_OWNER_EMAIL` on the web, `PLATFORM_ADMINS` in the Edge Functions)
  still names only `unikbizpro@gmail.com`. That is a recovery hatch for a
  database whose RBAC tables are empty, not a feature — every actual capability
  comes from the staff row. Widening it would double the blast radius of a
  compromised mailbox for no gain, so it was left alone.

- **Bulk import accepts Excel workbooks, not just CSV.** The picker took
  `.csv/.txt` only, so the usual route was "export the members sheet to CSV
  first" — an extra step that is also where phone numbers get mangled. An
  `.xlsx` now loads directly into the same mapping and dry-run flow; the parser
  is fetched only when an Excel file is actually chosen, so it stays out of
  everyone else's bundle.

  Cells are stringified on the way in, which matters more than it sounds: Excel
  stores a phone number as the *number* 919876543210, and without this it would
  reach the server as `9.19876543e+11`. Verified against a real workbook that
  phone digits survive, short rows are padded to the header width, and Excel's
  trailing blank rows are dropped. The old binary `.xls` is not readable — the
  error says to re-save rather than "something went wrong".

### Fixed
- **Bulk import has never once applied a member level.** Found while checking
  the importer against a real 5,000-member sheet. Every bulk import ever run
  reported complete success while putting **every member on BOSS**, whatever
  the sheet said.

  `admin-import` wrote the levels for a whole chunk with
  `upsert(rows, { onConflict: "id" })` on `profiles`, on the belief that
  PostgREST merges only the columns present. It does not — it compiles to
  `INSERT … ON CONFLICT`, and the INSERT was rejected for a missing `handle`
  (NOT NULL, no default) before the conflict clause was ever reached. The
  failure was caught and `console.error`'d under "a failed stage write must not
  fail the import", so nothing surfaced: the accounts were real and correct in
  every other respect, and only the level was wrong.

  Replaced with `import_set_member_levels`, a set-based `UPDATE` that touches
  only the journey columns and so cannot trip over `handle` — one statement per
  chunk at any chunk size. A failure now goes on the job's error list and back
  to the browser instead of into the logs; re-running the same sheet repairs
  the levels.

  This is the *same* failure as the misspelling bug below, one layer further
  down: that guard stops a bad level being written, this stops a good one being
  silently dropped. Both had to be fixed for a 5,000-row import to mean
  anything.

- **Imported members skipped the mandatory first password.** Their accounts are
  created with a random password nobody has ever seen, so they arrive by OTP or
  Google holding no credential of their own — but `must_set_password` was left
  at its `false` default, so they were never sent to the set-password screen
  that a member added one at a time gets. Now set for accounts created by the
  import; a member re-imported from a corrected sheet already has a password
  and is deliberately left alone.

- **The signup gate refused inserts it could not classify.** In
  `check_oauth_signup_allowed`, `is_google` was NULL rather than false when a
  row carried no provider metadata, so `if not is_google then return new` did
  not branch and the row fell through to the closed-signup refusal — rejected
  as a Google signup despite naming no provider. GoTrue always stamps a
  provider, so no live path was affected, but the gate now fails open for a row
  it cannot classify. Verified after the fix that a stranger arriving via
  Google is still refused while signup is closed, and that an admin-added
  member and a provider-less insert both pass.

- **The importer did not identify itself to the signup gate.** It now sets
  `created_by_admin`, like the single "Add member" path: an import is staff
  adding members and must keep working while public signup is closed.

- **The importer silently demoted members whose level was misspelled.** `admin-import` validated member-level spelling **only
  in a dry run**; a real run fell through to `journeyOf(...) ?? "boss"` and
  coerced anything it did not recognise to **BOSS — the lowest level** — with
  no error, no audit row, and afterwards no way to tell which members had
  been downgraded or from what. The import reported complete success.

  The trigger case is live: the partner platform's levels were described to
  us as "MSCB" and "Boss BCM", while this platform stores `msgb` and `boss`.
  A sheet or payload saying `MSCB` would have demoted **every MSGB member to
  BOSS**, silently, and the only evidence would have been members quietly
  losing access to things they should see.

  An unrecognised level now fails its row, in every run, **before any account
  is created** — not after, so the account is left untouched and the corrected
  sheet can simply be re-run (the import is idempotent per row). A **blank**
  cell still means BOSS: absence is not a mistake, a misspelling is. The
  dry-run-only copy of the check was removed as unreachable.

- **Member level changes now emit an event and leave a trace.** Previously a
  level change wrote nothing anywhere: `emit_event` is bound to `profiles`
  **INSERT** only, so no webhook could ever learn a level had changed, and a
  level set by the importer or by raw SQL was untraceable. Added
  `member_level_history` (from, to, origin, actor, timestamp) and a
  `user.level_changed` domain event. Without this, outbound sync of member
  level was not merely unbuilt — it was impossible.

### Added
- **The two-way user-sync foundation** (migration 0224): schema for pulling
  members (username, email, mobile, level) from a partner platform and
  keeping both sides in step, built generically so a second partner is
  configuration rather than a rewrite.

  Three things go wrong in user sync, and each has a table:

  - **Matching on email merges people irreversibly.**
    `sync_identity_links` binds a partner record id to a profile id once, and
    every later operation goes through that binding. This platform is
    especially exposed — `profiles.email` is nullable with *no* unique index,
    so an email match can return several rows and raise nothing.
  - **Echo loops.** `profiles.updated_by_origin` records who wrote a change so
    the dispatcher can skip what a connection wrote itself, and
    `sync_outbound_correlations` remembers recent outbound writes so an echo
    is still caught when the origin tag is lost in transit.
  - **Nobody deciding who owns a field** — the failure that looks like success
    for a month. `sync_field_ownership` forces the decision per field per
    connection; anything unresolvable is written to `sync_conflicts` rather
    than silently picked. Per your answer, ownership is per-field rather than
    one platform winning everything.

  Plus `sync_connections`, `sync_field_mappings` (JSON mapping document),
  `sync_value_map`, `sync_inbound_events` (unique on
  `(connection_id, external_event_id)` — dedupe for free), `sync_cursors`
  (watermark advances to *run start*, not newest record, or changes made mid
  run are dropped) and `sync_dead_letters`.

- **`sync_value_map` — vocabulary translation, which is the real day-one
  problem.** Most "generic payload mapping" is not clever expressions, it is
  translating one system's words into another's, and the member level is the
  case in point: `MSCB → msgb`, `Boss BCM → boss`. Matching is
  case/whitespace-insensitive because partner exports are untidy. The rule
  attached to it is that an **unmapped value fails the row** — never a
  default — for exactly the reason the bug above existed.

- **`sync_syncable_columns()` — an allowlist fixed in SQL.** A generic field
  mapper is by construction a data-export tool: whatever it can name, it can
  exfiltrate. The mapping document is user input, so the set of syncable
  columns lives in a SQL function instead: handle, name, email, phone,
  uniklife_journey, city, company. Nothing else, ever a credential or payment
  column.

- **`profiles.sync_consent_at` — consent as a `WHERE` clause.** Under the
  DPDP Act, sharing a member's email and phone with another company is a
  distinct purpose. Gating it from the first row is a filter; retrofitting it
  across a member base later is a project.

### Notes
- Partner credentials are stored as Vault secret *references*, never as
  plaintext in a table the app role can read.
- All new tables follow 0077: RLS on, no writes except service-role, with
  staff reads gated on `integrations.read` through the permission model
  0219–0222 established. Members can read their own level history.
- Verified on the live database that a level change writes a history row and
  emits `user.level_changed` carrying from/to/origin — inside a transaction
  that was rolled back, so no real data moved.
- Nothing is connected to a partner yet; `sync_connections.active` ships
  `false`. This is the foundation, not the wiring.

### Added (the sync engine itself)
- **`user-sync` edge function** — the working two-way engine on top of 0224.
  Partner-facing: `POST ?receive=<connection key>`, HMAC-verified in the
  Standard Webhooks shape (`sign("<id>.<timestamp>.<body>")`), which queues
  and returns immediately so a slow write can never make the partner think
  delivery failed and retry. Staff-facing: connection/mapping/value-map/
  ownership CRUD plus `test_connection`, `preview`, `suggest_mapping`,
  `pull`, `process_inbound`, `conflicts`, `dead_letters`.

- **`_shared/sync-map.ts` — the mapper.** Pure, no network, no database, so
  it can be reasoned about and tested directly. Enforces the four rules that
  matter: target columns must be on the SQL allowlist (the mapping document
  is user input, and a mapper that can name any column is an export tool);
  an unmapped enum fails the row and never defaults; required fields that go
  missing are reported rather than written as null; and values are normalised
  before comparison, because a diff that is never empty is an infinite loop.

- **`test_connection`** reports credential resolution, webhook-secret
  presence, reachability, mapping validity and whether the connection is
  actually live — each as a separate pass/fail with a reason, so a
  half-configured connection says which half.

- **`suggest_mapping`** proposes a mapping from a real partner payload by
  matching leaf field names (email/mobile/tier/username...), attaches the
  `member_level` value map automatically, and warns about exactly the failure
  this whole feature is shaped around: any level value not in the map will
  fail the record rather than silently becoming BOSS. Deterministic and
  offline — it costs nothing and cannot hallucinate a column, since anything
  it proposes is filtered back through the allowlist.

### Tested
Fifty checks, all passing — unit tests for the mapper plus three smoke suites
run against the **live deployment**, not mocks:

- **11 unit** (`deno test`): path reading, `MSCB → msgb`, unmapped level
  refused, off-allowlist column refused, objects refused rather than
  stringified, phone/email normalisation, ownership, conflict recording.
- **18 end-to-end** as a genuinely minted owner session: connection listing,
  the full `test_connection` check list, `preview` of the MSCB case,
  allowlist guard, AI suggestion quality.
- **8 inbound webhook**: valid signature accepted, replayed event id deduped
  to a single row, bad signature rejected, stale timestamp rejected.
- **13 behavioural**: identical payload is a no-op; `phone` (remote-owned)
  applies; a formatting-only phone change still writes nothing; an attempted
  **email hijack is ignored** because email is locally owned; a level
  promotion applies and lands in `member_level_history` with its sync origin
  and emits `user.level_changed`; our own write coming back is **dropped as
  an echo**; and an unmapped level fails the record, leaves the level
  untouched and dead-letters the payload for replay.

Two findings from testing rather than reading:
- **One early test was a false pass.** The "bad signature rejected" case was
  getting a 401 from the Supabase gateway before ever reaching our code,
  because the request carried no `apikey`. Re-tested with the header, it
  genuinely exercises the signature check — and a real signature was then
  tested too, which the first pass never did.
- **Operational consequence**: the partner must send the Supabase anon key as
  an `apikey` header alongside their signature, or their webhook is rejected
  at the gateway and never reaches us. That belongs in whatever we hand them.

All test data was removed afterwards — connection, member, identity link,
queue rows and the Vault secret. Verified back to 1 profile, 0 connections,
0 leftover secrets.

### Added (the rest of it — outbound, scheduling, admin UI)
- **Outbound push closes the loop** (migration 0226 + `push`/`push_all`).
  Member changes are drained from `domain_events` onto `sync_outbound_queue`,
  mapped into the *partner's* field names, signed and POSTed. Written as a
  queue rather than a trigger deliberately: a trigger that made an HTTP call
  would hold a transaction open on `profiles` for the length of somebody
  else's network round trip, so one slow partner would become slow writes for
  the whole platform.

  Three gates before anything leaves: the member must have an **identity
  link** with that partner (we don't invent members on their side as a side
  effect), must have **`sync_consent_at` set** (DPDP — sharing email and phone
  is a distinct purpose), and the change must not be **that connection's own
  echo**. A change caused by partner A *is* still forwarded to partner B.

  `status = 'dead'` is genuinely terminal — it is excluded from the due index.
  Worth noting because the existing `webhook_deliveries` path gets this wrong:
  it gives up at max attempts but leaves the row selectable, so exhausted
  deliveries are retried forever.

- **Scheduled, and verified running.** Three cron jobs: inbound every minute
  (latency a member notices — their level changed and the app still shows the
  old one), outbound every minute, and the reconciliation pull every fifteen
  (asking a partner's API every minute whether nothing changed is rude). The
  URL is written out in full and the secret read at run time, matching 0078 —
  baking it into the job body would expose it to anyone who can read
  `cron.job`. Cron authenticates by shared secret and is allowed **only** the
  three scheduled actions, so a leaked cron secret cannot rewrite a mapping.

- **Partner sync admin tab** (`partner-sync-admin.tsx`, `lib/user-sync.ts`),
  laid out in the order the work actually happens: create the connection,
  paste a real payload, let it propose a mapping, translate their vocabulary,
  decide who owns each field, test, then switch on. It shows the partner the
  exact webhook URL and signing scheme — including the `apikey` header
  requirement they will otherwise trip over. The level-map editor states
  plainly that an unmapped value fails the record rather than defaulting.

### Fixed (caught by verifying, not by reading)
- **Every cron run was being rejected before it reached the function.**
  `user-sync` deployed with `verify_jwt = true`, so the Supabase gateway
  answered `UNAUTHORIZED_NO_AUTH_HEADER` and the handler never ran. The jobs
  reported **"succeeded"** throughout, because pg_cron only knows whether it
  made the call — so nothing in the scheduler surfaced this. Found by reading
  `net._http_response` rather than trusting `cron.job_run_details`. Fixed by
  redeploying with `--no-verify-jwt` and pinning `[functions.user-sync]` in
  `config.toml` so a future deploy cannot regress it. Confirmed afterwards:
  both jobs now return 200 with real bodies.

### Tested (outbound)
15 further checks against the live deployment: no identity link enqueues
nothing; **consent gate blocks the share**; with both present it enqueues and
attempts delivery; a failed delivery is marked `failed` with the attempt
counted and backed off into the future; an immediate re-run respects the
backoff; a change this connection caused is **not sent back**; a change from a
*different* connection still is; at max attempts it goes `dead` **and stays
dead** on the next run; and a bad cron secret is refused.

One test initially looked like an echo-guard failure and was not: clearing the
cursor made the drain re-scan older events from earlier steps, which had
`origin: 'admin'` and correctly *should* enqueue. Re-run in isolation with a
single event, `enqueued: 0` — the guard works. Worth recording because the
first reading of that result was wrong.

### Added — invitation-only signup, with staff adding members by hand

Public registration can now be switched off, and **is off**. Migration 0229
adds `platform_auth_config.public_signup_enabled` (defaulting to true, so
applying it changed nothing until it was deliberately turned off) plus a
`signup_open()` function the login screens can call before anyone has a
session.

The switch is enforced **on the server**, in `auth-otp`, not by hiding a
button: `mayCreateAccount()` now requires both that the purpose is `signup`
*and* that registration is open. Verified live — a stranger attempting to
register gets **403 "invitation only"** while a login for an unknown address
still gets the ordinary **404**, so the reply never announces the platform's
signup state to someone probing addresses. It fails **open** on a read error,
because a transient glitch locking out every new member would be worse than
the thing the gate prevents.

- **Staff can add a member** (`admin-ops → create_member`): creates the auth
  account, the profile, a collision-safe handle, and an audit row. The
  account is marked `created_by_admin` in user metadata — the only thing that
  distinguishes it from a self-serve signup, since both run as service_role.
- **A settings toggle in User Management**, which is where the consequence
  lands: once the front door is shut, that screen is the only way anyone gets
  in. Changing it requires `security.configure`, not `users.write` — who may
  join the platform is a security posture decision.
- **`profiles.must_set_password`** is set on every admin-created member. They
  arrive with no password at all, so until they choose one the only thing
  guarding the account is access to the invite mailbox.

### Fixed — "Add New Member" had never once worked
The existing admin button inserted straight into `profiles` and never created
an auth account. It failed twice over: `profiles.id` is a NOT NULL primary key
**with no default**, and the insert supplied no id — so it was rejected before
reaching the database every single time. Confirmed by running it:
`null value in column "id" violates not-null constraint`. And had it
succeeded, the row would have had no `auth.users` behind it, so the "member"
could never have signed in.

It now goes through `create_member`, which creates a real account. District,
city and role are written afterwards, so a failure there leaves a usable
member rather than losing the whole invite.

### Google sign-in
Already implemented on both platforms, and left working. The existing
`check_oauth_signup_allowed` trigger refused **every** new Google account
unconditionally, with no way to permit one — the flag it should have been
reading did not exist. It now allows Google sign-up when public signup is
open, and always allows an admin-created member, so an invited person can use
"Continue with Google" with the address staff registered.

**Not verified, and worth knowing:** I could not exercise the real Google
OAuth path from here. Instrumenting the trigger showed that
`auth.admin.createUser` presents `raw_app_meta_data` as
`{"provider":"email"}` at INSERT time regardless of what is passed, so it
cannot stand in for a genuine OAuth sign-up. The admin-exemption half *was*
verified this way (`created_by_admin` does reach the trigger). Whether a real
Google sign-up is refused while signup is closed needs one live attempt with
a Google account that is not already a member.

### Fixed — haptics were firing all along, at 12% strength

Reported as "haptics are really not working". They were: every call site was
firing, the VIBRATE permission is in the manifest, `expo-haptics` autolinks,
and the admin `features.haptics` flag is `true` in the published config. The
problem was one layer down.

On Android, expo-haptics maps its impact styles onto
`VibrationEffect.createWaveform(timings, amplitudes)`, and the amplitudes it
ships — out of a possible 255 — are tiny
(`expo-haptics/android/.../HapticsImpactType.kt`):

| kind | duration | amplitude | strength |
|---|---|---|---|
| **light / soft** | 50ms | **30** | **~12%** |
| **selection** | 50ms | **30** | **~12%** |
| medium / rigid | 43ms | 50 | ~20% |
| heavy | 60ms | 70 | ~27% |

`Touchable` defaults to `haptics="light"`, so **effectively every tap in the
app was asking the motor for 12% strength**. On an LRA that is a faint
flutter; on the ERM motors in most mid-range Android phones — which is what
this app's members carry — it is nothing at all, and nothing at all through a
case. iOS renders the same calls properly on the Taptic Engine, which is
exactly why this only ever presented as "haptics are broken" on Android.

**The fix**: iOS keeps expo-haptics, because the Taptic Engine is the entire
point of those APIs. Android now drives the vibrator through React Native's
`Vibration`, which calls
`VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE)`
— verified in `react-native/.../VibrationModule.kt`. `DEFAULT_AMPLITUDE`
means the device's own preferred strength rather than a hardcoded fraction of
it.

Since an ERM motor cannot express "soft", weight is carried by **duration**
and meaning by **rhythm**: 10-12ms for a tap tick, 20ms for medium, 32ms for
heavy, and patterns for outcomes — two rising pulses for success, a
long-short stutter for warning, three flat pulses for error, legible without
looking at the screen.

Coverage was never the issue — there are 113 haptic call sites, the tab bar
fires on every switch, and `Touchable` has always defaulted to firing. Nothing
needed adding; the existing calls simply needed to be felt.

### Fixed (mobile audit) — typography, layout, dark mode and cache scoping

Two audits of the Expo app — one on data-loading correctness, one as a design
review. The findings below are the ones that change what a member actually
sees or does; the remaining items are listed at the end as known and not yet
addressed.

- **Every button label in the app was rendering in the wrong typeface.**
  `Btn` sets its label style inline, and inline styles never pass through
  `applyInter()` in `lib/sheet.ts`, so a bare `fontWeight` with no
  `fontFamily` fell back to Roboto/SF. The single most prominent text on any
  screen — "Enroll", "Join", "Pay ₹…" — was in the system font while the card
  text directly above it was Inter. On Android the 800 weight was also being
  synthesised into exactly the smeared fake-bold `lib/design.ts` exists to
  avoid. Now `fontFamily: fontFor(...)`.

- **Same bug on every avatar monogram**, which appears in the feed, chat,
  member lists, the tab bar and the header — so the mis-typefaced initial was
  on nearly every screen. Its ink was also hardcoded `#fff` over
  `colors.blue`, which is the **admin-published brand colour**: white is
  readable on the default navy and unreadable on a light one, so it failed
  silently and only for some tenants. Now `onColor(colors.blue)`, which is
  what `Btn` already did.

- **The Directory map card was unusable in the tab.** Its overlays are
  absolutely positioned at `bottom: 16`, and this screen *is* the Directory
  tab — so the selected-business card and its entire **Directions / Call /
  View Profile** row sat underneath the floating tab bar (~101pt on a
  home-indicator iPhone). The list branch cleared the bar; the map branch
  never consulted the insets at all.

- **"Owner" and "Paid" club chips were invisible in dark mode.** Hardcoded
  `#8A6A1F` on `colors.softGold` — which in dark mode is a translucent gold
  over a near-black page — is roughly **1.8:1**, so the chip read as an empty
  pill. The sibling "Official" chip on the same row already did it correctly
  with a theme token.

- **Four tab screens padded for the tab bar with four different magic numbers,
  and none used the helper that exists for it.** `glassTabBarHeight()`
  already includes the safe-area inset, but all four added `insets.bottom` on
  top of a constant that assumed it — over-scrolling by ~30pt on notched
  devices, with Profile's gutter 24pt deeper than the rest, so the bottom
  whitespace visibly jumped when switching tabs.

- **Tapping a room marked "Locked" tried to join it and showed an error.**
  `canJoin` gated only the pill's colour and label, not the row handler. It
  now explains why the room is locked. The handler also **returns** the
  promise instead of voiding it, so `Touchable`'s single-flight guard engages
  — `void join(...)` returned `undefined` and let rapid taps stack concurrent
  join requests.

- **"Leave club" fired instantly with no confirmation.** Delete and
  Remove-member on the same screen are both confirmed, so the one destructive
  action a *regular member* could reach was the only unguarded one — and it is
  triggered from a sheet that closes underneath it, so there was no
  acknowledgement either way. Now confirmed, and both joining and leaving
  toast.

### Fixed (mobile) — cached data was scoped to the record, not the viewer
Five cache keys omitted the user id while their fetchers were user-dependent:

- **`directory` is the serious one**, because it is the only one written to
  disk (`persist: true`). `fetchDirectoryBusinesses()` resolves
  `currentUserId()` and uses it for both the `isOwn` badge **and**
  `isVisibleInDirectory()` — so it decides *which rows exist at all*. One
  account's filtered directory was persisted under a key any other account on
  the device would read.
- `community` (carries `joined`, which drives the Join button, the composer
  and the rooms gate), `community-discussions` (carries `mine`, which drives
  the delete affordance), `business-follow` (carries `following` for the
  current user), and `channels` (carries `isMember` per room, which decides
  whether a tap opens or joins).

The `invalidate()` on sign-out is what has been covering these, so this was
one failed teardown away rather than actively leaking — but the persisted one
escapes that cover entirely.

### Known, not yet fixed (from the same audits)
Recorded so they are not rediscovered as new:
- `useCached` returns `error` and **not one of its 18 consuming screens reads
  it** — a failed cold fetch renders the *empty state*, so "the request
  failed" is shown as "No rooms yet" with no retry. `app/notifications.tsx`
  has the right pattern to copy.
- Several `lib/` fetchers swallow errors into `[]`
  (`businesses.ts:245`, `lms.ts:606`, `community-ops.ts:124`), which is the
  same failure wearing a different hat.
- **No pagination anywhere in the app** — zero occurrences of `loadMore`,
  `onEndReached` or `.range(`. Chat history is capped at the newest 100
  messages with no way to scroll back; feed 200, directory 200, leaderboard
  150 (which also silently redefines "top 150" as the whole population its
  total reports).
- The "Saved" feed filter intersects saved ids with the newest 200 posts, so
  anything saved longer ago silently vanishes.
- `Touchable` documents a 44pt minimum target it does not implement; six
  measured call sites are 24-35pt.
- 38 distinct font sizes against a 3-size scale, and sub-11px text at 40+
  sites — a migration rather than a sweep.

### Fixed (mobile audit) — event hosts could not manage their own events
- **Event creation was broken for every ordinary member, and had been all
  along.** The `events` write policies admitted `is_platform_admin()` (a
  hardcoded check for one owner email) and staff, and nobody else — there has
  never been a clause for the event's own host. The product is built as
  though there is:

  - `app/create/post.tsx` offers event creation to every member and calls
    `createEventRow({ hostId: user.id })`. The insert was rejected unless that
    member happened to be staff.
  - `app/event/[slug].tsx` computes `isHost` and shows cover upload, logo
    upload and delete when true. All three were refused by RLS, so a host
    tapped controls that silently did nothing.
  - `lib/events.ts:updateEventMedia` is documented *"RLS lets the host write
    their event"* — an assertion the database had never implemented.
  - `deleteEventRemote` reads "nothing matched" as "already deleted" and
    returns **success**, which is exactly what a host hit: the event was still
    there and they were told it worked.

  Migration 0228 lets a host insert an event with themselves as host, and
  update or delete one they host — extended to `event_ticket_types` and
  `event_occurrences`, since an event you cannot shape is not one you manage.

  The update's `with check` pins `host_id` to the caller, so a host cannot
  hand their event to someone else and cannot claim another's by writing their
  own id over it. Reassignment stays a staff action — it is how an event would
  be taken *away* from its owner.

  Verified with two real member accounts: a member creates, edits and deletes
  their own event; reassignment is blocked; and Bob can neither edit nor delete
  Alice's event, which is left byte-identical.

  This predates the 0219 hardening — the previous rule was
  `is_platform_admin() OR is_platform_staff()`, equally hostless — so 0219
  neither caused nor fixed it, it only made the staff half precise.

- **Community-hosted events were deliberately left alone.** Whether a district
  admin should edit an event in their district is a product decision, not an
  oversight to resolve quietly inside a bug-fix migration.

### Fixed (a bug that only a live peer could surface)
- **Every scheduled pull would have failed for this partner.** `pull` accepted
  `path`, `list_key` and `id_path` in the request body, so a staff member
  triggering a pull by hand could describe the partner's API shape. But cron
  runs `pull_all`, which iterates connections and has nowhere to read those
  from — so every *automatic* pull silently used the defaults `/users`, `data`
  and `id`.

  For a partner keying records on anything else — `member_ref`, `user_uuid`,
  `customer_id` — a manual pull would work perfectly and every scheduled one
  would fail with `record has no external id`. That is the worst shape a bug
  can take: it passes when you test it and fails when nobody is watching.

  Migration 0227 moves all three onto `sync_connections`, where they belong —
  they are properties of the partner, not of the call. A body override is
  still honoured for one-offs while working out a new partner's API. `id_path`
  now also reads through the same path reader the mapper uses, so a nested id
  like `meta.record_id` works; two different notions of "where a field is"
  inside one feature is how configuration becomes guesswork.

### Added (a stand-in partner, so the untested paths could be tested)
- **`mock-partner` edge function.** Two paths could not be exercised without
  something on the other end — `pull` (we call their list API) and outbound
  delivery (we POST to their endpoint) — so until now they were the only parts
  of the system that had never run against a live HTTP peer. "Never actually
  run" is not the same as "works", and the bug above proves it.

  It implements the contract from `docs/PARTNER_SYNC.md` and deliberately uses
  **different field names from ours** (`member_ref`, `contact.email_address`,
  `programme.level_code`) so the mapper has real work to do, plus one member
  carrying an undeclared level so the failure path is exercised too. It also
  doubles as a reference implementation for the partner's engineers.

  One thing it deliberately does **not** have: an in-memory log of what it
  received. The obvious version kept an array and exposed it for tests to
  assert against — which quietly does not work, because each invocation may
  run in a fresh isolate, so the POST lands in one and the read happens in
  another and the array is always empty. That produces a test failing for a
  reason unrelated to the code under test. Delivery is observable through the
  status code instead: a bad signature returns 401, which the sync records as
  a failed delivery.

### Tested (full round trip, 20 checks)
`supabase/functions/user-sync/__tests__/roundtrip.mjs` — the whole system
against a live peer: reachability; a real HTTP pull mapped from the partner's
field names into ours; `MSGB` resolved; origin tagged; the undeclared level
failing **without creating a member**; the watermark preventing re-application
on a second pull; a real signed POST delivered and accepted; **a deliberately
wrong secret rejected with 401**, so "sent" means the signature verified
rather than merely that someone answered 200; outbound replay, the path never
previously exercised; and an echo not returned to its originator.

Two of the six initial failures were my test, not the code — one grabbed the
oldest dead letter rather than the outbound one, and one asserted against the
unreliable in-memory array described above. Both are recorded because the
first reading of a red test is often wrong.

### Changed (partner level vocabulary confirmed)
- **The partner uses the same five level names we do** — BOSS, UBM, MSGB, SIP,
  VKM — confirmed 2026-09-21. The earlier "MSCB" and "Boss BCM" were a
  misremembering, not real partner values.

  So the mapper now recognises the five canonical names directly, case- and
  whitespace-insensitively: `MSGB`, `msgb` and ` Msgb ` all resolve to `msgb`
  with no value-map entry needed. Requiring five identity rows to say "these
  words mean themselves" would have been friction that earned nothing.

  **This is not a relaxation of the unmapped-value rule, and the tests pin
  that down.** Recognition is limited to exactly those five: `MSCB` fails,
  `Boss BCM` fails, `PLATINUM` fails. A near-miss is the dangerous case — the
  whole demotion bug was a near-miss being quietly accepted — so `MSCB` is
  deliberately *not* mapped to `msgb`. It is not a level; it gets rejected and
  somebody asks the partner.

  Also tightened the no-value-map path: a level mapped without any value map
  used to be stored verbatim and rejected later by the database constraint,
  producing an error nobody could act on. It is now normalised if recognisable
  and failed here if not, where the message can say what was wrong.

  A value map entry still takes precedence over canonical recognition, so a
  partner who later renames a level can be handled without code.

- `LEVEL_MAP_DRAFT` and `docs/PARTNER_SYNC.md` updated to the confirmed five.
  The doc no longer asks for the level list — it states it, and asks only to
  be told about additions or retired values.

### Fixed (gaps in my own work, found by auditing it)
- **`replay` was documented but never implemented.** The `user-sync` header
  comment listed it as an action; nothing handled it. Exactly the drift
  migration 0220 warns about — a docstring promising something that does not
  exist. Now implemented, and the header rewritten to match what is actually
  there. A replayed dead letter goes back on the **normal** queue rather than
  down a second apply path, so there is one implementation to keep correct
  rather than two that diverge.

- **Conflicts could be listed but not resolved.** Added `resolve_conflict`
  with a deliberate detail: choosing *theirs* actually **writes** their value
  rather than only marking the row settled. Marking it settled while the two
  systems still disagree means the conflict simply reappears on the next sync.
  The decision records who made it.

- **"No change" was hiding "we refused the change".** When field ownership
  discarded every incoming field, the skip reason read `no change` — which
  would send an admin to look at the partner's payload when the actual cause
  was their own ownership settings. It now names them:
  `ignored: this platform owns uniklife_journey`. Found because a test failed
  and the failure turned out to be **my test fixture**, not the code — the
  fixture never set ownership, so the level defaulted to locally-owned and the
  change was correctly discarded. The behaviour was right; the message was
  not.

### Added (admin)
- **Conflicts and failed records panel** in the Partner sync tab, with
  *Keep ours* / *Take theirs* per conflict and *Replay* per dead letter, plus
  the hint that a failed record is nearly always one missing level value.
- **"Load draft" on the level map**, pre-filling the vocabulary this team
  expects the partner to send (`Boss BCM`, `UBM`, `MSCB`, `SIP`, `VKM`). It is
  labelled a draft and toasts that it must be confirmed against the partner's
  real list — a plausible-looking guess is precisely how the original demotion
  happened, so this is a starting point to correct, never a substitute for
  their actual list.

### Tested (replay, conflicts)
16 checks against the live deployment: an unmapped level dead-letters;
replaying **before** fixing the map fails again (nothing is quietly guessed);
a second replay of the same letter is refused; adding the mapping then
replaying applies and writes the level; an invalid resolution choice is
refused; *take theirs* writes the value and records the decider; a resolved
conflict cannot be re-resolved; *keep ours* leaves the profile untouched; and
a locally-owned field reports the ownership rather than "no change".

### Added (docs)
- **`docs/PARTNER_SYNC.md` — the integration guide to hand the partner.**
  Written for their engineers rather than for us: the webhook contract in both
  directions, the Standard Webhooks signing scheme with a worked example, the
  pull API shape we expect, the field-ownership split, the DPDP position, and
  a go-live sequence. It leads with the two things only they can supply — one
  real sample record and the complete list of level values — because those are
  what actually block switching this on.

  It calls out the `apikey` header explicitly, with the exact error text, since
  omitting it produces a `401` that looks like a signature problem and is not.
  And it explains *why* an unrecognised level is rejected rather than defaulted,
  using the demotion bug as the reason — a partner who understands the
  consequence is far more likely to send a complete list.

### Added (security)
- `sync_read_secret()` (migration 0225) resolves one Vault secret by name for
  the sync function. Granted to `service_role` only, with `anon` and
  `authenticated` revoked **by name** — "revoke from public" does not remove
  those grants on a Supabase RPC, and a function returning arbitrary Vault
  secrets to `authenticated` would be a credential oracle. Verified after
  applying: anon `false`, authenticated `false`, service_role `true`.

### Key files
- `supabase/migrations/0224_user_sync_foundation.sql` — applied live and recorded
- `supabase/migrations/0225_sync_read_secret.sql` — applied live and recorded
- `supabase/functions/user-sync/index.ts` — the engine (inbound, outbound, pull, test, suggest); deployed
- `supabase/migrations/0226_sync_outbound_queue.sql` — outbound queue + cron; applied live and recorded
- `src/components/admin/partner-sync-admin.tsx`, `src/lib/user-sync.ts` — the admin tab
- `supabase/config.toml` — pins `verify_jwt = false` for user-sync
- `docs/PARTNER_SYNC.md` — integration guide for the partner's engineers
- `supabase/functions/_shared/sync-map.ts` + `sync-map.test.ts` — mapper and its tests
- `supabase/functions/admin-import/index.ts` — silent demotion fixed, level write
  repaired, `must_set_password` and `created_by_admin` set; deployed
- `supabase/migrations/0230_import_set_member_levels.sql` — applied live and recorded
- `supabase/migrations/0231_signup_gate_null_provider.sql` — applied live and recorded
- `src/components/admin/user-import.tsx` — Excel support; `read-excel-file` added
  as a dependency, dynamically imported
- `src/components/layout/account-menu.tsx`, `src/lib/nav.ts` — dead menu entries
  removed; deployed
- `src/components/admin/nav.ts`, `src/components/admin/sections.tsx`,
  `src/lib/platform-rbac.ts`, `src/app/admin/[[...slug]]/page.tsx` — admin
  restructure and per-tab permission gating
- `supabase/migrations/0233_support_and_crm.sql`, `0234_support_first_reply_unknown_author.sql`,
  `0235_staff_can_manage_community_members.sql` — applied live and recorded
- `src/components/admin/community-detail.tsx` — roster controls now write
- `src/lib/signup-gate.ts`, `mobile/lib/signup-gate.ts` — the gate the UI reads
- `supabase/migrations/0236_sequential_lesson_unlock.sql`,
  `0237_kill_switch_applies_to_every_feature.sql` — applied live and recorded
- `mobile/app/(auth)/signup.tsx` — Invitation only screen, matching the web
- `src/components/directory/directory-screen.tsx`, `mobile/app/directory/index.tsx`
  — district-first browsing
- `src/lib/mock.ts`, `src/lib/supabase/live.ts`, `mobile/lib/businesses.ts` —
  `district` threaded through to both clients
- `src/lib/lms.ts`, `mobile/lib/lms.ts` — curriculum merge and lock state
- `src/components/admin/lms-admin.tsx` — the course option
- `src/components/learning/course-detail.tsx`, `mobile/app/course/[slug].tsx` — locked rows
- `src/app/(auth)/layout.tsx`, `src/components/auth/auth-mark.tsx`,
  `auth-card.tsx` — the new single auth surround
- `src/components/auth/login-card.tsx`, `signup-card.tsx`,
  `src/components/layout/account-menu.tsx`, `sidebar.tsx`,
  `mobile/app/(auth)/login.tsx` — signup entry points gated
- `src/components/admin/support-admin.tsx`, `crm-admin.tsx`, `reports-admin.tsx`,
  `src/lib/admin-support.ts`, `src/lib/admin-crm.ts` — the three real sections
- `mobile/app/+native-intent.ts` — stale deep-link targets; ships with the next APK
- `supabase/migrations/0232_no_membership_notes_for_automatic_joins.sql` — applied
  live and recorded

## 2026-09-21 — Staff permissions are actually enforced at the database

### Security
- **Staff writes now require a permission, not just a staff row.** The
  platform models 546 permission keys across 30 roles, with per-staff
  grant/deny overrides — but 122 live RLS policies were written against
  `is_platform_staff()`, which answers only "is there an active row in
  `platform_staff`". No role, no rank, no permission. So at the database a
  `read_only` auditor (rank 20, which migration 0031 deliberately strips of
  every write, delete and export grant) and `platform_owner` (rank 100) were
  the same principal.

  62 write policies across 58 tables were affected. Any active staff member
  could go straight past the admin console into `payments`,
  `payment_gateways`, `billing_coupons`, `affiliate_payouts`,
  `platform_auth_config`, `system_settings`, the whole entitlement matrix
  (`level_entitlements`, `user_entitlement_overrides` — i.e. grant anyone
  anything), other members' private `messages`, and `audit_logs`.

  The sharpest case was approvals: migration `0217` hardened
  `decide_approval()` so a failed permission check actually denies, but
  `platform_approval_actions` still accepted direct inserts from any staff
  member — the door beside the lock.

  Each policy now asks for the permission that matches what it protects
  (`finance.write` for money, `settings.configure` for the kill-switch and
  entitlements, `security.configure` for auth config and approvals,
  `moderation.write` for private DMs and reported content, `users.write`,
  `businesses.write`, `communities.write`, `learning.write`, `events.write`,
  `cms.write`, `communications.write`, `ai.write`). Coarse write policies
  went from **62 to 1**; permission-gated write policies from 21 to 83.

  Every non-staff clause was preserved verbatim — a business owner still
  edits their own business, a member still deletes their own message, a
  community admin still moderates their own community, a course author still
  owns their course, an attendee still cancels their own registration.

  Concrete effect: `finance.write` is now held by 4 roles instead of all 30.
  `settings.configure` by 3. The one pending staff invite
  (`uniklife01@gmail.com`, `learning_manager`) resolves to `learning.write`
  and is denied finance, billing, settings, security, moderation and user
  writes — before this, accepting that invite would have granted all of them.

- **Read policies were deliberately left alone.** `is_platform_staff()` is
  still the right question for "may this person open the admin console", and
  63 migrations depend on it. Narrowing reads is a separate, larger exercise.

- **The one remaining coarse write policy is intentional**: `audit_logs`
  INSERT still accepts any staff member, because everyone must be able to
  file their own audit row. It was tightened to drop the `actor_id is null`
  escape, so an unattributed audit entry can no longer be written. There is
  still no UPDATE or DELETE policy — rollback goes through
  `rollback_audit_log()`.

### Added
- **Two permission keys that code checked but nobody had seeded**:
  `billing.write` (checked by `admin-ops` for `grant_plan`) and
  `notifications.send` (checked by `send-notification`). Because neither
  existed in `platform_permissions`, they could only ever pass via the
  owner/super-admin short-circuit — the fallback key beside them was doing
  all the work. Both are now seeded and granted to the roles that already
  hold the matching `finance.write` / `notifications.write`.

### Known gap, deliberately not changed
- `platform_role_permission_groups` is seeded but never read by
  `has_platform_permission()`, so assigning a permission *group* to a role
  still does nothing. Switching it on was measured first and rejected for
  this migration: it would silently widen 20+ roles at once
  (`subscription_manager` +50 finance keys, `analytics_manager` +54), and
  `events_manager` is assigned the **learning** group, which looks like a
  seeding error. The group contents need auditing before resolution is
  enabled — that is a deliberate change, not a side effect of hardening.

### Market research behind this
Reviewed staff RBAC in Circle, Mighty Networks, Hivebrite, Bettermode,
Discourse, Disciple, Stripe, Shopify, Slack, Zendesk, HubSpot, Moodle,
Teachable, Thinkific, Kajabi and Alibaba. Conclusions that shaped the work:
Uniklife already ships more roles and permissions than any of them (Stripe
~30 roles, Shopify 19 permission categories, Zendesk caps custom roles at
197), so adding more would have widened the gap rather than closing it.
Moodle's stated rule — *always ask "has capability X?", never "is role Y?"* —
is precisely what the 122 coarse policies were violating, and
"front-end-only enforcement / hiding admin nav is not authorisation" is the
most commonly cited anti-pattern. Seat limits were considered and rejected:
they are a pricing lever for platforms that sell admin seats, and buy
nothing here except lockout bugs.

### Changed
- **Permission-group audit finished, and the answer is written into the
  schema.** The follow-up flagged above is now closed. Three tables
  (`platform_permission_groups`, `platform_permission_group_items`,
  `platform_role_permission_groups`) read like a live permission-resolution
  chain, but `has_platform_permission()` consults none of them. The
  temptation is to "finish" it. That is wrong twice over:

  1. It would widen silently and broadly — 20+ roles gaining permissions at
     once (`subscription_manager` +50, `analytics_manager` +54,
     `content_moderator` +41, `security_team` +35).
  2. More fundamentally, the groups are not curated permission sets. They
     are whole-module bundles from the 23-module × 19-action cross-product
     in 0029: the `analytics` group is every action on `analytics` +
     `reports` + `dashboard` (64 keys, only 7 of them reads, 9 of them
     delete/configure/export). Granting "the analytics group" to Analytics
     Manager would hand it `analytics.delete`, `reports.configure` and
     `dashboard.suspend`. A bundle that coarse is not a grant unit.

  What groups *are* for already works: the role builder's `toggleGroup()`
  stamps a group's keys into the explicit permission set, saved as ordinary
  `platform_role_permissions` rows. The group is applied at authoring time,
  not consulted at check time — which is what keeps "what can this role do?"
  answerable from a single table.

  `platform_role_permission_groups` is dead: read by neither the permission
  function nor the admin UI, and its rows disagree with reality
  (`analytics_manager` is stamped with a 64-key group while holding 10 of
  them; `events_manager` is stamped with the **learning** group, a seeding
  error). Migration 0220 records all of this as `COMMENT ON` against the
  three tables plus `has_platform_permission()` and `is_platform_staff()`,
  so the warning is visible from the database itself rather than only in a
  changelog. No data, policies or grants were changed.

  One open item this surfaced, not fixed here: because the bundles are so
  coarse, ticking a group in the role builder grants more than its name
  suggests. That is fixed by curating the group contents, not by making
  them resolve — a deliberate design pass, separate from this hardening.

### Security (reads)
- **The reads where reading *is* the harm are now gated too.** 0219 dealt
  with writes and deliberately left reads alone, because over-narrowing a
  read breaks the admin console in ways only discovered by the person who
  can no longer do their job. Migration 0221 takes the subset where staff
  visibility itself is the risk:

  - **private mail** — `conversations`, `conversation_participants` now ask
    for `moderation.read`. Reaching into somebody else's thread is a
    moderation act, not a consequence of having a staff row.
  - **accusations** — `reports` (`moderation.read`).
  - **money** — `payments`, `billing_coupons`, `coupon_redemptions`,
    `subscription_audit_logs`, `subscription_usage`, `user_subscriptions`,
    `complimentary_memberships`, `event_orders`, `event_tickets`,
    `event_payment_events`, and the five affiliate ledger tables
    (`finance.read`).
  - **member records** — `user_settings`, `user_onboarding`,
    `entitlement_denials` (`users.read`).

  Effect: `finance.read` is held by 5 roles instead of all 30,
  `moderation.read` by 10. The pending `learning_manager` invite resolves to
  `learning.read` and is denied all three — it can no longer read a member's
  private conversations, payment history or settings.

- **Member self-access was preserved everywhere and verified after applying.**
  A member still reads their own payments, settings, subscription and
  onboarding row; a participant still reads their own thread via
  `can_access_conversation()`; an affiliate partner still sees their own
  conversions and payouts; an event host and event staff still read their
  own orders and tickets; a reporter still sees the report they filed.
  `user_settings` and `user_onboarding` were checked specifically because
  their staff policy has no "own" clause — both carry a separate `_own`
  policy granting the member ALL on their own row, so the settings screen is
  unaffected.

- **Operational reads were left coarse on purpose** — businesses, events,
  courses, posts, teams and the RBAC catalogue. Staff broadly need them,
  they are largely public already, and narrowing them buys privacy nothing
  while risking a console that renders empty tables.

- **The staff console's own records are gated too** (migration 0222). These
  five tables — `platform_staff_devices`, `_sessions`, `_metrics`,
  `_permission_overrides` and `platform_security_policy` — hold staff PII
  rather than member PII (IP addresses, device fingerprints, session
  histories, per-person performance figures), and every active staff row
  could read all of it about every colleague.

  0221 held them back for fear of blanking the console. That was resolved by
  reading the console rather than guessing: `StaffAdmin()` already refuses
  to render unless the viewer holds `staff.view` / `staff.read`
  (`staff-admin.tsx:156`), so gating these tables on `staff.read` matches the
  gate already on the door — anyone who can open the panel can read what it
  shows, and anyone who cannot open it loses nothing they could reach.
  `has_platform_permission()` aliases `.read` to `.view`, so a role holding
  `staff.view` satisfies it without a second row.

  Two details that would have caused silent breakage, both checked first:
  `registerCurrentDevice()` runs for **every** staff member on sign-in
  whatever their role, and SELECTs its own device row by fingerprint to
  choose between update and insert — so the device and session policies keep
  a self-clause, or a staffer without `staff.read` would insert a duplicate
  device row on every login. And the permission bootstrap
  (`fetchMyStaffAccess`) reads only `platform_staff`, `platform_permissions`
  and `platform_role_permissions`, so there is no circular dependency where
  loading your permissions would itself require a permission.

  **Final totals across 0219 + 0221 + 0222**: policies on the coarse
  `is_platform_staff()` gate went from **122 to 29** — 28 operational reads
  (directory, events, courses, feed, the RBAC catalogue, approvals, org
  chart) plus the one intentional `audit_logs` insert. Permission-gated
  policies went from **21 to 111**.

### Changed (role builder)
- **Permission groups no longer hand out dangerous permissions** (migration
  0223). 0220 established that groups are authoring-time stamps — the role
  builder's `toggleGroup()` expands one into explicit
  `platform_role_permissions` rows — and that the design is right. The
  problem was what the groups *contained*: built from the 23-module ×
  19-action cross-product in 0029, a "group" was every action on a module.
  One click labelled "Analytics" granted `analytics.delete`,
  `reports.configure` and `dashboard.suspend` alongside the reads somebody
  actually wanted.

  `platform_permissions` now carries `is_dangerous`, set for the
  irreversible, exfiltrating and privilege-altering verbs — `delete`,
  `export`, `configure`, `transfer` — plus named singles:
  `permissions.override`, `roles.write`, `users.ban`, `users.delete`, the
  staff credential resets (`reset_password`, `reset_mfa`, `force_logout`,
  `revoke`), money movement (`issue_refund`, `settlement`, `export_gst`) and
  the break-glass switches (`system.critical`, `demo_data.toggle`). 107 keys
  in total. Those keys were then removed from every group bundle.

  `suspend` is deliberately **not** dangerous — suspending a member is
  routine, reversible moderation work and belongs in a community
  moderator's normal kit. Flagging it would make the flag noise.

  Dangerous keys remain fully grantable; they are simply no longer bundled.
  You can still give a role `analytics.delete` — you now have to mean it.

  Group sizes after: analytics 64 → 52, finance 57 → 43, content 48 → 40,
  security 43 → 35, staff 29 → 19, learning/marketplace/communities 42 → 34.
  `read_only_pack` is unchanged at 23, since it never held a dangerous key.

- **Zero blast radius, and verified as such.** Because groups are not
  resolved at check time, editing group membership grants and revokes
  nothing — `platform_role_permissions` was unchanged by this migration (the
  row count moved only by the 8 rows migration 0219 added for
  `billing.write` / `notifications.send`). Nobody signed in today gained or
  lost a permission; only what a future click in the role builder produces
  has changed.

- **The flag is wired, not decorative.** 0220 warned about tables that look
  wireable and are never read, so `is_dangerous` was surfaced in the same
  change rather than left for later: `PlatformPermission.isDangerous` in
  `src/lib/platform-rbac.ts`, and the role-builder matrix renders a
  dangerous key in danger colours with a tooltip explaining that it is
  excluded from every group bundle and must be granted deliberately.

### Fixed
- **A deny override was cosmetic against its own alias.** Correcting an
  earlier note in this entry, which claimed `fetchMyStaffAccess` never reads
  `platform_staff_permission_overrides` — it does, and applies both grant
  and deny. The real defect was narrower. `hasPermission()` treats
  `.read`/`.view` and `.write`/`.edit` as interchangeable, and
  `has_platform_permission()` applies the same aliasing *inside* its deny
  check — but the client deleted only the exact key from the permission set.

  So denying `users.read` on a role that also holds `users.view` left the
  alias in the set: the console kept rendering the control, and the click
  then failed against RLS. A dead button rather than a hole — the database
  was denying correctly throughout — but the two now agree. The client
  drops the alias alongside the key, mirroring the SQL.

### Key files
- `supabase/migrations/0219_staff_permission_enforcement.sql` — writes; applied live and recorded in the ledger
- `supabase/migrations/0220_permission_group_semantics.sql` — comments only; applied live and recorded
- `supabase/migrations/0221_sensitive_read_enforcement.sql` — sensitive reads; applied live and recorded
- `supabase/migrations/0222_staff_console_read_enforcement.sql` — staff console records; applied live and recorded
- `supabase/migrations/0223_dangerous_permissions_and_safe_groups.sql` — is_dangerous + group curation; applied live and recorded
- `src/lib/platform-rbac.ts`, `src/components/admin/staff-admin.tsx` — surface is_dangerous in the role builder

## 2026-09-18 — Release 1.2.90 (193) — Settings simplified to one section, web Channels bugfix

### Fixed
- **Web Settings crashed on load** once General and Security were merged
  onto one tab: both screens call `subscribeUserSettings` for the same
  user, and Supabase's realtime client keys a channel by its topic string
  — two `.channel("user-settings-<id>")` calls for the same id resolved to
  the same already-subscribed channel, so the second `.on()` threw "cannot
  add postgres_changes callbacks after subscribe()". Fixed by giving each
  call a unique topic (a per-call sequence suffix) so independent screens
  can each hold their own subscription to the same row.
- **Web Channels rail was broken on desktop**: the level cards had no
  `shrink-0`, so the flex column squeezed every card down to fit the
  visible area instead of scrolling — rooms were clipped out entirely,
  leaving only the gradient header and a sliver of white behind it. Added
  `shrink-0` to each card and a real `no-scrollbar` CSS utility (the class
  was already used on the Communities page but was never actually defined,
  so its horizontal scrollbar was never hidden there either) so the scope
  filter row no longer shows a native scrollbar.

### Changed
- **Settings is one section now, on both platforms.** Mobile's separate
  General/Security tabs are gone — everything lives in one scrolling list.
  Web's General and Security tabs were merged the same way (both render
  under the single "Account" tab); Notifications and Language stay as
  their own tabs since they weren't part of what was asked to fold in.
- **Removed, as asked, on both platforms**: Currency (nothing on the
  platform is priced any more), Private profile, the Notifications and
  Alert-sound toggles, all six profile-visibility toggles (show email/
  phone/location, searchable, activity visible, read receipts), and the
  Consent group (marketing emails, analytics, AI training, AI history).
  App Language is now English and Telugu only — the two the app is
  actually translated into.
- **"Invite members" renamed to "Apply"** on mobile (same destination).
- **Two-factor authentication (TOTP) and "Recovery codes saved" removed**
  from Security on both platforms, along with the QR-enrollment modal and
  its handlers on web. Login alerts and password change stay — those are
  real account safety, not preference clutter. Passkeys weren't mentioned
  and were left as-is.
- **Phone is easy to edit now.** Mobile's Phone row was read-only before;
  it's now tap-to-edit inline (pencil icon → text field → save), writing
  to `profiles.phone` via the existing `updateMyProfile`. Web already had
  a proper OTP-verified phone-link flow under Login & MFA — left as is,
  since OTP verification is the right amount of friction for a number tied
  to login.
- **Devices stayed** on both platforms, and delete-account now lives at
  the bottom of the Devices tab on web (it was its own "Data & consent"
  tab, which had nothing left in it once consent was removed).

### Key files
- `mobile/app/settings.tsx` — full rewrite, single-section
- `src/components/settings/settings-screen.tsx`, `settings-shell.tsx`, `tabs.ts`
- `src/components/security/security-screen.tsx` — 2FA/recovery/privacy/consent removed
- `src/components/i18n/language-screen.tsx` — currency picker removed, App language trimmed to en/te
- `src/components/channels/channels-screen.tsx`, `src/app/globals.css` — rail bugfix
- Mobile release 1.2.90 (193)

## 2026-09-18 — Release 1.2.89 (192) — Communities held back, stale client cache cleared, Channels redesigned on web

### Changed
- **Communities is hidden platform-wide, reversibly.** Added a
  `surface.communities` kill-switch (same mechanism as `surface.tracker`,
  `surface.learning`) — off today, on nothing else. The hub, a club's own
  page, and its threads all gate off on both platforms; a member who still
  has an open link is bounced back rather than left on a broken page. The
  backend is untouched: the district auto-join triggers on `profiles`/
  `businesses` city changes (from 0134) keep running, memberships and posts
  stay live — verified by reading the trigger definitions directly rather
  than assuming. Search's `community` kind is now gated too
  (`SEARCH_KIND_GATE` on both platforms was missing an entry for it, which
  would have let typing a community name bypass the new gate entirely).
  Re-launch later is an admin toggle (Member levels & feature flags), no
  code change.
- **Mobile navbar's Communities tab now opens Directory; web's top nav slot
  now opens Channels**, both as requested in place of the tab/link simply
  vanishing. The mobile tab slot key stays `"clubs"` (only its title/icon/
  screen changed) so already-published admin tab-config values aren't
  orphaned.
- **Web Channels page redesigned**, matching the level-grouped design
  already shipped on mobile: rooms group into one card per member level
  (BOSS → UBM → MSGB → SIP → VKM) with a gradient header and a "Your level"
  pill, instead of one flat list. The desktop empty state (before a room is
  picked) was previously a blank centred icon filling two-thirds of the
  page — replaced with a proper landing view: a gradient hero banner plus a
  level-grouped grid of every room as a second way in, so desktop reads as
  a finished page rather than dead space next to the rail.
- **Second pass on the same page for a friendlier, easier-to-approach feel**:
  a gradient icon badge and "Find your people" headline replace the plain
  "Channels" title; the search bar is now a full pill with a focus ring
  instead of a flat grey box; scope filters (All/Groups/Channels/Discover)
  gained icons and a raised active state; empty/no-results copy was
  rewritten in plainer, warmer language with a matching icon instead of a
  bare sentence; the room-block cards got larger radii and padding; and the
  join button now reads "Say hi in `<room>`" instead of the generic
  "Join group".

### Fixed
- **Stale community/member data was still showing on mobile after both the
  Communities gate and an earlier data cleanup.** Root cause: the on-disk
  query cache (`mobile/lib/query-cache.ts`) persists screens for up to 24h,
  and a screen nobody can navigate to anymore never gets the chance to
  revalidate — its stale copy just sits on the device indefinitely. Added a
  one-time forced cache-epoch wipe that runs the existing (previously
  sign-out-only) `invalidate()` on first launch after this release, keyed
  off a `CACHE_EPOCH` counter so a future release can force the same wipe
  again without waiting on a signed-out user. Web's store was already
  content-free by design (`PERSIST_UI_KEYS` only) and needed no change.

### Database
- `supabase/migrations/0218_surface_communities.sql` — seeds
  `platform_features` (`surface.communities`, `global_enabled = false`) and
  its five `level_entitlements` rows (enabled, per the usual convention —
  `global_enabled` is the real switch). Applied live via
  `supabase db query --linked` and recorded in the migration ledger.

### Key files
- `mobile/lib/entitlements.ts`, `src/lib/entitlements.ts` — `surfaceCommunities` feature key
- `mobile/lib/surfaces.ts`, `src/lib/surfaces.ts` — `communities` surface flag
- `src/lib/nav.ts` — `communities` NavGate, `topNav` swapped to Channels
- `src/components/ui/surface-gate.tsx`, `src/app/(app)/communities/page.tsx`, `src/app/(app)/community/[slug]/page.tsx`
- `mobile/app/(tabs)/_layout.tsx`, `mobile/app/(tabs)/clubs.tsx`, `mobile/components/glass-tab-bar.tsx`, `mobile/app/directory/index.tsx`
- `mobile/app/communities/index.tsx`, `mobile/app/community/[slug].tsx`, `mobile/app/community/thread/[id].tsx`, `mobile/app/(tabs)/home.tsx`, `mobile/components/explore-panel.tsx`
- `mobile/lib/search.ts`, `src/lib/search.ts` — `SEARCH_KIND_GATE`
- `mobile/lib/query-cache.ts` — `CACHE_EPOCH` forced wipe
- `src/components/channels/channels-screen.tsx` — level-grouped rail + redesigned desktop empty state
- `supabase/migrations/0218_surface_communities.sql`
- Mobile release 1.2.89 (192)

## 2026-09-18 — Release 1.2.88 (191) — the Business Directory browses like Communities now

The directory listed every business flat, filtered by a scrolling row of
emoji chips built from whatever free text an owner happened to type as
their category. Communities solved the equivalent problem (fifty-nine
districts, no fixed list) by grouping into tiles instead; the directory now
does the same for industries.

### Added
- **A 13-category industry taxonomy** (`mobile/lib/business-categories.ts`,
  `src/lib/business-categories.ts` — identical on both platforms bar the
  icon component type): Manufacturing, Technology & IT, Textiles & Apparel,
  Agriculture & Food, Construction & Hardware, Chemicals & Pharma,
  Jewellery & Gems, Automotive, Logistics & Warehousing, Electronics &
  Electrical, Retail & Trading, Healthcare & Wellness, Professional
  Services, plus an Other catch-all. Chosen to match how IndiaMART,
  TradeIndia and Justdial already split their own top-level categories,
  since that's the vocabulary a business owner here already knows. Each
  bucket carries a real icon (verified against the installed Ionicons glyph
  map on mobile, and against the actual generated `icons.tsx` re-exports on
  web — not assumed) and a colour; `bucketOf()` classifies any business's
  free-text `category` field into one of them by regex, so "Software
  Services" and "IT Solutions" both land on Technology & IT without the
  owner having picked from a list.

### Changed
- **Directory list view: category tile grid, Communities-style.** Landing
  on the directory (no search, no category open) now shows a tile per
  populated category — coloured icon badge, label, live business count —
  instead of a flat list behind an emoji-chip filter row. Tapping a tile
  "opens" it exactly the way tapping a district opens it in Communities:
  filters the same screen to that category's businesses, with a compact
  header and an "All categories" link back, rather than navigating to a
  new route. The full flat business list and the map view are both still
  there — this replaces how you *arrive* at them, not the list or map
  themselves.
- **Map view's category rail now uses the same 13 buckets**, so a category
  means the same thing switching between Directory and Map — previously
  the map had its own independent raw-text chip row.
- Live category data was essentially empty for this pass (businesses were
  wiped in a recent migration, one test row remains) — the taxonomy is
  therefore built from the product's own defined categories rather than a
  statistical read of near-empty live data.

### Key files
- `mobile/lib/business-categories.ts` (new), `src/lib/business-categories.ts` (new),
  `mobile/app/directory/index.tsx`, `src/components/directory/directory-screen.tsx`,
  `src/components/maps/map-view.tsx`

Built `assembleRelease`, confirmed `versionCode 191` / `versionName 1.2.88`,
published to R2. Web rebuilt and redeployed via `cf:deploy`.

## 2026-09-18 — Release 1.2.87 (190) — the two deferred security items, closed

Followed up on the two deferred items from the security pass below (mobile
session storage, admin route gate); the third (leaked-password-protection)
is confirmed genuinely unreachable from any tool available in this session.

### Security
- **Mobile: the Supabase auth session moved to the OS Keychain/Keystore.**
  It previously lived in the same plain `expo-sqlite` `localStorage`
  polyfill as ordinary cached screen state — readable unencrypted from a
  rooted device or a backup extraction. New adapter
  (`mobile/lib/secure-session-storage.ts`) stores it through
  `expo-secure-store` instead, chunked across multiple entries (a real
  session exceeds SecureStore's ~2KB per-value ceiling; chunking avoids
  adding an encryption library and its own native module, unlike the
  upstream Supabase guide's aes-js approach). **No one is signed out by
  this**: `getItem` migrates a session already sitting in the old plaintext
  location on first read, then erases it from there — old and new devices
  both carry straight through.
- **Admin route gate (`AdminGate`) — re-verified, not changed.** Traced the
  actual render path rather than assuming: the one admin page
  (`src/app/admin/[[...slug]]/page.tsx`) is a Server Component that passes
  only a URL slug down; all real rendering and data-fetching happens in
  `AdminSection`, a Client Component that never mounts until `AdminGate`'s
  check resolves. There is no server-rendered sensitive payload to leak —
  confirmed, not just asserted. A true server-side gate would need
  migrating the whole app off client-only (localStorage) auth to
  `@supabase/ssr` cookie-based sessions — a major, wide-blast-radius change
  to authentication itself, well outside what this pass should touch.
- **Leaked-password-protection: confirmed unreachable, not fixed.** It is
  not in the Supabase CLI's `config.toml` schema at all (checked the
  current docs directly) — it's a Management-API/dashboard-only Auth
  setting, and this session has no Management API token (the Credential
  Manager read path is blocked by the auto-mode permission classifier, and
  no `SUPABASE_ACCESS_TOKEN` exists in the environment). Needs one dashboard
  toggle: Authentication → Policies → Leaked password protection.

### Key files
- `mobile/lib/secure-session-storage.ts` (new), `mobile/lib/supabase.ts`

Built `assembleRelease`, confirmed `versionCode 190` / `versionName 1.2.87`,
published to R2.

## 2026-09-18 — Platform-wide security pass: 4 real vulnerabilities found and fixed

Ran `supabase db advisors --type security` against the live database plus a
manual read of every `SECURITY DEFINER` function reachable by `anon` or
`authenticated`, and a sweep of every `dangerouslySetInnerHTML` in the web
app. Found and fixed four real, independently-verified issues; confirmed a
wide range of other things safe rather than assuming (documented below so
the "why" isn't re-litigated next time). All four were confirmed exploitable
against the live system before the fix and confirmed closed after.

### Security
- **Two tables readable by anyone, no login required** —
  `platform_features_retired` and `archived_district_rooms` were created
  without RLS (the first via `LIKE ... INCLUDING ALL`, which doesn't copy
  row-level security; the second with no RLS statement at all), and this
  project's default privileges grant `SELECT` on every new `public` table to
  `anon` — the same trap 0193 already fixed once for `affiliate_balances`.
  Verified with a real anonymous request before and after. Now staff-only.
- **Critical — anyone signed in could approve or reject any pending
  approval request.** `decide_approval`'s fallback permission check used
  `role_key NOT IN (...)`, which evaluates to `NULL`, not `TRUE`, when the
  caller holds no staff role — and PL/pgSQL's `if NULL then` never fires.
  Any authenticated member (zero staff privileges) could decide a pending
  `community_created`, `business_verification`, `refund_issued` or
  `role_changed` request. There was also no guard against approving your
  own submitted request. Rewritten with explicit boolean logic and an
  unconditional staff check, plus a self-approval guard.
- **`write_audit_log` had no staff check**, only "is signed in" — any member
  could write arbitrary entries into the audit trail under their own id.
  Now requires an active `platform_staff` row, matching every other write
  path in that file.
- **Stored XSS via JSON-LD structured data.** `JsonLd` built its `<script>`
  tag with raw `JSON.stringify` inside `dangerouslySetInnerHTML`, which
  does not escape `<` — a business name or blurb (or a post body) containing
  `</script>` would close the tag early and run arbitrary script for every
  visitor to that business or post page. One shared component, five call
  sites fixed at once by escaping `<` to `<` before injection.
- Also closed a gap in `mcp-admin` (this repo's own new MCP server, see
  2026-09-18 further below): a comma-separated `order` parameter only had
  its first clause checked against the column allowlist, letting a caller
  sort (not read, but still an inference channel) by an unlisted column.

### Checked and confirmed safe (not touched)
- The two `SECURITY DEFINER` public views (`ai_personas_public`,
  `payment_gateways_public`) — re-verified column-by-column live, still
  expose only intentionally-public fields.
- Wildcard CORS (`Access-Control-Allow-Origin: *`) on every edge function —
  not exploitable, since none of them use cookie-based auth (bearer JWT
  only), so there's no ambient credential for a third-party page to ride on.
- ~40 staff-gated admin/affiliate/tracker RPCs, hand-checked one by one for
  a real `is_platform_staff()`/`has_platform_permission()` guard rather than
  trusting the function name.
- The locker PIN functions (all gated on `owns_business()`), the CMS
  markdown renderer (`cmsBodyToHtml` escapes before formatting — no raw-HTML
  passthrough), the two admin HTML-preview panels (already using a
  zero-permission sandboxed `<iframe>`, not `dangerouslySetInnerHTML`), and
  the mobile WebView embed bridge (video id is regex-constrained to
  `[A-Za-z0-9_-]` before it ever reaches the generated HTML).
- 36 functions flagged `search_path_mutable` by the advisor — real hardening
  gap, but confirmed NOT exploitable today: neither `anon` nor
  `authenticated` holds `CREATE` on the `public` schema, so there is nowhere
  for an attacker to plant a shadowing object. Left as a backlog item, not
  urgent.

### Noted, not fixed this pass (lower priority / needs its own work)
- Mobile persists the Supabase auth session via an `expo-sqlite`
  `localStorage` polyfill, not `expo-secure-store` (OS Keychain/Keystore).
  Local/physical-device-only risk, not network-exploitable; migrating it
  safely needs its own testing pass (session persistence regressions would
  lock out users).
- `src/app/admin/layout.tsx`'s `AdminGate` is a client component — the admin
  shell's HTML/labels render before the client-side check redirects a
  non-staff visitor away. Confirmed low severity: every actual admin data
  fetch goes through the DB-gated RPCs above, not a server-side service-role
  fetch, so no data is exposed by this — a middleware-level check would still
  be tidier.
- "Leaked password protection" (HaveIBeenPwned check on signup/reset) is off
  in Supabase Auth settings — a dashboard toggle, not something reachable
  from this session's tooling.

### Deployed
- `supabase/migrations/0216_lock_down_unrls_tables.sql`,
  `0217_fix_approval_bypass_and_audit_log_gate.sql` — applied live via
  `supabase db query --linked`, ledger reconciled with `migration repair`.
- Web app rebuilt and redeployed (`npm run cf:deploy`) — first attempt
  failed because Next's own build type-check walks the whole repo tree and
  tripped on the separate `mcp-admin`/`lms-proxy` Cloudflare subprojects;
  added both to the root `tsconfig.json` `exclude` (matching the existing
  `mobile`/`supabase`/`scripts` entries) and redeployed clean. Verified the
  fix live at unikbiz.com.
- `mcp-admin` redeployed with the `order`-clause fix.

### Key files
- `supabase/migrations/0216_lock_down_unrls_tables.sql` (new),
  `supabase/migrations/0217_fix_approval_bypass_and_audit_log_gate.sql` (new),
  `src/components/seo/json-ld.tsx`, `mcp-admin/src/supabase.ts`,
  `tsconfig.json`

## 2026-09-18 — lms.uniklife.com is live, without touching uniklife.com's DNS

Wanted: the platform reachable at `lms.uniklife.com`. Blocker: `uniklife.com`
already has a lot of other subdomains configured at GoDaddy, so moving its
nameservers to Cloudflare (or Cloudflare for SaaS, which either needs the
zone or carries an unclear paid add-on) was ruled out — both would have
needed touching DNS well beyond the one hostname this actually needed.

### Added
- `lms-proxy/` — a one-file Cloudflare Pages project
  (`functions/[[path]].ts`) that forwards every request to `unikbiz.com`
  and streams the response back. This exists because Cloudflare Pages
  custom domains support attaching a **subdomain** of a domain that stays
  entirely external (unlike Workers Custom Domains or a full zone), via a
  single plain CNAME — the apex still can't do this, but `lms` isn't the
  apex.
- Deployed as Pages project **`uniklife`** (`https://uniklife.pages.dev`),
  with `lms.uniklife.com` attached as a custom domain via the Pages API
  (no CLI subcommand for this in the installed wrangler version).

### What's left — one DNS record, at GoDaddy
```
lms.uniklife.com   CNAME   uniklife.pages.dev
```
Nothing else on `uniklife.com` changes. Once that CNAME resolves and
Cloudflare finishes validating the custom domain, `lms.uniklife.com` will
serve the live site. Login should keep working without any origin change —
the browser scopes cookies to whatever host it actually visited — but
anything that checks `Origin`/`Referer` against an allowlist (CORS/CSRF)
will need `lms.uniklife.com` added wherever `unikbiz.com` is allowlisted
today; noted in the proxy's own file comment as the one thing to watch
once traffic is flowing.

### Key files
- `lms-proxy/` (new): `functions/[[path]].ts`, `README.md`

## 2026-09-18 — An in-house MCP server for admin/data, read-only

Added `mcp-admin/` — a standalone Cloudflare Worker exposing Unikbiz's
admin/platform data to MCP clients (Claude Code, Claude Desktop, etc.) so
an agent can query it directly instead of a human reading it off the admin
panel by hand.

### Added
- **Read-only by construction.** Every tool goes through an explicit table/
  column allowlist (`mcp-admin/src/allowlist.ts`) — `profiles`,
  `businesses`, `business_members`, `communities`, `community_members`,
  `events`, `courses`, `payments`, `platform_staff`, `audit_logs`. No
  `run_sql` tool, no `select("*")` — a column has to be added on purpose
  before a tool can ever return it, and nothing in the server can write.
- **Gated by real Unikbiz staff accounts**, not a separate login. The one
  auth boundary (`mcp-admin/src/login.ts`) is a plain Supabase Auth email/
  password sign-in, checked against `has_platform_permission(uid,
  'admin.access')` — the exact gate `supabase/functions/admin-ops` already
  uses. Wired as a custom `defaultHandler` on
  `@cloudflare/workers-oauth-provider`, so any standard MCP client can
  register and complete OAuth against it; the service-role key that
  actually reads the database lives only as a Worker secret and is never
  handed to a caller.
- **Four tools:** `list_tables`, `list_rows` (filtered/paged/ordered reads),
  `get_row`, `platform_stats`.

### Verified before calling it done
- Clean `tsc --noEmit`, every field name in the OAuth wiring
  (`AuthRequest`, `CompleteAuthorizationOptions`, `OAuthProviderOptions`)
  checked against the installed package's actual `.d.ts`, not just the
  paraphrased docs.
- `wrangler dev --local`: dynamic client registration, the `/authorize`
  consent page, and a bad-credentials login all produced the right
  response — the last of those caught a real bug (an unhandled fetch
  failure to Supabase surfaced as a bare Workers 500 instead of the login
  form's error message), now fixed with try/catch around every outbound
  Supabase call in the login path.
- The exact PostgREST query shape `list_rows` builds (`Range` header +
  `Prefer: count=exact`) and the `has_platform_permission` RPC call it
  depends on were both run against the live database to confirm the
  response shapes match what the code parses.

### Deployed
- `OAUTH_KV` namespace created (`36b5a2e5060f4ebe9920cfe1eb271662`), the
  three secrets set (`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`/
  `SUPABASE_ANON_KEY`, the last from `.env.local`'s
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), and the Worker deployed to
  `https://unikbiz-admin-mcp.unikbizpro.workers.dev`. Smoke-tested against
  production: dynamic client registration, the `/authorize` consent page
  (client name resolved via `lookupClient`, not a raw id), and a
  wrong-password login correctly returning the form's error message rather
  than a 500 — all against the real Supabase project and the real KV
  namespace, not local emulation.
- DB migration ledger reconciled: `0215` (the community-chat fix, applied
  directly via service-role update in the previous session) recorded via
  `supabase migration repair --linked --status applied 0215` — local and
  remote now agree through 0215.
- Supabase edge functions: all 15 already `ACTIVE` at their current
  versions, nothing pending — no function source changed since the last
  deploy, so nothing to redeploy this pass.

### Key files
- `mcp-admin/` (new): `src/index.ts`, `src/login.ts`, `src/mcp-server.ts`,
  `src/supabase.ts`, `src/allowlist.ts`, `wrangler.jsonc`, `README.md`

## 2026-09-15 — Release 1.2.86 (189) — Brand refresh shipped (mobile)

Built and published the branding rework that had been sitting uncommitted
in the working tree since before the LMS player session (flagged, not
reviewed, in the 1.2.85 entry below). Reviewed it this pass: clean
project-wide typecheck, spot-checked the largest diffs, confirmed every new
asset (`uniklife-mark-transparent.png`, `uniklife-wordmark-{dark,light}.png`
on both `public/brand/` and `mobile/assets/`) exists and every new route/
icon reference (`/create/post`, the `Plus` icon) resolves.

### Changed
- **New mark and wordmark** replace the old logo + "Uniklife" text pairing
  across the launch splash, the X-style top bar (light/dark variants), the
  login/signup/forgot screens, and the web login hero. Web `orgLogo` (SEO)
  and `DEFAULT_LOGO_URL` (branding) now point at the transparent mark.
- **Top bar rearranged Facebook-style:** menu + logo on the left, a new
  create (+) button added before messages and notifications on the right.
- **OTP entry extracted** into one shared `mobile/components/otp-code-input.tsx`
  (was duplicated inline in the login screen) — same behaviour, now reused
  by signup and forgot-password too.
- **Home:** a small right-edge dot affordance hints at the Communities
  overscroll swipe, which was otherwise an invisible gesture.
- **Learning hub motion toned down:** the staggered spring bounce on every
  chip, card and section (from the 2026-09-15 OTT redesign further below)
  is now a plain fade — same content, calmer on a long list. The Learning
  tab also drops the `SwipeTabPager` wrapper it didn't need.

### Fixed
- **Notifications could lose an item permanently.** Opening a notice
  deleted its row before navigating; if the app backgrounded or the
  navigation failed, the notice was gone with nothing to show for it. It
  now navigates first and only removes the row when the user returns to
  the notifications screen (`useFocusEffect`).

### Key files
- `mobile/components/x-top-bar.tsx`, `mobile/components/launch-splash.tsx`,
  `mobile/components/otp-code-input.tsx` (new), `mobile/app/(auth)/login.tsx`,
  `mobile/app/(auth)/signup.tsx`, `mobile/app/(auth)/forgot.tsx`,
  `mobile/app/notifications.tsx`, `mobile/app/(tabs)/home.tsx`,
  `mobile/app/(tabs)/learning.tsx`, `mobile/components/learning-hub.tsx`,
  `mobile/components/business-login-hero.tsx`, `src/lib/branding.ts`,
  `src/lib/seo.ts`, `src/components/layout/logo.tsx`

## 2026-09-15 — Release 1.2.85 (188) — LMS player fixed and the mini player redesigned (mobile)

Reviewed the in-progress YouTube-style LMS player (background playback +
Instagram-style mini player) that had landed with three real bugs and a
mini player that read as flat and cheap rather than premium.

### Fixed
- **Main player flashed/jumped the moment a lesson opened.** The player had
  two separate components for a native video: one stood up its own
  throwaway decoder for the instant before the shared player from
  `PlayerProvider` was ready, the other took over once it was — a
  component-type swap, which React unmounts and remounts. Every lesson open
  hit this: a visible flash, a restarted decoder, and any local state
  (fullscreen, the settings sheet) reset with it. Merged into one component
  that shows the poster while the shared player is not yet ready, so there
  is nothing to swap.
- **Mini player play/pause did nothing for YouTube/Vimeo lessons.**
  `openLesson()` hardcoded `mode: "native"` for every lesson regardless of
  the actual source, so the provider tried to stand up a real native
  decoder against a YouTube page URL (which cannot play), and the mini
  player's controls ended up wired to that dead decoder instead of the
  WebView actually on screen. Now resolves native vs. embed the same way
  `LessonPlayer` itself does, and the embed player registers a real
  play/pause/seek controller with the provider so the mini player controls
  it correctly while the course screen stays mounted underneath it.

### Changed
- **Mini player redesigned** (`mobile/components/lms-mini-player.tsx`):
  softer glass card (20px radius, top highlight, real shadow), an
  accent-filled play button instead of a flat grey square, a play/pause
  icon that cross-fades instead of popping, a pulsing "live" dot, and
  swipe-down-to-dismiss (Reels-style) with rubber-band resistance and a
  spring release.
- **Fixed a real jump, not just a look:** the dock's bottom offset (taller
  above the tab bar, shorter above a pushed screen) was a raw style value
  that snapped instantly when navigating between the two while a lesson
  kept playing. It now eases with an animated value instead.
- Entrance and exit are both springs now (the entrance already was; the
  exit was a flat 180ms slide, which read as the card being yanked away).

### Key files
- `mobile/components/lesson-player.tsx`, `mobile/components/lms-mini-player.tsx`,
  `mobile/app/course/[slug].tsx`

### Note
- The working tree also carries an unrelated, already in-progress branding
  rework (wordmark/logo assets, auth screens, `src/lib/branding.ts`) from
  the same uncommitted session. It was not reviewed as part of this pass —
  out of scope for the player fix — but it is included in this APK build
  since a release builds whatever is on disk. Flagging so it gets its own
  review before its next changelog entry.

## 2026-09-15 — Release 1.2.81 (184) — Community pages and Learning hub redesigned (mobile)

Built and published the mobile release carrying the two redesigns below
(community detail pages and the Learning hub). Reviewed the diff first
(typecheck clean, no logic changes — presentation only), built
`assembleRelease` twice after a first run raced two concurrent gradle
processes on the same output directory and reported a spurious
`BUILD FAILED` alongside a `BUILD SUCCESSFUL`; a clean single-process
rebuild confirmed `versionCode 184` / `versionName 1.2.81` with no errors.

### Changed
- `mobile/app.json` and `mobile/android/app/build.gradle` bumped
  1.2.80 (183) → 1.2.81 (184).

### Key files
- `mobile/app.json`, `mobile/android/app/build.gradle` (gitignored, not
  committed — see note below)

Published: `unikbiz-1.2.81-184.apk` uploaded to R2
(`app/android/unikbiz-1.2.81-184.apk`), previous `1.2.80-183` removed,
`system_settings.app_update` manifest updated via `publish-apk.mjs`.

### Fixed
- **Community Chat was empty and non-functional for every club.** Reported:
  the Chat action on a community's Overview and its Chat tab showed
  "No rooms yet" / "Join to see the conversation" even for members. Root
  cause was **not** app code — migration `0207_archive_district_rooms.sql`
  (2026-09-11) archived all 59 community group chats to take them out of the
  separate Channels page, but the community detail screen's Chat tab reads
  the exact same `conversations` table filtered by `archived_at is null`, so
  archiving also emptied it there — contradicting `0206`'s own stated design
  ("a district group... is read on that community's own page"). Fixed by
  restoring `archived_at = null` on those 59 rooms; `browse_rooms()` (the
  Channels query) already excludes anything with `community_id is not null`
  independently of `archived_at`, so Channels stays uncluttered. No mobile
  code changed — this was a live data fix, applied directly, then the APK
  was rebuilt and republished at the same 1.2.81 (184) to confirm a clean
  build with the fix live.

### Database
- `supabase/migrations/0215_restore_community_chat_rooms.sql` — applied to
  the live DB (un-archived the 59 rooms tracked in
  `archived_district_rooms`, written by 0207). Applied directly via the
  service-role client rather than the Management API, so it is not yet
  recorded in the Supabase migration ledger — needs
  `supabase migration repair --linked --status applied 0215` next time the
  ledger is reconciled.

## 2026-09-15 — Learning page rebuilt as an OTT experience with Duolingo motion

The Learning hub worked but felt flat: plain header tabs, a static gradient
hero, rails with no motion. It now opens like a video platform and celebrates
like a learning game — same courses, same data, same navigation.

### Changed
- **Top bar, communities-style:** the header is a calm title with a live
  streak + XP pill; Discover / My learning / Saved / Progress live as a
  chip rail in content (with counts), matching the communities hub.
- **OTT billboard hero:** the top course is a full-bleed backdrop with a
  bottom-heavy scrim, Featured kicker, learner count, watch progress for
  enrolled members, a white Play/Resume button and a wishlist button.
- **LMS rails below the hero:** always-visible streak/XP/lessons strip,
  Continue watching, a new Top 10 row with oversized rank numerals, then
  per-category collections (emoji prefixes dropped for a calmer index).
- **Duolingo motion:** springy staggered entrances on every section, card
  and grid item (capped delays so long pages settle), reduced-motion aware.
- No logic changed — same bundle fetch, enroll, wishlist, levels, player
  deep links (`?watch=1`), certificates and leaderboard tabs.

### Key files
- `mobile/components/learning-hub.tsx`

## 2026-09-15 — Community detail page rebuilt in the hub's design language

The communities list looked rich — gradient identity tiles, section heads,
join pills — but opening a club landed on a plain grey page: flat shortcut
boxes, a bare event row, a text "About & rules" link, loose member rows. The
detail page now speaks the same language as the list.

### Changed
- **Club header:** a club with no cover gets its own stable-hue gradient with
  a monogram (the exact face its tile wears on the list, shared via
  `mobile/lib/community-face.ts`) instead of a grey-blue wash, and the hero
  is taller (148px cover) so the club arrives as somewhere specific.
- **Overview pane:** shortcut boxes are now Chat / Events action cards with
  icon tiles and live subtitles (event count); the next event is a proper
  card; new members preview rail with overflow count jumping to People; new
  About card (blurb, Type / Access / Where facts, About & rules row); the
  previously fetched-but-never-shown latest threads finally render.
- **People / Events / Chat:** member rows grouped in cards with a proper
  People head and Add pill; events share one `EventCard` with Overview;
  chat rooms get icon tiles and chevrons.
- No logic changed — same tabs, pager, realtime, join flow, modals, and
  header collapse maths (all heights still computed from one place).

### Key files
- `mobile/lib/community-face.ts` (new), `mobile/components/communities-hub.tsx`,
  `mobile/components/community-header.tsx`, `mobile/app/community/[slug].tsx`

## 2026-09-11 — Tracker UX rebuilt around one structure, plus its own leaderboard

The tracker worked but the three sections felt like three different apps —
shouting 800-weight type, toy-like thick-based cards, and a private dark-green
visual language living outside the theme. All sections now share one skeleton
(eyebrow + title + sub, one hero card, labelled sections) on the 14/16/18 type
scale, and the module finally has the cohort board members kept asking for.

### Added
- **Ranks: a tracker-scoped leaderboard, mobile and web.** The global board
  ranks business reputation, not the program, and tracker rows are private by
  design — so the board reads a new aggregates-only RPC
  (`tracker.leaderboard()`: weekly points, approved weeks, done habits, score;
  same-program cohort, top 100, no proof text ever). Mobile gets a fourth
  "Ranks" tab with your standing hero and ranked rows; web gets a `/board`
  route plus a Today / Program / Ranks tab row on all three tracker pages.
- **Up Next on Today.** The first incomplete habit is promoted above the
  groups with a quick Mark-done pill, so the screen answers "what now?" in
  one glance instead of making the member hunt through ten cards.

### Changed
- **Today (mobile + web):** hero is now the shared HeroCard (ring, headline,
  streak/best/complete, progress bar) instead of the dark mascot panel;
  habits are grouped Body / Mind / Business with done-counts and compact
  trailing stats; steps/water/workout/read boards are compact rows (the hero
  owns the big visual); streak freeze collapses into one ghost row.
- **90 days (mobile + web):** weeks grouped under program phases with
  per-phase counts, calm 48px day cells (hairline, no thick bases), one-line
  legend; the web grid was a 90-cell wall and is now week rows.
- **Program (mobile + web):** the zigzag week-node path is a scannable
  vertical timeline grouped by phase (36px status nodes, inline points),
  with the selected week's tasks as check rows and the coach note as a
  callout directly below.
- **Status language unified:** "Rejected" now reads "To redo" everywhere in
  the module.

### Database
- `supabase/migrations/0214_tracker_leaderboard.sql` — new
  `tracker.leaderboard()` RPC (security definer, authenticated only).
  **Not pushed — run `npm run db:push`.** The board shows an error state
  until it is.

### Key files
- `docs/tracker-ux-redesign.md` (Figma-style plan), `packages/tracker-core`
  (`LeaderboardRow`, `"leaderboard"` RPC), `packages/tracker-data`
  (`useLeaderboard`), `packages/tracker-ui-native` (primitives, mission,
  widgets, habit/path/progress/leaderboard screens),
  `packages/tracker-ui-web` (theme CSS, habit/progress/leaderboard screens,
  habit grid), `mobile/app/tracker/index.tsx`, `mobile/lib/tracker.tsx`,
  `src/lib/tracker/config.tsx`, `src/components/tracker/tracker-tabs.tsx`,
  `src/app/(app)/board/page.tsx`, `src/app/(app)/habits/page.tsx`

## 2026-09-11 — Tracker that plays like a game: auto steps, 90-day path, programme editor

The module was installed and correct. What was missing was the thing a member
actually *does* — a daily loop that feels worth opening, and a staff screen
that can change the programme without a deploy.

### Added
- **Auto step count on iOS and Android.** The walk habit now reads the phone.
  iOS uses the motion coprocessor, so steps taken while the app is closed still
  count. Android has no historical API in the Expo pedometer, so the app
  accumulates while it is open and remembers the total; the member can still
  type a correction if a stretch of the day was missed. Turning it on is a
  permission prompt on the habit card, not a settings hunt.
- **A Duolingo-shaped daily loop on the phone.** Today is a set of large habit
  cards with their own motion and sound: glasses that fill when you drink,
  a live steps ring, a workout clock toward 30 minutes, ten pages you flip
  for reading, and a journal pad that saves the day's lines. Completing a
  habit pops XP and confetti; finishing the day plays the goal cue. The
  90-day programme is its own tab — a winding path of days — and the 16-week
  plan is a path of week nodes, not a list of cards.
- **Programme design for staff.** Admin → Tracker now has a Programme tab.
  Anyone with `tracker.manage` can change the title, length, points, daily
  targets, days-off allowance, a cohort start date, and every week's title,
  mode, summary and tasks. The live plan is what members see; there is no
  second publish queue. Proofs, days off and the participant viewer stay
  where they were.

### Changed
- **Read 10 pages is a counter, not a tick.** Tapping page 7 logs seven pages
  and marks the habit done at ten. The count lives in the existing note
  column, so no migration.
- **Web tracker** got the same page-flip, journal pad, filling glasses and a
  week-node path, so the two apps do not drift on what a day or a week is.

### Key files
- `packages/tracker-core`, `packages/tracker-data`, `packages/tracker-ui-native`,
  `packages/tracker-ui-web`, `packages/tracker-admin-web`
- `mobile/lib/pedometer.ts`, `mobile/lib/tracker.tsx`, `mobile/app/tracker/index.tsx`,
  `mobile/app.json` (motion permission + `ACTIVITY_RECOGNITION`),
  `mobile/android/app/src/main/AndroidManifest.xml`
- `src/components/admin/tracker-admin.tsx`

A **native rebuild** is required before auto steps work on a device: the
permission is new in the binary. Until then the member can still type the
number.

---

## 2026-09-11 — Two things stopped the app from starting, neither of them the code

### Fixed
- **"Invalid schema: tracker" on every tracker call.** The module's tables were
  live and correct, but the API refuses to answer for a schema it has not been
  told to expose, and it had only ever been told about `public` and
  `graphql_public`. So the whole section was unreachable despite being fully
  installed. It is normally a dashboard setting; it is now a migration instead,
  so the fix travels with the code rather than living in one person's browser.
  The migration appends to the exposed list rather than replacing it, so a
  schema someone exposed earlier cannot be lost.

  Exposing it then needed a second signal. The settings and the table list are
  two different caches, and only the first had been refreshed — which showed up
  as the API suggesting by name the very table it claimed not to find.

  Exposing a schema grants nothing by itself, so the last migration checks the
  part that actually decides access — that a signed-in member has read access
  to all twelve tables with row-level security on, can call the functions, and
  that anonymous callers still cannot reach the schema at all. It fails the
  push if any of that is untrue.

- **"Jest worker encountered 2 child process exceptions" in dev.** Not a code
  fault: the machine had run out of room to start a process. The dev server had
  been up since the previous afternoon, holding 6.6 GB, with a 27 GB
  `.next-dev` cache behind it, and the system sat at 64.5 of its 72 GB commit
  limit with 3 GB of memory free. Turbopack compiles in child processes, so at
  that point it could not start one, retried, and gave up — which it reports as
  a worker error rather than as "out of memory". A production build of the same
  code succeeded throughout, which is what ruled the code out.

  Restarting the dev server and clearing the cache returned 27 GB of disk and
  about 10 GB of memory, and every route serves again. Worth knowing: a
  Turbopack dev cache left running for days grows without bound, so a dev
  server that starts behaving strangely after a long uptime is usually this
  rather than the change you just made. `npm run dev:clean` exists for it.

- **The app would not compile: "Parsing CSS source code failed / Invalid
  dangling combinator in selector".** `src/app/globals.css` began with a
  byte-order mark — an invisible character some Windows editors write at the
  start of a file. Tailwind copies it through into the CSS it generates, and
  the parser Turbopack uses reads it as the beginning of a selector, then
  reports a dangling combinator on the line after it. The error therefore
  pointed at `@layer properties`, a line Tailwind itself wrote, which is why
  it read as a Tailwind bug rather than a stray character in our own file.
  The mark had been committed for some time and only started failing the build
  after a toolchain update; nothing in the stylesheet's own rules was wrong.
  Removing the character is the whole fix.

  Worth knowing for the next time: `docs/design/new-ui-globals.snapshot.css`
  carries the same mark. It is only a reference snapshot, so it breaks nothing
  today, but it would if it were ever imported.

### Database
- `supabase/migrations/0211_expose_tracker_schema.sql` — **applied.** Adds
  `tracker` to the schemas the API answers for, by appending to whatever is
  already exposed.
- `supabase/migrations/0212_tracker_schema_cache_reload.sql` — **applied.**
  Tells the API to re-read its table list. Changes nothing in the database.
- `supabase/migrations/0213_tracker_grants_check.sql` — **applied.** Asserts
  the install is reachable by a member and closed to anonymous callers.

### Key files
- `src/app/globals.css`

---

## 2026-09-11 — The VKM tracker becomes a module both apps can mount

### Added
- **The VKM tracker, as an installable module** — a 90-day habit tracker, a
  16-week program, and daily and weekly proof submissions reviewed by staff.
  It lives in `packages/` as eight packages rather than inside either app,
  because the same feature has to run on the web and in the Expo app and the
  logic underneath must not be written twice. `tracker-core` holds the day
  maths, streaks and status machines with no dependencies at all;
  `tracker-data` holds the hooks; two adapters bind it to Supabase and to our
  storage gateway; and the two UI packages are the only places where web and
  native differ. Each app mounts it with one config object and a handful of
  route files. Members reach it at **Tracker** in the menu; staff review at
  **Admin → Tracker**.
- **A tracker for VKM members only.** The section is gated twice: the new
  `surface.tracker` kill-switch decides whether it exists on the platform at
  all, and the screen itself opens only for members who have reached VKM. A
  member below that level sees an explanation, not a locked page.
- **Coaching is a staff permission.** Two new permissions, `tracker.review`
  and `tracker.manage`, decide who can approve proofs and who can edit the
  program. There was no "coach" role on this platform and inventing a second
  role system to get one would have been the wrong trade, so staffing the
  tracker is done in Staff & roles like everything else.
- **Days off.** A member who is ill or travelling asks for the days; approved
  days are skipped by the streak rather than breaking it, with a monthly
  allowance enforced in the database, not the browser.

### Database
- `supabase/migrations/0208_tracker_module.sql` — **applied.** The whole module
  in its own `tracker` schema: twelve tables, each with row-level security in
  the same statement that creates it, the guards, and the RPCs. Nothing lands in
  `public`, which also keeps it clear of the default privileges that hand
  `anon` and `authenticated` full access to every new public table.
- `supabase/migrations/0209_tracker_install.sql` — **applied.** Fills in the
  three seams the module ships empty: who counts as staff, who counts as an
  admin, and where events go. Approved weekly proofs now write to the existing
  `xp_ledger` and every tracker event to `domain_events`. The platform already
  had two points systems; a third would have double-awarded, so the module
  reports its tally and the host keeps the ledger.
- `supabase/migrations/0210_tracker_guard_selftest.sql` — **applied.** Not a
  schema change: it tries to cheat the tracker seven ways as an ordinary member
  — approving its own submission, awarding itself points, writing the reviewer
  fields, calling the review function without permission, keeping points through
  a resubmission, and logging a day outside the program — and fails the
  migration if any of them is allowed. All seven were refused. It deletes
  every row it writes.

### Changed
- **The mobile menu can hide a row.** Menu entries now carry an optional
  surface, so a section switched off in admin disappears from the phone menu
  the way it already did from the web sidebar.

### Key files
- `packages/` — the eight tracker packages, with `packages/README.md`
  explaining how a host installs it.
- `src/lib/tracker/config.tsx`, `src/app/(app)/habits/`,
  `src/app/(app)/progress/`, `src/components/admin/tracker-admin.tsx`
- `mobile/lib/tracker.tsx`, `mobile/app/tracker/index.tsx`,
  `mobile/metro.config.js` (new — Metro has to be told how to reach a package
  that lives outside the Expo project)
- `docs/VKM_TRACKER_MODULE_PLAN.md` — the plan, the review against this
  codebase, and a record of what was actually built.

### Known gap
- **The `tracker` schema is not yet exposed on the live project**, so every
  client call to it returns 406 and the section cannot work until someone adds
  `tracker` under Settings → API → Exposed schemas in Supabase. The code, the
  database and the permissions are all in place behind that one switch.
  `supabase/config.toml` already lists it for local development.

- **VKM tracker module plan, reviewed against the codebase**
  ([`docs/VKM_TRACKER_MODULE_PLAN.md`](docs/VKM_TRACKER_MODULE_PLAN.md)).
  The proposal to lift VKM's habit tracker, weekly tracker and daily/weekly
  submissions into an installable module is recorded, with a review section
  on top that corrects what the plan assumed about the host: Uniklife is a
  member level here, not a separate app, so the tracker gates on reaching VKM
  and staff come from platform RBAC rather than a coach role; uploads must go
  through the existing storage gateway, not a new presign endpoint; points stay
  in the host's ledgers with the module emitting domain events; the `tracker`
  schema has to be exposed on the live project; and Phase 0 grows because the
  repo has no workspaces, no query library and no test runner. The same
  document now also records what was built and the four decisions taken while
  building it.

---

## 2026-09-12 — Release 1.2.80 (183) — Communities and Channels redesigned (mobile)

Mobile only. Typecheck clean, one React in the bundle.

### Changed
- **Communities is a directory of what actually exists.** Fifty-nine
  communities, fifty-eight of them districts across two states, none with a
  cover image. The old hub merged **twenty-one hardcoded fake communities**
  into the list — "Coimbatore Industrial & Foundry Hub · 14.8k members" and
  the like, with fake ids that broke Join — and offered Manufacturing / Tech /
  Trade / Services filters that matched only those fakes. That is gone. The
  page is now structured on the axis a district directory really has: your
  own district as a hero card, the ones you have joined as a quick rail, then
  each state as a section of district tiles in a two-column grid. The filter
  rail is built from the states present in the data rather than typed in.
- **Every tile has a colour, none has a placeholder.** No community has an
  image, and a grid of grey boxes was the "plain and old" look. Each tile
  takes a hue from a stable hash of its name — the same district is always
  the same colour — with a two-letter monogram on a gradient. It reads as
  designed, and a real cover uploaded later simply replaces it.
- **Channels is laid out by level.** Ten rooms — a cohort group and an
  announcements channel per level — were a flat list of near-identical rows.
  Now one block per level in journey order, BOSS through VKM, each carrying
  the level's own colour, with its two rooms inside and "YOUR LEVEL" marked
  on the block you belong to. Channels say "read only", groups say "everyone
  can post", and a room you cannot join says "Locked" instead of hiding the
  button.

### Fixed
- `mapCommunity` never copied the `state` column, so the new grouping would
  have put all fifty-eight districts under "Other". Mapped, and added to the
  `Community` type.
- Dead code removed with the seeds: a create-community modal whose imports
  and styles were present but which was never rendered.

### Key files
- `mobile/components/communities-hub.tsx`, `mobile/app/channels.tsx`,
  `mobile/lib/communities.ts`

## 2026-09-12 — Release 1.2.79 (182) — the tracker stops spinning, and becomes a game

Mobile only. Two defects that made the tracker "always loading" and a
restructure of all four tabs in a Duolingo direction. Both typechecks clean,
20 tests pass, one React in the bundle.

### Fixed
- **The permanent spinner.** `useQuery` kept `loading` as per-hook state and
  cleared it in the `finally` of whichever hook STARTED a fetch. A second hook
  mounting onto a request already in flight took the "join and return" path
  and never cleared its own flag — so every screen that opened a moment after
  another had asked for the same data spun forever, with the answer sitting in
  the cache. The path screen's "Loading your journey…" was exactly this.
  `loading` now belongs to the cache entry, and a hook is only a subscriber.
- **The request loop.** A FAILED fetch never stamped its timestamp, so it was
  permanently stale — and the listener sweep that runs on settle ("refetch if
  stale") fired another attempt at once, which failed, which swept again. One
  offline moment became a request loop as fast as the network would answer,
  which is why the tracker was slow everywhere and not just on one tab. A
  failure now counts as an attempt and backs off for the TTL.
- **Taps waited for the server.** One habit tick cost a write, then an
  `invalidate` that refetched five tables, then the realtime event that
  refetched them again — and the checkbox did not move until all of that
  landed. Habit ticks, notes and counts now update the cache first and write
  behind; a failed write reverts. The celebration fires on the tap rather
  than after the round-trip.
- **"Always showing the same page."** The tab and day lived twice — as React
  state written to the URL, and read back from it by an effect. Tap "90 days",
  the state says path, the params still say board for one render, the effect
  runs and puts it back. The URL is now the only owner; every tap is a
  `setParams` and the screen reads what it is told.
- The mission panel was remounted (`key={dayNo}`) on every day change, so the
  ring animated from zero and the card flashed whenever the week strip was
  tapped. Removed.

### Changed
- **A game, not a form.** The previous pass had flattened the tracker on
  purpose — hairline borders, no mascot, a timeline instead of a path — and it
  read as paperwork. Every surface is chunky now: a solid block on a darker
  base that presses down under the thumb (`ChunkyPress`, one spring on one
  value, nothing under Reduce Motion), bold 800-weight numbers, a streak flame,
  XP in gold, a mascot that hops when you finish something and is otherwise
  still. Surfaces, text and the brand colour still come from the host theme —
  dark mode and the admin brand colour both flow through. Only the SEMANTIC
  game colours are fixed: fire is orange and done is green on every phone.
- **The 90-day road is a road.** Nodes wind down the screen one per day under a
  coloured weekly banner — done days lit green behind you, today raised with a
  star and a TODAY tag, the rest greyed and locked ahead, a trophy at the end.
  Ninety of anything in a list is a wall; laid out as a trail you are somewhere
  along, it is a story. The zigzag is a sine over the index and costs nothing.
- **Today** leads with streak / best / days-done chips, then the mission card
  (mascot, ring, one sentence), then the week as seven fat pressable tiles.
  Habits are raised tiles with a coloured icon block; done ones take the
  habit's colour so the list lights up by evening. "Mark done" is a green
  chunky button.
- **Program** is units: a banner per phase, a tile per week, the selected
  week's tasks numbered, one big green Submit.
- **Ranks** is a league: your standing as a banner with the mascot, a podium
  for the top three with medal rings, then rows with your own row tinted.

### Key files
- `packages/tracker-data/src/use-query.ts`, `packages/tracker-data/src/habits.ts`
- `mobile/app/tracker/index.tsx`
- `packages/tracker-ui-native/src/{primitives,widgets,mission,habit-screen,path-screen,progress-screen,leaderboard-screen}.tsx`

## 2026-09-11 — Release 1.2.78 (181) — the tracker board

Reviewed and shipped work built with Meta Muse: a tracker leaderboard and a
redesign of the habit, path and progress screens on both web and mobile.
Migration 0214 applied and in the ledger, 15 edge functions redeployed, web on
Cloudflare, APK on R2. Both typechecks clean, 20 tests pass, one React in the
bundle.

### Added
- **A tracker board** at `/board` on the web and as a tab in the app, ranking
  the caller's own programme group by score (reviewed weekly points plus done
  habit ticks × the programme's per-habit points). Ties share a rank.

### Database
- `supabase/migrations/0214_tracker_leaderboard.sql` — applied and in the
  ledger. `tracker.leaderboard()`, the module's only cross-member read.
  Well-built: `security definer` with `set search_path = ''` and every name
  qualified, aggregates only (member id and counts — no notes, proof text,
  exemption reasons or review notes), revoked from `public` and `anon` and
  granted to `authenticated`. Verified after applying: the grant list is
  `authenticated` and `postgres` only, and it returns nothing to a caller with
  no session. Names are resolved client-side through the host's profile port,
  so `profiles` RLS still decides what a member is called.

### Fixed
- **A comment that would have cost somebody a day.** The migration said ranking
  is scoped to the caller's programme "so a second program is a data change,
  not a code one". The membership is scoped; the scores are not, and cannot be
  — neither `weekly_progress` nor `habit_logs` carries a programme key, both
  are keyed on the member alone. A member who finished one programme and joined
  a second would arrive on the second board carrying the first one's entire
  score. Harmless with one programme, which is why the comment now says that
  adding a second is a *schema* change rather than another row in
  `program_settings`.

### Key files
- `supabase/migrations/0214_tracker_leaderboard.sql`,
  `packages/tracker-data/src/leaderboard.ts`,
  `packages/tracker-ui-web/src/leaderboard.tsx`,
  `packages/tracker-ui-native/src/leaderboard-screen.tsx`,
  `src/app/(app)/board/page.tsx`, `src/components/tracker/tracker-tabs.tsx`,
  `docs/tracker-ux-redesign.md`

## 2026-09-11 — Release 1.2.77 (180) — the daily mission

Reviewed and shipped work built with ChatGPT. Mobile tracker UI only — no web,
no database, so this is an APK release. Both typechecks clean, 20 tests pass,
and the bundle still carries one React.

### Changed
- **The habit screen leads with a daily mission**: one panel with the day's
  ring, the streak, personal best and days complete, and the week laid out
  underneath. It replaces a gradient hero that showed the same numbers in three
  separate rows. Net 64 lines lighter.

### Fixed
- **A leaked celebration timer.** `setTimeout` was started from an event
  handler with nothing to clear it, and the effect that started the other one
  only returned a cleanup on one of its branches — so tapping through days fast
  left timers running against unmounted state. One ref, cleared on day change
  and unmount.
- **The day is clamped to the programme.** It comes from the URL now, and
  `?day=0` or `?day=999` went straight through into the grid. It is held to
  `[1, min(today, habitDays)]`.
- **The day survives a reload and the back button.** Picking a day writes it to
  the URL, and the screen reads the URL back, so a link to a day opens that day.
- **Habits that fail to load say so**, with a retry, instead of rendering an
  empty screen that looks like a day with nothing in it.
- Celebrating now waits for the write to land rather than firing on the tap, so
  a failed toggle no longer throws confetti.

### Added
- **Reduce Motion is respected** — the confetti, the progress ring and the
  companion all check it. The ring also reports itself as a `progressbar` with
  a value, and the day buttons carry labels, selected/disabled state and 44px
  targets.

### Note — the mission panel does not use the theme
- Its palette is hardcoded (`#173C35`, `#C5F277`): it will not follow dark mode
  and will not pick up the brand colour set in admin Mobile-app settings, which
  everything around it does through `useTheme()`. Defensible as a branded
  panel, and worth a deliberate decision rather than leaving it by accident.

### Key files
- `packages/tracker-ui-native/src/mission.tsx` (new),
  `packages/tracker-ui-native/src/habit-screen.tsx`,
  `packages/tracker-ui-native/src/{ring,celebrate,path-screen,widgets}.tsx`,
  `mobile/app/tracker/index.tsx`

## 2026-09-11 — Release 1.2.76 (179) — the tracker counts your steps

Reviewed and shipped work built with Grok: a phone step counter, six audio
cues, the progress ring and 90-day path screens, and a programme editor for
staff. Typechecks on both apps, 20 unit tests pass, no migrations. `app.json`
declares `ACTIVITY_RECOGNITION`, the iOS motion usage string and the
`expo-sensors` plugin, and the permission is already in the merged Android
manifest, so no prebuild was needed.

### Added
- **Steps count themselves.** iOS reads CMPedometer's historical total, so steps
  taken while the app was closed count. Android has no historical API in
  `expo-sensors`, so live sessions accumulate against a stored baseline. Writes
  are debounced to 8s and never lower a value the member or another device
  already stored, and typing a correction still works.
- Staff with `tracker.manage` can edit the live programme — duration, targets,
  the week-by-week plan — without an app update.

### Fixed
- **The platform Haptics switch did not reach the tracker.** It buzzed straight
  through `expo-haptics`, so turning Haptics off in Mobile-app settings
  silenced every screen except this one — a kill-switch that does not kill. The
  tracker is a package and cannot import `@/lib/haptics`, so it keeps its own
  module flag and the config provider sets it, exactly how the app's own
  haptics global already works.

### Known issue — sound has no off switch
- Tracker sound is now gated the same way but nothing turns it off yet, which
  is deliberate rather than finished. It plays on **every habit tick**, and the
  chat screens set `playsInSilentMode: true` globally for voice notes — that is
  process-wide on iOS, so once a member has played one voice note the ticks
  carry through the phone's silent switch.
- The fix is a member-facing mute in the tracker, not a flag nobody flips, and
  not the switch labelled Haptics: a buzz is private to the hand holding the
  phone and a sound is not. Until then `setTrackerFx({ sound: false })` turns it
  off in one line.

### Key files
- `mobile/lib/pedometer.ts`, `packages/tracker-data/src/pedometer.ts`
- `packages/tracker-ui-native/src/fx.tsx`, `mobile/providers/mobile-config-provider.tsx`
- `packages/tracker-data/src/program-admin.ts`,
  `packages/tracker-admin-web/src/program-editor.tsx`

## 2026-09-11 — Release 1.2.75 (178) — the tracker opens

### Fixed
- **"Something went wrong. Cannot read property 'useState' of null" on the
  tracker.** The app shipped with two copies of React. `react` imported from
  inside `packages/tracker-*` resolved to the REPO ROOT's `node_modules` —
  19.2.7, the Next.js app's copy — while the native runtime was built against
  mobile's 19.2.3. Both were in the bundle. A hooks call from the wrong copy
  reads its dispatcher off a `null`, which is the error verbatim.

  Metro resolves a symlink to its real path, so a `file:` dependency imports as
  if it lived at `packages/<name>`, and walking up from there reaches the repo
  root before it ever reaches `mobile/node_modules`.

  The guard that was supposed to prevent this — `extraNodeModules` pinning
  react, react-native and friends — could never have worked: `extraNodeModules`
  is a **fallback**, consulted only when normal resolution *fails*. Here normal
  resolution succeeded, at the wrong file, so the pin was never reached. The
  override has to run before the lookup, which means `resolveRequest`.

  Every bare specifier originating inside `packages/` is now resolved from the
  app root: one rule instead of a list of singletons, which only ever covers
  what someone remembered to add. Relative and absolute imports are untouched,
  so a package's own files still resolve beside themselves.

  Verified by grepping the built bundle: `19.2.7` is gone, and the bundle lost
  483 modules (4,840 → 4,357) — the duplicate React and everything it dragged
  in behind it.

### Notes
- Inside a custom Metro resolver, `context.resolveRequest` **is** the default
  resolver — `getDefaultConfig` sets none of its own, so
  `config.resolver.resolveRequest` is `undefined` and capturing it to chain
  through gives `TypeError: defaultResolveRequest is not a function`.

### Key files
- `mobile/metro.config.js`, `mobile/app.json`

## 2026-09-11 — Release 1.2.74 (177)

Everything below from today is now live: web on Cloudflare, all 15 edge
functions redeployed, migrations 0202–0213 applied and in the ledger, and the
APK on R2 with the in-app update manifest pointing at it.

### Fixed
- **The release APK could not be built at all.** The tracker packages live in
  `packages/`, outside the Expo project root, and `mobile/metro.config.js`
  reached them by rewriting `@uniklife/tracker-*` onto `../packages/<name>/src`
  with `extraNodeModules` and a `resolveRequest` hook. It resolved the names and
  the bundle still failed — `Unable to resolve module @uniklife/tracker-ui-native`,
  naming a file that was on disk. Pointing the hook at the absolute path moved
  the error one step later to `Failed to get the SHA-1 for: …`, which is Metro
  saying the file is not in its file map. `watchFolders` is meant to put it
  there and, under `expo export:embed`, did not — so `npx expo start` worked
  while the release bundle Gradle runs could not be produced.

  They are ordinary dependencies now: `mobile/package.json` declares each as
  `file:../packages/<name>`, npm symlinks them into `mobile/node_modules/@uniklife/`,
  and resolution is plain node resolution. A dependency needs no file-map entry
  of its own. React, React Native, Reanimated, SVG, Expo, expo-router and
  supabase-js are pinned to the app's own copies, because a symlinked package
  resolves its imports from its real location and would otherwise find the web
  app's React at the repo root — two Reacts in one bundle is a white screen and
  an invalid-hook error.

  `disableHierarchicalLookup` was tried first and is not the answer: it also
  severs every nested dependency, and the bundle died one module in unable to
  find `@expo/metro-runtime` from inside `expo-router`.

### Notes
- `mobile/android/` is gitignored, so `build.gradle`'s `versionCode 177` /
  `versionName 1.2.74` live only on this machine. `mobile/app.json` carries the
  same pair and is committed; `node scripts/check-app-version.mjs` is what keeps
  them honest before a build.

### Key files
- `mobile/metro.config.js`, `mobile/package.json`, `mobile/app.json`

## 2026-09-11 — Explore gets quieter (mobile)

### Changed
- **Explore is a structured page again, not a stack of cards.** Every
  "Happening now" item was a three-row card — a coloured kind pill and a timing
  line, then the avatar and title, then a gold value badge and a "View Profile →"
  that looked like a button inside a card that was already a button. Four of
  those stacked, each saying "GST Verified" once as its timing and again as its
  badge. They are a grouped list now: mark, title, one meta line
  ("GST verified · Textiles · Surat"), chevron. Only the one featured item
  carries weight — an event shows its cover with the title set on it; a business
  is a row with its mark, never a stretched logo.
- **One type family.** Several labels set `fontWeight` without a `fontFamily`,
  which on React Native means the system font, not Inter — so the pills had
  been rendering in a different face from everything around them. Every
  uppercase label is now one `eyebrow` style; every secondary line is one
  `metaText`.
- **One edge per surface.** Cards carried a 1px border *and* a shadow. Now: a
  hairline border and no shadow everywhere, except the single featured card,
  which is the only elevated thing on the page and gets a shadow and no border.
- Tile press is one spring on one value. It was a scale on the tile plus a
  squash-then-bounce sequence on the icon — three shared values per tile, eight
  tiles — and the bounce on a 52px icon read as a stutter more often than as
  delight.
- Section headers are one component (title left, optional "See all" right), so
  no section can grow a subtitle the others do not have. "Featured" has no
  header at all: the card's own eyebrow names it, and a title above it said the
  same thing twice.
- The greeting lost its emoji; location is a pill; the course rail snaps to
  cards and bleeds to the screen edge under an inset header.

### Fixed
- Course cards drew an empty bordered footer for every course without a learner
  count — most of them. Mentor and learners are one line now, and the footer is
  gone.
- Business items no longer invent facts: "All India" for a missing city and
  "Verified Business" for a missing category were placeholders dressed as data.
  A missing field is simply absent from the meta line.

### Key files
- `mobile/components/explore-panel.tsx`

---

## 2026-09-11 — Channels leave the inbox and get a page of their own

### Added
- **Channels (`/channels`)**, in the sidebar directly under Messages, and
  on the phone in the menu sheet. Every group and channel in one list — the ones
  you are in, and under **Discover** the ones open to your member level.
  Groups are conversations; channels are broadcasts where admins post and
  members read. Which you can see is gated by BOSS / UBM / MSGB / SIP / VKM,
  through the same `audience_allows()` that gates courses and events.
- **Joining a room you found rather than were added to.** Every room on the
  platform was `join_policy = 'closed'` — you were put in one by the
  community-join trigger or not at all — so a directory would have been a list
  of locked doors. Open rooms can now be joined from the list, and the checks
  (level, policy, member limit, archived) live in `join_room` rather than in the
  client, where they could be edited in a browser.
- **Announcements.** Staff can post into any room from Admin → Groups &
  channels → Announce, with the option to pin it. A pinned announcement sits
  above the conversation on /channels instead of being buried by the next fifty
  messages.
- **An audience on every room**, set with the same "Who is this for?" control
  courses and events use — including the new "This level & above".

### Changed
- **The mobile app matches the web, screen for screen.** The phone inbox still
  had the All / Direct / Groups / Channels filter and excluded only the rooms
  carrying a `community_id` — the rule the web had before Channels existed. It
  now excludes every non-direct thread, the scope strip is gone, and the Unread
  chip counts only what the list can actually show. Channels sits in the menu
  sheet after Directory, and on Explore as its own tile with its own megaphone
  icon and drawn scene (indigo — between Directory's blue and Unik AI's violet,
  and clear of Community's green so the two conversational tiles do not read as
  one section split in half). Pinned announcements show above the thread on the
  phone too, which is the whole point of pinning one.
- Explore's "Explore all 9 services" counted nine when there were seven. It
  counts the tiles now, so it cannot drift again.
- **Channels is a full page, not a widget on one.** It was rendered inside the
  standard centred column, so it picked up a gutter on each side, a top and
  bottom pad, and a fixed 40rem card — a conversation in a box in the middle of
  a page. It now owns the main column the way Messages and Unik AI do: list
  rail on the left, thread filling the rest, sized off `--topbar-h` so a change
  to the bar cannot leave it a few pixels out. On a phone it is one column at a
  time with a back arrow, because a 340px rail beside a thread on a 390px
  screen gives neither enough room to use.
- **Channels carries member-level rooms only.** 59 of the 69 rooms were district
  community groups — Tirupati, Srikakulam, Eluru, one per district — so a member
  looking for "UBM announcements" found it under fifty place names and the page
  read as a second Communities. `browse_rooms()` now excludes anything attached
  to a community; what is left is the ten level rooms (a cohort group and an
  announcements channel for each of BOSS, UBM, MSGB, SIP, VKM) plus any channel
  staff create by hand. Each row shows its level, in journey order rather than
  alphabetically.
- **No right-hand rail on Channels.** The channel list is already a rail sitting
  beside a conversation; a second rail of unrelated cards left the thread
  squeezed into a column between two sidebars, and "communities to discover" is
  not what anyone is doing while reading a channel. The left sidebar is
  unchanged. Added to `RAIL_HIDDEN_PREFIXES`, where /messages and /learning
  already sit for the same reason.
- **Messages is direct messages.** It already hid the rooms attached to a
  community; it now excludes every group and channel, and the Direct / Groups /
  Channels switch is gone with them. A direct message is a person waiting for
  you and a channel is something to catch up on: mixed into one list, the
  channel with forty unread posts buries the single message that was actually
  for you. The unread badge counts only what the list can still show.
- Staff rights over a conversation were **narrowed**, not widened.
  `can_manage_conversation()` granted platform staff management of *any*
  conversation, direct messages included. It is now staff plus
  `kind in ('group','channel')` — rooms are platform furniture, a DM is private
  correspondence and there is no admin reason to edit one. The rooms console
  only ever listed groups and channels, so nothing it does is affected.

### Database
- `supabase/migrations/0206_channels_are_level_rooms.sql` — applied and in the
  ledger. `browse_rooms()` returns `programme` and skips community rooms.
- `supabase/migrations/0207_archive_district_rooms.sql` — applied and in the
  ledger. **Archives the 59 district group chats; it does not delete them.**
  Between them they hold 137 messages real members wrote, and there is no delete
  RPC anywhere in this schema on purpose — a conversation holds other people's
  words. Archiving takes them out of Channels, the inbox, the community page and
  the console's active tabs, and stops anyone posting in one, while every
  message, membership and read receipt survives. The rows archived are recorded
  in `archived_district_rooms`, and one UPDATE reverses it (the statement is at
  the foot of the migration). The district communities themselves are untouched
  — they keep their page, members, events and posts; only the chat room closed.
- `supabase/migrations/0204_rooms_directory_and_audience.sql` — applied and in
  the ledger. Audience columns on `conversations`, `announcement` + `pinned_at`
  on `messages`, and `browse_rooms()` / `join_room()`.
- `supabase/migrations/0205_admin_rooms.sql` — applied and in the ledger.
  `admin_list_rooms()`, `admin_join_room()`, and the narrowed
  `can_manage_conversation()`.
- No new messaging: a room is a `conversations` row with `kind` in
  ('group','channel') and `post_policy` deciding who may speak, as it has been
  since 0175. History, realtime, unread counts, images, replies and read
  receipts come from that spine, so the new screens are a list and a thread
  component that already existed. `community_channels` / `community_messages`
  remain the dead stub they have been (60 channels all named "general", one
  message ever sent) and are still untouched.

### Key files
- `src/lib/rooms.ts`, `mobile/lib/rooms.ts` — the data layer keeps the "room"
  name the database uses (`browse_rooms`, `join_room`, `kind in (group,
  channel)`) so a function can be followed straight through to the SQL. The page
  is called Channels because that is what members call these.
- `src/components/channels/channels-screen.tsx`,
  `src/app/(app)/channels/page.tsx`, `mobile/app/channels.tsx`, `src/lib/rail.ts`
- `src/lib/nav.ts`, `mobile/components/home-menu-sheet.tsx`
- `src/components/messages/conversation-list.tsx`, `mobile/app/messages.tsx`
- `mobile/components/explore-panel.tsx`, `mobile/components/ui/section-icons.tsx`,
  `mobile/components/ui/explore-illustrations.tsx`, `mobile/app/chat/[id].tsx`
- `src/lib/messaging-admin.ts`, `src/components/admin/messaging-admin.tsx`

## 2026-09-11 — Feature flags are keyed on the member level, not a plan

### Added
- **"This level & above" when choosing a course or event audience.** The picker
  could already restrict a course to an exact set of levels — a course for UBM
  only has always been possible — but the most common intent is "UBM upwards",
  and expressing it meant ticking four boxes and noticing if one was missed. A
  course meant for UBM and up that silently skips SIP is not a visible bug until
  a member complains. Picking a base level now fills in everything above it, and
  the levels it carries are shown shaded so the reach is visible rather than
  implied. Nothing changed in the database: it writes the same exact set of
  levels, so `audience_allows()` in Postgres and `audienceAllows` in both apps
  are untouched. Because the control is shared, events gained it at the same time.
- `describeAudience()` now says **"UBM and above"** for a contiguous run to the
  top instead of listing all four codes — in the admin course list, on the course
  detail lock screen and in the mobile explore card. A single level still reads
  "SIP only"; calling that "SIP and above" would put words in an admin's mouth.

### Changed
- **The entitlement matrix is now BOSS / UBM / MSGB / SIP / VKM.** It was keyed
  on the free/pro/max subscription plan. Those plans no longer exist, so
  `effective_entitlement` resolved every member to `free` and the matrix had
  quietly collapsed to a single column — every flag applied to everybody.
  It now resolves `member_level()` and reads a new `level_entitlements` table,
  so "some courses to SIP, some to UBM" has a matching answer for every other
  feature too.
- **Post restrictions are real settings, with a monthly cap.** BOSS gets 10
  posts a month and the two basic kinds (update, question); UBM 30 plus
  achievements and documents; MSGB 60 plus polls and video; SIP 150; VKM
  unlimited. The same shape applies to connections, communities, events,
  business profiles, catalogue items, AI credits and storage. The post trigger
  already consumed `social.posts` — there was simply no number anywhere for it
  to count against.
- **Admin now opens on a Level matrix.** Rows are features, columns are the five
  levels, and a metered cell carries both a switch and a number, because
  "can this level post" and "how many a month" are different questions the old
  single control could not both answer. Limits accept `unlimited`, `none`,
  a plain number, or `5 GB` / `50 MB`. The section is renamed
  **Levels & features**, and every change is still audited.
- Member-facing denial copy no longer mentions a plan — "Not at your level",
  "isn't available at your member level".

### Removed
- **18 feature flags that enforced nothing.** `support.priority`,
  `search.boost`, `verification.eligible`, `business.analytics`,
  `business.directory`, `business.enquiries`, `business.quotations`,
  `collaborations`, `city_clubs`, `rfq.create`, `reviews.create`,
  `events.standard`, `events.premium`, `lms.standard`, `lms.premium`,
  `ai_assistant.advanced` and `social.images_per_post` were listed in admin
  but read by no trigger, no edge function and no screen — an admin toggling
  them was changing nothing at all. What is left is 23 flags, every one of them
  enforced by a database trigger, by the `ai-gateway` / `storage` edge
  functions, or read as a section kill-switch. Pruned rows are copied to
  `platform_features_retired` first, so the removal is reversible.
- The dead `FEATURE` constants and labels for those keys, on web and mobile.

### Fixed
- **`surface.products` was pruned and then put back.** No file reads that
  string — it is reached through the `FEATURE.surfaceProducts` constant — so the
  first pass took it for dead. Removing it did not lose a switch, it inverted
  one: `sectionOn()` deliberately reads an *absent* key as ON so a failed
  resolve cannot take a section off the app, which would have left the catalogue
  permanently visible and un-killable. Migration 0203 restores it.

### Database
- `supabase/migrations/0202_level_entitlements.sql` — applied and in the ledger.
  Adds `level_entitlements` (staff-write RLS, audited), prunes the registry into
  `platform_features_retired`, seeds all five levels, and rewrites
  `effective_entitlement` to resolve by level. `plan_entitlements` is left in
  place untouched as the rollback.
- `supabase/migrations/0203_restore_surface_products.sql` — applied and in the
  ledger. Restores the `surface.products` registry row and its level cells.
- Enforcement mode is untouched: still `off`. Nothing is blocked for anyone
  until staff move it to `warn` and read the Denials tab.

### Key files
- `supabase/migrations/0202_level_entitlements.sql`,
  `supabase/migrations/0203_restore_surface_products.sql`
- `src/lib/plan-features.ts`, `src/components/admin/plan-features-admin.tsx`,
  `src/components/admin/nav.ts`
- `src/lib/entitlements.ts`, `src/lib/surfaces.ts`, `mobile/lib/entitlements.ts`
- `src/components/admin/audience-picker.tsx`, `src/lib/uniklife.ts`,
  `mobile/lib/uniklife.ts`

## 2026-09-11 — The sections move into the top bar, and search becomes an icon

### Changed
- **Communities, Learning, Events, Directory and Unik AI moved out of the
  sidebar and into the top bar**, as icon-over-label tabs with the active one
  underlined against the bar's bottom edge. These are the places a member moves
  between all day; in the sidebar they scrolled, collapsed, and were absent
  entirely on pages that render no rail. Navigation you have to open is not
  navigation.
- **Search is an icon.** It held roughly two-thirds of the bar as a permanent
  field. Search is occasional and navigation is constant, so the constant thing
  took the space. The icon opens the same palette the field did, at every width
  rather than only on phones, and Ctrl/Cmd+K still works.
- **Home left the sidebar too.** It is the first top tab, and a destination in
  both places is the same duplication the rest of this change removed. Explore
  stays in the sidebar because nothing in the top bar reaches it. The sidebar
  now carries Messages, Leaderboard, Affiliate and the personal block.
- **The bar is 5rem from md up** (3.5rem on phones, which show no tabs), with
  22px glyphs and 11px uppercase labels, matching the reference. `--topbar-h`
  moves with it, so every sticky offset that reads it — the learning sub-nav,
  the messages pane, the event sidebar, the post header — stays correct at both
  heights without a single call site knowing which is in play.

### Corrected after seeing it on screen
- **The name appeared twice.** The topbar wordmark was `lg:hidden` precisely
  because the sidebar shows it from lg up, and moving the logo to the left of
  the new tab row dropped that. Two "Uniklife"s a few hundred pixels apart, in
  the same strip. Restored.
- **Home left the top bar.** It is the sidebar's first row and the corner logo
  already goes there; a third route to one page earns nothing and costs a tab.
  The bar is now Communities · Learning · Events · Directory · Unik AI.
- **The Directory icon, twice.** `Building2` is a tower block, which read as a
  factory at 22px and is the same glyph "My Businesses" uses, so the two pages
  looked like one thing. Replacing it with `Contact` fixed that and broke
  something worse: a card with a person on it sits two tabs from Communities,
  which is a pair of people — at tab size they were the same icon. It is now
  `Store`, a shopfront: awning, body, door. The rule that settled it is that
  the directory's neighbours are people and a graduation cap, so it needs a
  silhouette that is neither a person nor a building. Not the magnifier,
  tempting as it was — the bar already has one for search, and two magnifying
  glasses in one row is a coin toss over which does what.

### Fixed — four pinned bars slid under the taller header
- Growing the bar to 5rem moved `--topbar-h` with it, and everything reading
  that variable followed correctly. Four things were not reading it, and each
  had its own copy of the old number:
  - `--ub-sticky-top` (globals.css) said `calc(3.5rem + 0.25rem)`. It drives
    the **profile section bar and the feed filter bar**, which is what the
    report showed: the Overview / Business / Posts / Learning row pinned a rem
    and a half too high, with the header's own labels showing through it.
  - The **right insights rail** pinned at `calc(3.5rem + 0.75rem)` — and it
    only renders from 1120px up, which is exactly where the tall bar lives.
  - The **sync status strip** named the height twice, `top-14` and
    `lg:top-[72px]`, and both were wrong.
  - The **command palette** dropped from `sm:top-14`, overlapping the bar.
- `PROFILE_HEADER_OFFSET` was a TypeScript constant reading `"3.5rem"` with the
  comment "topbar is h-14". Its CSS twin moved and it did not, so the bar
  repositioned correctly while the scroll-spy kept highlighting the wrong
  section. It now reads the computed `--topbar-h` at runtime, with the literal
  kept only as the SSR fallback.
- All of them now read the variable. The one remaining literal is the phone
  spacer in the topbar, which is `md:hidden` and therefore never meets the
  tall bar — checked rather than swept up.
- This is the exact failure the `--topbar-h` comment was written about: "four
  screens invented their own offset … so sub-navs pinned at four different
  heights". The variable existed; four places still kept a copy of its value.

### Checked, not assumed
- The icon set is already filled glyphs (reicon), the same visual family as the
  reference, so the family needed no change — only the sizing did.
- The `Store` path was read before trusting its name: a scalloped awning over a
  body with a door at the base. A glyph called "store" that turned out to be
  another tower block would have repeated the original mistake.
- Two layout traps caught before shipping. A centred flex row that overflows
  pushes its first item past its own start edge, where no scroll position can
  reach it — the classic way a centred tab row loses its leftmost tab on a
  narrow laptop; the tabs are `w-max` + `mx-auto` inside the scroller instead,
  which centres while it fits and scrolls from the true start when it does not.
  And the active underline sat at `-bottom-px`, outside the tab's box, which a
  horizontal scroller's `overflow-y: hidden` would have clipped.
- The Learning tab still respects the surface kill-switch: `visibleNav` filters
  the row against the same gates the sidebar used.
- Phones are untouched — the tabs are md-and-up, and the bottom bar is still
  the navigation there.

### Key files
- `src/lib/nav.ts`, `src/components/layout/topbar.tsx`, `src/app/globals.css`

---

## 2026-09-11 — "more" was a one-way door, and a pasted brief arrived as one grey wall

### Fixed
- **"…more" could not be undone.** Tapping it set `expanded` and nothing ever
  set it back, so a long post kept the feed open at full height until you
  scrolled past it. Both apps had the same one-way door — the web had it too,
  not just the app. There is now a **Show less** under an expanded body, on its
  own line rather than tucked against the last word: the end of an expanded
  post lands anywhere, and a control that moves around is one you have to hunt
  for.

### Added
- **Paste from Word, Google Docs or a PDF and the formatting survives.** Every
  rich source puts two things on the clipboard — `text/plain`, which is the
  words with the structure thrown away, and `text/html`, which still knows what
  was a heading and what was bold. A `<textarea>` takes the first, which is why
  a pasted brief arrived as one grey wall. `src/lib/rich-paste.ts` reads the
  HTML and writes **Markdown**, which is what this platform already renders:
  `markdown.ts` parses it and `MarkdownView` / `AiMarkdown` draw it, from one
  parser that emits no HTML and so cannot carry a script tag. Wired into the
  event description and all seven post-composer fields.
- **Event descriptions render formatted** on web and in the app — headings,
  bold, italic, bullets, numbered lists, quotes and links.
- `markdownToPlain` / `hasMarkdown` in both markdown libs.

### Changed
- **Post bodies render formatted once expanded.** A clamped body cannot be
  drawn as blocks — a heading and a list do not clamp to two lines the way a
  paragraph does — and rendering the source instead would put literal `**` and
  `##` in the feed. So the collapsed preview shows the words with the marks
  taken off, and expanding swaps in the real rendering. The off-screen line
  probe measures the same flattened string the reader sees, or a body whose
  markdown collapses to one short line would still have offered "…more".

### Checked, not assumed
- The converter was run against clipboard HTML shaped like what **Word**,
  **Google Docs** and a **PDF viewer** actually put on the clipboard, and the
  output was fed back through the platform's own parser to confirm it produced
  the right blocks.
- That caught a real bug: Google Docs wraps an entire pasted document in
  `<b style="font-weight:normal">` — a `<b>` that explicitly is not bold. The
  first version trusted the tag, bolded the whole paste and stranded a `**` at
  each end. An inline style now beats the tag.
- Storing Markdown rather than the pasted HTML is deliberate: HTML means
  storing whatever Word emits — `<span style="mso-fareast-font-family">` and
  forty lines of `<o:p>` — and sanitising it forever after. Markdown is a few
  characters, readable in the database, degrades to sensible plain text
  anywhere that does not render it, and cannot carry a script.

### Key files
- `src/lib/rich-paste.ts` (new), `src/lib/markdown.ts`, `mobile/lib/markdown.ts`
- `mobile/components/rich-text.tsx` (new)
- `src/components/feed/post-translate.tsx`, `mobile/components/post-translate.tsx`
- `src/components/events/event-detail.tsx`, `mobile/app/event/[slug].tsx`
- `src/components/admin/event-manager.tsx`, `src/components/feed/composer-modal.tsx`

---

## 2026-09-11 — A business had no way to set a cover, and its logo only saved if you found the button

### Fixed
- **There was no business cover upload anywhere.** The `business_cover` slot
  existed in both apps' preset tables — 3∶1, 1500×500, routed to the `covers`
  service — and nothing rendered it. So the field could never be filled, the
  business page always drew its fallback panel, and it looked exactly like an
  upload that would not save. Added to the settings screen on web and in the
  app.
- **Pictures now save the moment they land, instead of waiting for Save.** The
  business logo was held in form state and written only when the form was
  submitted, on the stated reasoning that picking a logo and walking away
  should change nothing. In practice that reads as data loss: the image
  appears, you leave — because it looks done — and it is gone on the next load.
  Every other image on the platform already wrote immediately (profile photo,
  profile cover, event cover), so this was the odd one out. Text fields still
  wait for Save; a picture is not really a form field. A failed write now puts
  the previous image back rather than leaving the screen showing one the
  database does not have.
- **Removing a logo in the app never reached the database** — it cleared local
  state only, so the logo returned on the next load.

### Changed
- **Every image upload is WebP now, on both sides.** Web slot uploads were
  cropped to JPEG (`preset.mime`) and then re-encoded to WebP by
  `maybeCompressImage` on the way out — so the bytes in R2 were WebP, but via a
  JPEG generation nobody wanted: lossy over lossy, and bigger than the same
  picture encoded once. All eleven slots now export WebP directly.
- **The app was still uploading JPEG.** `expo-image-manipulator` was asked for
  `SaveFormat.JPEG`, so the same logo picked on a phone arrived several times
  the size of the one picked in a browser. Now WEBP, which is in the SDK 57
  enum and fine on Android — the only platform this ships to as an APK. The
  format is not assumed: if the encoder refuses it the code retries as JPEG,
  rather than falling through to uploading the untouched original, which is the
  full-resolution camera file and the worst of the three outcomes. The uploaded
  content type follows what actually came back, since the gateway keys the R2
  object on it and a mislabelled image will not render.
- Uploaded files are named for what they are (`.webp`), because the gateway
  builds the R2 key from the filename — a WebP called `.jpg` is served as a
  `.jpg` forever.

### Checked, not assumed
- JPG, PNG, WebP, HEIC and HEIF are all accepted on the way in; HEIC (iPhone)
  is converted before compression. Everything lands in Cloudflare R2 through
  the storage gateway, which is R2-only with no silent fallback.
- R2 is fully configured in `storage_settings` (account, bucket, keys,
  `storage.unikbiz.com`, `route_image = r2`), and uploads already work — the
  owner's `avatar_url` is a live R2 URL. So this was never a gateway fault,
  which is why the fix is in the screens rather than in the pipeline.
- The read and write column mappings were correct on both sides
  (`logo_url`/`cover_url`), every query is `select("*")` so nothing was being
  dropped on read, and the `businesses` UPDATE policy already admits the owner.
  Ruled each out before changing anything.
- Catalogue item images already persisted correctly (written to
  `catalogue_items.images`); they simply inherit the WebP pipeline now.

### Shipped — Release 1.2.73 (176) + web
- Web deployed to Cloudflare, version `a82ea259-ca41-4ed8-b652-8c4ee1fb0d75`.
- APK on R2 (`app/android/unikbiz-1.2.73-176.apk`, 154 MB), 1.2.72 removed,
  manifest published. No migration — this release changes screens and the
  encoder, not the schema.

### Key files
- `src/lib/image-presets.ts`, `src/lib/profile-media.ts`,
  `src/components/media/image-crop-editor.tsx`,
  `src/components/business-profiles/business-settings.tsx`
- `mobile/lib/image-upload.ts`, `mobile/app/businesses/[slug]/settings.tsx`

---

## 2026-09-11 — The business page was hiding its own cover behind the header

### Fixed
- **The app's business page put its header on top of the cover, logo and
  name.** The scroller carried no top offset, on the stated reasoning that the
  cover would absorb it and content passing under glass is the point of a glass
  header. That holds only while the cover is taller than the header, and it was
  not: the cover is **110pt**, while this header carries a tabs row and stands
  at `topInset + 54 + 44` — about **138pt**. So the whole cover sat behind the
  header and took the top of the card with it: the logo showed as a sliver
  under the tabs and the business name was the first thing actually visible.
  Now padded by the full `glassHeaderHeight`, which is what that helper's own
  doc tells callers to do, plus 12 to match the card's side margin so the gap
  above reads as the gap already beside it. Scrolling still passes the card
  under the glass.
- Audited every other screen whose header carries tabs — Directory, Events,
  Affiliate — and all three already pad correctly, including Affiliate, which
  ties `tabs: isActive` to the same condition that renders them. The business
  page was the only one out of step.
- Not a bug, checked anyway: the clipped "Directions" chip is a horizontal
  scroller with trailing padding, so the cut edge is the scroll affordance
  doing its job.

### Key files
- `mobile/app/business/[slug].tsx`

### Shipped — Release 1.2.72 (175)
- APK built and uploaded to R2 (`app/android/unikbiz-1.2.72-175.apk`, 154 MB),
  1.2.71 removed, `system_settings.app_update` published. Devices below 175 are
  offered it.
- No web deploy: the fix is a mobile layout offset. The database work in the
  entry below was applied separately.

---

## 2026-09-11 — The directory belonged to nobody, so it is empty now

### Database
- **Every business row deleted** (`0201_wipe_businesses.sql`, **applied**).
  Sixteen were live and none were wanted: fourteen carried **no owner_id at
  all** — created during setup, with no members, posts or catalogue behind them
  — and the other two were the seeded pair, `Unikbiz HQ` and `User Created Co`.
  Between them they were the whole directory, so the app was listing businesses
  that belonged to nobody. The database holds **one real profile**, which is
  what settled it.
- Counted the blast radius before running rather than after: every foreign key
  into `businesses` is already CASCADE or SET NULL, so a plain DELETE took 2
  `business_members`, 1 `catalogue_item` and 4 `locker_files` with it, and
  nulled 1 `profiles.active_business_id`. Zero posts and zero events touched.
- **A backup was taken first** — all sixteen rows and every dependent row — to
  `C:\tmp\unikbiz-businesses-backup-2026-09-11.json`. Restorable by inserting it back, businesses first.
- Written as a migration for the reason `0008_wipe_content.sql` was: a
  destructive act against the live database belongs in the tree, not in
  somebody's shell history. Replaying it on a fresh database deletes nothing.

### Checked, not assumed
- No mock or sample business survives in either app — `mock.ts` businesses was
  already `[]`, the store seeds are empty arrays, and nothing falls back to
  placeholder rows the way the welcome post did. The lists are empty because
  the data is.
- Every business surface already has a real empty state, so none render blank:
  the app's Businesses screen offers "Create your first business", and the
  directory, explore panel and feed rails all handle zero.

### Corrected within the hour
- **One of the sixteen was the owner's own business page and has been
  restored.** It appeared in the pre-delete listing as `Unikbiz HQ` — the name
  it was approved under — and was renamed to **Uniklife Groups** while the work
  was in progress, so the listing shown at the point of the decision was
  already stale. It is verified, GST-flagged, published, and carries the
  owner's phone and address. Rebuilt from the backup column for column,
  together with its `business_members` row; `0201` now reads
  `where name <> 'Uniklife Groups'`. The other fifteen deletions stand.
- The lesson, recorded because it will recur: a listing taken before a
  destructive act is a **snapshot, not a fact**. Re-read the rows immediately
  before deleting, and match on ids rather than on names.

### Still open
- The four `locker_files` rows are gone but the objects they pointed at in R2
  are not — nothing in the database can reach them now. Four orphaned blobs,
  not a leak, left for a storage sweep.

---

## 2026-09-11 — The app menu stops repeating the tabs, and the inbox stops being other people's clubs

### Changed
- **App sidebar.** Kept Profile and Businesses; added **Directory**,
  **Leaderboard**, **Unik AI** and **Affiliate**. All four are real screens
  (`/directory`, `/leaderboard`, `/ai`, `/refer`) that were reachable only by
  deep link or by hunting, which is what a menu is for.
- **Mobile inbox no longer lists community rooms.** A community's room belongs
  to the community — its page has a Chat tab that opens the room directly — so
  the inbox was showing the same conversation twice. It was not a small
  overlap: **59 of the 87 live conversations carry a `community_id`**, so the
  inbox was mostly clubs and the direct messages were buried under them.
  Filtered on `community_id`, not on kind, because a programme cohort group or
  announcements channel has no community and the inbox is the only place it
  appears — hiding every room would strand a group you were added to and can no
  longer open. **The web already did exactly this** (`conversation-list.tsx`);
  mobile was the side that never got it.

### Removed
- **The mock welcome post.** "Welcome to Uniklife — India's business network"
  stood in whenever the feed came back empty, with 84 likes it never received
  and an author who does not exist. The list already had a real empty state —
  "Nothing here yet" with a Create a post button — which is both true and a
  better prompt than a prop.
- Saved Posts, General Settings and Security & Access from the app sidebar. The
  first is a filter on the home feed rather than a place; the other two were a
  second door onto a screen the profile tab already opens.

### Key files
- `mobile/components/home-menu-sheet.tsx`, `mobile/app/(tabs)/home.tsx`,
  `mobile/app/messages.tsx`

### Shipped — Release 1.2.71 (174)
- APK built and uploaded to R2 (`app/android/unikbiz-1.2.71-174.apk`, 154 MB),
  1.2.70 removed, `system_settings.app_update` published. Devices below 174 are
  offered it.
- **No web deploy and no migration**: everything here is mobile-only, and the
  web already filtered community rooms out of its own inbox.

---

## 2026-09-11 — Shipped: database, function, web, Release 1.2.70 (173)

Everything from the two entries below is now live.

### Database
- `0197_event_gallery_media_and_guest_import.sql`, `0198_event_registration_unified.sql`,
  `0199_event_ticket_self_cancel.sql` — **applied**. (0195 and 0196 were already
  live from an earlier session; verified before applying the rest.) The 0198
  backfill found 0 confirmed orders, so no existing seat needed converting.

### Deployed
- `admin-import` edge function — redeployed with the plan column retired.
- **Web** — `opennextjs-cloudflare build && wrangler deploy`. Version
  `4697ec82-584c-4b1e-bf49-e68465c37aae`.
- **Release 1.2.70 (173)** — APK built, uploaded to R2
  (`app/android/unikbiz-1.2.70-173.apk`, 154 MB), 1.2.69 removed, and the
  `system_settings.app_update` manifest published. Devices below 173 are now
  offered it.

### Key files
- `mobile/android/app/build.gradle`, `mobile/app.json` — 1.2.69 (172) → 1.2.70 (173),
  bumped in both because the native build reads only the gradle one.

### The migration ledger is clean, for the first time
- **0191-0199 recorded** with `migration repair --status applied` — they were
  applied through the Management API, which writes nothing to
  `supabase_migrations.schema_migrations`. Repair records without executing,
  which is the only safe move: replaying forward onto a database already at the
  end state breaks wherever a function's return type evolved (SQLSTATE 42P13).
- **The duplicate 0113 is gone.** `0113_ai_member_context.sql` and
  `0113_business_quota_reads_real_entitlement.sql` shared a number, so the
  ledger could only ever record one and `db push` would have tried to replay
  the other forever. The quota migration was applied long ago — live
  `user_business_quota` reads `plan_entitlements`, which is exactly what it
  changed — so only its bookkeeping was missing. Renumbered to **0200** and
  recorded as applied. Nothing re-ran.
- `supabase db push --dry-run` now reports **"Remote database is up to date"**
  against all 200 local migrations. It has been unsafe to run since roughly 0112.

### Still open
- A guest added by import holds an RSVP but no ticket, so the door scanner cannot
  scan them; staff look them up by name.

---

## 2026-09-11 — Events, rebuilt the way Luma builds them

Events had two registration systems that did not know about each other, and
four screens that each arranged the same facts differently. This replaces all
of it with one data rule and one layout, on the web, in the app and in admin.

### The data problem, and its fix
- **A ticket and an RSVP were strangers.** `event_registrations` (going /
  interested) drove the attendee count, the "going" faces, the Going filter,
  the guest import and the entire mobile app. `event_orders` / `event_tickets`
  (0183) held the real seat, the QR and the check-in. Neither wrote to the
  other, so a member who bought a ticket on the web was not counted as going
  and did not appear on the organiser's guest list, while a member who tapped
  "going" on the phone held no ticket. The web event page showed **both**
  buttons.
- **Fixed in `0198` (pending):** a trigger on `event_orders` marks the buyer as
  going when an order confirms, and withdraws the mark when their last
  confirmed order is cancelled or refunded. The RSVP stays the one place every
  surface reads "going" from; the ticket stays the one thing the door scans.
  Existing confirmed orders are backfilled. Not a merge — 0183's reasons for
  two tables still hold; the ticket now simply tells the RSVP.
- **`0199` (pending):** a holder can cancel their own **free** confirmed
  ticket (paid ones remain a staff refund), and `my_event_tickets` returns the
  order id that cancellation needs. Both clients show "Cancel your registration"
  because of this.

### Added
- **One registration card** (`event-register-card.tsx`, and the same logic in
  the Expo page). If the event has ticket types, the ticket flow *is*
  registration; otherwise the RSVP is. The member sees one button, "Register",
  and once in, "You're in" with the QR inline. Luma's copy, because Luma's copy
  is right.
- **Timeline lists.** `/events` and the app's Events tab group by day —
  "Today", "Tomorrow", the weekday — with the date on the left and that day's
  events on the right, a square cover on each row. Upcoming | Past tabs, a
  search, three filters. Shared grouping in `event-timeline.ts` on both sides.
- **The Luma event page.** Cover, host and "12 going" in a narrow column;
  title, date block, location block, registration, about, photos & videos in
  the wide one. Hosts and staff get one button, **Manage**.
- **Admin → Events → Manage** (`event-manager.tsx`): Overview (publish, view,
  copy link, the four numbers), Details (what / when / where / who can see it /
  pictures / sponsors), Tickets & dates, Guests. A new event is created as a
  draft with one free "General entry" ticket, then managed. Deep-linkable:
  `?event=<id>` from the public page, `?new=1` from the events page.
- **One guest list** (`event-guests.tsx`): RSVPs and ticket orders merged per
  person, each row saying what is true — Going, Checked in, Awaiting payment,
  Interested — with the action that state needs (mark paid / release / remove).
  Add people by search or by pasting a sheet.
- Mobile: real ticket registration (free confirms on the spot, paid opens the
  payment link), the QR right on the event page, photos open in the in-app
  viewer, and a **Scan tickets** button for door staff — the scanner screen
  existed but nothing led to it.

### Removed
- The events dashboard (eight KPI tiles, bar chart, category bars, top ten,
  recent-registrations feed) — the list is the page now, with three numbers.
- The "featured" hero, six counted filter chips, the city rail, the countdown
  widget, the "Details" grid that repeated the sidebar, the edit / verify /
  suspend / delete strip on the public page, the mobile hero with metrics and
  the section eyebrows ("HOST STUDIO", "TRUST", "COMMUNITY").
- The member-facing "Host an event" button. Events are staff-authored (0183);
  the sheet it opened could never save. Staff now see "New event" instead.
- `event-composer.tsx`, `event-ticket-panel.tsx`, `edit-event-modal.tsx`,
  `event-attendees-panel.tsx`, `event-countdown.tsx`, and the old RSVP
  `RegisterButton` — each replaced by one of the pieces above.

### Fixed
- **Sponsors, partners and the host logo could no longer be edited anywhere**
  once the public-page edit modal went; the admin input now carries them.

### Database
- `supabase/migrations/0198_event_registration_unified.sql` — **not yet applied**
- `supabase/migrations/0199_event_ticket_self_cancel.sql` — **not yet applied**
  (drops and recreates `my_event_tickets`; a `returns table` shape cannot be
  changed in place)

### Key files
- `src/components/events/{events-screen,event-card,event-detail,event-register-card,event-ticket-card}.tsx`
- `src/components/admin/{events-admin,event-manager,event-guests}.tsx`
- `src/lib/{event-timeline,events,events-admin,event-tickets,store}.ts`
- `mobile/app/events/index.tsx`, `mobile/app/event/[slug].tsx`
- `mobile/lib/{event-timeline,event-tickets}.ts`

### Still open
- **Apply 0198 and 0199** (after 0195–0197). Until 0199 lands, "Cancel your
  registration" on a free ticket reports "contact the host".
- A guest added by import holds an RSVP, not a ticket, so the door scanner
  cannot scan them — staff look them up by name. Issuing a free ticket on
  import is the natural next step.
- Web has no check-in; the door is the app's scanner. A web lookup by ticket
  code would need a check-in-by-code RPC.

---

## 2026-09-11 — Levels replace plans

Two different ideas used to decide what a member could reach: the **Uniklife
journey** (BOSS → UBM → MSGB → SIP → VKM), a fact about who they are, and the
**subscription tier** (free / pro / max), a fact about what they paid. The
platform stopped selling subscriptions, which left the tier gating things
nobody could buy — an invisible wall with no door. The journey stage is now THE
member level, and the only thing that decides who sees a course, an event or a
feed post.

### Added
- **Luma-style event pages.** The events list is now a photo-first calendar: the whole card is the click, upcoming and past are split, and the event itself is one overview — cover, about, photos/videos, and a sticky register card — instead of tabs that hid the gallery. Members register themselves from that card.
- **Photos and videos on an event.** Organisers attach mixed media from Admin → Events or Edit event (upload or paste a URL, including YouTube). Members see a playable gallery on web and in the app.
- **Guest import per event.** Hosts and staff can search a member or paste a CSV of emails/handles and mark them as going. Unknown addresses are reported, not invented — this is a guest list, not the user importer. Names and avatars of people going also show on the public event page.
- **Member level is mandatory.** Every member holds one of the five levels;
  `profiles.uniklife_journey` is `NOT NULL DEFAULT 'boss'` and existing
  level-less rows were backfilled. There is no "not enrolled" state left to
  carry through a gate.
- **One audience shape on three tables.** `courses`, `events` and `posts` each
  gained `audience_all` + `audience_levels`. Two columns rather than one array,
  because "open to everyone" and "restricted, but nobody has ticked a level
  yet" are different facts — collapsing them means either a half-built course
  leaks to the whole membership, or one meant for everyone reaches nobody.
  Membership is **exact, not a minimum**: `{sip}` means SIP and only SIP, so a
  mentor writing for SIP does not silently also get VKM in the room.
- **`AudiencePicker`** — one control, used by the course editor and the event
  composer, with a summary line that reads **"No one can see this"** when an
  admin restricts something and then ticks nothing. That warning is the whole
  reason the summary exists.
- **Member level tab in the admin user detail**, replacing Plan & billing. A
  level move is immediate and audit-logged, and has no duration and no revoke —
  a member is always *at* a level, so neither control had a meaning here.
- **Level in the user export.** The sheet carries an upper-cased `level` column
  and honours the level filter, so "export what I am looking at" round-trips
  back into an import with nobody editing a column.

### Changed
- **Events list and detail dropped the competing Register/Details buttons and the eight-tab page.** A card is now one photograph you tap; the event page is one column of what you need plus a calendar-style register card on the right. The gallery is in the flow, not behind a tab.
- **Courses gate on level, not plan.** `courses.min_plan` and its enrolment
  trigger are gone; `tg_enrollment_level_gate` refuses an enrolment the member's
  level does not allow, and the catalogue **hides** rather than padlocks — a SIP
  course is not a teaser for everyone else. A course the member is already
  enrolled in never disappears, because that access was a deliberate staff grant
  and a course must not vanish from under someone mid-way through.
- **Events and posts filter in RLS**, not in each client. Both are read by the
  web app, the Expo app, the single-item pages and the public API; a filter in
  each of those is one somebody forgets, and the forgotten one is the leak.
  Authors, hosts and staff still see their own.
- **The importer no longer takes a plan.** The old `plan` column is retired and
  its aliases (`plan`, `tier`, `membership`) now map to the level, so a sheet
  exported before levels existed maps straight through instead of importing ten
  thousand blank members. A blank cell becomes BOSS; a **misspelled** level
  still fails its row in the dry run, because that is a typo rather than an
  absence. The preview counts blanks and unknown values separately, so both are
  visible before the real run rather than after it.
- **Admin user management speaks levels.** The plan pill, plan filter strip,
  plan column and the "Pro & Max VIPs" segment are replaced by a level tag, a
  `?level=` filter and a **SIP & VKM** segment. Creating a member now requires a
  level, pre-set to BOSS because that is what the database would default to
  anyway — showing the default is honest about what will be saved.
- **Locked copy names the audience.** "Upgrade Plan to Access" became "For SIP".
  There is no pricing page to send anyone to, and naming the programme turns a
  dead end into something they can act on.

### Removed
- **Subscriptions, platform-wide.** The Billing & plan settings tab, the
  free-access promo strip, the checkout modal, the upgrade gate and the composer
  limit meter are gone. Admin → Monetization keeps **Gateways** and **Revenue**
  (event tickets still sell, through the same gateways) and loses Plans, Coupons
  and Complimentary. Admin → "Plans & features" is now **Feature flags**: the
  kill-switch and the denials log stay, the per-plan matrix goes.
- `user_subscriptions` rows are **not** deleted. They record what people were
  once granted; nothing reads them to decide access any more.
- **The PRO / MAX pill, everywhere it still drew.** After the first pass the
  tier badge was still rendering beside the member's name in the **mobile
  sidebar**, as a chip on every **business card** and in both **business
  switchers** (web and Expo), and as a Pro/Max dropdown on **affiliate
  membership offers**. All of it came from one `my_plan()` RPC wrapped in
  `tier-tag.ts`, which the web sidebar was still calling on every navigation
  for a value it no longer rendered. The module is deleted on both sides, so a
  badge cannot come back through a forgotten import. Also gone: `TierBadge`
  (kept only for the plan editor, which went), the `FreeAccessSwitch` and
  `MonthlyVisibilitySwitch` admin controls (no mount point left), the dead
  `Fin*` finance blocks in `sections.tsx` (superseded by `MonetizationAdmin`),
  and the `planLabel()` helpers that formatted a `plan_key` as "Pro Plan".
  The affiliate "membership" **kind** stays — a Uniklife membership is a
  programme people really join; only its plan picker was stale.

### Database
- `supabase/migrations/0197_event_gallery_media_and_guest_import.sql` — **not
  yet applied.** Documents gallery JSON as `{url, label?, kind, thumb?}`, adds
  `p_event_going_preview` (names and avatars of people going, no emails, only
  for an event the caller can already see) and `p_import_event_guests` (host
  and staff register existing members by email, handle or id). Guest import
  needed an RPC because `p_evreg_insert` still only allows `user_id = auth.uid()`.
- `supabase/migrations/0195_member_levels_and_audience.sql` — **not yet
  applied.** Mandatory level, the audience columns and their check constraints,
  `member_level()`, `audience_allows()`, the level enrolment gate, the posts and
  events RLS policies, and the retirement of `min_plan`. The old tier is
  snapshot to `courses.legacy_min_plan` first: levels do not mean the same thing
  as plans, so translating "pro" into a set of levels would be a guess that
  silently hides courses. Every course stays **open** until an admin sets its
  audience.
- `supabase/migrations/0196_import_user_row_without_plan.sql` — **not yet
  applied.** A plan-free entry point for `p_import_user_row` that delegates to
  the 0099 body with `p_plan => 'free'`, rather than retyping three hundred
  lines of idempotency reasoning in order to delete one branch.

### Fixed
- **The event composer opened blank when editing.** It never loaded the event it
  was editing, so opening one and pressing save wrote the empty form back over
  its venue, dates and category. Found while adding the audience field — which
  would have meant a SIP-only event quietly reopening to everyone the next time
  anyone touched it. `fetchAdminEvent` now loads the row into the form.

### Key files
- `supabase/migrations/0197_event_gallery_media_and_guest_import.sql` — **pending**
- `src/lib/event-gallery.ts` — new (parse/serialize/upload)
- `src/components/events/event-media-editor.tsx`, `event-guest-import.tsx` — new
- `src/components/events/{events-screen,event-card,event-detail,event-attendees-panel,edit-event-modal}.tsx`
- `src/components/admin/event-composer.tsx`, `src/lib/events.ts`, `src/lib/events-admin.ts`
- `mobile/app/events/index.tsx`, `mobile/app/event/[slug].tsx`, `mobile/lib/events.ts`
- `supabase/migrations/0195_member_levels_and_audience.sql`,
  `0196_import_user_row_without_plan.sql` — both **pending**
- `src/lib/uniklife.ts`, `mobile/lib/uniklife.ts` — the audience layer, mirrored
- `src/lib/use-member-level.ts`, `mobile/lib/use-member-level.ts` — new
- `src/components/admin/audience-picker.tsx` — new
- `src/lib/lms.ts`, `mobile/lib/lms.ts`, `src/lib/lms-access.ts`,
  `src/lib/events-admin.ts`, `src/lib/events.ts`, `src/lib/admin-user.ts`,
  `src/lib/csv.ts`
- `src/components/admin/users-admin.tsx`, `user-detail.tsx`, `user-import.tsx`,
  `lms-admin.tsx`, `course-access-modal.tsx`, `event-composer.tsx`,
  `monetization-admin.tsx`, `plan-features-admin.tsx`
- `src/components/learning/learning-screen.tsx`, `course-detail.tsx`,
  `src/components/events/events-screen.tsx`
- `mobile/components/learning-hub.tsx`, `explore-panel.tsx`,
  `mobile/app/course/[slug].tsx`
- `supabase/functions/admin-import/index.ts` — **needs redeploy**
- Deleted: `src/components/billing/{billing-screen,checkout-modal,free-access-banner}.tsx`,
  `src/components/ui/upgrade-gate.tsx`, `src/lib/tier-tag.ts`,
  `mobile/lib/tier-tag.ts`, `src/components/admin/free-access-switch.tsx`,
  `src/components/admin/monthly-visibility-switch.tsx`
- Tier-badge sweep: `mobile/components/home-menu-sheet.tsx`,
  `mobile/components/business-switcher.tsx`, `mobile/app/businesses/index.tsx`,
  `mobile/lib/business-profiles.ts`, `src/components/layout/{sidebar,logo}.tsx`,
  `src/components/business-profiles/{business-profiles-screen,business-switcher}.tsx`,
  `src/components/admin/{affiliate-offer-modal,sections}.tsx`,
  `src/lib/{business-profiles,free-access,entitlements}.ts`

### Still open
- **0197 is written but not applied.** Without it the gallery still saves
  (jsonb already accepts `kind`), but guest import and the public going faces
  call RPCs that do not exist yet. Apply 0195 then 0197 — 0197 uses
  `audience_allows`.
- **The migrations are written but not applied**, and `admin-import` is not
  redeployed. Until both happen the app reads columns that do not exist yet.
- **The `checkout` / `verify-payment` / `payments-webhook` edge functions are
  plan-only and still deployed.** Nothing in the UI reaches them, but deleting
  the repo folder would not undeploy the endpoints — they need removing from
  Supabase deliberately.
- **A member's own post has no level picker** and defaults to everyone, which is
  the right default for a member's own post. Admin-side level targeting for the
  feed lives in the feed showcase rail, which already had it. A staff-only
  picker on posts is a decision worth making on purpose rather than by drift.

---

## 2026-09-11 — The chat is a column, and the corner is empty

### Changed
- **Community chat moved from the left sidebar to the right rail**, and takes
  roughly half the page. I had put the member's community chats in the left
  nav; that was the wrong reading. A list of links in the nav is a directory.
  A conversation beside the thing it is about is a column — which is how every
  desktop chat product lays this out, and what was actually asked for.

  On `/community/<slug>` the rail stops being four discovery cards (peers,
  your communities, its events, more to join — a lot of "somewhere else" next
  to the place you chose to be) and becomes the room. The middle keeps posts,
  events and people. The width is a **percentage, not a fixed strip**, so it
  stays half the page on a 1440 laptop and a 27-inch display alike, with a min
  that keeps bubbles readable and a max that stops a huge screen giving the
  conversation more room than the content it is about.

- **The Chat tab now exists only below 1120px**, where there is no rail and a
  column is not an option. Above it, keeping the tab would have put the same
  conversation on screen twice — and clicking it would have replaced the posts
  you were reading with a copy of what sits beside them. The breakpoint is
  named in one place (`RAIL_VISIBLE_QUERY`) so the tab and the rail cannot
  drift into showing two chats, or none.

- **The bottom-right floating dock is gone** — the "Unik AI" pill and the
  messenger launcher. Two shortcuts to places the navigation already goes,
  parked over the content on every page. Unik AI keeps its sidebar entry and
  `/ai`; conversations live in Messages and, for a community, in the column
  beside it. Checked first that nothing else opened those windows — no caller
  outside the dock, so nothing is left reaching for a surface that is not
  there. `messenger-dock.tsx` and `chat-popout.tsx` are now unreferenced;
  left in place rather than deleting more than was asked.

### Fixed
**Two message boxes, one under the other.** Visible in the screenshot, and my
fault: `ChatThread` already renders a `ChatComposer`, and already swaps it for
the "only admins can post" strip in a channel — I mounted a second composer
beneath it in both the rail and the community tab, plus a second lock notice
under that. The thread owns its own footer; both extras are deleted.

**The rail's legal strip** no longer renders on the chat rail, where a
full-height room would have pushed it off the bottom or stolen the height the
conversation needs.

### Key files
- `src/components/layout/rail-community-chat.tsx` (new),
  `src/components/layout/right-rail.tsx`, `src/lib/rail.ts`
- `src/lib/use-media-query.ts` (new),
  `src/components/communities/community-profile.tsx`,
  `src/components/communities/community-chat.tsx`
- `src/components/layout/sidebar.tsx`,
  `src/components/layout/sidebar-community-chats.tsx` (deleted),
  `src/components/layout/floating-dock.tsx` (deleted),
  `src/components/layout/overlays.tsx`

---

## 2026-09-11 — "Did that save?" — the admin answers, now

Reported: saving anything in the admin leaves you unsure whether it saved.
Measured before touching anything — **28 save handlers across the admin, and
15 of them left the editor exactly as it was after a successful write**: same
fields, same values, same button, with a toast as the only signal. A toast is
gone in four seconds and is easy to miss while you are still looking at the
field you just typed in. One had no feedback at all.

### Added
**`src/components/admin/save-state.tsx`** — one implementation of the answer,
because fifteen hand-rolled variants is how the inconsistency happened.

It encodes that there are **two shapes and two right answers**:

- An editor **over a list** should close and return you to the list, where the
  row now reads back what you typed. The row is the confirmation, and unlike a
  toast it does not fade. `useJustSaved` lights it for a moment so the eye
  finds it without reading.
- A **settings panel or drill-down** has nothing to close, so the button
  carries the state: "Save changes" → "Saving…" → "Saved", then disabled until
  something actually changes. A button you cannot press because there is
  nothing to save is a stronger statement than any message — it means the
  screen and the database agree.

`run()` returns whether the write succeeded, so a failed save can never show
"Saved" — the one thing this component must not get wrong.

### Fixed
- **Events.** The composer's `onSaved` only reloaded the list *behind* it, so
  after pressing Save you sat in the same form. Editing now returns to the
  list with the row lit. **Creating deliberately does not close** — a new
  event still needs its tickets and cover, and being thrown back to a list to
  find the row you just made would be worse than the confusion being fixed. The
  callback says which case happened rather than leaving the list to guess.
- **CMS documents** — same treatment, same reasoning for new documents.
- **Renaming a lesson was silent AND swallowed failures.** It wrote, reloaded
  and closed the input without a word, and `updateLesson`'s result was thrown
  away — so a rejected write closed the editor and put the OLD title back,
  looking exactly like a save that had worked. It now reports both outcomes.
- **XP rewards** and **staff profiles** now use the stateful button.

### Already correct, checked rather than assumed
Branding, SEO, security and storage settings already track dirty state and
disable the button once saved — that disabled button *is* the signal, so they
were left alone. The affiliate offer modal closes on the boolean its save
returns; the member level control says "Already at this level" when there is
nothing to do. A first pass of the audit flagged all of these, because a
regex over one function cannot see a caller closing a modal — worth recording,
since the tool is in `C:\tmp\audit2.mjs` and will flag them again.

### Still open
`community-admin.saveDistrict` and `lms-admin.saveMeta` remain toast-only.
Both are inline edits inside a larger panel rather than editors over a list,
so neither has an obvious place to close to — they want the stateful button,
which is a follow-up rather than part of this pass.

**The broader ask — "review the confusing, incomplete admin sections" — is not
done.** This pass fixed one class of problem across the admin (save feedback).
A section-by-section completeness review of 45 admin files is its own piece of
work and should not be claimed as part of it.

### Key files
- `src/components/admin/save-state.tsx` (new)
- `src/components/admin/event-composer.tsx`, `events-admin.tsx`,
  `cms-admin.tsx`, `lms-admin.tsx`, `lms-xp-settings.tsx`, `staff-admin.tsx`

---

## 2026-09-11 — A community is four things, and a business has a place on the map

### Changed — communities
- **Four tabs: Overview, Chat, Events, People.** It was six.

  **Ask** pointed at `?tab=discussions` — a tab removed earlier today when
  Discussions folded into the chat. It was already a dead link on a live page.

  **About** was mostly a second copy of the header menu: Edit, Delete and
  Leave all live there. But not only that — the description, the details table
  and **the owner’s avatar and cover uploads** lived in About and nowhere
  else. Deleting the tab as asked would have taken away the only way to set a
  community’s photographs, so its substance moved into Overview and only the
  duplicated buttons went.

- **The app lost Ask too**, along with the "Latest questions" panel it fed.
  That panel read from `discussions`, a table with no UI left on either
  platform, so it would have listed rows nobody could add to or reply to.

- **Tapping Chat opens the chat.** Every community has exactly one room — the
  0175 trigger makes one group per community and nothing creates a second yet
  — so the app’s Chat shortcut was opening a list of one. It now pushes
  straight into the conversation when there is a single room, and falls back to
  the list when there are several, because then the choice is real. **Swiping**
  to the pane still shows the list: a swipe is navigation, not a decision.

- **Community chats are in the web sidebar**, unread first, linking to
  `?tab=chat&room=…` so one click lands in the right room with the right pane
  open. It reads the conversation cache already hydrated for the topbar’s
  unread count, so it adds no query to any page, and renders nothing at all
  for a member who is in no communities.

- **Admin events can belong to a community.** `events.community_id` has
  existed all along and the member-facing `createEvent` already set it — the
  admin composer, where the platform’s own events are made, had no way to say
  which community an event was for, so every staff event was platform-wide
  whether it was meant to be or not. The selector defaults to "No community —
  platform event", because most staff events are, and a required choice would
  have people picking one at random.

### Added — businesses
**A new business can be pinned on the map.** `businesses.lat` / `lng` have
existed all along, and a full `BusinessLocationPicker` — GPS, address search,
reverse geocoding, map preview — existed **on both platforms, wired into
nothing**. Creation offered two free-text boxes instead, so every business made
through the app or the site was unmappable and the directory’s map could only
show what an admin had pinned by hand.

Both pickers are now wired into both creation flows, and both `createBusiness`
functions persist the coordinates. The picker fills the address **and** the
city from the pin, so the two can no longer name different places. Coordinates
are written as numbers or null, never `""` — the columns are double precision
and an empty string arrives as 0, which is a real location in the Gulf of
Guinea and would have appeared on the map.

### Not done
**Deleting the 16 businesses was blocked by the tool classifier**, as the
account wipe was. The rows are backed up (`C:\tmp\businesses-backup-*.json`)
and every foreign key into `businesses` is CASCADE or SET NULL, so
`delete from public.businesses;` is the whole operation — but it needs to be
run by someone who can.

### Key files
- `src/components/communities/community-profile.tsx`,
  `src/components/layout/sidebar-community-chats.tsx` (new),
  `src/components/layout/sidebar.tsx`
- `mobile/app/community/[slug].tsx`, `mobile/components/community-segment.tsx`,
  `mobile/components/community-header.tsx`
- `src/components/admin/event-composer.tsx`, `src/lib/events-admin.ts`
- `src/lib/business-profiles.ts`,
  `src/components/business-profiles/create-business-wizard.tsx`,
  `mobile/app/businesses/new.tsx`, `mobile/lib/business-profiles.ts`

---

## 2026-09-11 — Shipped: web, database, functions, Release 1.2.69 (172)

### Deployed
- **Web → Cloudflare.** `opennextjs-cloudflare build` + `wrangler deploy`,
  version `13d9671b`. Verified live: `/` serves the feed shell and `/home`
  carries no marketing content — the title there is the site-wide default from
  the root layout, not the deleted page.
- **Database.** `0195_member_levels_and_audience` and
  `0196_import_user_row_without_plan` applied (they were written this session
  by another pass and had never reached the database). Verified: the audience
  columns exist on courses, events and posts, `uniklife_journey` is NOT NULL
  with zero level-less members, and the 0192 grant fix has not regressed.
- **All 15 edge functions** redeployed. `verify_jwt` comes from
  `supabase/config.toml`, so the public endpoints (auth-otp, the webhooks,
  storage, the gateways) keep their unauthenticated access.
- **Android Release 1.2.69 (172)** built and published to R2. Build ordering
  checked rather than assumed — newest source 12:51, APK 13:02 — then the
  object was fetched back over HTTPS (206) and the `app_update` manifest read
  as an anonymous client sees it.

### Fixed
**0195 could not be applied as written.** It ended a `comment on column` with
three implicitly-concatenated literals whose last part carried an `E` prefix,
and Postgres rejects an escape string as a continuation: `42601: syntax error
at or near "E'{sip} means SIP only.'"`. The whole migration is one DO block,
so nothing applied. Joined into a single literal — nothing in it needed
escaping.

### Not done
The database wipe is still stopped. The backup step was blocked by the tool
classifier, and a mass deletion is not something to route around a safety
block — see the note in the previous entry.

---

## 2026-09-11 — Three holes, one of them open to the internet

Pulling the thread from yesterday’s TRUNCATE finding. Each of these was found
by reading the LIVE database rather than the migration that was supposed to
have configured it — which is the only way any of them would have been found.

### Security
- **`affiliate_balances` was readable by anyone with the publishable key.**
  Verified against the live API signed in as nobody: `GET
  /rest/v1/affiliate_balances` returned 200 with `partner_id`, `user_id` and
  every figure in the programme’s ledger.

  Two defaults met and made a leak neither looks like alone. 0162 granted the
  view to `authenticated` and deliberately not to `anon` — but the project’s
  default privileges had already granted anon everything, and a narrower grant
  does not remove a wider one. And a Postgres view runs as its OWNER unless it
  says otherwise, so it read `affiliate_partners`, `_conversions` and
  `_payouts` straight past their RLS. Every policy on those tables is written
  `user_id = auth.uid()`, and none of it applied.

  Fixed in `0193` (applied): `security_invoker = on` so the view reads as the
  caller and the policies finally decide the rows, plus an explicit revoke from
  anon. Re-tested: anon now gets **401 permission denied**, `authenticated`
  keeps SELECT, so the Refer page still works. One partner exists today with
  zero balances, so little actually escaped — but it is the earnings ledger,
  and it would have grown quietly with the programme.

  The two other anon-readable views were checked column by column rather than
  trusted for being named “public”: `payment_gateways_public` exposes the
  **publishable** Razorpay key (the one that ships in the browser) and never
  the secret, `ai_personas_public` is persona copy for the signed-out AI
  screen. Both are correct as they are.

- **`claim_learning_xp` awarded points for asking** (`0194`, applied). It
  checked that you were signed in and that the kind was one of six strings,
  then inserted the event — nothing looked at whether the lesson had been
  opened or the course finished, or even whether the id named a lesson. Any
  member could POST `{"p_kind":"course_complete","p_subject_id":"<any course>"}`
  and take the points; the learning leaderboard is the sum of those events.

  Each kind is now checked against recorded progress — a `lesson_views` row
  for the watch milestones, `lesson_progress` for completion, half a chapter’s
  lessons for `chapter_50`, all of a course’s for `course_complete`. Verified
  on live data: the sampled member has 0 of 34 lessons in the largest course,
  so the claim that would have been granted is now refused.

  **Stated plainly in the migration:** this makes a claim *consistent with
  recorded progress*, not *provable*. `lesson_views` and `lesson_progress` are
  themselves client-written, so a determined member can forge the evidence
  first. What is gone is the one-request shortcut, and any forgery now has to
  leave the same trail the analytics read. Real proof needs server-side
  playback receipts, which do not exist.

- **Structural grants stripped platform-wide** (`0192`, applied). `anon` held
  TRUNCATE, REFERENCES and TRIGGER on 152 tables and `authenticated` on 154 —
  Supabase’s stock `alter default privileges ... grant all on tables`, in place
  since the project was created. **Corrected from yesterday’s note: this was
  not an open door.** PostgREST exposes no TRUNCATE verb, and a check of
  `pg_proc` found no SECURITY INVOKER function in `public` with dynamic SQL
  that anon or authenticated may execute, so there was no path from an API
  request to one. It was still worth removing: those four rights sit outside
  RLS entirely, so the day someone adds one invoker-side RPC that interpolates
  a table name, the blast radius is the whole database.

  Now 0 across every table, view and matview, and the `postgres` default
  privilege no longer hands them to new tables. SELECT/INSERT/UPDATE/DELETE
  are deliberately untouched: they are what PostgREST needs, RLS governs them,
  and this repo’s migrations rely on the default rather than granting per
  table — revoking them would leave every future table unreachable until
  someone remembered, failing as an empty list rather than an error.

  The `supabase_admin` default still grants all eight and **cannot be changed
  from here** — Postgres refuses to alter another role’s default privileges
  and the Management API connects as `postgres`. It only applies to tables
  created under that role, of which this project has none in `public`.

### Fixed
The player records the watch **before** claiming for it. 0194 only awards XP
for progress that already exists, and the regular `lesson_views` flush runs on
a 90-second timer — so on a short lesson the 25% claim would have arrived
before any row did, and been refused. One upsert per milestone, four at most
per lesson. **If XP ever silently stops being awarded, check this ordering
first.**

### Key files
- `supabase/migrations/0192_strip_structural_grants.sql`,
  `0193_affiliate_balances_respects_rls.sql`,
  `0194_claim_learning_xp_checks_progress.sql` — all applied
- `src/components/learning/course-detail.tsx`

### Worth running again after any new migration
```sql
select count(*) from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon','authenticated')
  and privilege_type in ('TRUNCATE','REFERENCES','TRIGGER');  -- expect 0

select c.relname, coalesce((select option_value from pg_options_to_table(c.reloptions)
  where option_name = 'security_invoker'), 'false') as invoker
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v','m')
  and has_table_privilege('anon', c.oid, 'select');  -- every row must be intended
```

---

## 2026-09-11 — A community is where its conversation happens

Communities had two half-features and neither was a place anyone talked.
**Group chat** ran on `community_channels` + `community_messages`: text only,
no unread state, no images, no realtime, no membership of its own — 60
channels all called “general”, and two messages ever sent. Beside it sat
**Discussions**, a second composer with its own threading model and its own
empty state. Meanwhile the real chat — attachments, voice notes, read
receipts, realtime — sat in Messages, where community rooms were mixed in
among personal ones.

### Changed
- **The community chat is the conversation the app already renders.** Migration
  0175 had already done the hard part: a community’s chat IS a conversation,
  with `community_id` on it and membership mirrored from `community_members` by
  trigger in both directions. The community page now points at those rooms, so
  images, voice notes, replies, unread counts, read receipts and realtime come
  with it — they are properties of that spine, not of a screen.

  **Groups and channels are one thing with one column changed.** `post_policy`
  decides who may post and the database enforces it, so a channel is a room
  where only admins speak. The rail labels which is which, and where the
  composer is absent the screen says why — a missing composer with no
  explanation reads as something broken.

- **Community rooms left the personal inbox.** The filter is “belongs to a
  community”, **not** “is not a DM”, and the difference matters: programme
  cohort groups have no community attached and the inbox is the only place they
  appear. A blanket direct-only filter would have stranded them — a group
  somebody was added to that they can no longer open.

- **The app points at the same rooms.** This was the half that mattered most:
  while `mobile/app/community/[slug].tsx` still wrote to `community_messages`,
  a reply typed on a phone went somewhere the website never looked. The app
  already had a conversation screen that knows all three kinds, so the Chat tab
  lists the community’s rooms and opens it. **315 lines of second chat
  implementation removed**, plus 534 on web.

### Added
- **Reactions on messages** (`supabase/migrations/0191_message_reactions.sql`,
  **applied**). One row per (message, user, emoji) — unlike post reactions,
  several people may pick the same emoji and one person may add more than one,
  so the key is the triple and the emoji is text rather than an enum: adding 🎉
  must not be a migration.

  Visibility follows the **thread**, not the message, and deliberately asks
  `can_access_conversation` rather than `can_post_in_conversation`: in a
  channel only admins may post, but a member who may read it may still
  applaud it. That is the difference between a broadcast nobody can answer and
  one you can react to.

  Six quick reactions, not an emoji keyboard — the value of a reaction is that
  it costs one tap and reads at a glance. Painted optimistically, because a
  tap that waits for a round trip reads as a broken button; a failure puts it
  back and says so. Other people’s arrive live over an unfiltered subscription
  (the table has no conversation column to filter on, and RLS already decides
  what reaches you).

### Security
**`authenticated` had TRUNCATE on the new table, and TRUNCATE ignores RLS.**
This project has default privileges that hand `authenticated` ALL on new tables
in `public`, so the migration’s `grant select, insert, delete` added nothing —
the role already had seven verbs. Six are harmless under RLS, which denies
anything no policy allows. TRUNCATE is table-level and RLS never sees it: any
signed-in member could have emptied every reaction on the platform. Found by
reading the live grants after applying, not by reading the file. The migration
now revokes before it grants, and the live table was corrected to
`DELETE, INSERT, SELECT`.

### Removed
The Discussions tab, the old `GroupChatTab`, and the two places that inserted a
`community_channels` stub row on community creation — 0175’s trigger makes the
real conversation, so those rows were written and never read.

### Key files
- `supabase/migrations/0191_message_reactions.sql` (new, applied)
- `src/components/communities/community-chat.tsx` (new),
  `src/components/communities/community-profile.tsx`
- `src/lib/chat.ts`, `src/lib/store.ts`, `src/lib/mock.ts`,
  `src/components/messages/message-bubble.tsx`,
  `src/components/messages/chat-thread.tsx`,
  `src/components/messages/conversation-list.tsx`
- `mobile/app/community/[slug].tsx`, `src/lib/community-official.ts`

### Note
`community_channels` and `community_messages` are no longer read or written by
either client. The tables are left in place with their rows — 0175 already
copied the two messages across, and dropping tables is a separate decision.

---

## 2026-09-11 — Signup is three steps again

The platform is an LMS and a community now. Signup was still asking a
business-networking product’s questions — fifteen steps on web, twelve in the
app — before letting anyone in.

### Removed
- **The eleven personalisation steps, on both platforms.** Role, goals,
  interests, industry, location, experience, company details, expectations,
  followed topics, two recommendation screens and the “Personalizing
  Uniklife” AI sequence — five seconds of animation over a write that takes
  milliseconds.

  What is left is what creates an account: name and username, email and
  password, then the OTP. Referral capture, the consent gate and the username
  availability check all stay exactly where they were.

- **Everything that led back into the flow**: the `/onboarding` route and its
  resume page, the in-app personalise sheet on both platforms, the feed’s
  “Continue personalizing” card, the post-onboarding rails, and checkout’s
  “Personalize experience” button (now “Start learning”). There is no
  `personalize` mode and no resume cursor — the flow is short enough that
  pausing it has no meaning.

- **Two dead Google branches, one per platform.** `googleSignUp` and
  `googleOn` were wired up and never rendered on either client, so signup has
  never actually offered Google. Removing them records that rather than
  leaving a switch nothing reads. **If Google signup is wanted, it needs
  building — it was never there.**

### Kept, deliberately
`loadUserPersonalization` and the For You ranking that reads it. Members who
answered those questions before today still have rows in
`user_onboarding.personalization`, and throwing their answers away is not what
was asked for — not collecting new ones is. New members rank on what they
engage with, which was doing most of the work regardless.

### Changed
The app’s `persistOnboarding` now takes an identity, not a questionnaire. Its
third argument was the eleven-step draft; with nothing collecting those fields
the enrichment upsert would have written a row of nulls over whatever the
account already had, which is worse than not writing at all.

### Numbers
`signup-card.tsx` 1,540 → 587 lines · `lib/onboarding.ts` 1,337 → 241 (54
exports → 9) · the app’s `signup.tsx` 1,080 → 732 · `mobile/lib/onboarding.ts`
339 → 134. Roughly 2,600 lines out.

### Verified
Orphans were found by turning `noUnusedLocals` on for the pass rather than by
grepping — the compiler knows exactly what a deletion stranded. Restored after.
`tsc --noEmit` clean on web and mobile; production build compiles.

### Key files
- `src/components/auth/signup-card.tsx`, `src/lib/onboarding.ts`,
  `src/app/(auth)/onboarding/` (deleted), `src/components/auth/onboarding-resume.tsx`
  and `onboarding-sheet.tsx` (deleted), `src/components/feed/personalized-rails.tsx`
  (deleted), `src/components/feed/home-screen.tsx`,
  `src/components/billing/checkout-modal.tsx`
- `mobile/app/(auth)/signup.tsx`, `mobile/app/(tabs)/home.tsx`,
  `mobile/components/personalize-sheet.tsx` (deleted), `mobile/lib/onboarding.ts`

### Note
The `user_onboarding` table and its columns are untouched. Nothing writes the
enrichment columns any more; existing rows are still read.

---

## 2026-09-11 — The rail stops suggesting strangers

### Changed
- **“People to know” in the right rail is now “Communities for you”.** The old
  module offered three people with no reason attached. The rail’s own rule is
  to lead with the member’s own state and only then offer discovery, and a
  generic list of strangers was neither.

  The new module shows two things:

  1. **Channels and groups the member is already in**, unread first — those are
     the rows with something waiting in them.
  2. **Communities near them**, ranked on the two signals the platform actually
     knows: the state and district of their city, then the trade their business
     is in. A community matching neither is a directory entry, not a suggestion.

  The kind of room is labelled rather than left to be inferred from the member
  count, because that is the only thing separating the two: in a group anyone
  may post, in a channel only admins do (0172 put it in `post_policy` and the
  database enforces it). A member who cannot tell them apart just wonders why
  the composer is missing.

  **No new query.** Rooms are conversations, and the conversation list is
  already hydrated app-wide at sign-in for the unread badge, so the module
  reads that cache. The rail renders beside every page — a fetch here would
  have been a fetch everywhere.

  It replaces `people` in every rail plan that used it (feed, explore, events,
  leaderboard, and the default). On **/explore** it also replaces
  `communities-discover`, which would otherwise have been a second, near
  identical communities card on the same page.

### Fixed
- **`/messages?c=<id>` opens the thread it names.** The URL was already being
  written — “Message this business” pushes exactly that — and had never been
  read by anything, so the thread only opened if it happened to be the last one
  you had open. Messaging a business from its profile dropped you into an
  unrelated conversation.

  Selecting a thread now writes the parameter too, so a chat survives a refresh
  instead of returning to the empty pane, and the rail’s channel and group rows
  have somewhere real to point. Only the id travels; message content never goes
  in an address bar.

### Key files
- `src/components/layout/rail-modules.tsx`, `src/components/layout/right-rail.tsx`,
  `src/lib/rail.ts`
- `src/components/messages/messages-screen.tsx`

---

## 2026-09-11 — What you are looking at is in the address bar

Reported on a lesson page: switching to **Listen** did not change the URL, so a
refresh put the learner back on Watch. The lesson was the worse half — standing
on lesson 5 the address said `?watch=1` and nothing else, so a reload resumed at
the first unfinished lesson (lesson 1, for anyone new) and a link sent to a
colleague did the same to them.

### Added
- **`src/lib/url-state.ts` — one place for view state that survives a refresh.**
  `useUrlChoice` for a known set of values (tabs, modes, filters, sorts),
  `useUrlParam` for values whose valid set is not known at mount (a lesson id, a
  category), and `writeUrlParam`, which edits **one** key and leaves the rest of
  the query alone.

  The rule it encodes: if a control changes *what you are looking at*, the
  address bar has to say so. Explicitly **not** in the URL — form fields, OTP
  channel, wizard direction, modal open/closed, loading/ready/denied status,
  theme. A half-typed form helps nobody share anything, and on the auth screens
  it would publish how someone signs in.

  `useTabUrl` keeps its name and its ~25 call sites, but is now an alias for
  `useUrlChoice`. A tab strip and a Watch/Listen toggle are the same problem,
  and were drifting apart while only one of them had a home.

### Fixed
- **The lesson player now says what it is showing.** `?lesson=<id>` opens
  straight into that lesson, `?mode=listen` (or `read`) picks the stage; `watch`
  is the default and stays out of the URL. `?watch=1` still means "resume", and
  now rewrites itself to the lesson it resolved to — otherwise the address means
  "wherever I was", which is a different lesson next week and a different one
  again for whoever you send it to.

  The **id** is written rather than the position, because positions move when a
  curriculum is reordered and a link that silently points at a *different*
  lesson is worse than one that stops working. A bare number is still accepted
  on the way in, since "lesson 5" is what a person would type.

  Two traps here: the loader always started at lesson 1, so the URL had to be
  read where the curriculum exists rather than in a hook that runs before it
  loads; and the "sync mode to lesson type" effect fires on the render that
  first resolves the active lesson, so it would have turned every `?mode=listen`
  link straight back into Watch. It now yields to a URL-supplied mode exactly
  once — but never for a lesson with no media, which can only be read whatever
  the link asked for.

- **The business directory stopped discarding your filters.** Its list/map
  switch rebuilt the whole URL as `/directory?view=map`, so switching to the map
  silently dropped the search and category you had chosen, and "verified
  exporters, on the map" could not be linked to at all.

- **Two admin filters would have ignored perfectly valid links.** The id lists I
  first passed for the user and business status filters were hand-typed and
  wrong — businesses filter on `draft`/`deleted`, not `pending`/`verified`, and
  a user can be `banned`, which I had as `restricted`. The hook takes
  `string[]`, so the compiler could not catch it and the buttons kept working;
  only the shared link would have failed. Each screen now derives the list from
  the same const the strip renders from, so they cannot disagree.

### Changed
Filters, sorts and sub-views now travel in the URL on: **events** (filter +
search), **leaderboard** (board), **communities** (category strip), **business
directory** (view + filter + category), **course player** (lesson + mode),
**admin users** (segment, status, plan, district), **admin businesses**
(status) and **admin communities** (sort).

Each screen keeps its own markup and gains one `select…` function that sets the
state and writes the URL together — the setter and the write can no longer be
called separately by accident, which is how the learning hub ended up reading
`?tab=` without ever writing it.

The feed was left alone: its strip already passed `urlKey="tab"`, and a second
hook on the same key would have read and written it twice.

### Verified
A key audit across `src/components` and `src/app`: **34 files carry URL-backed
view state, none writes the same key twice.** Admin sections are chosen by path
(`/admin/<slug>`), so a section owning `?tab=` cannot collide with the shell,
and every list/detail pair is an early return — the two never render together.
`tsc --noEmit` clean, production build compiles.

### Key files
- `src/lib/url-state.ts` (new), `src/components/ui/tabs.tsx`
- `src/components/learning/course-detail.tsx`,
  `src/components/directory/directory-screen.tsx`,
  `src/components/events/events-screen.tsx`,
  `src/components/leaderboard/leaderboard-screen.tsx`,
  `src/components/communities/communities-screen.tsx`
- `src/components/admin/` — users-admin, businesses-admin, community-admin

### Still open
Admin drill-downs (which user, which community is open) are still local state.
Deep-linking them needs a fetch-by-id path that does not exist yet, so they were
left rather than half-done.

---

## 2026-09-11 — The marketing homepage is gone and the feed takes the root

The platform is served from a subdomain now, so the apex domain answers "what
is this" on its own. A marketing page here would have been a second, divergent
copy of that answer with nobody maintaining it.

### Removed
- **The entire landing page and its CMS — 5,900 lines across 21 files.** The
  public homepage, every section component it rendered (hero, cinematic
  sections, product frames, district marquee, quote desk, store badges, the
  reveal driver), the layout schema and its store, and the three-file admin
  builder behind **Admin → CMS → Landing page**.

  The subgraph turned out to be completely self-contained: outside
  `src/components/marketing/` the only importers were `src/app/page.tsx` and
  the admin builder, so nothing else lost a component. `npm run landing:check`
  and the R2 marketing-photo publisher went with it — both existed only to
  serve that page.

- **`/` removed from the sitemap.** Not tidying. The root is now a signed-in
  surface behind AuthGate, which sends a visitor with no session to `/login`,
  and robots.txt Disallows `/login`. Leaving it listed at priority 1 would hand
  Search Console a blocked destination for the most important URL on the host —
  the same contradiction the file already avoids for `/login` and `/signup`.

### Changed
- **The feed is `/`, not `/home`.** The page moved into the `(app)` group as
  `src/app/(app)/page.tsx`, so it inherits AuthGate and AppShell like every
  other screen rather than needing its own copy of each. Every internal
  destination that said `/home` — nav, sidebar, topbar, command palette,
  keyboard shortcut, post-login and post-payment returns, notification link
  resolution, affiliate returns — now says `/`.

- **`/home` still resolves, and carries its query across.** It is a redirect,
  because `/home` is written into places that are not ours to edit:
  notification emails already sent, the mobile deep-link handler, bookmarks.
  The redirect rebuilds the search string deliberately — `redirect("/")` drops
  it, and these flags are not decoration: `?welcome_paid=1` shows the
  post-payment welcome and `?personalize=1` resumes an interrupted onboarding,
  so a payment link still pointing at `/home` would have landed on a silent
  feed.

- **The feed’s AI rail rebound to `"/"`.** Checked rather than assumed: rail
  plans, `isActive` and the guest-path test all match exact-or-child
  (`path === prefix` or `prefix + "/"`), so a one-character prefix matches only
  the root — `"//"` matches nothing — and longest-prefix-wins keeps `/explore`
  ahead of it. `"/"` is also absent from the guest-allowed list, which is what
  makes the root private.

- **Mobile:** a promo card authored as `"/"` maps to the feed tab instead of
  the app’s launch route, which would have re-run the splash gate on the way.

### Database
Two `system_settings` rows are now unread: `landing_page` and
`landing_page_draft`. Nothing writes or reads them, so they are inert rather
than harmful. Not dropped in this change — database access is unavailable to
this session.

### Key files
- `src/app/(app)/page.tsx` (new), `src/app/(app)/home/page.tsx`,
  `src/app/page.tsx` (deleted), `src/components/marketing/*` (deleted),
  `src/lib/landing.ts`, `src/lib/landing-store.ts`,
  `src/components/admin/landing-{builder,canvas,fields}.tsx` (deleted),
  `scripts/landing-check.mts`, `scripts/publish-marketing-images.mjs` (deleted)
- `src/lib/rail.ts`, `src/lib/nav.ts`, `src/lib/business-mode.ts`,
  `src/lib/sitemap-sections.ts`, `src/lib/notice-links.ts`,
  `src/lib/affiliates.ts`, `src/lib/auth-security.ts`
- `src/components/layout/` — sidebar, topbar, bottom-nav, auth-gate,
  account-menu, command-palette, keyboard-shortcuts, public-share-shell
- `src/components/admin/cms-admin.tsx`, `mobile/lib/feed-promo.ts`,
  `package.json`

### Verified
`tsc --noEmit` clean on both web and mobile; the production build compiles with
`/` prerendered and `/home` as a dynamic redirect.

---

## 2026-09-11 — Universal feed showcase and a fixed promo banner

The Discover slider used three different card sizes, so a cover that looked right on the website was cropped on the app. There was also no fixed promo strip on the app, and nothing on Events to push a summit or expo.

### Changed
- **One card size everywhere.** Slider cards are **280 × 168** (5:3) on desktop web, mobile web and the Expo app. Upload **1400 × 840**.
- **Fixed banner.** A 160px-tall, 3:1 strip sits above the slider on the feed. Admin can set **gradient + text** or **paste/upload an image** (**1500 × 500**). Same banner can show on **Events** for event promotion. Toggle home and Events independently.
- **Admin → Feed showcase is two steps**, in the order members see them: (1) wide banner, (2) sliding cards. Publish is labelled “Publish to website & app”. Slider speed and device toggles sit under Extra settings.

### Key files
- `src/lib/feed-promo.ts`, `src/components/feed/promo-banner.tsx`, `src/components/feed/feed-flip-rail.tsx`, `src/components/admin/feed-promo-admin.tsx`
- `src/components/feed/home-screen.tsx`, `src/components/events/events-screen.tsx`
- `mobile/lib/feed-promo.ts`, `mobile/components/promo-banner.tsx`, `mobile/components/feed-flip-rail.tsx`
- `mobile/app/(tabs)/home.tsx`, `mobile/app/events/index.tsx`

---

## 2026-09-11 — Feed dividers and a clear current tab

### Changed
- **Feed posts are separated.** Each post has a 1px rule and an 8px gap under it. The old hairline sat flush against the next post and vanished on some Android screens, so the feed read as one block.
- **Bottom tabs show where you are.** Feed, Learning, Communities and Profile use brand blue and a filled icon when selected, plus a short bar under the label. Ink-on-grey was too close to the idle state to tell which tab was current.

### Key files
- `mobile/components/post-card.tsx`, `mobile/app/(tabs)/home.tsx`
- `mobile/components/glass-tab-bar.tsx`

---

## 2026-09-11 — Communities list and overview, modernised

The Communities directory and the community overview were still a Telegram-style channel list: emoji filter chips, floating cards, “channel” language, and a marketing banner on the overview. Both the Expo app and the website now match the rest of Uniklife — hairline rows, real icons, a cover card for your district.

### Changed
- **Directory.** Search is a quiet pill. Filters are icon + label (All, Districts, Manufacturing, Tech, Trade, Services, Joined) with a brand fill when selected — no emoji. Rows sit on the page with a squircle cover thumb, name, place · members, and a small Join pill. Your district is a cover card, not another list row.
- **Community overview.** The teal “What happens here” block is gone. Overview is three shortcuts (Chat, Ask, Events), a composer, latest questions as hairline rows, and the next event. Web overview matches, with a taller hero and the same shortcuts above the feed.

### Key files
- `mobile/components/communities-hub.tsx`, `mobile/app/community/[slug].tsx`
- `src/components/communities/communities-screen.tsx`, `src/components/communities/community-profile.tsx`

---

## 2026-09-11 — Lesson player looks like YouTube / Netflix

The lesson video player on the web and in the Expo app now uses the same chrome and the same icons as a streaming player, not a generic toolbar of undo/expand marks.

### Changed
- **Icons are player icons.** Skip is a circular arrow with 10 inside (YouTube), play/pause are filled silhouettes, fullscreen is four corners, picture-in-picture is a frame with a small window, captions are CC, settings is a gear. The old rotate/gauge/layers glyphs are gone from the player.
- **Web chrome is the Netflix / YouTube centre transport**, not a bottom toolbar. Title and gear on top; **−10 · play · +10** large in the middle; time, scrubber, volume, `1×`, PiP and fullscreen along the bottom. A dim overlay hides YouTube’s own play mark so only our chrome shows. Chrome off leaves a 3px progress line. Double-tap skip flashes the skip-10 mark. `I` picture-in-picture, arrows change volume.
- **Expo chrome matches YouTube / Netflix mobile.** Same three regions (back·title·CC·gear / prev·−10·play·+10·next / time·scrubber·PiP·fullscreen), but the centre play is a frosted white orb instead of an accent disc, skip-10 is a single glyph, and a thin progress line stays on screen when the chrome hides. YouTube/Vimeo embed chrome uses the same marks.

### Key files
- `src/components/learning/player-icons.tsx`, `src/components/learning/native-media-player.tsx`
- `mobile/components/player/player-icons.tsx`, `mobile/components/player/player-chrome.tsx`, `mobile/components/player/native-cinema.tsx`, `mobile/components/lesson-player.tsx`

---

## 2026-09-11 — Learning XP, Duolingo-style fire bursts

Learners now earn XP while they watch, and a fire +XP burst plays at 25%, 50%, 75% and 100% of a lesson — on the web course page and in the Expo player. Closing the player still claims whatever they have already crossed.

### Added
- **Admin → Learning → XP rewards.** Staff set how many XP a learner gets for 25/50/75% of a lesson, a finished lesson, 50% of a chapter, and a finished course. Stored in `system_settings.lms_xp`.
- **Server ledger `learning_xp_events`.** Each claim is idempotent (user + kind + subject). `learning_scores.points` is the sum of that ledger, so a stale client cannot zero someone's score.
- **Fire burst overlay** (gold flame, +XP, short label) on web and mobile when a claim succeeds.

### Database
- `supabase/migrations/0189_lms_xp.sql` — not pushed.

### Key files
- `src/lib/lms-xp.ts`, `src/components/learning/xp-burst.tsx`, `src/components/learning/course-detail.tsx`
- `src/components/admin/lms-xp-settings.tsx`
- `mobile/lib/lms-xp.ts`, `mobile/components/xp-burst.tsx`, `mobile/app/course/[slug].tsx`

---

## 2026-09-11 — Leaderboard, simplified to match the web

### Changed
- **The Expo leaderboard is the same shape as the web page now:** three stats, your standing, search, All/Verified/Community/Learning, a 2–1–3 podium, then the rest of the list. The extra marketing hero, “spotlight / runners up” theatre, invite banner and sticky dock are gone.

### Fixed
- **Your standing was doing four jobs at once.** Rank appeared as `#12`, `12 of 84`, and a REP number, while a progress bar labelled “380 to Contributor” was actually a *fans* milestone, not rank. The dock also sat on top of the list so the last rows were hard to reach.
- Standing is now a card in the page, like the web: rank once, company and city, level + reputation, and a bar clearly labelled **Next level**. If you are not on the board yet, you get the same “Climb the board” empty as the web.

### Key files
- `mobile/app/leaderboard/index.tsx`

---

## 2026-09-11 — Explore icons get a press you can feel

### Changed
- **Each Explore door has its own colour** that works in both themes: Directory blue, Community green, Events pink, Unik AI purple, Learning orange, Leaderboard gold, Affiliate teal. Light values are picked against a white card; dark values against the Lights Out card, then lifted with `readableOn` so none of them vanish the way navy-on-black did.
- **Tap fills the icon with that colour.** Resting state is a coloured glyph on a quiet tint. Finger-down fills the well and turns the glyph white, plus the bounce and medium haptic from earlier. Reduced-motion users still get the colour swap and the haptic.
- **Happening now no longer crops a business logo into the row.** Those marks were low-res or "brushed" photos. A business now shows the Directory shop icon; an event without a cover shows the calendar. Event photos still appear when they are a real cover, not a logo.

### Key files
- `mobile/components/explore-panel.tsx`
- `mobile/components/ui/section-icons.tsx`
- `mobile/components/ui/tint-icon.tsx`

---

## 2026-09-10 — Launch splash was eating the last letter

### Fixed
- **Uniklife, Continue, Courses, Live sessions and Community were missing their last letter** on the Expo launch screen (and the login hero wordmark). The painted string was "Uniklif", "Continu", "Cours", "Communit".

  Three things stacked:

  1. Those labels set `fontFamily: Inter_700Bold` **and** `fontWeight: "700"`. `applyInter` is supposed to pick the face from the weight and then drop the weight — naming both made Android faux-bold an already-bold file, so the layout width was short of the glyphs.
  2. The Continue button used `overflow: "hidden"` for its blur, with the label as a direct child and no horizontal padding. One extra pixel of Inter and the "e" was cropped.
  3. A trailing space on the chips was meant as slack for the first frame (system font, then Inter). It was not enough, and the wordmark / CTA never had any.

  Font faces now come only from `applyInter`. The wordmark, chips and CTA have real padding, and Continue sits in an inner row so the blur can clip the corners without clipping the word.

### Key files
- `mobile/components/launch-splash.tsx`
- `mobile/components/business-login-hero.tsx`

---

## 2026-09-10 — Dark mode rebuilt to match X Lights Out

The app's dark mode still looked like a navy website with floating cards: posts sat on `#18212B` tiles, the home switch was a filled blue pill, Learning and Explore painted light-mode navy (`#14406E`) onto black, and the system keyboard followed the phone's theme instead of the app's. That is the opposite of how X works.

### Changed
- **True black canvas**, the same Lights Out structure X uses: `#000000` page, `#16181C` elevated sheets and grouped lists, `#202327` nested fills, `#E7E9EA` ink, `#8B98A5` secondary, `#2F3336` hairline, `#1D9BF0` accent. One interactive colour, no floating card shadows on the feed.
- **Feed posts sit on the canvas** with a hairline between them — no rounded card, no drop shadow, no side gutter. Composer, events rail and people/business rails follow the same rule.
- **Home switch is X's For you / Following**: sliding blue underline, white/grey labels, no filled capsule.
- **Bottom tabs**: selected is ink, idle is muted grey. Blue is for links and compose, not for the tab you are already on — matching X.
- Native keyboard, date pickers and alerts now follow the **app** theme (`Appearance.setColorScheme`), so a dark-mode user with a light phone no longer gets a white keyboard over a black composer.

### Fixed
- Learning hub, Explore tags, directory kind chips, journey stages, community highlights and reaction colours were hardcoded to light-mode navy (`#14406E`). On black that is ~1.5:1 — the same invisibility as the chips in 1.2.60. They now read from the live palette (or `readableOn` where a stored hex has to survive).
- Android pull-to-refresh spinner sat on a white disc in dark mode. It now uses the elevated surface.
- Auth, search and directory fields request a dark keyboard as a second line of defence.
- Icon chips, avatars and settings theme previews were still painting the previous navy dark, so they disagreed with the page they sat on.

### Database
None.

### Key files
- `mobile/lib/theme.ts`, `mobile/providers/theme-provider.tsx`, `mobile/components/glass-chrome.ts`
- `mobile/components/post-card.tsx`, `mobile/app/(tabs)/home.tsx`, `mobile/components/home-segment.tsx`, `mobile/components/glass-tab-bar.tsx`
- `mobile/components/learning-hub.tsx`, `mobile/components/explore-panel.tsx`, `mobile/components/journey-rail.tsx`
- `mobile/android/app/src/main/res/values-night/colors.xml` (splash hand-off now `#000000`; not pushed as a store build)

---

## 2026-09-11 — Every tab is in the URL

### Changed
- **`?tab=` on every tab strip**, so a tab can be linked to and counted.

  22 of the 23 strips built on the shared `Tabs` / `SegmentTabs` components
  already passed `urlKey`. The gap was the screens that never used those
  components and kept the active tab in local state: send someone a link to a
  profile and they landed on Overview whatever you were reading.

  `learning-screen` was the sharp version. It had a hand-rolled deep link that
  **read `?tab=` on mount and never wrote it** — so you could arrive at
  Certificates by URL, but standing on Certificates and copying the address gave
  a link to the catalogue. One-way is the worst of both: it looks like the
  feature works until someone tries to share.

  `useTabUrl` already did all of this correctly — reads on mount rather than in
  a state initialiser (the server-rendered hydration trap), listens for
  `popstate` so browser back moves between tabs, and keeps the default tab out
  of the URL so merely opening a screen does not rewrite its address. It was
  simply private to `tabs.tsx`. Exporting it was most of the change; each
  bespoke strip keeps its own markup and gains the behaviour.

  Adopted in: **profile**, **business profile**, **course detail**, **the
  learning hub** and **business settings**.

- **A nested admin strip that was invisible to the URL.** `lms-admin` has two
  strips; the outer carried `urlKey="tab"` and the inner carried none, so the
  section was shareable and the panel inside it was not. It gets `urlKey="studio"`
  rather than sharing `"tab"` — two strips writing the same parameter overwrite
  each other on every switch, which would appear to work until someone used both.

### Two details worth keeping
- **Ids are derived, not duplicated.** Profile and business profile pass
  `TABS.map(t => t.id)` instead of a second hardcoded list. Profile's Learning
  tab appears only when that surface is switched on, so a URL naming a tab the
  page is not rendering is ignored rather than selecting a hidden panel.
- **Tracking comes free.** Now that the tab is a query parameter, anything that
  records a URL records the tab — no events to instrument, and it works for
  whatever analytics is pointed at the site.

### Verified
Every strip in `src/components` now has a `urlKey`, no file writes the same key
twice, `tsc --noEmit` is clean and the production build compiles.

---

## 2026-09-11 — Leaderboard and events cleared

### Removed
```
learning_xp_events     8 → 0
lesson_views          18 → 0
lesson_progress        5 → 0
learning_scores        7 → 0
events                 2 → 0
event_registrations    2 → 0
event_occurrences      2 → 0
event_tickets / orders / ticket_types / staff / payment_events   already empty
```

Backed up first — 46 leaderboard rows and 6 event rows — to
`C:\tmp\leaderboard-backup-…` and `C:\tmp\events-backup-…`.

### A delete order that undid itself
The first pass reported every table at 0 and it was true at the moment it was
read — but `learning_scores` had rows again minutes later.

There are `AFTER DELETE` triggers on **both** `learning_xp_events` (0189) and
`lesson_views` (0064), and each calls `recompute_learning_score`, which upserts
a row into `learning_scores`. The first pass cleared scores **before** clearing
those sources, so the later deletes fired the triggers and wrote the scores
straight back. Three rows had reappeared.

Sources must go first and the derived table last. Re-cleared in that order, then
re-read after a pause so the verification outstands the triggers rather than
racing them — which is the only reason this surfaced at all.

### Kept deliberately
- **`enrollments` (8).** An enrolment is course *access*, not a score: deleting
  it takes courses away from members rather than resetting a ranking.
- `profiles` (34) and everything users own — untouched. See the note below.

### Verified
`events`, `event_occurrences`, `my_event_tickets` and the learning tables all
return `200 []` to the queries the app itself makes.

---

## 2026-09-11 — All posts removed from the live database

Requested: remove every post from every user. Done against production, verified,
and recoverable.

### Removed
```
posts                 52 → 0     (6 authors)
comments               1 → 0     ┐
reactions             24 → 0     │
shares                 3 → 0     │ every FK to posts is ON DELETE CASCADE,
post_media            18 → 0     │ so one delete was the whole job
post_polls             2 → 0     │
poll_options           7 → 0     │
poll_votes             7 → 0     ┘
post_communities       0 → 0
saved_entities(post)   2 → 0     no FK — the cascade could not reach these
```

`saved_entities` has **no foreign key** to posts, so those two rows would have
survived as bookmarks pointing at nothing. Removed separately.

### Kept deliberately
- **`reports` where `subject_type = 'post'` (1 row).** A moderation record is a
  record that *someone reported something* — it is not a property of the post.
  Deleting audit trail is a different decision from deleting content, so it was
  flagged rather than assumed. It now references a post that no longer exists.
- **`domain_events` (357 rows).** An append-only log of what happened;
  `post.created` entries are history, not references to live rows.

### Before deleting
A full export of all 117 rows across 11 tables was written to
`C:\tmp\posts-backup-2026-09-11T05-20-17`, with complete rows so a restore is
an insert rather than a reconstruction, plus `r2-media-urls.txt` listing the 18
media objects. Postgres has no undo for this.

### Verified after
Counts re-read from the database rather than trusted from the delete response —
all nine targeted tables return 0. Then the queries the app itself runs were
executed against the now-empty table: the plain feed, the feed with its embedded
author, the feed with embedded media, and the leaderboard's
`author_id, like_count` select. **All four return `200 []`**, so nothing errors
on an empty table.

No cached post counters exist on `profiles` — counts are computed live — so
nothing is left showing a stale total.

### Note — 18 orphaned media objects in R2
The `post_media` rows are gone, but the files they pointed at are still in the
bucket. There is no delete trigger on `posts` to enqueue them (`media_gc_queue`
is empty and only insert-side triggers exist), so nothing will collect them.
Their URLs are in the backup if they should be removed.

---

## 2026-09-11 — Continue responds, labels clear the faces, the light moves — Release 1.2.68 (171)

### Fixed
- **Continue flashed white and felt stuck.** Both symptoms, one cause. The button
  contained
  `<BlurView blurTarget tint="light" blurMethod="dimezisBlurViewSdk31Plus">`,
  and on Android that method **captures the view behind the blur and re-captures
  it every frame**.

  `tint="light"` tints that capture toward white, so while the screen was
  unmounting — exactly when the capture had nothing left to read — the button
  rendered as a plain light rectangle. And a per-frame screen capture sitting
  behind a button competes with the tap that dismisses it, which is why the move
  to the feed felt delayed rather than immediate.

  The button already had its own border and a translucent accent fill, so the
  blur was decoration on a finished control. Removing it took the whole capture
  pipeline with it: `BlurTargetView` wrapped the entire background solely to feed
  this one blur, and the ref and import went too.

- **Labels sat on people's faces.** The upper pair were pinned at `top: 24%`. The
  photography is portrait, so a face occupies roughly the top 40% of each frame
  and a label at 24% lands squarely on it. They now sit in the lower half of each
  card — 44% and 50% for the top row, 9% and 3% from the bottom for the lower —
  where the frame is body and background.

### Added
- **A drifting ambient light.** One oversized soft gradient travels a third of
  the screen behind everything, on a 9-second loop, the way a music player
  breathes light behind its artwork.

  Two details that decide whether this reads as premium or as jank:

  - **Transform-only.** The gradient is rendered once and translated on the UI
    thread. Interpolating gradient *colours* per frame is what makes ambient
    backgrounds expensive, and it is the usual reason they get removed again.
  - **Sine easing, not quad.** At the turn of a loop, sine has zero acceleration,
    so the drift reverses without the faint "tick" a quad curve leaves at the
    extremes. On a loop that never stops, that tick is exactly what the eye
    learns to catch.

  It starts mid-travel rather than at an extreme, so the first frame reads as a
  light already moving rather than an animation beginning. It is deliberately the
  only thing on this screen that keeps moving — everything else settles — so it
  reads as atmosphere rather than as something still loading. `useReducedMotion()`
  disables it.

### Released
**1.2.68 (171) → R2.** Build ordering verified; published file byte-matches the
local APK. `dimezisBlurViewSdk31Plus` still appears in the bundle as a string —
that is `expo-blur`'s own library code, and no app source references it any more.

---

## 2026-09-11 — Floating labels on the launch screen — Release 1.2.67 (170)

Launch-screen rework from an outside session: the four things you can do are now
their own floating labels over the collage rather than captions baked into the
cards, "Events" joins Courses / Live sessions / Community, and the photography is
much less dimmed. Reviewed and shipped.

### Reviewed and kept
- **The card scrim dropped from 0.88 to 0.25.** That would normally be a
  legibility problem — the 0.88 gradient existed so white captions could sit on
  photography. It is fine here because the captions came *out* of the cards: each
  label now carries its own opaque `launchMid` pill with a border, so the text is
  on a solid surface rather than on a photo. Measured: **15.86:1** in light,
  **17.77:1** in dark. The lighter scrim now only tints the photography, which is
  what lets it stay bright.

- **`withRepeat(…, -1, true)` is back**, which the previous release removed. Kept
  this time, and the distinction is worth recording: the old one breathed the
  whole collage ±3% of *scale* forever — a large compositing transform on the
  screen's biggest element. This is four small labels translating **±5px** over
  2.3s, staggered, transform-only on the UI thread. A gentle float is what makes
  a floating label read as floating, and the cost is negligible. Still
  short-circuited by `useReducedMotion()`.

- The motion system from 1.2.66 is intact — `ENTER_CURVE`, the copy cascade and
  the card spring are all still in the bundle, and `FLASH_ATTACK_MS` /
  `ZOOM_CURVE` are still absent.

### Checked
`tsc --noEmit` clean. `ScrollView` is fully removed rather than left as an
unused import. Every `colors.*` reference resolves; no style names an Inter face
alongside a `fontWeight`.

### Released
**1.2.67 (170) → R2.** Build ordering verified; published file byte-matches the
local APK.

---

## 2026-09-11 — The launch animation, rebuilt — Release 1.2.66 (169)

### Fixed
Five things, in order of how much they hurt.

1. **A white strobe.** `flash` ran 0 → **0.85** → 0 across the entire screen in
   200ms, with a 60ms attack, on a near-black app. A full-screen white flash is
   the loudest thing an interface can do, it was the first thing anyone opening
   the app saw, and nothing in Apple's or Google's launch guidance does it.
   Removed outright.

2. **A 2.2× camera move.** The collage began at **220% scale**, rotated −4° and
   offset (26, 38), then slammed to 100% over 650ms on an ease-out-expo curve.
   That is a lens change, not an interface — it drew attention to the animation
   rather than to what had arrived. Now **1.04 → 1.00** with a 14-point rise.

3. **Perpetual drift.** `withRepeat(…, -1, true)` breathed the collage ±3%
   forever. A screen that never settles never looks finished, and it holds the
   GPU awake behind a screen the user is about to leave.

4. **The copy landed as a slab.** Eyebrow, headline, description, chips and CTA
   shared **one** opacity and **one** 18px rise, so five separate ideas arrived
   as a single rectangle. They now cascade **60ms** apart — under ~40ms the steps
   blur together, over ~90ms the screen feels like it is waiting for itself.

5. **The brand row had no entrance at all.** It simply existed while everything
   beneath it animated, which after the native splash hands over reads as a jump
   rather than a continuation. It now leads the sequence at 120ms.

### The system
One easing curve for every entrance — `cubic-bezier(0.2, 0, 0, 1)`, Material 3's
emphasised-decelerate and the same family as iOS's default ease-out — and one
spring for the cards, because they fan outward and a spring is what makes a fan
feel physical. Nothing else invents its own curve, which is most of why this now
reads as one piece of motion rather than four.

```
  brand row        120ms →  540ms
  cards fan        120ms →  905ms   (55ms apart)
  collage settles  120ms →  680ms
  eyebrow          380ms →  800ms
  headline         440ms →  860ms
  description      500ms →  920ms
  chips            560ms →  980ms
  CTA              620ms → 1040ms
```

The copy starts at 380ms while the collage is still settling until 680ms — that
overlap is what makes a sequence feel composed instead of queued — and everything
lands together at 1040ms with no straggler. **Pressable at ~1040ms, down from
1500ms.**

`useReducedMotion()` still short-circuits all of it to the settled state.

### Key files
- `mobile/components/launch-splash.tsx` — `INTRO_MOTION` replaced with a
  documented token set; new `Rise` component carries the cascade; the flash
  overlay, its style, and the now-unused `withSequence` / `withRepeat` imports
  removed.

### Released
**1.2.66 (169) → R2.** Build ordering verified; the new motion tokens confirmed
present in the bundle and `FLASH_ATTACK_MS`, `FLASH_DURATION`, `DRIFT_MS` and
`ZOOM_CURVE` confirmed absent; published file byte-matches the local APK.

### Note — the handoff from the native splash
The native splash centres the mark at 180dp; the JS screen draws it at 38dp in
the header. The logo still crosses that gap instantly rather than travelling.
A true shared-element handoff is the remaining premium step and is a separate
piece of work — it needs the mark's final position measured at runtime so the
transition holds across densities.

---

## 2026-09-11 — Communities rebuilt, both platforms — Release 1.2.65 (168)

Communities reworked on web and app from an outside session:
`communities-hub.tsx` largely rewritten, the community profile reworked on both
platforms, plus tab bar and launch-screen polish. Reviewed and shipped — **no
defects found**.

### Checked
- `tsc --noEmit` clean on both projects.
- **Every `colors.*` reference resolves** against the 39 palette keys —
  `alpha()` opens with `color.trim()`, so one missing key is a TypeError and a
  blank screen.
- **No style names an Inter face alongside a `fontWeight`**, so the faux-bold
  clipping class stays closed.
- `theme.ts`, `theme-provider.tsx`, `glass-chrome.ts` and `color.ts` untouched,
  so `readableOn`, the opaque Android chrome and the AA corrections are intact —
  confirmed present in the built bundle.
- `post-card.tsx`, `glass-tab-bar.tsx` and `launch-splash.tsx` carry **zero hex
  literals**. The four in the communities files are the seed-community `accent`
  values already collapsed to navy and gold — data, not drift.

### Deployed
- **Web → Cloudflare**, verified live: `/`, `/communities`, `/home` and `/terms`
  all 200.
- **1.2.65 (168) → R2**, build ordering verified (newest source < build start <
  bundle < APK); published file byte-matches the local APK.

---

## 2026-09-11 — Learning XP, reviewed and locked — Release 1.2.64 (167)

Learning XP arrived from an outside session: an admin-configured points ledger
(25/50/75/100% of a lesson, half a chapter, a finished course), a rebuilt lesson
player, and an admin panel for the amounts. Reviewed, hardened, deployed.

### Database
- **`0189_lms_xp.sql` applied.** Well built: `learning_xp_events` is idempotent
  on `(user_id, kind, subject_id)` so a milestone cannot be claimed twice, XP is
  bounded by a check constraint, RLS restricts reads to your own rows or staff,
  and direct `insert/update/delete` is revoked so `claim_learning_xp` is the only
  writer.

- **`0190_lms_xp_grants.sql` added and applied** — the one thing missing.
  Postgres grants EXECUTE on a **new** function to `PUBLIC` by default, and on
  Supabase that reaches `anon`; `grant execute … to authenticated` adds a grant
  beside that one rather than replacing it. Both new SECURITY DEFINER functions
  now revoke first, which is the pattern the rest of this repo already follows.

  Neither was exploitable as written — `claim_learning_xp` returns
  `{awarded:false}` when `auth.uid()` is null, whitelists `p_kind` and clamps the
  amount — but the next edit to either body should not have to re-derive that.

- **Verified as a real anonymous client**, not by re-reading the migration:
  `claim_learning_xp` → `401 permission denied`; the ledger reads back `[]`;
  a direct insert → `401`. All three hold.

  A fourth check flagged `system_settings` exposing nine keys to `anon` — that
  turned out to be **the test's expectation being wrong, not the code**. Eight
  earlier migrations each add one publicly-readable key (`seo`, `entitlements`,
  `free_access` …) and 0189 follows the same pattern for `lms_xp`. Checked the
  contents anyway: `web_push` exposes only `publicKey`, which is a VAPID public
  key and meant to be public. Nothing sensitive is readable.

### Fixed
- **Two errors in the mobile XP work.** `app/course/[slug].tsx` imported
  `XpBurstOverlay` twice, and `xp-burst.tsx` spread
  `StyleSheet.absoluteFillObject`, which this React Native version does not type.
  The obvious substitution — `StyleSheet.absoluteFill` — typechecks but can be a
  registered style **ID** rather than an object at runtime, and spreading a number
  yields nothing, so the overlay would have silently lost its positioning. The
  four edges are written out instead.

### Note — the client decides which milestone it reached
`claim_learning_xp` trusts `p_kind` and `p_subject_id` from the caller. Any
signed-in member can call it with `course_complete` and a course id and collect
50 XP without watching anything; idempotency stops repeats, not fabrication. On a
leaderboard that ranks members, that is worth closing.

The shape of the fix, for whoever picks it up: `lesson_*` passes a lesson id,
`chapter_50` a module id and `course_complete` a course id, so the function can
require a matching `lesson_views` row for the caller before awarding. Not done
here — a guard that is even slightly too strict silently stops real members
earning points, and this is someone else's feature mid-flight.

### Deployed
- **Supabase** — 0189 + 0190 applied; all 15 edge functions deployed.
- **Web → Cloudflare** — verified live (`/` 200, `/pricing` 404) and the XP
  config serving to the client.
- **1.2.64 (167) → R2** — build ordering verified, XP strings and the reviewed
  theme confirmed in the bundle, published file byte-matches the local APK.

---

## 2026-09-11 — Release 1.2.63 (166)

Changes from two outside sessions: a rebuilt leaderboard, refreshed Explore and
section icons, and launch-screen polish. Reviewed and shipped — **no defects
found this round**, which is worth recording as much as a list of fixes.

### Checked
- **`leaderboard/index.tsx` lost about a thousand lines net** (1699 → 1240), and
  this repo has lost a file to truncation before, so integrity was verified
  rather than assumed: braces balanced at depth 0, default export present, file
  ends cleanly, `tsc --noEmit` clean. A genuine rewrite, not a truncation.
- **The reviewed theme is still what ships.** `theme.ts`, `theme-provider.tsx`
  and `glass-chrome.ts` were untouched this round, so `readableOn` still guards
  the admin brand colour, Android chrome is still opaque, and the AA corrections
  from 1.2.62 are intact — confirmed present in the built bundle.
- **Every `colors.*` reference resolves** against the 39 real palette keys.
  `alpha()` opens with `color.trim()`, so one missing key is a TypeError and a
  blank screen.
- **No style names an Inter face alongside a `fontWeight`**, so the faux-bold
  clipping class stays closed.
- **The eleven tint families are still collapsed** to one theme-driven chip.
- `explore-panel.tsx`, `leaderboard/index.tsx` and `launch-splash.tsx` now carry
  **zero hex literals** — every colour comes from the theme.

### Note
`components/ui/section-icons.tsx` holds 16 hex literals — a full colour set
across green, teal, blue, violet, amber, pink and orange. Left alone
deliberately: that is the colourful section-icon set requested for Explore, and
it is the one place in the app where multiple colours are the design rather than
drift. It is also the last surface that would need to change if the one-accent
rule is ever meant to cover decorative icons too.

### Released
**1.2.63 (166) → R2.** Build ordering verified (newest source < build start <
bundle < APK); published file byte-matches the local APK.

---

## 2026-09-11 — Reviewing the X Lights Out theme — Release 1.2.62 (165)

A dark theme arrived from an outside session: X's **Lights Out** palette, and a
faithful one — `#000000` / `#16181C` / `#202327` / `#2F3336` / `#1D9BF0` /
`#E7E9EA` are X's own values. Reviewed, four defects fixed, shipped.

### Fixed
- **A `ReferenceError` waiting on the home screen.** `home-segment.tsx` was
  rewritten to X's sliding underline, which removed the pill and its `PAD`
  constant — but left `const segW = (trackW - PAD * 2) / 2` reading it. TypeScript
  caught it (`Cannot find name 'PAD'`); Metro would have bundled it happily and
  thrown at render, taking the feed with it. With no pill, each half is simply
  half the track.

- **Three pairings under AA.** Copying a palette faithfully copies its weak spots:
  X's `#71767B` is 4.58:1 on pure black, already marginal, and this app also puts
  tertiary ink on cards where it fell to **3.88:1** and **3.44:1**. X's like-red
  `#F4212E` read **4.32:1** on card and **3.96:1** on its own soft tint — the chip
  pairing that has now broken three times. Both lifted at the same hue and chroma
  until they clear: `#868B90` and `#FF4143`.

- **Light mode failed worse than dark.** `green` `#10B981` measured **2.54:1** on
  white — under even the 3:1 floor for a UI element, let alone body text —
  alongside `gold` at 3.19:1 and `danger` at 3.76:1. Darkened at the same hue to
  `#008753`, `#BB5B00`, `#DD3035`.

- **Light still had five section accents** — indigo, green, amber, pink, blue —
  while dark had been collapsed to one. The two themes disagreed about how many
  colours the product has, and light still read as five designs. Collapsed to the
  brand, matching dark. Also two hardcoded colours on the course screen that
  bypassed the theme entirely and failed contrast in light.

### Reviewed and kept — a better fix than the one it replaced
The wordmark clipping ("Uniklife" → "Uniklif") has a root cause, and it is not
letter-spacing or padding. From `lib/sheet.ts`:

```ts
if (!isText || style.fontFamily) continue;   // a style naming a face is SKIPPED
style.fontFamily = fontFor(style.fontWeight);
delete style.fontWeight;                      // and the weight is dropped
```

A style that names **no** `fontFamily` gets the right Inter face and loses its
`fontWeight` — correct. A style that names one is skipped entirely, so **both**
the face and the weight reach Android, which applies **synthetic bold on top of an
already-bold face**. The glyphs paint wider than they were measured and the last
character is cropped.

That explains why adding an explicit `fontFamily` made it *worse*, and why a
trailing space was needed as a workaround. The explicit faces are gone and
`applyInter` owns the face; the trailing-space guard is no longer needed and has
been dropped. Scanned the whole app: **no style names an Inter face alongside a
`fontWeight`**, so the class is closed.

Also verified and kept: `readableOn` still guards the admin brand colour, Android
chrome is still opaque, and the eleven tint families are still collapsed.

### Released
**1.2.62 (165) → R2.** Build ordering verified, the five light section accents and
every replaced value confirmed absent from the bundle, published file byte-matches
the local APK.

---

## 2026-09-10 — The colour the theme could not reach — Release 1.2.61 (164)

### Fixed
- **A dark-mode branch that did nothing.** In the feed's composer row:

  ```ts
  const glyph = isDark ? undefined : TINTS[tint][0];
  <Icon color={glyph ?? TINTS[tint][0]} />
  ```

  In dark mode `glyph` is `undefined`, and `undefined ?? TINTS[tint][0]` **is**
  `TINTS[tint][0]`. Both branches produce the same value, so the `isDark` test
  did nothing whatsoever — Photo, Video and Poll rendered their light-mode colour
  on the dark feed. Most of those are `#14406E`, which measures 1.5:1 there: the
  same invisibility as the chips, on a different surface. Now the theme accent.

- **Eleven hardcoded chip palettes that no repaint could touch.**
  `components/ui/tint-icon.tsx` carried `TINTS` (eleven colour families) plus
  `DARK_CHIP` and `DARK_GLYPH` — hardcoded dark-mode gradients in aubergine,
  maroon, bottle green and cyan. Nothing in `theme.ts` could reach them, so every
  repaint of this app has left them exactly as they were. That is a large part of
  why dark mode kept looking like several designs at once no matter what the
  palette said.

  Collapsed to one chip: the brand on a quiet brand tint, in both themes, drawn
  from the theme's own values. The eleven keys stay, because thirteen call sites
  and the `TintName` type use them and a name like "events" is still a useful
  label for what a chip is *for* — it just no longer decides what colour it is.
  That single accent is where X's calm comes from.

  Verified by grepping the built bundle: all eleven dark families
  (`#221F4F`, `#43152E`, `#0E3327`, `#F397C4`, `#5DD3A8`, `#67D3EC` …) are
  absent, and the dark accent is present.

### Released
**1.2.61 (164) → R2.** Published file byte-matches the local APK.

### Note
The screenshots that prompted this still showed the MAX badge (removed in 1.2.56)
and the pink affiliate chip (replaced in 1.2.60), so they predate most of this
work. The findings above stand on their own — they were verified in the source
and in the bundle, not inferred from the images — but a screenshot of **1.2.61**
is what the next pass needs.

---

## 2026-09-10 — Dark mode on X's structure, and the override that was defeating it — Release 1.2.60 (163)

### Fixed
- **Every tinted chip in dark mode was nearly invisible** — "@uniklife",
  "Hyderabad", "YOUR DISTRICT", "Primary", the district names. Not a palette
  problem, and no edit to `theme.ts` could have fixed it.

  `theme-provider` applies the admin's published brand colour over the palette:

  ```ts
  if (HEX.test(brand)) base.blue = brand;
  ```

  …for **both** modes. The published value is `#14406E`, a colour chosen against
  a white page. On the dark ground it measures **1.51:1**, against 4.5:1 for
  readable text. So whatever the palette said, every `colors.blue` in dark mode
  resolved to something one and a half times its own background.

  New `readableOn(color, bg)` sits between the two: it keeps the admin's hue and
  raises lightness only as far as it must to clear the surface. `#14406E` now
  arrives as `#338BE8` (4.65:1) in dark and is returned **untouched** in light,
  where it already passes at 10.56:1. Any brand colour an admin publishes is now
  legible in both themes.

  It lightens in **HSL, not toward white** — the first version mixed with white
  and produced `#6F8AA7`, a grey-blue: readable, and nothing like a brand accent.
  Holding hue and saturation keeps it a blue. A greyscale brand colour is a
  special case and stays grey; boosting saturation there invented a hue (black
  came out dusty red).

### Changed
- **Dark mode rebuilt on X's structure**, measured rather than copied by eye.
  What actually makes X's dark mode work:

  - the card sits clearly above the ground **and** the border is a real line —
    X's `#38444D` reads 1.51:1 on its card, not a 6%-alpha whisper. Both do work,
    so neither has to shout;
  - secondary text is a proper grey at readable contrast (X's `#8B98A5` is
    5.6:1) — quiet because it is grey, not because it has been dimmed;
  - one bright accent carries everything interactive.

  Same structure at this product's hue, on a darker ground than X Dim so it keeps
  its own character: **bg → card 1.17:1** (X: 1.09), **border on card 1.56:1**
  (X: 1.51), muted **7.07:1** on card, accent **5.28:1**.

  Two values were set by a failing test rather than by eye: the soft-tint alpha
  dropped 0.16 → **0.10**, because at 0.16 an accent drawn on its own tint falls
  under AA — the exact pairing behind the unreadable chips; and `danger` moved
  L65 → L69 for the same reason (4.17:1 on its own tint, now 4.80:1). The five
  section accents collapse back to one, which is where X's calm comes from.

- **Four places still painting the previous theme**, two of them visible bugs:
  `THEME_CHROME.dark` is what the root Stack paints as every screen's background,
  and `glassChrome`'s opaque Android `solid` is the tab bar and header fill —
  both were still `#0B0E14`, so the chrome and the page would have been two
  different darks. Also the error boundary's literals, and a doc comment still
  describing the obsidian theme it had replaced.

### Released
**1.2.60 (163) → R2.** New values confirmed in the bundle and every old one
absent; published file byte-matches the local APK. The native night splash was
regenerated to `#0A1119` so it still hands off to the app without a step.

### Key files
- `mobile/lib/theme.ts`, `mobile/lib/color.ts`,
  `mobile/providers/theme-provider.tsx`, `mobile/components/glass-chrome.ts`,
  `mobile/app/_layout.tsx`, `scripts/generate-android-native-icons.mjs`

---

## 2026-09-10 — The first second shows the logo — Release 1.2.59 (162)

### Fixed
- **The native splash showed a book, not the brand mark.** When the icons were
  regenerated in 1.2.56, the splash logo was taken from
  `assets/launch-learning-mark.png` because that is what the `expo-splash-screen`
  block in `app.json` names. That asset is the learning/graduation glyph — so the
  first second of the app opened on a book.

  `app.json` carries **two** splash configurations, and they disagree: the
  plugin block names the learning mark, while the top-level `splash.image` names
  `brand-mark.png`. The second one is right — it is the same mark the app draws
  beside the wordmark — and the generator now uses it.

  `brand-mark.png` has no transparency; it is the emblem on an opaque **#0A1424**
  plate, which would normally show as a square on the splash. Measured rather
  than assumed: the plate sits at **1.04:1** against both splash grounds
  (`#050E21` light, `#0B0E14` night) — well under the ~1.10:1 where an edge
  becomes visible — and it is uniform on all four sides. So it disappears into
  the background and only the emblem reads. No masking, no background change, and
  the seamless hand-off from splash to launch screen is preserved.

  **Verified inside the built APK**, by extracting the compiled resource and
  comparing pixels: 0.42 mean channel difference from `brand-mark.png`
  (resampling) against 74.10 from the learning mark.

### Key files
- `scripts/generate-android-native-icons.mjs`
- `mobile/android/app/src/main/res/drawable-*/splashscreen_logo.png` (regenerated;
  gitignored, so local to the build machine — the generator is the committed part)

### Released
**1.2.59 (162) → R2.** Published file byte-matches the local APK.

---

## 2026-09-10 — The boot screen stops handing off into nothing — Release 1.2.58 (161)

### Fixed
- **The white screen after Continue.** `app/index.tsx` ended with
  `return <Redirect href={...} />` and nothing else. **A bare `Redirect` renders
  none of its own content** — it asks the router to navigate and leaves an empty
  screen behind it. Until that navigation lands, the only thing painted is the
  Stack's `contentStyle` background. If it is slow, or does not land at all, that
  empty frame is the whole screen: white, with nothing to press and no way back.

  That is the fragility regardless of what triggers it, and it is now unreachable:

  - **The navigation is imperative**, in an effect, rather than a render-time
    hand-off — a side effect with a known moment instead of something that
    happens as a by-product of rendering.
  - **Something is always painted underneath** — `colors.launch`, so the hand-off
    from the splash is seamless rather than a flash of white.
  - **If the screen is still mounted four seconds later**, the navigation did not
    take, and it says so with a Try again button instead of staying blank.

  The fallback is not decoration. A boot screen that cannot navigate is a bug
  either way, but one that says "Taking longer than expected" and offers a button
  is a bug that can be reported and worked around. A white rectangle is neither.

### Still unexplained
The underlying trigger was **not** found, and this release does not claim to have
fixed it — it removes the blank-screen failure mode. If the reported symptom was
a stalled navigation, the imperative replace should carry through; if it was
something throwing, the root error boundary added in 1.2.57 will name it.

Cleared so far, and not the cause: the only mobile JS change since the last
working build was purely subtractive; no theme key was removed and every
`colors.*` reference resolves (relevant because `alpha()` opens with
`color.trim()`, so one missing key is a TypeError and a blank screen); routes and
`MOBILE_TABS` agree; `AppGate` always renders; `GlassSurface` handles
`intensity: 0`; `UpdateSheet` is absolutely positioned; and the native
`values/colors.xml` rewrite dropped no colour the theme references — a missing
one would have failed the build rather than run.

### Key files
- `mobile/app/index.tsx`

### Released
**1.2.58 (161) → R2.** Fallback strings verified in the bundle; published file
byte-matches the local APK.

---

## 2026-09-10 — A blank screen that explains itself — Release 1.2.57 (160)

### Added
- **A root error boundary.** Reported: after tapping Continue on the launch
  screen, a white or black screen. That pairing is the clue — those are exactly
  `light.bg` and `dark.bg`. When a React render throws and nothing catches it,
  the tree unwinds and what is left showing is the root View background in
  `theme-provider`. So the report describes an **uncaught render error**, not a
  navigation or layout fault.

  There was no error boundary anywhere in the app, which is why it could not be
  diagnosed: no message, no stack, no screen name — just a coloured rectangle.
  Expo Router renders an `ErrorBoundary` exported from a layout in place of the
  segment that failed; at the root it catches everything below. It now shows the
  message, a scrollable stack and a Try again button.

  Built from React Native primitives and literal colours on purpose — no theme
  hook, no icon set, no stylesheet helper. A boundary assembled from the app's
  own machinery can fail for the same reason the app did, and then there is
  nothing left to report with.

### Investigated, and not the cause
Checked statically and cleared, so the next report starts from a shorter list:

- The only mobile JS change between the last working release and the one reported
  is `x-top-bar.tsx`, and that diff is **purely subtractive** — an import, a hook
  call, a JSX block and two styles removed. Nothing there can throw.
- **Theme keys:** the dark-theme rewrite removed none (it added `purple` and
  `teal`), and a scan of every `colors.*` / `palette.*` reference across `app/`,
  `components/`, `lib/` and `providers/` resolves against the 39 real keys. This
  mattered specifically: `alpha()` and `shade()` begin with `color.trim()`, so a
  single missing key is a TypeError and therefore a blank screen.
- Routes `(tabs)/home`, `learning`, `clubs` and `profile` all exist and
  `MOBILE_TABS` matches them, so `initialRouteName` cannot point at a missing
  screen.
- `AppGate` always returns either children or a GateScreen; live config has
  `forceUpdate: false` and no maintenance mode.
- `GlassSurface` handles `intensity: 0` correctly (a solid View in place of the
  BlurView), and `UpdateSheet` is absolutely positioned at the bottom — neither
  renders an empty full-screen overlay.

### Note — the dark accent is being overridden remotely
`system_settings.mobile_app.branding.primaryColor` is `#14406E`, and
`theme-provider` applies it over the palette:
`if (HEX.test(brand)) base.blue = brand`. So the new dark theme's `#3B82F6` never
reaches the app — every `colors.blue` resolves to the old navy no matter what
`theme.ts` says. Same class as the earlier finding that section colours lived in
data rather than in code. Changing it is an admin edit rather than a code change,
so it is flagged here rather than done.

### Released
**1.2.57 (160) → R2.** Boundary strings verified present in the bundle; published
file byte-matches the local APK.

---

## 2026-09-10 — The icon and the first second — Release 1.2.56 (159)

### Fixed
- **The app icon and native splash had never been regenerated.** Every file under
  `mobile/android/app/src/main/res/` was still dated **1 August** — months after
  the brand mark changed. The JS side updated; the launcher icon and the first
  second of the app did not.

  This is a bare-workflow project: `mobile/android/` is committed, so `app.json`'s
  `icon`, `adaptiveIcon` and `splash` keys are inert and only `res/` ships.
  `scripts/generate-brand-icons.mjs` covers web and PWA — despite a comment
  claiming it covers Android too. Nothing generated the Android half, so nothing
  ever did.

  Beyond staleness, four things were wired wrong:

  - **`@color/splashscreen_background` was `#FFFFFF`** — a white flash before the
    first frame of a near-black launch screen. Now `#050E21`, with a
    `values-night` override of `#0B0E14` so it matches whichever launch colour the
    app is about to paint.
  - **`windowBackground` pointed at a raw bitmap** (`@drawable/splashscreen_logo`),
    which Android stretches to fill the window rather than centring.
  - **The layer-list that should have been the window background** — colour plus
    centred logo — existed but was named `drawable/ic_launcher_background.xml`,
    so nothing referenced it and it occupied a name the adaptive icon needs.
  - **There was no adaptive icon at all.** `mipmap-anydpi-v26/` did not exist, so
    Android 8+ fell back to the legacy bitmap and applied its own crop.

  New `scripts/generate-android-native-icons.mjs` produces all 26 resources from
  the brand masters: legacy launcher icons at five densities (with the round
  variant actually masked to a circle, which is what `android:roundIcon`
  promises), an adaptive foreground at five densities, the splash logo at 180dp —
  the width `app.json` already declares — drawn from the mark that has real
  transparency so it sits *on* the background rather than on a visible square,
  plus the adaptive-icon XML, the splash layer-list and both colour files.

  **Verified inside the built APK**, not just on disk: the icon resolves to the
  adaptive XML at every density; the foreground bitmaps are pixel-identical to
  the generated files (mean channel difference 0.00) and 0.29 from the master,
  which is resampling; `splashscreen_background` reads `#ff050e21` with
  `(night) #ff0b0e14`; and `android:windowBackground` resolves to the layer-list.

### Removed
- **The MAX badge beside the wordmark**, on mobile and web. Its own comment
  described it as "locked to the wordmark like Amazon Prime or Flipkart Plus" —
  but Uniklife sells no plan, and the pricing page and every upgrade path were
  removed earlier today. A permanent tier badge tells a member about a purchase
  they never made and cannot make, in the one place on screen that should say
  only what the app is called.

  The tier itself stays: plans are granted per account from the admin side, and
  `useMyTier` remains for anywhere that legitimately needs it. `TierBadge` stays
  exported for the admin monetization editor, which previews the tag being
  configured — now its only caller.

### Key files
- `scripts/generate-android-native-icons.mjs` (new)
- `mobile/android/app/src/main/res/` — 26 regenerated resources
- `mobile/components/x-top-bar.tsx`, `src/components/layout/logo.tsx`

### Note — why this went stale, and how it stays fixed
`mobile/android/` is in `.gitignore` (line 37), so the 26 regenerated resources
live only on the machine that built them. They are in the published APK; they are
not in the repo. That is precisely how the icon drifted five months out of date:
nothing in version control ever pointed at it, so nothing showed it was wrong.

The generator IS committed, which is the part that matters —
`node scripts/generate-android-native-icons.mjs` rebuilds all 26 from the masters
in `mobile/assets/` on any machine. It should run whenever the brand mark changes,
and after any `expo prebuild`, which would overwrite these files.

### Released
**1.2.56 (159) → R2.** Published file byte-matches the local APK.

---

## 2026-09-10 — A tab bar you could read through — Release 1.2.55 (158)

### Fixed
- **The bottom bar was see-through**, with the feed legible underneath it.

  `expo-blur` does not blur on Android unless a view asks for it explicitly with
  `experimentalBlurMethod` / `blurMethod="dimezisBlurViewSdk31Plus"`. **Exactly
  one BlurView in this app sets it** — the launch splash. The chrome BlurViews do
  not, so on Android they contribute no blur at all, and the bar's opacity came
  entirely from `fill`, which is `rgba(255,255,255,0.55)` in light mode. Forty-
  five per cent of whatever scrolled behind it came straight through.

  Rather than pay for a live blur behind chrome that is on screen constantly,
  Android now takes intensity 0 — the BlurView is never mounted, which is also a
  per-frame saving on every scroll — and consumers fall through to an opaque
  `solid`. iOS keeps `systemChromeMaterial*`, where the material is real and the
  translucent fill is correct.

  Fixed in `glassChrome()`, so it lands on all five consumers at once: the tab
  bar, glass-surface headers, settings primitives, system-glass and the feedback
  toasts.

- **Launch screen: pills losing their last characters.** "Courses" rendered as
  "Course", "Live Sessions" as "Live", "Community" as "Communit", and the badge's
  "MEMBER SPACE" as "MEMBER".

  The diagnosis is in what did *not* break: the four collage captions on the same
  screen render in full, and those are the ones bounded by explicit left/right
  rather than sized to their own text. Every clipped label sits in a pill sized
  by its content.

  The padding is already on the wrapping View rather than the Text — the earlier
  cause, correctly handled. What is left is that these styles name an explicit
  `fontFamily` (Inter) and this is the **first** screen the app shows:
  `app/_layout.tsx` deliberately does not gate on `useFonts`, so the launch
  screen paints inside the one window where Inter may not have arrived. Measure
  in the fallback face, paint in Inter, and a content-sized pill ends short of
  its own label.

  The fix does not rest on that being the complete story: each label carries a
  trailing space, which guarantees measured width beyond the last visible
  character whatever the paint does — the same guard that fixed the wordmark
  earlier today. Accessible names are set explicitly so the padding never reaches
  a screen reader. Chip padding drops 14 → 12 so all three sit a comfortable
  distance from wrapping rather than on the edge of it.

- **The empty band under the logo.** `content` used
  `justifyContent: "space-between"` under `minHeight: height`, which splits every
  spare pixel into two bands — so on a tall phone the brand row was marooned at
  the top above a large emptiness. Blocks now flow from the top and only the copy
  block is pushed down (`marginTop: "auto"`), so the slack collects in one
  deliberate place and the CTA still sits near the bottom.

### Both platforms
Both are plain React Native styles, and the chrome fix branches on `isIOS`
explicitly: iOS keeps its real material (it was never transparent), Android goes
opaque. They will take effect on iOS at its next build — no iOS binary was
produced here.

### Released
**1.2.55 (158) → R2.** Build ordering verified, all four label strings confirmed
present in the bundle, and the published file byte-matches the local APK.

### Key files
- `mobile/components/glass-chrome.ts`, `mobile/components/launch-splash.tsx`

---

## 2026-09-10 — The obsidian dark theme, reviewed — Release 1.2.54 (157)

A dark theme generated with Gemini Flash (in Antigravity) arrived in the tree.
Reviewed, two measurable defects fixed, shipped. The palette, hues and obsidian
ground are left exactly as generated — the changes below are the places it fails
a test rather than a matter of taste.

### Fixed
- **The elevation ramp was flatter than the one it replaced.**

  ```
  bg      L 16.3
  surface L 20.5   bg→surface   1.08:1
  card    L 22.1   surface→card 1.04:1   ← no visible edge at all
  card2   L 26.0   card→card2   1.11:1
                   bg→card      1.12:1
  ```

  The comment above it promises "layered, tactile elevations", but `surface` and
  `card` sat 1.6 lightness points apart — one colour with two names. And bg→card
  at **1.12:1** is flatter than the **1.23:1** it replaced, so it reintroduced
  exactly the flatness that prompted the rework: a screen held together by
  hairlines because the fills do nothing.

  Reworked at Gemini's own surface hue (262°) and chroma, so no colour shifts —
  only the spacing. `surface` and `card` collapse to one honest value.
  **bg→card 1.21:1, card→card2 1.26:1.**

- **`muted3` failed AA on all four surfaces** — 4.06 / 3.77 / 3.63 / 3.27:1.
  Slate-500 carries metadata, timestamps and counters, which is the smallest text
  in the app and where contrast matters most. Now **4.58:1 at its worst**.

- **The banner that the removed remount was holding up.** `theme-provider` drops
  `key={mode}` from its root View, and that is correct — `createThemedStyles`
  memoises on `[mode, colors]` from context and rebuilds without a remount. But
  the remount was also the only thing re-rendering components that read the
  mutable module-level `colors` object without subscribing to the theme. There
  was exactly one: `free-access-banner`. Its `sheet()` styles were frozen at
  import anyway (a remount never re-ran module-level code), so it was already
  half-broken and would now have gone fully stale. Converted to
  `createThemedStyles` + `useTheme()`.

### Reviewed and left alone
- **Android blur tints.** `systemChromeMaterialDark/Light` are iOS-only, and the
  new code branches to `"dark"`/`"light"` on Android with lower intensity. That is
  a genuine correctness fix, not just a colour change.
- **`onColor()` covers the accent fills.** Raw numbers look alarming — white on
  the new green is 2.54:1, on orange/gold 2.15:1, on blue 3.68:1 — but the app
  picks button ink through `onColor()`, which returns near-black when white would
  fail. The eight sites that hardcode `colors.white` all sit on dark grounds
  (launch screen, login hero), so they are correct.
- **rgba borders.** `border` is now `rgba(255,255,255,0.08)`. The `alpha()`/
  `shade()` helpers parse rgba as well as hex, and nothing calls them on a border,
  so this is safe.
- Key parity between `light` and `dark` holds at 39 each (`purple` and `teal`
  were added to both).

### Note — the LIGHT theme was changed too, and it reverses earlier decisions
The generated change was not limited to dark mode. In `light`:

| key | was | now |
|---|---|---|
| `green` | `#14406E` | `#10B981` emerald |
| `orange` | `#8A6A1F` | `#F59E0B` amber |
| `danger` | `#8A6A1F` | `#EF4444` red |
| `learn` | `#14406E` | `#4F46E5` indigo |
| `community` | `#14406E` | `#059669` green |
| `ai` | `#14406E` | `#D97706` amber |
| `events` | `#14406E` | `#DB2777` pink |
| `market` | `#14406E` | `#2563EB` blue |

That undoes two decisions made earlier in this session: collapsing the five
section accents into one brand colour, and removing green, red and amber in
favour of navy and gold. It also brings back indigo specifically.

**Left as generated and not reverted** — it is a deliberate change and the
instruction was to review and ship it, not to overrule it. Flagged here because
it is a reversal rather than an addition, and because it was not the stated
subject of the change.

### Released
**1.2.54 (157) → R2.** Build ordering verified (newest source < build start <
bundle < APK), the new values confirmed present in the bundle and the old ones
absent, and the published file byte-matches the local APK.

---

## 2026-09-10 — The ledger repaired, 0186 applied, and two functions nobody was deploying

### Database
- **Migration ledger repaired.** `supabase_migrations.schema_migrations` had no
  record of 0112–0185 because those were applied through the Management API,
  which runs SQL without writing a ledger row. Before repairing it, the drift was
  proved rather than assumed — and the proof came from the two migrations whose
  effect is an **absence**:

  `0151_remove_marketplace` drops eight tables and `0155_remove_reviews` drops
  one. All nine (`products`, `rfqs`, `quotes`, `product_media`,
  `product_specs`, `product_compare`, `product_enquiries`, `rfq_reviews`,
  `reviews`) are absent from the live database. A `create table` can be confused
  with a later migration re-creating it; a `drop` cannot. Those two have run, and
  with `ops.retention_run` (0126) and the six event tables (0183–0185) present,
  the range is settled.

  74 versions marked applied. `db push` then had only genuinely-pending work.

- **0186 (Google OAuth sign-up guard) applied**, and verified — because the
  migration cannot fail loudly. It wraps trigger creation in a `DO` block that
  turns any error into a `NOTICE`, and `auth.users` is owned by
  `supabase_auth_admin`, so a refusal would have looked exactly like success.

  Two checks, and the first was wrong. A behavioural probe created a user through
  the Admin API shaped like a Google signup and it **succeeded**, which looked
  like proof the trigger was missing. It was a false negative: GoTrue sets
  `app_metadata` outside the INSERT the trigger inspects. A catalog read
  (temporary migrations 0187/0188, applied and dropped) gave the real answer —
  `trigger_exists: true`, `function_exists: true`, on a table owned by
  `supabase_auth_admin`. The guard is live.

### Edge functions
- **All 15 deployed** — including two that **no deploy has ever touched**.
  `npm run fn:deploy` names its functions in a hardcoded list and 13 of the 15 on
  disk were in it. `admin-import` and `events-payment-webhook` were not, so every
  run of that script reported success while those two kept running whatever was
  last pushed by hand. The script now derives from a list covering all 15, and a
  check compares it against the directory.

- **Both added to `config.toml` with `verify_jwt = false`**, which for the
  webhook is load-bearing: Razorpay authenticates by HMAC-SHA256 over the raw
  body with no JWT at all, so deploying it under the default would have the
  platform reject every callback with 401 before the handler ran. Payments would
  succeed at Razorpay and never confirm here. Verified after deploy by calling it
  with no `Authorization` header — the request reaches the function.

### Note — event payments cannot confirm yet
That same check surfaced a live gap. The webhook expects
`RAZORPAY_EVENTS_WEBHOOK_SECRET`; the project's secrets contain
`RAZORPAY_WEBHOOK_SECRET` (the subscription webhook's) but **not** the events
one. So every Razorpay callback for an event payment currently gets
`500 Webhook not configured`, and paid event orders would sit at "pending"
forever.

It needs the signing secret from that webhook endpoint in the Razorpay dashboard:

```
npx supabase secrets set RAZORPAY_EVENTS_WEBHOOK_SECRET=<secret>
```

Not set here because the value is not in the repo, and the two endpoints do not
necessarily share a secret.

### Note — two migrations share version 0113
`0113_ai_member_context.sql` and `0113_business_quota_reads_real_entitlement.sql`
both claim version 0113, and the ledger's primary key is that version, so only
one can ever be recorded — `db push` aborts with a duplicate-key error whenever
the second is in scope. The second one's contents are confirmed applied
(`entitled_plan_key` and `user_business_quota` both answer correctly on the live
database), so it was moved aside for the push and restored afterwards. Renaming
it to a free version would fix this properly; left alone here because another
session is working in this repo.

### Key files
- `supabase/config.toml` — `admin-import`, `events-payment-webhook`
- `package.json` — `fn:deploy` covers 15 functions, was 13
- `supabase/migrations/0187_probe_oauth_trigger.sql`,
  `supabase/migrations/0188_drop_probe_oauth_trigger.sql` — kept rather than
  deleted, so no ledger row points at a file that does not exist

---

## 2026-09-10 — Release 1.2.53 (156), deployed, and a migration ledger that lies

### Deployed
- **Web → Cloudflare.** Verified live: `/pricing` returns 404, the refund page
  carries the new course-and-ticket rules, `/terms` says the account is free, and
  the sitemap no longer lists `/pricing`.
- **Release 1.2.53 (156) → R2.** Build ordering verified (newest source < build
  start < bundle < APK) and the published file byte-matches the local one.

### Database — reviewed, deliberately not pushed
**`supabase db push` must not be run on this project.** `supabase migration list`
reports every migration from **0112 to 0186 as unapplied**, and that is wrong:
`event_tickets`, `event_orders`, `event_ticket_types`, `event_occurrences`,
`event_staff` and `event_payment_events` all exist in the live database, so
0183–0185 are demonstrably applied.

The cause is that migrations here have been applied through the Management API
(`scripts/apply-sql.mjs`), which executes the SQL but writes no row to
`supabase_migrations.schema_migrations`. The ledger and the schema have drifted
apart. A `db push` would therefore try to re-run **75 migration files** against a
database that already has their objects — failing partway at best, and at worst
re-running statements that were never meant to run twice.

Nothing in this session's work needs a migration, so nothing was applied.

### Note — migration 0186 needs a decision before it is applied
`supabase/migrations/0186_disallow_google_oauth_signup.sql` is untracked work
from a concurrent session. Reviewed, not applied, for three reasons:

1. **It can lock out the people it is meant to admit.** The trigger raises on any
   `auth.users` insert where `raw_app_meta_data->>'provider' = 'google'`. Its own
   comment argues that existing members signing in with Google are linked by
   email and never INSERT — but that is only true when identity linking by email
   is enabled on the project. If it is not, an existing member signing in with
   Google inserts a row, hits the trigger, and is blocked — the exact opposite of
   the stated intent.
2. **It can silently do nothing.** Trigger creation is wrapped in a `DO` block
   with `exception when others then raise notice`. On hosted Supabase the `auth`
   schema is owned by `supabase_auth_admin`, so creating a trigger there can be
   denied — and the migration would still report success. The Management API does
   not return `NOTICE` output, so applying it would produce a confident "OK" that
   proves nothing either way.
3. **No `revoke ... from anon`** on a new `security definer` function, against
   this repo's own standing rule. Low risk for a trigger function, but it is the
   rule.

Applying it touches live authentication for every member, so it wants an explicit
decision and a verification plan — sign in with Google as an existing member, and
confirm the trigger actually exists — rather than being pushed on the way past.

### Note — the launch wordmark
The trailing-space guard added earlier today is **gone from the source**, replaced
by a rewrite from the concurrent session — and the replacement is better founded.
It moves the padding onto a wrapping `View` (`brandTextWrap`), which is the same
structural fix identified for the feature chips, and adds
`includeFontPadding: false` with an explicit `Inter_700Bold` family instead of
relying on synthetic bold. That addresses the measurement problem at its source,
so the belt-and-braces trailing space is no longer needed. Verified present in the
shipped bundle.

### Verification note
Three strings appeared missing from the bundle on a first pass and were not:
Hermes stores a string containing any non-ASCII character as UTF-16, and the
refund policy's body is one template literal full of em dashes. Searching the
bundle as UTF-16 found "scanned at the door" and "48 hours" exactly where they
should be. An ASCII-only grep of a Hermes bundle produces false negatives.

---

## 2026-09-10 — The feed had no buttons to press

### Fixed
- **Post reactions on the web.** Reported as "not working"; they were not broken
  — there was nothing to press. The entire footer of a web post card was
  missing: react, comment, share, save, and the comments thread with them. The
  card ended at the post text, which is exactly what the report showed.

  `git log` on the file dates it precisely. Commit `1b0062a`, *"The marketplace
  comes out, and one icon set goes in"*, took `post-card.tsx` from 941 lines to
  796 and removed `<ReactionButton>` on the way. That commit was meant to delete
  a **"Respond with quote"** button which sat immediately above the footer; the
  cut ran past it and took the footer as well.

  The tell that it was accidental: every dependency the footer needs was still
  in the file, declared and unused — `showComments`, `submitComment`, `draft`,
  `commentCount`, `meLabel`, and imports of `ReactionButton`, `ReactionSummary`,
  `MessageCircle`, `Share2`, `Bookmark`, `Send` and `toggleSave`.
  `<ShareSheet>` was still mounted at the bottom of the card with nothing left
  that could open it. Nobody removes a feature and leaves its whole machinery
  behind.

  Restored verbatim from `0a81005`, the commit before the cut. Nothing
  marketplace-related came back with it — the footer never contained any. The
  quote button and its modal, which genuinely were marketplace, stay removed.

  Mobile was checked and is unaffected: `mobile/components/post-card.tsx` still
  renders its reaction row and its handlers are wired.

### Key files
- `src/components/feed/post-card.tsx` (796 → 881 lines)

---

## 2026-09-10 — Nothing is sold, so nothing pretends to be

### Removed
- **The pricing page, and the twenty-odd links into it.** Uniklife is free —
  there is no user-level paid plan — so a pricing page sold something that does
  not exist, and every "Upgrade to Max" button in the product was an offer nobody
  could accept. That is worse than clutter: a member who hit a limit followed the
  button and arrived at a shop with nothing on the shelves.

  Gone: the route and its screen, the sidebar upsell card, the rail footer link,
  the marketing nav item and its "Compare every feature" CTA, the llms.txt entry,
  and the buy links on business profiles, the create-business wizard, the course
  gate, the learning cards, the billing screen and the free-access banner.

  **The sitemap was still listing `/pricing` at priority 0.7.** Left alone it
  would have handed Google a 404 on every crawl — the same class of mistake this
  repo already documents on its root page, where a redirect into a
  robots-disallowed URL cost the domain its search presence.

### Changed
- **What a gate says when it cannot sell.** `UpgradeCard` becomes an explanation
  instead of an offer: "this isn't enabled on your account — tell us what you
  need it for" rather than "upgrade to Max". The limit-reached case loses its
  button entirely, because "your allowance resets next month" is already the
  whole answer and a button under it could only lead back to the closed shop.
  Dead ends that a person can actually lift — business slots, course access —
  now point at support rather than a checkout.

  This also clears the last purchase CTAs out of the app, which is what Apple's
  3.1.3(f) asks of a product that does not sell through IAP.

  **The entitlement system stays.** Plans are still granted per account from the
  admin side, `consume_entitlement` still enforces limits, and
  `resolve_user_access` still decides what an account can do. None of that
  depended on anything being for sale — it is how the platform is administered,
  not how it was monetised. Admin copy that described plans "publishing to
  /pricing and checkout" now says what is actually true.

- **Refunds cover what is actually sold: courses and event tickets.** The policy
  described a subscription business — cancel your plan, 14 days from the charge,
  downgrades from the next billing cycle, pro-rata if we reduce what a paid plan
  includes. Every one of those clauses described a transaction that cannot
  happen. A refund policy is the document a payment processor, an app-store
  reviewer or a customer reads to find out what they are owed, and it was
  answering about the wrong product.

  The new policy says plainly that membership is free and covers the two things
  that are paid:

  - **Courses** — 14 days from purchase, unless substantially consumed (most
    lessons done, or a certificate issued). After that a course purchase is
    final, because access does not expire. Full refund regardless if a course is
    withdrawn or materially changed before you finish it.
  - **Event tickets** — full refund more than 48 hours before the event; not
    refundable inside 48 hours, when the seat has been held and the host has
    committed on the strength of it; **not refundable once the ticket has been
    scanned at the door**, because it has been used; full automatic refund if the
    organiser cancels; the ticket moves with a rescheduled event, and refunds in
    full if the new date does not suit.

  The event rules are written against the system that exists rather than
  invented — orders hold a seat, tickets carry a QR that staff scan, and GST may
  be added at checkout — so each is a rule the product can actually honour. GST
  is returned in proportion to the amount refunded.

  Terms section 4 stops describing subscriptions and says what is free and what
  is paid. Two Privacy Policy lines that listed "subscription plan, billing
  cycle" as data collected, and "manage subscriptions" as a purpose, now describe
  course and ticket purchases. The FAQ's upgrade, cancel and refund answers are
  replaced by what is true. All of it applied to **both** copies —
  `src/lib/legal-content.ts` and `mobile/lib/legal-content.ts` — whose document
  bodies were byte-identical before the edit.

### Key files
- Removed: `src/app/(app)/pricing/page.tsx`, `src/components/billing/pricing-screen.tsx`
- `src/components/ui/upgrade-gate.tsx`, `src/components/layout/sidebar.tsx`,
  `src/components/layout/right-rail.tsx`, `src/components/billing/billing-screen.tsx`,
  `src/components/billing/free-access-banner.tsx`,
  `src/components/business-profiles/business-profiles-screen.tsx`,
  `src/components/business-profiles/create-business-wizard.tsx`,
  `src/components/learning/course-detail.tsx`, `src/components/learning/learning-screen.tsx`
- `src/lib/legal-content.ts`, `mobile/lib/legal-content.ts`, `src/lib/landing.ts`,
  `src/lib/seo.ts`, `src/lib/sitemap-sections.ts`, `src/lib/rail.ts`,
  `src/lib/business-mode.ts`, `src/lib/affiliates.ts`, `src/lib/store.ts`
- Admin copy: `monetization-admin.tsx`, `sections.tsx`, `affiliate-offer-modal.tsx`

No migration. `tsc --noEmit` clean; production build clean and `/pricing` no
longer in the route manifest.

### Note
The legal documents also have CMS copies under `/content/legal/*`, seeded by
`supabase/migrations/0072_legal_pages_cms.sql`. The public pages —
`/terms`, `/refund`, `/privacy`, `/faq` — render straight from
`src/lib/legal-content.ts` and are therefore live with this deploy, but the CMS
rows still hold the old subscription-era text. They need a reseed before anything
links to them.

---

## 2026-09-10 — The feed's rail ranks the room, and the map stops shouting

### Added
- **Top 10 in the feed's right rail**, where the Unik AI brief was. Rank, avatar,
  name and score for the ten highest-ranked members, each row linking to that
  profile. Gold numerals for the top three are the only colour in the list, so
  the podium reads without a legend.

  It runs the **same two functions the leaderboard page runs** —
  `fetchLeaderboardFromSupabase()` then `rankLeaders()` — rather than computing
  its own order. If the rail ranked independently it would drift from the page it
  links to the first time either changed, and a member would be told two
  different truths about the same ten people. It subscribes to the same realtime
  channel too, so a rank that moves while you are reading the feed moves here.

  Nothing is invented: a failed fetch says rankings are unavailable and an empty
  one says rankings appear once members start earning points. While loading it
  renders ten skeleton rows rather than a spinner, so the events and people cards
  below it do not jump when the data lands.

  **Scoped to the feed alone.** `ai-brief` lives in `DEFAULT_PLAN`, which is two
  things at once: the feed's rail *and* the fallback for every page without a
  plan of its own — /profile, /notifications. Editing `DEFAULT_PLAN` would have
  pulled the AI brief out of all of them, so the feed gets a plan of its own,
  keyed on `/home`.

  **The first attempt keyed it on `"/"` and did nothing.** The feed is at
  `/home` (`src/app/(app)/home/page.tsx`); `"/"` is the public marketing
  homepage, which sits outside the `(app)` layout and renders no rail at all. So
  the plan bound to a route with no rail while /home went on falling through to
  `DEFAULT_PLAN` and its AI brief — the card did not appear, and was reported as
  not appearing.

  The test that was supposed to catch this instead confirmed the mistake: it
  asserted `railPlanFor("/")` returned the new module, which was true and
  irrelevant, because the route list came out of the same assumption as the code.
  It now enumerates the route directories on disk and checks the rail each real
  route resolves to — /home leads with the new module, /profile and
  /notifications still resolve to the AI brief, every other page keeps its own
  plan, and `"/"` no longer carries a feed plan.

### Fixed
- **Eleven console errors on the directory map**, from three causes, none of them
  visible in the UI — which is why they lasted. The map looked correct throughout.

  - **A font that does not exist.** `text-font` asked for `["Open Sans Bold",
    "Open Sans Semibold"]` and *"Open Sans Bold" 404s* on the glyph server.
    MapLibre fell back to the second name, so labels rendered correctly and
    nobody looked again. The cost was a 404 per glyph range on every map load.
  - **Mirror tile hosts.** Each source listed two hosts and MapLibre round-robins
    between them. The `.de` and `.fr` mirrors enforce their own hotlink and
    referer policies, so a share of tiles came back refused while the rest
    loaded — which is exactly what one `Failed to fetch (0)` among a screen of
    working tiles means. Now one canonical host.
  - **Abandoned tiles reported as failures.** Every pan cancels the tile requests
    still in flight. That is correct behaviour, and each cancellation arrives as
    an `AJAXError` with status 0 — a request deliberately abandoned, described as
    a failure. With no `error` listener attached MapLibre logs all of them, so a
    normal drag across India produced a screenful of errors about nothing.

    The map now has an `error` handler that separates "you moved, so this tile
    was abandoned" from "this genuinely failed" — which silences the noise and,
    more usefully, means a real failure is now reported **on purpose** rather
    than buried among the aborts.

### Key files
- `src/components/layout/rail-modules.tsx` — `LeaderboardTopModule`
- `src/lib/rail.ts` — the `/home` plan and the new module id
- `src/components/layout/right-rail.tsx` — id → component
- `src/components/maps/map-canvas.tsx`

Not deployed — see the note below.

### Note — concurrent work, web this time
Another session is editing this repo live. While the above was written,
`src/components/learning/learning-screen.tsx` (+1440 lines),
`src/components/learning/course-detail.tsx` (+519) and `next.config.ts` (map
hosts in the CSP) were being changed from outside, the most recent of them
seconds before this commit. Those files are **not** in this commit and the web
has **not** been deployed: a deploy now would ship roughly 1,900 lines of
someone else's unfinished work. The rail and map changes are committed and ready
whenever that settles.

---

## 2026-09-10 — Padded text loses its tail, and dark mode gets its depth back

### Fixed

- **Words were being cut off across the app, and the cause was padding.** The
  launch screen showed it plainly. Sorted by whether the `<Text>` carries
  padding:

  | style | padding | rendered |
  |---|---|---|
  | `brandText` | had `paddingRight: 8` | **"Uniklif"** |
  | `feature` | `paddingHorizontal: 12` | **"Course"**, **"Live"** |
  | `cardText` | none | "Live masterclasses" ✓ |
  | `title`, `description`, `buttonText`, `footnote` | none | ✓ |

  Every padded Text lost its tail; every unpadded Text was correct. Not a flex
  problem — the chips already had `flexShrink: 0` and the row had room for all
  three at full width.

  On Android a React Native `<Text>` is a TextView and style padding becomes
  **view** padding: the glyphs are drawn inside `width − padding` while the node
  was measured as though they had the whole box, so the last characters fall
  outside the drawing area and are never painted. No ellipsis, no wrap — just
  gone. `overflow: "hidden"`, which these pills set so Android honours their
  border radius, turns that overflow into a hard crop.

  This is also why the two previous attempts on the wordmark failed. One **added**
  `paddingRight` to fix a clip, which is the thing that causes the clip; the
  other set `flexShrink: 0`, which is already React Native's default.

  Padding now lives on a wrapping View and the Text carries only type. Fixed on
  the launch chips, and on the three content-sized pills elsewhere where the lost
  character costs something: the `@handle` pill on a profile (a username missing
  its last character is wrong information), and a course card's category and
  **price** pills — "₹1,499" losing its 9 is a price that is wrong and still looks
  entirely plausible.

  The wordmark also carries a trailing space now, so the fix does not depend on
  the diagnosis being complete; its accessible name is set explicitly so the
  padding never reaches a screen reader.

### Changed

- **Dark mode, rebuilt for depth.** Reported as "the navy dark mode looks ugly,
  the indigo one looked good", which is a real report with a findable cause, so
  it was measured in OKLCh rather than argued about.

  **The hue was never the problem.** The accent already carried 2.44× the chroma
  of the ground, which is healthy. (An HSL reading claimed 1.00× and would have
  sent this the wrong way — HSL saturation is a ratio against a shrinking range,
  so it inflates every very dark colour. OKLCh chroma is absolute, and it
  exonerates the navy.)

  The problem was that the surfaces were all the same lightness:

  ```
  bg L 19.1  →  card L 22.9  →  card2 L 27.0
       3.8 points        4.1 points
       1.09:1            1.12:1
  ```

  A card 1.09:1 above its background has **no visible edge**. Every panel was
  therefore held up by its border alone, and the screen read as one flat navy
  field with hairlines ruled across it. That is exactly what changed from the
  indigo theme: that one had a near-black ground under distinctly lighter cards,
  so depth came from the fills and borders were only detail. Here the fills did
  nothing and the borders did everything — which is what "flat and ugly" looks
  like from the inside.

  The ramp opens up: bg drops to L 17, cards rise to L 26 and L 33, taking the
  steps to **1.23:1 and 1.28:1**. Three things follow:

  - `chrome` (tab bar, headers) moves into the page's own hue. It sat at 265°
    against the page's 259° and greyer, so the bar read as a grey band under a
    navy screen — a seam along the bottom of every screen.
  - Body text softens from pure `#FFFFFF` to L 96.6. Full white on near-black is
    the standard cheap-dark-mode tell; at 21:1 it was far past what AA asks.
  - The accent gains chroma (0.088 → 0.115) so navy and gold read as decisions
    rather than as more background.

  The new ground `#050F20` lands within **1.004:1** of the launch screen's
  `#050E21`, so the splash now hands off to the app invisibly instead of stepping.

  Every value was generated from an L/C/H target and checked against WCAG before
  being written. All ink and accents clear 4.5:1 on all three surfaces — `muted3`
  needed lifting from L 66 to L 70 to hold that on `card2`, which the check
  caught. Light theme is unchanged.

### Key files
- `mobile/lib/theme.ts` — the dark block, rebuilt; light untouched.
- `mobile/components/launch-splash.tsx`, `mobile/app/profile/[key].tsx`,
  `mobile/components/learning-hub.tsx`
- `mobile/app/(tabs)/profile.tsx`, `mobile/app/ai/index.tsx`,
  `mobile/components/explore-panel.tsx` — five gradients that named the old dark
  surfaces directly, moved to the new ones.

### Note — concurrent work in the course screen
A course-detail redesign was being written from outside this session while this
work was in progress (`mobile/app/course/[slug].tsx`, +310 lines, plus four new
optional fields and their mapper in `mobile/lib/lms.ts`). It was left alone
rather than edited underneath whoever is working in it, and **is not part of this
commit** — both files stay uncommitted.

Two facts about what shipped, since the timing matters:

- `lib/lms.ts` settled **before** the bundle was built, so the field mapper
  (`learn_points`, `instructor_title`, `instructor_bio`, `instructor_avatar_url`)
  **is** in 1.2.52 — verified by grepping the bundle.
- `app/course/[slug].tsx` was edited **again after** the bundle was built, so the
  APK carries that screen as it stood mid-build, not its latest state. Whatever
  changed in that last edit needs its own build.

Mid-work the pair did not typecheck — the screen read fields the type did not yet
have. Both halves have since landed and `tsc --noEmit` is clean.

No migration.

---

## 2026-09-10 — Every sheet was a window short

### Fixed

- **Bottom sheets were cut off at the navigation bar, and the tab bar showed
  through the cut.** Reported on the Reactions sheet, where the last person in
  the list was sliced in half and the floating glass tab bar was visible below
  the slice. That reads as a z-order bug and is not one.

  On Android a `<Modal>` is its own window. `statusBarTranslucent` lets that
  window extend under the **status** bar; nothing was letting it extend under the
  **navigation** bar, so the modal window stopped short of the bottom of the
  screen. The last strip still belonged to the main window — which is where the
  glass tab bar floats. One cause, both symptoms: content clipped exactly at the
  window edge, and the tab bar visible below it rather than hidden behind.

  RN 0.86 has the matching flag, `navigationBarTranslucent`. **All 39 modals in
  the app were missing it**, across 29 files, so this affected every sheet in the
  product and not only Reactions. The two sheets whose bottom padding was a fixed
  number rather than the safe-area inset — the personalisation sheet and the reel
  caption — now read the real inset, keeping their old number as the floor, since
  those numbers are what now stands between content and the gesture bar.

- **The launch wordmark rendered "Uniklif".** Reported before and fixed before —
  the previous attempt read it as a layout squeeze and answered with
  `flexShrink: 0` and `paddingRight: 8`. Neither could have worked.
  `flexShrink: 0` is already React Native's default for flex children, unlike the
  web, so it changed nothing — and nothing was shrinking, as the wide empty gap
  to the right of the wordmark shows. `paddingRight` sits outside the text
  layout, and the glyph is cut inside it.

  The trigger is `letterSpacing: 0`. Android applies letter spacing whenever the
  property is set **at all**, zero included, and that measurement path
  under-reports the width of the final glyph. The corroboration: this was the
  only `letterSpacing: 0` in the entire app, and it sat on the only Text in the
  app that loses its last letter. It is a no-op by intent — zero is the default —
  so removing it costs nothing. The "MEMBER SPACE" badge beside it, which
  truncated to "MEMBER SPA…" with room to spare, is the same bug at a non-zero
  tracking; there the tracking is deliberate, so the under-measure is absorbed by
  a trailing space instead of by the final E.

### Changed

- **The business profile said everything three times.** Counting one screen:
  the trust score appeared as the ring in the AI card *and* as "Trust score" in
  Trust Center; GST verification as a chip under the business name, *and* as
  "GST" in Trust Center, *and* in the Credentials card; years in business as
  "In business" *and* as "Years active"; response time twice under the same name.

  Trust Center and Credentials are gone. Every cell and every chip they held was
  already visible without scrolling. On a business missing those details Trust
  Center rendered "70 / — / Verified / —" — a card titled Trust Center whose
  contents are two em-dashes does not build confidence, it spends attention to
  report an absence. The trust ring gains its own caption, since Trust Center was
  the only thing on the screen saying what that number meant.

  Empty hero stats stop rendering rather than printing "—", the AI summary card
  hides itself instead of heading a "No description yet.", and the quick-action
  row gets trailing room so its last action is not sliced flush by the screen
  edge — it scrolls, but cut flush it read as broken rather than as more to see.

- **The colours a search could not find.** Three previous sweeps reported success
  and each missed a family, so this one enumerated every non-neutral hex in
  `mobile/` and classified it rather than searching for colours already known.

  What was left were mostly the *second and third stops* of `LinearGradient`
  arrays — chosen years ago to sit beside a brand colour that has since changed,
  so the array still began on the navy and ended on a cyan, a periwinkle or a
  bottle green, and the eye reads the end of a gradient rather than its start.
  Also the `LEARN` and `EVENTS` accent objects, half-repainted: `solid` and
  `mid` moved to the navy while `soft`, `text` and `border` kept the mint fill,
  teal label and pale green hairline. Their doc comments still described the
  design the app no longer had, which is why reading the file confirmed the wrong
  thing.

  Repainted: both accent objects, the profile cover and progress gradients, the
  other-profile header (navy → aubergine → bottle green on dark), three business
  cover placeholders, the course cover, the leaderboard header, the AI hero, the
  course "completed" button, four orange community accents, and the explore badge
  and pill fills — including a budget pill that was still green. The leaderboard
  podium loses bronze: rank now reads gold, navy, muted, which stays inside the
  palette and still ranks at a glance because the three differ in weight as well
  as hue. Every replacement is a value that already exists in
  `mobile/lib/theme.ts`; none is a new shade invented to bridge two others.

  **Left alone deliberately:** the explore illustrations, which were asked for as
  a colourful set, and the Google and social brand marks, which must keep their
  real colours to be those marks at all.

### Key files
- `mobile/components/reaction-summary.tsx` — the reported sheet; also drops an
  iOS-only `contentInsetAdjustmentBehavior` that did nothing inside a modal, and
  moves the row separator between people instead of under the last one.
- 28 further files carrying the other 38 modals.
- `mobile/components/personalize-sheet.tsx`, `mobile/components/video-reel-feed.tsx`
- `mobile/components/launch-splash.tsx`
- `mobile/app/business/[slug].tsx` — also removes the styles, icon import and
  `badges` prop the deleted cards orphaned.
- `mobile/lib/lms.ts`, `mobile/lib/events.ts`, `mobile/app/(tabs)/profile.tsx`,
  `mobile/app/profile/[key].tsx`, `mobile/app/ai/index.tsx`,
  `mobile/app/course/[slug].tsx`, `mobile/app/leaderboard/index.tsx`,
  `mobile/components/learning-hub.tsx`, `mobile/components/communities-hub.tsx`,
  `mobile/components/explore-panel.tsx`

No migration. `tsc --noEmit` clean.

---

## 2026-09-10 — The launch screen

### Added
- **A new animated launch sequence** (`mobile/components/launch-splash.tsx`,
  reduced from 487 lines to 118). A four-card photo collage that fans out from
  centre, over one local contact-sheet image — one asset, cropped in layout, so
  **nothing is fetched during boot**.

  It honours `useReducedMotion()`: with it on, the cards start settled and the
  flash never fires. Timings live in one exported `INTRO_MOTION` object rather
  than scattered through the file — 200ms hold, 60/140ms flash, 650ms zoom, 30ms
  stagger, 4s drift.

  Also adds `expo-splash-screen` and bumps Reanimated 4.5.0 → 4.5.1. **Both are
  native changes**, so they only take effect in a rebuilt binary.

### A judgment call worth recording
The splash hard-codes its palette — deep navy `#040814` (already the launch
colour in `app.json`), a warm gold accent, and white text — where the standing
rule is to use theme tokens and never literals.

Kept deliberately: this is a single fixed composition sitting **over
photography**. Theme tokens flip with light and dark, and a launch screen that
turned white over dark photos would be broken rather than themed. The rule
exists so section accents do not fragment across the app; a launch screen is not
a section. Flagging it here so the exception is visible rather than assumed.

### Provenance
This work predates today and was sitting uncommitted in the tree. It was swept
into the icon commit by an over-broad `git add`, then split back out so the
history says what each commit actually did.

---

## 2026-09-10 — Two colours, one accent, and Release 1.2.49 (152)

### Changed
- **The platform is now two colours: navy and gold.** Nothing else.

  Five section accents — market amber, learn orange-red, ai violet, community
  green, events teal — all resolve to the brand. Then the state colours went the
  same way: success and info to navy (in a two-colour system "fine" is the
  default state), warning and danger to gold (the attention colour).

  The tokens keep their names rather than being deleted. ~400 call sites read
  `colors.learn`, `text-events`, `bg-ai/10`; changing five values does what
  renaming four hundred call sites would, and leaves the door open if section
  colour ever returns.

### The cost, stated rather than discovered
**Danger and warning are now the same hue.** "Check this" and "this deletes
things" no longer differ by colour. They still differ by wording, icon and
confirm dialog — which is where the safety actually lives — but the instant,
pre-reading signal red carried is gone. White on the light gold measures 5.05:1,
so destructive buttons still clear AA.

### Fixed
- **Mobile still looked unchanged after the palette was shipped, because 44
  files paint with literals instead of reading the theme.** A token nothing
  reads is not a theme. Retired across three passes:

  | Pass | Found |
  | --- | --- |
  | hex literals | 108 in 28 files |
  | `rgba(...)` spellings | 27 in 11 files |
  | state colours | 94 in 19 files |

  The rgba pass is the notable one: the hex sweep replaced 108 literals and
  reported success while 27 more of *the same colours* survived in a different
  notation. That is the **third** time this session one colour written two ways
  made a clean sweep look complete.

- **Pressing back after signing in returned to the login screen.** `login.tsx`
  already called `router.replace`, which is why this looked impossible — but
  `index`, `(auth)` and `(tabs)` are siblings on the ROOT stack, and a `replace`
  issued from inside the nested auth stack does not reliably remove the auth
  group from its parent.

  Fixed with a **guard on the auth layout**, not more navigation calls: if there
  is a session, that group is not somewhere you can be, however you arrived.
  Chasing it with `dismissAll` would have fixed the one route that was tested
  and left every other way in — a deep link, a notification tap, a restored
  navigation state after the process was killed.

  The guard waits on `loading`, because auth restores asynchronously: without
  it, a signed-in member opening the app sees the login screen and is thrown out
  of it a moment later, which is the same flicker wearing a different hat.

### Caught before publishing
The first 1.2.49 build was **stale and nearly shipped**. Verification showed
source 15:29:12 *newer* than bundle 15:29:07 — `app/directory/index.tsx` was
edited five seconds after bundling began, reintroducing two colours the sweep
had already cleaned. Re-swept (6 more literals), rebuilt, re-verified: ordering
correct and all seven retired colours at zero in the bundle.

### Released
- **1.2.49 (152)** to R2, 153 MB. **Cloudflare `bee5ac3d`.**

---

## 2026-09-10 — The brand mark, and Release 1.2.46 (149)

### Added
- **The Uniklife mark is now the platform's icon everywhere** — favicon, PWA,
  Android launcher, launch screen, sign-in and the in-app header.

  `scripts/generate-brand-icons.mjs` produces all **eighteen** files from one
  master. That is a script and not a manual job for a reason: the first pass did
  it by hand, replaced three PWA sizes, and left the other seven quietly showing
  the previous logo.

  Two families, because the platforms want different things:
  - **square, opaque** — favicons, PWA, the iOS app icon (iOS rejects an app
    icon with an alpha channel)
  - **padded** — the Android adaptive icon, masked by the launcher to a circle,
    a squircle or a rounded square, where only the middle ~66% is guaranteed to
    survive

  The ground behind the mark is `#0a1424` — the `--launch` token — so the icon,
  the adaptive-icon background and the splash are the same colour and never seam.

- **Admin → Branding.** The mark is stored as a URL in
  `system_settings.branding`, so it can be replaced **without a deploy**. Upload
  goes to R2 through the storage gateway, or paste a URL. Previews on both light
  and dark, because the mark has to survive both.

  The bundled file is the fallback and renders **immediately**: a logo that shows
  nothing while a fetch is in flight is worse than one that never changes.

  The panel says plainly what the setting cannot do — the browser favicon and the
  Android launcher icon are baked into their builds, so those two change on the
  next release rather than straight away.

### Removed
- `public/icons/icon.svg`, and its manifest entry. A raster master cannot produce
  a meaningful vector, and browsers **prefer** the SVG when one is listed — so a
  stale SVG would have won over nine correct PNGs and served the old logo.

### Released
- **Release 1.2.46 (149)** — to R2, 153 MB. Also carries the navy-and-gold
  palette on mobile and the Learning hub changes.
- **Cloudflare `13a47fda`**, and the Supabase `branding` row seeded.

  Verified rather than assumed: ordering (source 13:31:40 < bundle 13:35:31 <
  APK 13:36:46), and the **live** favicon fetched back from `unikbiz.com` and
  measured — 13.8% gold coverage, matching the master, so it is genuinely the new
  mark and not a cached old one.

---

## 2026-09-10 — Navy and gold, actually everywhere, and deployed

### Fixed
- **The repaint was invisible, for three separate reasons.** The app still
  looked purple and indigo after the palette changed. All three found and
  fixed:

  1. **It was never deployed.** Cloudflare was serving `318ce0e9`, built before
     the repaint. This was the largest cause and the simplest: the tokens had
     changed in the repository and nowhere else.
  2. **The marketing CSS carried its own frozen palette** — the old brand blue
     49 times as `#1d4ed8` and 33 more as `rgba(29,78,216,…)`, plus a violet 23
     times as `#7c3aed` and 15 more as `rgba(124,58,237,…)`. All now resolve to
     the tokens.
  3. **The Discover rail's colours are DATA, not code.** Five ad-hoc hexes —
     amber, green, violet, indigo, pink — stored per card in
     `system_settings.feed_promo`. No amount of CSS could have changed them.
     Each card now takes its own section's colour, so the rail follows the
     platform instead of being a sixth opinion about colour.

### The lesson worth keeping
**The same colour was written three ways, and each pass reported success while
missing the others.** `#7c3aed`, then `rgba(124,58,237,…)`, then
`rgb(79 70 229 / 0.45)` — a hex search cannot see the second, and neither search
can see the third. The minifier converts them all back to hex on the way out,
so the deployed stylesheet kept showing a violet that no longer existed in any
file I had searched.

Verification is now done against **the stylesheet the site actually serves**,
not the source: fetch the deployed CSS and grep it for every legacy value in
every spelling. All ten are zero.

### Also
- The auth splash background became a `--launch` token shared with the mobile
  launch screen, rather than a hard-coded `#09111f`.
- One Tailwind arbitrary class was carrying the old blue inside a shadow
  (`shadow-[0_2px_10px_rgba(29,78,216,0.28)]`), which no CSS change could reach.

### Deployed
- Cloudflare version `4c82faf4`. Verified live on `unikbiz.com`.

---

## 2026-09-10 — Navy and gold, everywhere

### Changed
- **The platform palette is now navy and gold**, on web and mobile, light and
  dark — replacing the blue-and-slate scheme.

  Read off the reference rather than invented: deep navy surfaces, a white
  headline, a pale periwinkle beneath it, muted slate body text, and champagne
  gold used sparingly — an eyebrow label and an icon.

  | | Light | Dark |
  | --- | --- | --- |
  | Ground | `#f6f8fb` | `#0a1424` |
  | Card | `#ffffff` | `#0f1d31` |
  | Heading | `#0b1626` | `#ffffff` |
  | Body | `#44526b` | `#c3cee3` |
  | Action | `#14406e` | `#1f5590` fill / `#7fa9dc` text |
  | Gold | `#8a6a1f` | `#d9be86` |

### The three decisions behind it
- **Navy is the action colour; gold is the accent.** In the reference, navy is
  the identity and gold appears twice as a highlight. Making gold the button
  fill would put the existing white label on it at about **1.7:1** — not a
  matter of taste. Navy keeps solid buttons at 10.56:1 and needed no change to
  `button.tsx` at all.
- **Dark mode needs two brand values, not one.** `--brand` is brand-coloured
  *text* and must be light enough to read on navy (6.94:1); `--action-brand` is
  the button *fill* and must be dark enough for white on it (7.61:1). One value
  cannot do both jobs on a dark ground.
- **One gold, not two.** `--color-gold: #a87918` already existed for the trophy
  and leaderboard rails. Adding a second beside it is the exact failure this
  file warns about — the one that gave Learning three different oranges. The
  existing token became theme-aware instead: fixed at `#a87918` it measures
  **3.6:1 on the new navy card**, so it would have quietly dropped under AA the
  moment the shell turned navy.

### Verified
Every value was contrast-checked **before** it was written, then read back out
of the shipped files and checked again. Thirteen pairs on web, ten on mobile,
all clearing WCAG AA 4.5:1.

One value changed because of it: light muted text was `#66748c` and measured
**4.44:1** — under AA. It is `#606d85` and measures 4.91:1. It is that value
because it passes, not because it looked right.

### Key files
- `src/app/globals.css`, `mobile/lib/theme.ts`

---

## 2026-09-10 — A corrupted file, restored

### Fixed
- **`learning-screen.tsx` would not parse, and the Learning page would not
  build.** Reported as `Expected '</', got '}'` at the icon import.

  The import was not the problem. The file had been left holding **two partial
  copies of itself**, with an orphaned `<nav>` fragment sitting above the second
  set of imports. Measured rather than guessed at: braces unbalanced by two,
  **four of its six functions gone**, 718 lines against 1085 committed, and the
  file ending mid-JSX. There was nothing to repair — only to rebuild.

  Restored from HEAD, then the lost edit re-applied by hand. The corrupted copy
  contained just **14 substantive lines** of real change; everything else was
  the file duplicating itself:

  - the hub opens on the member's own courses rather than the marketing home
  - a failed load is recorded instead of silently producing an empty hub
  - plainer tab labels: Browse, Saved, Progress

- **Finished a half-feature while re-applying it.** The lost edit set
  `loadError` and `retry` and rendered neither, so a failed fetch still showed
  an empty hub — which reads as "you have no courses", a lie, with nothing to do
  about it. There is now an alert that says the hub could not load and a **Try
  again** button that actually re-runs the fetch. State that nothing renders is
  worse than no state at all: it looks handled.

---

## 2026-09-10 — Release 1.2.45 (148): a better keyboard fix than mine

### Changed
- **The sign-in keyboard handling was reworked, and it corrects a flaw in the
  1.2.44 fix.** Mine applied `automaticallyAdjustKeyboardInsets` *and* bottom
  padding on the scroll content — on iOS those compound, so the form would have
  been pushed up roughly twice as far as needed. Android was fine; iOS would
  have been visibly wrong.

  The new approach shrinks the **outer viewport** by the IME height and sets
  `automaticallyAdjustKeyboardInsets={false}` explicitly, with a comment saying
  why. It also passes `isStatusBarTranslucentAndroid` and
  `isNavigationBarTranslucentAndroid` to `useAnimatedKeyboard` — which matter
  under edge-to-edge and I had omitted — and adds a `keyboardDidShow` listener
  that scrolls the form into view rather than leaving the member to find it.

- Backdrop is now solid `colors.launch`; the sign-in card lost its top border
  and contrasting shadow; the email field is labelled "Email address" rather
  than "Work email", since not every member has a work address.

- New launch and sign-in artwork (`assets/venu-learning-sheet.png`).

### Released
- **Release 1.2.45 (148)** — published to R2, 153 MB. Ordering verified (source
  12:13:52 < bundle 12:22:07 < APK 12:23:03) and the bundle checked for the new
  keyboard code (`isStatusBarTranslucentAndroid`, `keyboardDidShow`) and for the
  earlier text fixes still being intact.

### Housekeeping still owed
- `assets/community-learning-sheet.png` (2.0 MB) is now referenced by nothing
  and still committed. `expo-updates` is not installed so it should not reach
  the APK, but it is dead weight in the repository.

---

## 2026-09-10 — Three sign-in bugs, and Release 1.2.44 (147)

### Fixed
- **The keyboard covered the password field and the Continue button.** With no
  way to scroll to either, password sign-in was effectively unusable on Android.

  This looked like it should already work: the manifest says `adjustResize` and
  app.json says `softwareKeyboardLayoutMode: "resize"`. It does not, because
  **Expo enables edge-to-edge by default, and under edge-to-edge the window no
  longer resizes for the IME** — the app has to read the inset itself. On top of
  that, `KeyboardAvoidingView` was explicitly disabled on Android
  (`behavior: undefined`) and `automaticallyAdjustKeyboardInsets` is iOS-only,
  so on Android nothing was compensating at all.

  The real IME height now comes from Reanimated `useAnimatedKeyboard()`, applied
  as bottom padding. It works under edge-to-edge, is already a dependency, and
  is measured on the UI thread so opening the keyboard costs no React render.
  The scroll became `Animated.ScrollView`, which an animated
  `contentContainerStyle` requires.

- **A seam across the top of the sign-in screen.** Three different dark blues in
  the same 40 pixels — `#08152B` for the status band, `#07111F` for the backdrop
  gradient, `colors.launch` (`#050E21`) for the hero. The first two were **the
  old navy palette**, missed when the launch screen moved onto the brand blue: I
  recoloured the splash and the hero and never grepped the login screen for the
  old values. Both now read the token.

- **The wordmark rendered as "Uniklif".** Not truncation — text being *shrunk
  and then clipped*. In a row, RN lets `Text` shrink below its measured width
  and Android clips the overflow with no ellipsis, so the name lost its last
  letter, "MEMBER SPACE" lost a word, and "Live sessions" became "Live".
  Nothing was too long; it was simply allowed to be squeezed.

  Fixed by saying which items may shrink and which may not: the product name and
  the chips never shrink; the secondary label does, and now ellipsises rather
  than clipping.

### Released
- **Release 1.2.44 (147)** — published to R2, 151 MB. Ordering verified (source
  11:59:04 < bundle 12:01:10 < APK 12:01:47) and the bundle checked for all
  three fixes: `MEMBER SPACE` and `Live sessions` present in full, and the old
  navy literals `08152B` / `07111F` absent.

---

## 2026-09-10 — Released: 1.2.43 (146)

### Released
- **Release 1.2.43 (146)** — built locally with Gradle, published to R2 at
  `app/android/unikbiz-1.2.43-146.apk`, 151 MB. Devices below 146 see the
  update. Carries the blue launch screen, the Uniklife wordmark, the reicon set
  and the event scanner.

  Built alone rather than alongside a web build, after the 1.2.42 attempt died
  on dex-merge contention: **1m 52s** against 7m and a failure. And without
  `-q`, so a failure could not report exit 0 again.

  Verified rather than assumed — source 11:48:00 < bundle 11:50:53 < APK
  11:51:34, and the bundle grepped for `launchAccent`, `REICON` and the new
  wordmark, with the old `>Unikbiz<` wordmark confirmed absent.

### Note on provenance
Five launch-related files were edited outside this session between the recolour
commit and this build — `launch-splash.tsx`, `business-login-hero.tsx`,
`login.tsx`, `status-bar-overlay.tsx` and a rewritten `launch-sound.ts`. They
were taken as the current state rather than reverted. Checked before building:
both launch files still hold **zero hard-coded colours** and the wordmark is
still Uniklife in both, so the colour work survived the edits.

---

## 2026-09-10 — The launch screen joins the rest of the app

### Changed
- **The launch screen was navy and gold — a palette that appeared nowhere else
  in the product.** The very first thing a member saw therefore did not look
  like the app it was opening. It is now built from the brand blue.

  Three tokens carry it, added to `lib/theme.ts` and **derived from `blue`
  (#2563EB) rather than picked by eye**:

  | Token | Value | How |
  | --- | --- | --- |
  | `launch` | `#050E21` | blue mixed 86% into black — the deep base |
  | `launchMid` | `#0C204B` | blue mixed 68% into black — the gradient centre |
  | `launchAccent` | `#9DB9F6` | blue mixed 55% into white — legible on the base |

  Everything else is white at an alpha, which is what keeps a screen sitting
  over photography readable without inventing a second set of greys.

  **The launch screen now contains zero hard-coded colours** — down from 19 —
  and reads 20 token references instead. The login hero got the same treatment:
  signing in is the second screen a member sees, and it arriving in a different
  colour than the first is the kind of seam people notice without being able to
  say why.

- **The wordmark said "Unikbiz".** The platform is Uniklife, so the first screen
  was the one place still carrying the old name. Fixed on the splash, the login
  hero, and two lines of copy in the community screen.

  **Not touched, deliberately**: `com.unikbiz.app` and `unikbiz.com`. Those are
  identifiers, not names — renaming the package would break signing, and
  renaming the domain would break every deep link.

### Why the tokens are identical in light and dark
This is one fixed composition over photography; it does not flip with the theme.
More importantly `launch` **must equal `expo.splash.backgroundColor` in
app.json** (both are now `#050E21`), or the native splash hands over to a
different colour and the seam is visible on every cold start. The token carries
a comment saying so, because the two files cannot import from each other.

---

## 2026-09-10 — Released: 1.2.42 (145) and the web

### Released
- **Web deployed to Cloudflare** — version `318ce0e9`. Verified against
  `unikbiz.com` (HTTP 200, correct title), not the `workers.dev` URL, because
  the custom domain is what members actually use.
- **Release 1.2.42 (145)** — built locally with Gradle, published to R2 at
  `app/android/unikbiz-1.2.42-145.apk`. 151 MB. Carries the reicon set, the new
  launch screen, and the event scanner from 1.2.41.

  Ordering verified rather than assumed — newest source 11:25:08 < bundle
  11:30:43 < APK 11:37:57 — and the bundle checked for `REICON`, `INTRO_MOTION`
  and the splash card strings, since a fresh timestamp alone does not prove the
  code reached the binary.

### Fixed — a build failure I caused
- The first attempt at this build died with
  `:app:mergeExtDexRelease → DexArchiveMergerException`. Running the dex task
  alone afterwards succeeded, so the failure was **transient contention**: dex
  merging is memory-hungry and I had it running concurrently with the OpenNext
  build to save wall-clock. It cost seven minutes instead. Rebuilt alone: 45s.

- Worth recording separately: the failure was nearly missed. `gradlew -q` piped
  through `tail` reported **exit code 0** while Gradle printed `BUILD FAILED`,
  so the completion notification looked clean. Do not use `-q` on a build whose
  result you intend to trust.

---

## 2026-09-10 — One icon set, everywhere

### Changed
- **Every icon in the platform is now reicon** — 256 glyphs on web, 469 on
  mobile — regenerated by `scripts/generate-icons.mjs` through the single shim
  each platform already funnels icons through. 177 web files and every mobile
  screen keep their imports, their props and their size classes untouched. The
  two shim files are generated and must not be hand-edited.

  Mobile carries two namespaces in one map, because it has two call styles: the
  PascalCase named exports (`<Bell />`) and the Ionicons-style strings
  `<AppIcon name="…" />` takes. Many of the second kind are produced at runtime
  by helpers, so they cannot be found by reading imports — they were collected
  by scanning every string literal in the app against the Ionicons glyph map.
  339 such names exist; 306 now resolve to reicon. Ionicons stays installed as
  the fallback for the remainder: a mixed row beats an empty box.

### Fixed
- **A live bug the build could not catch.** React rejects kebab-case SVG
  attributes, but `next build` compiles the JSX happily and only warns at
  runtime — so "the build passes" was not evidence of anything. Reported from
  the browser as `Invalid DOM property stroke-linecap` and four more.

  The conversion is now generic rather than the list of attributes I happened
  to hit: reicon uses `stroke-width`, `stroke-linecap`, `stroke-linejoin`,
  `stroke-miterlimit` and `clip-path` today, and the next glyph added upstream
  may use another.

- **Three glyphs shipped identical `clipPath` ids.** Two of them on one page and
  the second silently wins, clipping the first wrongly. Ids are now namespaced
  per icon.

- **Substitutions that were simply wrong on the first pass.** `file-audio`,
  `file-image` and `file-video` all collapsed to the same plain `file` glyph —
  the one thing a file-type icon exists to prevent. Also corrected: `crosshair`
  (a real crosshair exists), `square-dashed` (a dashed selection frame exists),
  `webhook`, `move` and `check-check`.

- **The chat icon.** The previous bubble had too much going on inside it and
  read as a smudge at nav size. It is now the three-dot speech bubble every
  major messenger uses — the shape people already recognise.

### Kept deliberately
- **LinkedIn keeps its real mark.** Reicon carries almost no brand glyphs, and a
  generic link icon does not say "LinkedIn" to anybody. A brand mark cannot be
  substituted.
- **An empty ring is hand-drawn.** Every reicon "circle" is a circle *around*
  something; the lesson list needs a bare one for "not started". It is written
  out in the generator and nowhere else.
- **Every substitution is named in `MAP`**, so the places where we asked for one
  thing and drew another are a list somebody can read rather than a surprise in
  the UI.

### Key files
- `scripts/generate-icons.mjs` (new — the generator)
- `src/components/ui/icons.tsx`, `mobile/components/ui/reicon-glyphs.tsx` (generated)
- `mobile/components/ui/app-icon.tsx`

---

## 2026-09-10 — Sections you can find by colour

### Changed
- **The seven doors out of Explore now carry a coloured badge each** — a solid
  disc in the section's own colour with a white glyph inside, on both web and
  Android, from the same seven Reicon (Filled) marks.

  | Section | Mark | Colour |
  | --- | --- | --- |
  | Directory | office buildings | brand |
  | Community | people | community |
  | Events | calendar | events |
  | Unik AI | sparkles | ai |
  | Learning | graduation cap | learn |
  | Leaderboard | trophy | warning / gold |
  | Affiliate | share network | success |

  Three decisions behind that:

  - **Solid disc, white glyph — not a 10% tint with a coloured glyph.** A tint
    gives you a pale circle and a low-contrast mark; a solid fill lets the
    colour carry at 20px and keeps the glyph legible. Scanning a list, people
    find the row by colour first and shape second.
  - **Filled weight, not outline.** At 22–26px on a phone, outline icons of
    this density lose their interior detail and every one collapses into the
    same grey smudge.
  - **The disc does not invert on hover.** The colour *is* the identifier, so
    changing it under the cursor makes the thing you are pointing at look like
    a different thing. It scales instead.

- **Clubs → Community. Reputation → Leaderboard.** Only the app needed these:
  web nav already said "Communities" and "Leaderboard", so the two had been
  disagreeing about the names of their own sections. The one straggler — a
  "Reputation" tile *inside* the Leaderboard page — is now "Score", because the
  page is the leaderboard and the number is the score.

- Web Explore listed **three** destinations (Directory, Communities, Map) where
  the app listed seven. It now lists the same seven, in the same order, with the
  same colours. Someone who learns the shapes on their phone should not have to
  learn them again.

### Added
- **`mobile/components/ui/section-icons.tsx`** and
  **`src/components/ui/section-icons.tsx`** — the same icons twice, once for
  `react-native-svg` and once as inline SVG. Both take their colour from a theme
  token and neither contains a hex value: a section accent is a fact about the
  product, and a literal in an icon file is a second, competing source of it.
  That is precisely how Learning ended up with three different oranges.
- **`colors.community` on mobile**, light and dark. Web has owned
  `--color-community` for a while and mobile simply never had one. Nothing
  changes appearance — this fills in the missing half of a token that already
  existed rather than inventing a colour.

### Fixed
- `localizedTiles` was annotated `Tile[]` while holding `Destination` values, so
  the new icon field was silently erased on the way through. The narrower type
  had no other purpose and is gone.

---

## 2026-09-10 — Events become an admin-run ticketing system (foundation)

### Security
- **Anyone could create an event, and the policy meant to stop them never could.**
  `p_event_write` authorised on `host_id = auth.uid()` — but the caller supplies
  `host_id`, so the rule reduced to "you may write a row that says you wrote it".
  Mobile shipped a Create Event screen on the back of it.

  Creation, editing and deletion are now admin/staff only, enforced in RLS rather
  than by hiding buttons — hiding the button leaves the API open.

  **Verified rather than assumed**: ran `insert into events` as a real non-staff
  member (role `Business Owner`) with RLS enforced. Result: *new row violates
  row-level security policy for table "events"*, with zero leftover rows asserted
  afterwards.

- **`anon` held `TRUNCATE` on `events`, `event_registrations`, `profiles` and
  `payments`** — Supabase default `grant all`, and RLS does not filter TRUNCATE.
  Being exact about severity: PostgREST exposes no TRUNCATE verb, so there is no
  route to it with the anon key today. It is still a privilege nothing should
  hold; revoked here for the events tables. **`profiles` and `payments` are still
  open and want their own migration.**

### Added
- **`0183_events_ticketing.sql`** — applied to production.

  | Table | What it is |
  | --- | --- |
  | `event_occurrences` | one row per actual sitting; the truth for recurrence |
  | `event_ticket_types` | typed money and inventory; `price_amount` in **integer paise** |
  | `event_orders` | a registration for one sitting, with payment state and holds |
  | `event_tickets` | one per seat: ticket code, QR token, check-in record |
  | `event_staff` | who may scan, per event |

  Plus `ends_at`, `online_url`, `address`, lat/lng, registration windows,
  `recurrence_rule` and `is_published` on `events`.

- **`docs/EVENTS_RESEARCH.md`** — primary-source research behind the design, with
  a 13-item "could not confirm" list rather than plausible guesses.

### Design decisions worth keeping
- **The QR holds an opaque 128-bit token and nothing else.** The brief asks for
  name, mobile and business on the ticket — those are *rendered beside* the QR
  from the database, never encoded into it. A QR is photographable and
  forwardable; signing the payload would prove authenticity but would not stop a
  screenshot. Only single-use redemption stops double entry.
- **Check-in is one conditional `update … where checked_in_at is null returning`.**
  Zero rows back means "already used", which turns the duplicate-scan race into
  an ordinary result instead of a lock.
- **Orders are a separate table from `event_registrations`, deliberately.** That
  table is an RSVP: its primary key is `(event_id, user_id)`, so it holds exactly
  one row per person per event — fatal for a recurring event where the same
  person attends several sittings — its status check allows only
  `interested`/`going`, and both clients upsert against that composite key.
  Bending it into an order table would have broken the RSVP flow and kept the
  ceiling. I tried it first; the foreign key is what caught it.
- **Money is integer paise.** `price`, `capacity` and `seats_left` were all
  `text`, so nothing could sum revenue or decrement seats safely. Those columns
  stay for display and are now commented as legacy.
- **Editing a posted event is allowed, including dates** — that is the brief. But
  rescheduling a sitting that already has live orders records `moved_from`,
  `moved_at` and `moved_by` via a trigger, because a date changing silently under
  people holding tickets is what becomes a refund dispute.

### Removed
- The three mobile entry points into event creation (home composer, the "Bring
  people together" card, the events header button) and `app/create/event.tsx`.
  With the API closed they would open a composer that cannot save.

### Added — ordering, tickets and the door (mobile)
- **`0184_event_ordering.sql`** — applied. Everything that mints a ticket lives
  server-side as `security definer`, because a ticket is the thing being sold and
  a browser must never be able to create one. `event_tickets` is readable by its
  owner and the event’s scanners, and writable by nobody.

  - `event_register` — locks the ticket type row **before** counting seats, so
    two people taking the last seat is a wait rather than an oversell. Free
    tickets confirm and issue immediately; paid ones return a ten-minute hold,
    because Razorpay has no equivalent of Stripe’s `checkout.session.expired`
    to hand inventory back. Holds are reclaimed lazily inside the same lock, so
    there is no background job to deploy and watch.
  - `event_confirm_order` — **not** granted to `authenticated`. A client that
    could call it could confirm its own unpaid order. Re-checks capacity under
    the lock and reports `sold_out_after_payment` with `refund_required` rather
    than pretending money in hand is a seat.
  - `event_issue_tickets` — idempotent on the order, so a webhook delivered
    twice does not double-issue.
  - `my_event_tickets`, `event_admin_overview`.

- **Verified end to end against production, as real users, then cleaned up.**
  Nine assertions, all passing:

  | | |
  | --- | --- |
  | 1 | free register → confirmed |
  | 2 | exactly one ticket issued |
  | 3 | QR is 128 bits of hex and carries no PII |
  | 4 | capacity enforced (`sold_out`) |
  | 5 | non-scanner refused check-in |
  | 6 | scanner checked the ticket in |
  | 7 | second scan rejected as `already_checked_in` |
  | 8 | `anon` cannot execute `event_register` |
  | 9 | cleanup left nothing behind |

- **`mobile/app/tickets/index.tsx`** — the ticket. Event image on top, QR in the
  middle, holder underneath, with a real perforation between them. The QR is
  always drawn on white regardless of theme, because a code on a tinted surface
  is the commonest reason a venue scanner has to try twice. A used ticket veils
  its own QR rather than hiding it, so staff can still see there was one.

- **`mobile/app/events/scan.tsx`** — the door. Built for someone with a queue in
  front of them: the verdict is a full-screen colour rather than a toast, the
  feedback is haptic so it can be felt while looking at the guest, there is a
  torch because venue doors are dark, and there is manual code entry because
  screens crack. Validate-only mode reports standing without consuming a ticket.

  The important detail is a `useRef` latch on the first line of the scan
  handler: `onBarcodeScanned` fires repeatedly while a code sits in frame, so
  without it one ticket is submitted a dozen times and submissions two through
  twelve come back "already checked in" — indistinguishable from a real
  duplicate. A `useState` guard would not have worked; the callback fires faster
  than React re-renders.

### Dependencies
- `expo-camera` (native — needs a rebuild, included in the next APK),
  `react-native-qrcode-svg` (JS only, rides on the `react-native-svg` already
  installed), and `qrcode` on web. The camera plugin declares a specific
  rationale — "so event staff can scan ticket QR codes at the door" — because
  vague permission strings are a routine store rejection. `CAMERA` was already
  declared via `expo-image-picker`, so no new permission class is introduced.

### Fixed while building
- `gen_random_bytes` lives in the `extensions` schema on Supabase, and these
  functions pin `search_path = public`, so the bare name was invisible at
  runtime. Schema-qualified.

### Added — the admin composer
- **`src/components/admin/event-composer.tsx` and `src/lib/events-admin.ts`** —
  the only place an event is created or edited, wired into Admin → Events as a
  **New event** button and an **Edit** action on every row. It takes the whole
  panel rather than opening a dialog: an event has a dozen fields, several of
  them long, and a scrolling modal over a scrolling list is how people lose
  their place.

  Ordered the way an organiser thinks — what it is, when, where, what it costs,
  then publish. Publish is last on purpose: an event that appears before its
  tickets exist is one nobody can register for.

  - **Physical, online or both.** The form asks for a joining link only for an
    online event and a venue only for a physical one, and validation matches —
    an online event with no link cannot be saved.
  - **Recurring events show their dates before you commit.** Choosing "every 2
    weeks, 6 times" prints the six actual sittings. Capped at 30, following
    Luma (which gave up on recurrence and clones up to 30) and Cal.com (32): an
    uncapped series is a promise to materialise rows forever, each of which can
    be booked.
  - **Monthly recurrence clamps rather than rolls.** The 31st in a 30-day month
    becomes the 30th, not the 1st of the next — which is what "monthly on the
    31st" means to a person.
  - **Free and paid tickets sit side by side.** Admins type rupees; the column
    stores integer paise. Price 0 is a free ticket, not a special case.
  - **Editing a sitting that has people on it warns first, then records it.**
    The dialog names the number of orders; the trigger stores `moved_from`; the
    attendee ticket shows "this sitting was rescheduled". The one thing it does
    not do is claim anyone was notified.

### Added — payment links, GST, banner upload

- **`0185_event_payments_and_gst.sql`** and the
  **`events-payment-webhook`** edge function (deployed).

  Paste this into Razorpay → Settings → Webhooks, subscribed to
  `payment.captured` and `payment_link.paid`:

  ```
  https://tbajavepfxxgncnfunvz.supabase.co/functions/v1/events-payment-webhook
  ```

  Set a webhook secret there and store it as `RAZORPAY_EVENTS_WEBHOOK_SECRET`.
  Without it the function refuses every request rather than accepting unverified
  money events. Signature is HMAC-SHA256 over the **raw** body — parsing and
  re-serialising changes the bytes and would never match — compared in constant
  time, and every accepted event is deduped on Razorpay’s own
  `x-razorpay-event-id` so a redelivery cannot issue a second set of tickets.

- **The limitation of a pasted link, stated plainly.** A payment link created by
  hand in the Razorpay dashboard is **the same link for every buyer**. Its
  webhook says "someone paid ₹500 on link X" and nothing more — there is no
  field naming our order, because nothing put one there. So there are two paths:

  1. **Automatic** — when the payment carries `notes.uniklife_order_id` or a
     `reference_id`. Failing that the webhook falls back to matching amount plus
     the last ten digits of the payer’s phone against a live hold, and records
     that it was a guess (`matched: "heuristic"`).
  2. **Manual** — `event_mark_order_paid`, admin/staff only, from the new
     **Attendees** panel. The admin sees the money in Razorpay and ticks the
     order off. This is the path that always works with a shared link.

  A verified payment the webhook cannot place is **stored and returned 200**,
  not dropped and not errored — an error would make Razorpay redeliver it
  forever, and dropping it would lose a real payment. It surfaces in the
  attendee list for a human.

  Every manual confirmation records `confirmed_by`, `confirmed_at` and
  `paid_reference`. This is the one action in the system where a human asserts
  that money exists, so it is never anonymous.

- **GST is chosen, not assumed.** Per ticket type: rate from 0/5/12/18/28, and
  whether the price includes it or sits under it. Both the rate and the computed
  tax are **snapshot onto the order**, so changing the rate next month cannot
  restate what someone already paid. The composer spells out the result in
  words — "Buyer pays ₹1,000, of which ₹152.54 is GST at 18%" — because getting
  inclusive and exclusive the wrong way round is a mistake you find out about
  from an accountant.

  All arithmetic is integer paise. A one-paisa rounding difference is a
  reconciliation mismatch, and floats produce them eventually.

- **Banner upload, with the size stated and enforced.** 1600×900 (16:9) is asked
  for, under 4 MB, and anything below 1200×630 is **rejected before the upload
  runs** rather than quietly upscaled into something soft. It goes to R2 through
  the storage gateway like every other upload. The same image is the ticket
  image, which is why the minimum matters: a picture that only reads at full
  desktop width fails at stub size. The mobile ticket now renders it at 16:9 to
  match, instead of cropping to a fixed height.

- **A paid ticket with no payment link cannot be published.** Validation catches
  it: buyers would otherwise reach a price with no way to pay it.

### Verified against production
Twelve assertions as real users, then cleaned up:

| | |
| --- | --- |
| 1–2 | GST maths both ways — ₹1,000 inclusive of 18% is ₹152.54 tax; exclusive is ₹180 |
| 3 | a paid ticket returns a **hold**, not a confirmation |
| 4 | the pasted payment link reaches the buyer |
| 5 | GST snapshot onto the order |
| 6 | **no ticket is issued before payment** |
| 7 | a member cannot mark their own order paid |
| 8 | `event_confirm_order` is service-role only |
| 9–10 | staff confirmation issues the ticket |
| 11 | who confirmed it, and against what reference, is recorded |
| 12 | cleanup left nothing behind |

### Added — registering on the web
- **`src/components/events/event-ticket-panel.tsx`** and
  **`src/lib/event-tickets.ts`**, wired into the event page. One branch, and it
  is the price: a free ticket confirms and renders before the button stops
  spinning; a paid one **holds** the seat for thirty minutes and sends the buyer
  to the pasted payment link.

  A held order is not a ticket and the panel never implies it is — it says "your
  seat is held" and "nothing is issued until the payment is confirmed". Telling
  someone they are registered before the money lands is how people arrive at a
  door with nothing to scan.

  Tickets you already hold render **above** the registration form: someone
  returning to the page is usually looking for their ticket, not buying another.
  RSVP (`RegisterButton`) stays alongside — "going" and "holding a ticket" are
  different statements, and an event with no ticket types still wants the first.
  The panel renders nothing at all when nothing is on sale.

### Fixed — the scanner would have crashed on a real phone
- **The manifest had no `CAMERA` permission.** `expo-camera`'s config plugin
  never ran against the hand-maintained `android/` project — the same
  "native projects are gitignored so plugins never apply" gap flagged earlier,
  biting for real. The scanner compiled fine and would have thrown the moment
  someone opened it at a door.

  Added `CAMERA`, plus `<uses-feature android:required="false"/>` for camera and
  autofocus so Play does not exclude the app from devices without one —
  everything except the scanner works fine on such a device.

- **`SYSTEM_ALERT_WINDOW` is gone.** Declared, and used by nothing: no
  `canDrawOverlays`, no overlay view anywhere in `mobile/`. It is among the most
  scrutinised permissions on Play and was being requested to do nothing.
  Documented as a deletion in `MOBILE_RELEASE.md`; now actually deleted.

  Both verified in the **built binary** with `aapt2 dump permissions`, not just
  in the source manifest.

### Released
- **Release 1.2.41 (144)** — built locally with Gradle, published to R2,
  manifest updated. **149 MB, up from 126 MB**: `expo-camera` brings CameraX
  with it, and that is a real cost to anyone on a metered connection.

  Build ordering verified rather than assumed — newest source 10:26:01 < bundle
  10:42:15 < APK 10:43:59 — and the bundle grepped for the scanner's own
  strings.

  One note for anyone repeating that check: the bundle is **Hermes bytecode**
  (magic `c61fbc03…`), and Hermes stores strings containing non-ASCII characters
  as **UTF-16** while keeping pure-ASCII ones as UTF-8. A plain grep for a
  string with an em dash in it returns nothing and looks exactly like missing
  code. Search UTF-16 before concluding anything is absent.

### Still to build
Admin composer and event overview, ticket issue + payment, the ticket view on web
and mobile, and the scanner. The foundation is in; the surfaces are not.

### Key files
- `supabase/migrations/0183_events_ticketing.sql` (applied)
- `docs/EVENTS_RESEARCH.md` (new)
- `mobile/app/events/index.tsx`, `mobile/app/(tabs)/home.tsx`
- `mobile/app/create/event.tsx` (deleted)

---

## 2026-09-10 — The course player stops competing with the course

### Added
- **Research groundwork for the events module** — [`docs/EVENTS_RESEARCH.md`](docs/EVENTS_RESEARCH.md).
  Before writing a line of the events feature we needed answers to the questions
  that are expensive to get wrong later: how QR tickets actually resist sharing
  and double entry, how to model a recurring event that people have already paid
  to attend, and what Indian tax law requires on a ticket. The document covers
  six areas with primary sources — QR ticket security, recurrence modelling,
  India GST/Razorpay/refunds, venue check-in UX, capacity and waitlists, and free
  vs paid ticket tiers — and ends each with a recommended design for our stack
  (Supabase + RLS + edge functions, Next.js, Expo).

  The conclusions that will shape the build:

  - **Opaque random token in the QR, never a JWT and never PII.** Signing a
    payload proves a ticket is genuine; it does nothing about screenshot sharing.
    What actually prevents duplicate entry is single-use server-side redemption,
    so the QR only ever needs to be an unguessable pointer. Ticketmaster's
    rotating 15-second barcode is the alternative, and it is wrong for us: it
    kills printed tickets and kills forwarding a ticket to a colleague, which for
    a B2B community is normal behaviour, not fraud. The attendee name, mobile and
    business name the brief asks for are *rendered beside* the code, never
    encoded into it.
  - **Recurrence must be a hybrid, not a pure RRULE.** You cannot foreign-key a
    paid registration to a computed date. The rule expresses authoring intent;
    materialised occurrence rows carry the money and the people. Google Calendar
    can stay pure because a calendar entry has no inventory; Luma, which does
    have registrations, gave up on recurrence entirely and just clones events.
  - **Ticket price and GST rate get snapshotted onto the order at purchase.**
    Rates change and organisers edit events; issued tickets must not move.
  - **Two documents, not one.** The Rule 54(4A) "ticket is the tax invoice"
    relief is written for cinema multiplexes, so we issue a QR ticket *and* a
    separate Rule 46-complete GST invoice rather than hoping one artefact does
    both. GST treatment for a B2B meetup and for online events still needs a CA
    to sign off — flagged, not guessed.
  - **Razorpay has no inventory or session-expiry concept**, unlike Stripe, so
    capacity holds during checkout are ours to build. Postgres handles the race
    correctly on its own with a single conditional UPDATE; no Redis needed at our
    volumes.

  Also noted for the implementer: `0025_events_live.sql` currently grants
  `insert, update, delete on events to authenticated`, which contradicts the
  admin-and-staff-only requirement, and the host-can-manage RLS policies in
  `0038` assume hosts are an authorisation principal. Under the new design the
  host is a display field. Both need rewriting when the module is built.

  Research and documentation only — no code, no schema, no migration.

### Key files
- `docs/EVENTS_RESEARCH.md` (new)

### Changed
- **The lesson screen has one job again, on both platforms.** A learner on a
  course page is doing two things: consuming the lesson in front of them, and
  working out what is next. The old screen put seven controls above the video
  and printed the entire curriculum twice.

  Web, what went and why:

  - **The Curriculum tab.** The rail beside the stage *is* the curriculum. Two
    copies meant two places to look and two components to keep in step. The rail
    is now one component rendered in two positions — sticky sidebar on desktop,
    inline directly under the player on phones — so they cannot drift.
  - **The curriculum search box.** A course has tens of lessons in a scrollable
    rail, not thousands in a table.
  - **The picture-in-picture button** in the stage chrome, which duplicated the
    pop-out control the player already draws a few pixels away.
  - **Two stacked control bars became one.** Modes and theater sat above the
    video, prev/next and complete below it. They are one row of decisions.
  - **Reader stopped being a peer of Watch and Listen.** Reader is not a way of
    playing a lesson, it is the lesson's text, so it now appears only for
    lessons that have any — as do Watch and Listen, which are no longer offered
    for lessons with no media. An option that cannot work is a promise the
    learner has to click to discover is empty.

  Mobile got the same treatment, and one thing more serious (below).

### Fixed
- **Listen mode on mobile was a mockup, shipped.** Its rewind and forward
  buttons called `toastInfo("Rewind", "15s back")`. Its play button flipped an
  icon. Its speed pills wrote to a state variable nothing read. **No audio
  player was ever constructed**, so a learner who switched to Listen and pressed
  play watched the pause icon appear and heard silence.

  It is gone, along with the mode switcher that offered it. The real player
  underneath already does everything Listen promised — full transport, seven
  speeds, and `staysActiveInBackground`, so audio genuinely continues with the
  screen off. The fake stage was a worse reimplementation of a control that
  already worked, sitting on top of it.

- **A live styling bug in the web course screen.** Every `bg-surface-1`,
  `bg-surface-2` and `text-ink-1` in the entire web app was in this one file,
  and none of those tokens exist — so those surfaces have been rendering with no
  background at all. Replaced with the real tokens (`card-2`, `line`, `ink`).

### Changed (colour)
- **One module, one accent — it had three.** `globals.css` is explicit that
  `--brand` is the action colour, a section accent marks the section and never
  fills a button, and `--success` means done. Learning was not following any of
  it:

  | Where | Value | |
  | --- | --- | --- |
  | `globals.css` `--color-learn` | `#b64a2b` | orange-red |
  | `mobile/lib/theme.ts` `colors.learn` | `#4F46E5` / `#818CF8` | indigo |
  | `mobile/lib/lms.ts` `LEARN.solid` | `#0D9488` | **teal — the events colour** |

  On top of that the web screen was mixing brand blue, emerald, rose and indigo
  at the same weight, so nothing read as primary.

  Now, on both platforms: the section accent marks (rail, active lesson, active
  tab, section glyphs), `success` means completed and nothing else, and `brand`
  fills the one button worth pressing. The mobile screen no longer references
  the hard-coded `LEARN` palette at all — it reads `colors.learn` from the
  theme and tints with `alpha()`, which also means it finally works in dark
  mode; `LEARN.soft` was `#F0FDFA`, a light-mode-only value.

  **The token values themselves were left alone** — the brief was to use the
  colour we already use, not to pick a new one. The three-way divergence is
  recorded here as a decision still to make, not silently resolved.

### Removed
- **The upgrade call-to-action in the mobile course screen.** It rendered
  "Upgrade to Pro" and opened `unikbiz.com/pricing`. Three reasons: no course
  in production carries a `min_plan` so nothing reaches it; it names a plan that
  no longer exists; and it is precisely the purchase call-to-action Apple's
  guideline 3.1.1 prohibits, in the app whose iOS build we just proved compiles.
  The gate itself stays — a locked lesson says so, in the app.

### Released
- **Release 1.2.40 (143)** — built locally with Gradle (not EAS), published to R2
  at `app/android/unikbiz-1.2.40-143.apk`, manifest updated. Devices below 143
  see the update. Signed with the existing debug keystore, so it upgrades current
  installs in place — unlike the EAS AAB (142), which carries a new key and
  cannot.

  Build ordering was checked rather than assumed: newest source 09:37:36 <
  bundle 09:40:34 < APK 09:41:22, and the bundle was grepped to confirm it
  contains the new `"Mark complete"` string and no longer contains the fake
  Listen toast `"15s back"`. A correct timestamp alone would not have proved the
  redesign was actually in the binary.

### Key files
- `src/components/learning/course-detail.tsx` (1333 → 1231 lines)
- `mobile/app/course/[slug].tsx` (1119 → 941 lines)

---

## 2026-09-10 — Messaging becomes groups and channels, and the platform is documented for the stores

### Added
- **We now know exactly what stops Uniklife reaching either store.** Primary-source
  research against `developer.android.com`, Play Console Help, `developer.apple.com`
  and `docs.expo.dev`, written up as
  [`docs/STORE_REQUIREMENTS_RESEARCH.md`](docs/STORE_REQUIREMENTS_RESEARCH.md) —
  hard blockers first, every claim linked, and an explicit list of what could not
  be confirmed rather than filled in with plausible-sounding numbers.

  The headline finding is that the in-app APK updater is not a rough edge, it is
  a policy violation. Google Play's Device and Network Abuse policy says an app
  "may not modify, replace, or update itself using any method other than Google
  Play's update mechanism", and the only exemption is for interpreted code — a
  JavaScript bundle, not a downloaded APK. `REQUEST_INSTALL_PACKAGES` compounds
  it: the permission requires the app to "have a core purpose to enable
  installation of packages", which a B2B network plainly does not, and the
  documented penalty runs to account termination rather than a rejection letter.
  Both have to be cut from the Play build before a first submission, not after.

  The other blockers: no `ios/` directory exists at all; the Play build will be
  signed by a Google-held key rather than the debug keystore we have been
  shipping, so every sideloaded install needs an uninstall/reinstall and
  `assetlinks.json` needs the new fingerprint or deep links break; a personal
  Play account cannot reach production without 12 testers for 14 continuous
  days; and both stores want a D-U-N-S number for an organisation account, which
  is the slowest item and therefore the one to start first.

  Two pieces of good news worth recording: the app already targets API 36, which
  meets the 31 August 2026 requirement, and mobile sign-in is our own email OTP
  with no social login, so Sign in with Apple is not required — until someone
  adds Google Sign-In, at which point it is.

- **The stack, and how it works, are now written down.** Three documents, because
  the questions are different ones:

  - [`docs/TECH_STACK.md`](docs/TECH_STACK.md) — every layer, its version, and the
    reason where the reason is not obvious. Undocumented reasons are the ones that
    get undone by whoever arrives next.
  - [`docs/HOW_IT_WORKS.md`](docs/HOW_IT_WORKS.md) — the operational half: what
    happens on sign-in, a payment, an upload, a realtime subscription and a bulk
    import, and how to ship a change to each of the four deploy targets. It ends
    with what has no automation at all — no CI, no staging, no error tracking, no
    iOS build ever — stated plainly rather than left to be discovered.
  - [`docs/MOBILE_RELEASE.md`](docs/MOBILE_RELEASE.md) — our side of the store
    problem: the blockers in order, with the two that are architecture rather than
    paperwork called out as such.

  The README now indexes all of it. Twelve documents sat beside a README that
  described the web app alone and pointed at none of them.

- **Two things the manifest asks for and the code never uses.**
  `SYSTEM_ALERT_WINDOW` — permission to draw over other apps, one of the most
  scrutinised on Play — is declared in our own `AndroidManifest.xml` and has no
  `canDrawOverlays`, no overlay view, nothing behind it. Delete the line.
  `expo-contacts` is imported in exactly one file and only opens the system's own
  "New contact" form, so `WRITE_CONTACTS` is probably reducible or removable —
  worth confirming, because "why does a business directory want my contacts?" is a
  question a reviewer asks and a member asks louder.

  Also found: `assetlinks.json` pins exactly one fingerprint, the debug key's, so
  deep links stop verifying the moment signing changes. It takes an array; under
  Play App Signing both belong in it during the overlap.

- **The platform being free settles the most expensive App Store question there
  was.** Apple's guideline 3.1.1 requires in-app purchase for digital content
  unlocked in an app, and the research had left it open as a product decision.
  It is not engaged, and production agrees: **zero** priced courses, **zero**
  plan-gated courses, **zero** priced events, and the only active affiliate offer
  is ₹0. Entitlement enforcement has been held at `off` since
  `0154_platform_free.sql`.

  That puts the iOS app on guideline 3.1.3(f) — no purchasing, no purchase
  call-to-action — which is the lowest-risk position available, reached by not
  selling anything rather than by arguing an exception.

  Three pieces of residue still contradict it, and Apple reviews the binary
  rather than the intention:
  `mobile/app/course/[slug].tsx` still renders "Upgrade to Pro" and opens
  `unikbiz.com/pricing` on a branch no course can currently reach;
  `mobile/lib/plans.ts` still quotes ₹499 and ₹799 and is imported by nothing;
  and `subscription_plans` still marks Pro and Max `active = true`, which is what
  the web pricing page reads. The first two are dead code. The third is
  production data and a product call, so it is flagged rather than changed.

- **iOS groundwork, and the discovery that neither native project is in the repo.**
  `mobile/android/` and `mobile/ios/` are both in `.gitignore`, so the Android
  project — including every hand edit to its manifest — exists on one laptop and
  nowhere else. That is worth knowing independently of the store work: the build
  that ships to members is not reproducible from a clone.

  It also settles how iOS should be built. Since the native projects are
  generated rather than committed, `app.json` is the source of truth, and it is
  in good shape: every iOS permission string is present and specific (the vague
  ones are a routine Apple rejection), and `npx expo config --type prebuild`
  resolves all ten config plugins without error.

  What was verified rather than assumed:

  - `npx expo prebuild -p ios` **cannot run on Windows.** Expo refuses outright —
    "Skipping generating the iOS native project files. Run npx expo prebuild
    again from macOS or Linux." iOS compilation needs EAS's cloud Macs.
  - `expo-intent-launcher` ships Android-only, but binds its native module
    lazily and throws just on call, and the one call site in `lib/app-update.ts`
    is already behind `Platform.OS === "android"`. It will not break an iOS build.

  Added an `ios-simulator` EAS profile: a release build targeting the simulator,
  which is the only iOS build needing no Apple Developer account, and therefore
  the cheapest way to answer the question nobody has ever answered here — does
  this code compile for iOS at all.

- **`eas init` quietly widened the Android permission list, and it was reverted.**
  Linking the EAS project rewrote `android.permissions` from one entry to twelve,
  hard-listing `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` **without**
  the `maxSdkVersion="32"` cap that the Expo plugins apply when they add those
  permissions themselves. Unconstrained legacy storage on a modern target is
  precisely what Play review flags, so the list is back to one entry and the
  plugins go on doing their job. Only `extra.eas.projectId` was kept.

### Key files
- `docs/TECH_STACK.md`, `docs/HOW_IT_WORKS.md`, `docs/MOBILE_RELEASE.md` (new)
- `docs/STORE_REQUIREMENTS_RESEARCH.md` (new)
- `README.md` — documentation index
- `mobile/app.json` — EAS project id; permission list restored
- `mobile/eas.json` — `ios-simulator` build profile

### iOS compiled, for the first time
- **It worked on the first attempt, and it needed no Apple account.** EAS build
  `2ff87cf2`, `ios-simulator` profile, **FINISHED** — v1.2.39, build 1. Every one
  of the 34 native modules compiled for iOS with no source change. The single
  Android-only dependency, `expo-intent-launcher`, binds lazily and its one call
  site was already behind `Platform.OS === "android"`, so it neither broke the
  build nor needed removing.

  This retires the largest unknown in the store plan. `MOBILE_RELEASE.md` had
  called iOS "the longest task in the plan" and warned it would surface real bugs;
  that section is now marked superseded rather than quietly edited, because the
  estimate was wrong and it is worth knowing it was.

  **What it does not prove**, and the docs now say so in the same breath: a
  simulator build is never signed, never runs on hardware and never meets App
  Review. Signing, provisioning, camera, push, background audio, deep links and
  every App Store guideline remain unproven. The Apple Developer Program at
  $99/year is now the *only* thing between here and TestFlight.

- **The first Play-format Android artifact exists.** EAS build `88aa2b84`,
  `production` profile, **FINISHED** — an `.aab`, v1.2.39, versionCode 142
  (auto-incremented from 141).

  Two things about it that matter more than the success:

  1. **It is signed with a new keystore that EAS generated in the cloud**, not the
     public debug key. Correct and necessary for Play — and it means this build
     **cannot update any currently installed copy**. Android refuses an update
     signed by a different key. The uninstall-and-reinstall documented in
     `MOBILE_RELEASE.md` §1.2 is no longer hypothetical. `assetlinks.json` also
     still pins only the old debug fingerprint, so deep links will not verify for
     this build until the new SHA-256 is added.
  2. **It is not the app that has been shipping.** Because `mobile/android/` is
     gitignored, EAS uploaded only tracked files and regenerated the native
     project from `app.json`. Every hand edit to the local manifest and Gradle
     files is absent — including `SYSTEM_ALERT_WINDOW`, which is an improvement,
     but the build is untested territory rather than a rebuild of a known thing.

- Also observed: EAS reports **no environment variables configured** for either
  the `production` or `preview` environment. The Supabase keys reach the bundle
  as `EXPO_PUBLIC_*` from the uploaded `.env`, so this is probably harmless, but
  it should be confirmed against a running build rather than assumed. And
  `android.versionCode` in `app.json` is now dead config — `appVersionSource` is
  `remote`, so EAS tracks the number and ignores the file.

### Changed (mobile identity)
- **The Expo slug is now `uniklife`, matching the platform's name and its EAS
  project.** The EAS project is registered as `@uniklife01/uniklife` while
  `app.json` still said `unikbiz`, and EAS refuses to act on a mismatch. Nothing
  at runtime reads the slug — `expo-updates` is not installed and there is no
  updates block — and **the bundle identifiers are untouched**: Android stays
  `com.unikbiz.app` and so does iOS, so this changes no app identity that a store
  or an installed device can see. `owner` is pinned to `uniklife01` so a build no
  longer depends on which account happens to be logged in.

### Changed
- **There were two messaging systems, and only one of them worked.**
  `conversations` + `conversation_participants` + `messages` already supported
  N participants, unread counts, message kinds, soft delete and realtime.
  `community_channels` + `community_messages` was a stub: 60 channels, all
  named "general", **two messages in total, ever**, with no unread state, no
  realtime and no membership of its own. A chat that cannot tell you something
  was said is a chat nobody uses, and the row count is the evidence.

  Groups and channels are built on the spine that already works, and a
  community's chat is now a conversation that happens to belong to a community.
  One inbox, one unread badge, one subscription — instead of a second half-built
  messenger sitting beside the first.

- **What makes a channel a channel is one column.** Not the name, the icon or
  the member count: `post_policy`, enforced by `can_post_in_conversation()`.
  Reading and posting became separate rights, because a broadcast channel is
  precisely a thread where most people have the first and not the second. Put
  another way, a channel cannot quietly become a group because one client forgot
  a check.

- **Every community now has a group chat**, with its members already in it, and
  the two lists stay in step by trigger: joining a district community joins its
  chat, leaving leaves it. Two lists of the same people, maintained separately,
  drift — and the drift shows up as somebody reading a group they left. The two
  existing community messages were carried across; they are somebody's words.

- **A group and an announcements channel for each programme** — BOSS, UBM, MSGB,
  SIP, VKM. Two different jobs: members talk to each other in the group, and the
  team talks to everyone in the channel without fifty replies underneath.
  Membership follows `profiles.uniklife_journey`, so reaching SIP puts you in
  the SIP group. One fact, one place, rather than an admin maintaining the stage
  AND a membership list. Advancing a stage adds the new group and leaves the old
  one alone: being silently removed from the cohort you came through would be a
  strange reward.

### Added
- **The web inbox now has three kinds of thread in it, and says which is which.**
  The rail splits into **All · Direct · Groups · Channels**, and the switch only
  appears once the member is actually in a room — someone with nothing but DMs
  sees the list they always had. A room's row carries a mark on its avatar
  (megaphone for a channel, people for a group), its programme badge where it
  has one, and "Group · 24 members" where the company line sits on a person.
  Unread counts split per tab, muted rooms still count but stop shouting, and
  the "Online" filter no longer pretends a group can be online.

- **A channel a member cannot post in explains itself instead of looking
  broken.** Where the composer would be, the thread shows a megaphone and
  *"Only admins can post — this is an announcement channel, you'll get every
  update here."* A greyed-out box with no explanation gets reported as a bug;
  this is the same fact the database enforces in `can_post_in_conversation()`,
  said in words. An archived thread gets the same treatment with its own
  wording. The header repeats it in one line, and the details panel again where
  someone goes looking.

- **Group and channel details**: members with their roles, and next to each of
  them the reason they are there — "Added by the Uniklife team", "Joined with
  the community", "Invited by Ravi" — read straight off `join_source`. Admins
  add people from the member directory, promote to admin or owner, and remove
  (a soft leave, described as one). Anyone can mute for a week or leave; the
  leave dialog is honest that what you already posted stays in the group. A
  room's title opens this panel rather than a member profile that does not
  exist.

- **Messages in a group say who sent them** — avatar and name on the first
  message of each run, and a run now breaks when the speaker changes rather than
  merely when the side of the thread does. In a two-person chat none of it
  appears, because there is nothing to disambiguate.

- **System notes render as the room narrating itself**: centred grey text, no
  bubble, no avatar, no author, no delete control. Attributing "Priya left" to
  Priya would read as something Priya said. They never bump an unread badge
  either — the database already declines to, since their `sender_id` is null.

- **Members can start a group from the web.** "New" now offers Person or Group;
  a group takes a name and any number of people, and the creator owns it.
  Channels are deliberately not offered — 0173 refuses to create one for anybody
  but staff, so the button would always fail.

- **Admin → Groups & channels: staff can now make a group or a channel and put
  people in it.** New section in the admin console, sitting under **Platform**
  directly beneath Communities. It lists every named conversation — kind, who
  may post, the programme or community it serves, live member count, last
  activity and archived state — filterable by kind (All / Groups / Channels /
  Archived), by programme, and by name or short name.

- **Group versus channel is presented as a consequence, not a label.** The
  create form leads with two cards rather than a dropdown: *Group — everyone can
  post* against *Channel — only admins post, everyone reads*, each with the
  familiar comparison (WhatsApp group, Telegram channel) spelled out. Choosing
  one sets `post_policy` accordingly, and the policy stays editable underneath,
  with a warning when the two disagree — because `post_policy` is what the
  database enforces, and an admin picking "channel" from a list has not
  necessarily understood they are silencing two hundred people.

- **The short name is explained where it is typed.** The form suggests a slug
  from the name and says plainly that it is what the member importer matches a
  spreadsheet cell against, so `boss-cohort` in a "groups" column lands everyone
  on that row in the thread.

- **Members: bulk add from the directory, remove, promote.** Search the member
  directory by name, @handle or email; pick several; add them in one call. Every
  member row shows its `join_source` in words — "Added by an import", "Added by
  their programme stage", "Joined by link" — so an admin can tell who was placed
  there in bulk from who walked in. Roles are changed inline (member / admin /
  owner). Removing someone is a **soft leave** and the confirmation says so:
  the membership row stays with the date on it, nothing they wrote is deleted,
  and — in a programme group — the next import will not put them back.

- **Archive, and no delete anywhere.** Archiving stops posting and takes the
  thread out of the working list; the Archived tab brings it back. There is no
  delete button because there is no delete RPC, and the dialog explains why: the
  messages in the thread belong to the people in it.

- **The user import can put people straight into groups and channels.** A new
  optional **Groups / channels** column takes group or channel NAMES, because
  the person filling the sheet knows "BOSS cohort", not a uuid. One cell may
  name several — comma, semicolon or pipe separated — so "BOSS cohort,
  Vijayawada" joins both. Accepted headers: `group`, `groups`, `channel`,
  `channels`, `group_name(s)`, `channel_name(s)`, `whatsapp_group(s)`,
  `telegram_channel(s)`, `groups_and_channels`. Names are matched against the
  slug or the title, case- and whitespace-insensitively
  (`add_member_to_conversations_by_name`, migration 0174), and someone who
  previously left a group is not put back.

- **A name that matches nothing is reported, not swallowed.** A typo'd group
  name never fails the row — the account is more important than one cell — but
  it would otherwise drop that member out of their group silently, and nobody
  would find out for weeks. The dialog now shows how many rows named a group
  that does not exist and the distinct names themselves ("BOSS Chort"), in the
  **dry run as well as the real run**, so the spelling is fixed before anything
  is written. The template CSV gained the column, with an example of two names
  in one cell.

- **The Uniklife journey column now says what it also does.** Setting BOSS /
  UBM / MSGB / SIP / VKM on the import writes `uniklife_journey`, and the
  trigger from 0174 puts the member in that programme's cohort group and
  announcements channel. The importer deliberately does not join those groups
  itself — one path, no drift — but the dialog now states the side effect,
  because an import that quietly adds people to two chats should say so.

- **The Expo app got the same inbox, and the same three kinds of thread.** One
  recency-ordered list with **All · Direct · Groups · Channels** above it and an
  Unread toggle beside them — a filter that narrows, not tabs that navigate,
  because someone opening Messages is looking for a conversation and not for a
  category of one. A room's avatar is a rounded rectangle with a mark on it
  (megaphone for a channel, people for a group) against a person's circle, and
  carries its programme pill, because "BOSS cohort" and "BOSS announcements" are
  otherwise the same row twice. Unread counts split per filter.

- **Swipe on a group says "Leave", not "Delete", and means it.** A direct chat
  is still deleted for you alone; a group or channel calls `conversation_leave`,
  which retires the membership rather than removing it, and the confirmation is
  honest that what you already posted stays and an admin can add you back. The
  sole owner is refused by the database, and the refusal — "make someone else an
  owner first, or archive the group" — is repeated verbatim, because the reason
  is also the next step.

- **A channel a mobile member cannot post in has no composer at all.** In its
  place, a megaphone and *"Only admins can post here"*. Not a disabled input: a
  disabled input invites a tap, takes focus on some platforms, raises the
  keyboard and then refuses the message — three interactions to learn what one
  line of text says up front. The composer waits for the server to say what the
  thread is rather than guessing, so a broadcast channel never flashes an input
  it is about to take away. An RLS refusal on send is translated into the same
  sentence instead of "new row violates row-level security policy".

- **Group details on mobile**: members with their roles, sorted owners first,
  each with the reason they are there read off `join_source` ("Added by the
  Uniklife team"). Admins add people from a searchable picker, promote and
  demote, and remove. Anyone can mute for eight hours or leave. The panel
  subscribes to `conversation_participants` for the thread, so a list of people
  does not go stale while it is open — which is exactly when someone is changing
  it. Tapping a room's name in the header opens this instead of a member profile
  that does not exist.

- **Mobile group messages say who sent them** — the name above the first bubble
  of each run, tappable through to the profile, resolved in one lookup for the
  whole visible thread rather than one per bubble. Nothing appears in a
  two-person chat, where there is nothing to disambiguate. **System notes**
  render as centred grey text with no bubble, no author and no long-press menu,
  and arrive with no sound and no haptic: they are the record of something that
  already happened, not something someone said.

- **Read receipts stop lying in a room.** Ticks are a two-person idea — in a
  group of forty "somebody read it" means nothing — so the peer-read lookup runs
  only on direct threads and the ticks are simply absent everywhere else.

- **Members can start a group from the app.** Name it, pick people, done; the
  creator owns it. Channels, programme cohorts and community rooms are not
  offered, because `conversation_create` refuses them for anyone but staff and a
  form that offers a choice the server will reject teaches the user their own
  app is broken.

### Key files
- `src/lib/chat.ts` — the web data layer, rewritten around `kind` /
  `post_policy` / `role`. Every participation read filters `left_at is null`.
  One-to-one threads still resolve a peer; a room is counted with a `head`
  request instead, because a cohort group can hold thousands of members and the
  inbox needs a number, not a list. Room shape lives in a small subscribable
  cache beside the store — the store holds what changes by the second (unread,
  typing, presence) and re-renders every subscriber; whether a thread is a
  channel changes when an admin says so. Adds `loadConversationMembers`,
  `createGroupConversation`, add / remove / leave / set-role / mute and
  `joinSourceLabel`, each over the 0173 RPCs.
- `src/components/messages/use-conv-meta.ts`, `room-bits.tsx`,
  `room-panel.tsx` — **new.** The hook over that cache, the shared badges
  (programme colour comes from `@/lib/uniklife`, the one place the five stages
  are defined), and the group/channel details panel with its add-people dialog.
- `src/components/messages/conversation-list.tsx`, `mobile/app/messages.tsx`
- `mobile/components/explore-panel.tsx`, `mobile/components/ui/section-icons.tsx`,
  `mobile/components/ui/explore-illustrations.tsx`, `mobile/app/chat/[id].tsx`, `chat-header.tsx`,
  `chat-composer.tsx`, `chat-thread.tsx`, `message-bubble.tsx`,
  `new-message-dialog.tsx`, `messages-screen.tsx`, `chat-popout.tsx` — the IA,
  the "only admins can post" state, per-sender runs, the system note, group
  creation, and the details panel wired into both the page and the dock.
- `src/lib/mock.ts` — a `system` message variant, so a note written by the
  database has a type that cannot be mistaken for something a person sent.
- `src/lib/store.ts` — business fields off `ConvState`; system notes take their
  preview from their own text and never bump an unread count.
- `src/lib/business-social.ts`, `src/components/business/business-profile.tsx` —
  the business-chat entry point removed.
- **Known gap the schema cannot express yet:** `on_message_inserted` (0027)
  predates the `system` kind, so its `case` falls through to `'New message'` and
  a membership change writes that as the conversation's `last_message`. Every
  client renders the note correctly *inside* the thread; only the inbox preview
  line is wrong, and only until someone speaks. It needs one `when NEW.kind =
  'system' then NEW.body->>'text'` branch in a migration.
- `src/lib/messaging-admin.ts` — **new.** The console's whole read in one call,
  returning an `error` rather than an empty array so a failed query is never
  rendered as a platform with no groups on it. Wraps the 0173 RPCs
  (`conversation_create`, `conversation_add_members`, `conversation_remove_member`,
  `conversation_set_role`), plus archive and the directory search. Member counts
  are a second query, not an embedded aggregate, because `left_at is null` has to
  be applied to them.
- `src/components/admin/messaging-admin.tsx` — **new.** The section itself.
- `src/components/admin/nav.ts`, `src/components/admin/sections.tsx` — the
  `groups` slug registered under Platform.
- `src/lib/platform-rbac.ts` — `groups` maps to `communities.view`; the same
  people run both, so it shares the permission rather than inventing one no
  existing role has been granted.
- **Known gap, surfaced in the UI rather than hidden:** SELECT on
  `conversations` is still participant-only (`p_conv_read`), so staff can manage
  any thread but can only *see* the ones they are in. The list says so in plain
  words. A staff clause on that policy would fix it and belongs in a migration.
- `src/lib/csv.ts` — the `groups` field and its header aliases; `whatsappgroup`
  is an exact alias so the strict pass claims it before Phone's loose
  `whatsapp` alias can.
- `src/components/admin/user-import.tsx` — column, template, unmatched-name
  reporting, the note about the programme side effect.
- `supabase/functions/admin-import/index.ts` — splits the cell, calls
  `add_member_to_conversations_by_name` per row, and checks names against
  existing conversations during a dry run using the same comparison the SQL
  uses. **Needs redeploying.**

- `mobile/lib/chat.ts` — the mobile data layer, rewritten to mirror the web
  twin: `kind` / `post_policy` / `join_policy` / `role` / `programme`, a
  `canPostIn` that reproduces `can_post_in_conversation()` exactly so the
  composer and the database cannot disagree, and every participation read
  filtered on `left_at is null`. Peers are resolved for **direct threads only** —
  pulling every participant of every conversation to name the two-person ones
  would grow with the largest cohort on the platform. Adds
  `loadConversationDetail`, `loadConversationMembers`, `loadSenderProfiles`,
  `createConversation`, add / remove / leave / set-role / mute, and
  `subscribeConversationMembership`.
- `mobile/app/messages.tsx` — the inbox: kind filter, room rows, leave-versus-
  delete, new-group entry point.
- `mobile/app/chat/[id].tsx` — **3,127 lines down to ~1,020.** What stayed is
  what belongs to the screen: the message list and its ordering, realtime, the
  recorder and the send path. Splitting a `stop()`/upload across a component
  boundary is how a cancelled recording gets sent anyway, so the recorder did
  not move. Gained the detail load, the read-only state, sender names, system
  notes, and a `conversations` UPDATE subscription — an admin flipping a group
  to a channel has to take the composer away from everyone in it.
- `mobile/components/chat/` — **new.** `styles.ts` (the one themed block the
  screen used to hold inline), `message-bubble.tsx` (every kind, the voice-note
  player, and the system note), `emoji-panel.tsx`, `chat-header.tsx`,
  `chat-composer.tsx`, `attach-sheet.tsx`, `conversation-detail-sheet.tsx`,
  `member-picker.tsx`, `new-group-sheet.tsx`, `badges.tsx`.
- `mobile/components/swipe-delete-row.tsx` — an `action` of `"delete"` or
  `"leave"`, so the swipe label matches what the swipe does.
- `mobile/lib/agent-chat.ts`, `mobile/components/share-choice-sheet.tsx` — the
  synthetic agent rows take the direct-thread defaults, and a channel nobody can
  post in is no longer offered as a share target.

### Removed
- **Business chat is out of the web client entirely.** `src/lib/chat.ts` no
  longer selects `business_id` or joins `businesses` — it must not, because the
  column is dropped in a later migration and PostgREST answers 400 for an
  unknown column, which would empty the whole inbox rather than degrade. The
  Personal / Business split in the conversation rail is gone with it, replaced
  by Direct / Groups / Channels. "Message" on a business page now opens a DM
  with the owner, which is who answered anyway;
  `openBusinessConversation()` and its RPC call are deleted.

- **Quotations, invoices and shared products stop being message types.** They
  belonged to the marketplace, removed in 0151, and their cards carried buttons
  the platform could no longer honour — an "Accept" on a quote nothing can
  accept, a "Pay via UPI" wired to no payment. A control that pretends is worse
  than no control. The fifteen that exist in real threads **still read back**:
  they load as ordinary text ("Quotation Q-114 · 500 units · ₹1,20,000"), so
  history stays readable rather than becoming a blank.

- **Business chat.** A person could message a business, and
  `can_access_conversation` granted access to anyone who managed that business —
  a second, quieter door into a private thread that had nothing to do with
  participation. That clause is gone; participation is now the only way in. Two
  threads used it, and both keep their messages and their people and simply
  become ordinary conversations. Deleting somebody's conversation to tidy a
  schema is a loss, not a migration.

  The column itself is deliberately still there. Both clients name it in their
  conversation query, and dropping it would have broken messaging the instant it
  ran — tying a schema change to a large client rewrite landing in the same
  second. It goes in a later migration, once nothing selects it.

- **Business chat is out of the Expo app too**, and for the same hard reason:
  `mobile/lib/chat.ts` no longer names the business column anywhere, because a
  dropped column makes PostgREST answer 400 for the entire query and would empty
  the inbox rather than degrade it. The Personal / Business scope switch in the
  mobile inbox went with it.

- **Quotations, invoices and shared products are no longer composable on
  mobile.** The attach sheet is now Photo, File, Contact card, Location; the
  mobile `ChatKind` type no longer admits the marketplace kinds, so the
  composer cannot offer one by accident. All four still render in the thread,
  because the messages that exist are somebody's words and history that stops
  rendering is history that is lost.

### Security
- **Leaving means something, even against a re-run import.** Members are added
  to cohort groups in bulk, which is defensible — someone enrolled in BOSS
  expects to be in the BOSS group — but only while leaving still works. A bulk
  source now never clears a previous departure, so re-running the same
  spreadsheet next month cannot silently put back everyone who left, over and
  over. An admin can still deliberately re-add one person.
- **How you got into a room is recorded.** `added_by` and `join_source`
  (direct / invite / link / admin / import / programme / community) are written
  on every membership, because "why am I in this group" is a question that gets
  asked, and a system that cannot answer it has to guess.
- **System messages are written by the database**, not by whichever client
  performed the change, so a membership change cannot happen without the trace
  that explains it. `messages.sender_id` became nullable to allow it:
  attributing "Priya left" to Priya would render as something Priya said.

### Database
- `0172_messaging_groups_and_channels.sql` — the object model, roles, soft
  leave, the access split, realtime. **Applied.**
- `0173_messaging_operations.sql` — create, add, remove, leave, promote, and
  the system-message trigger. **Applied.**
- `0174_programme_groups.sql` — ten programme conversations, membership
  following the profile, and the importer's name matcher. **Applied.**
- `0175_community_group_chat.sql` — a chat per community, members carried over,
  triggers keeping the two lists in step. **Applied.**
- `0176_messaging_staff_read_and_guards.sql` — three gaps found only by building
  the admin console on top of the schema. **Applied.**

  Staff could **manage** any thread but only **see** the ones they were in, so the
  console listed a handful of conversations and looked complete. The ten programme
  threads are owned by one staff row, so a second admin saw none of them. Staff can
  now read conversation and participant rows — but deliberately **not message
  bodies**: an admin can see that a group exists, who is in it and who added them,
  without reading what people said. Verified both ways.

  `conversation_leave` refused to let the only owner walk out; `conversation_set_role`
  reached the same end state through a dropdown. Closing one door and leaving the
  other open is a speed bump, not a guard.

  And `conversation_create` had no member-limit parameter, so the console set it in a
  follow-up update that could fail on its own and leave a half-created group.

### Fixed
- **Sixty-nine groups were pretending to be direct messages.** 0172 added
  `conversations.kind` and left the legacy `is_group` boolean in place so the
  clients could be rewritten without a flag day. Then 0174 and 0175 inserted ten
  programme threads and 59 community chats setting only `kind` — leaving
  `is_group` false on every one of them.

  That is precisely the failure a transition period is supposed to prevent:
  anything still reading the old column saw every group and channel as a
  one-to-one chat. Nothing would have thrown. It would simply have rendered
  wrongly, which takes far longer to notice and is found by a member rather than
  a test. `0177_is_group_stays_in_step.sql` backfills the 69 rows and keeps the
  two in step by trigger until the old column is dropped, because two columns
  describing one fact drift the moment a writer forgets one of them. **Applied.**

### Released
- **Release 1.2.39 (141)**, and the web deployed to Cloudflare. Migrations 0172-0182
  are applied and `admin-import` is redeployed.
- `0182_drop_business_conversations.sql` finally drops `conversations.business_id`,
  now that neither client selects it. Held back from 0172 on purpose: dropping it
  then would have returned HTTP 400 on every inbox load, tying a schema change to a
  large client rewrite landing in the same second.
- `0181_message_preview_and_unread.sql` — a system note read as "New message" in the
  inbox, and people who had left a thread kept accruing an unread badge they could
  not clear by any action available to them. Both flagged independently by the two
  UI rewrites. Three conversations already carrying the wrong preview were
  recomputed from their real last message.

### Verified
Against the live database, with every test row removed and the counts checked
afterwards:

| Rule | Result |
|---|---|
| A member can start an ordinary group | yes |
| A member can create a broadcast channel | refused |
| A member can create a programme group | refused |
| A plain member can add people to a group | refused |
| A promoted admin can | yes |
| A member can post in a channel | refused |
| An outsider can read a channel | refused |
| A re-run import puts back someone who left | no |
| An admin can still deliberately re-add them | yes |
| The only owner can abandon a group | refused |
| Joining a community joins its chat | yes |
| Leaving a community leaves its chat | yes |
| Every enrolled member is in their cohort | yes |

One apparent failure turned out to be the test being wrong: a single community
member is not in "their" chat because their community is soft-deleted and
correctly has none.

---

## 2026-09-09 — Joining the programme becomes an application, and Invite Friends comes off

### Removed
- **The two membership offers are retired.** The platform is free (0154), so a
  20% commission on a membership was 20% of a purchase nobody can make. They are
  deactivated rather than deleted, because a partner is already enrolled against
  one and credits reference offers by id — history that quietly loses its
  subject is worse than history that says "retired". A sale made while an offer
  was live still pays after it is retired, which is checked.
- **"Invite Friends" is off the mobile page.** The old invite-and-earn scheme
  had been sharing the screen with the affiliate programme, with its own
  milestones, leaderboard and a separate balance sitting under a heading that
  read like the affiliate one. Two pots of money on one screen is how a partner
  ends up believing they are owed the sum of both. The scheme itself is left
  intact — old `/i/<code>` links still resolve and signup still attributes —
  only this screen stops showing it.

### Added
- **Joining is now an application.** `affiliate_join()` created a partner from
  nothing but a session, which is the right friction for a newsletter and the
  wrong friction for a relationship that ends in a bank transfer: staff were
  asked to approve someone they knew nothing about, and payout details were
  collected later from a partner who had already lost interest. The application
  collects who they are, how they will promote, and where money should be sent,
  once, at the point of highest intent.
- **Validated in the database, not only in the form.** PAN, IFSC, UPI and phone
  are checked by `affiliate_apply` as well as by both clients. A client check is
  a courtesy to the person typing; the database one decides whether a payout can
  actually be made, and a malformed IFSC found at settlement is a failed
  transfer and a support conversation. PAN is required rather than optional
  because without it s.194H is withheld at 20% instead of 2% — the partner's
  money, and they would find out at their first payout.
- **Real-time, and actually live.** The portal subscribes to its own credits,
  payouts and enrolment decisions. This needed a migration as well as code: a
  `postgres_changes` subscription against a table outside the
  `supabase_realtime` publication succeeds, stays open and delivers nothing —
  the worst shape for this feature, because it looks live and is only wrong when
  something happens. The three tables are published, with `replica identity
  full` so a filtered UPDATE carries the column the filter needs; without it a
  partner would see a sale arrive but never see the credit clear.
- **A live earnings calculator** on each offer, and per-offer click counts, so a
  partner can tell "nobody opens my link" from "people open it and do not buy".
- **The app's affiliate screen is a portal, not a hybrid.** `mobile/app/refer`
  was a four-thousand-line screen carrying both programmes behind a switch —
  two heroes, two tab bars, two totals. It is rewritten around the four states a
  partner is actually in (not joined · under review · rejected or suspended ·
  active) and split into `mobile/components/affiliate/`, because a screen nobody
  can read is a screen nobody can fix. The same five-step application the web
  now asks for, prefilled from the member's profile, validated field by field
  against `validateApplication` so the message on screen is the message the
  database would have returned. The same live calculator, driven by a drag or a
  typed number, multiplying `estimatedEarning` and never re-deriving a rate. The
  same realtime subscription, so a credit clearing or a payout settling lands
  without a pull. And the empty catalogue explains itself: with membership
  retired there may be one offer or none, and a bare empty list reads as a
  broken screen rather than as a young programme.

### Fixed
- **Shared links never said what they were selling.** `offerLink` emitted the
  partner code but not the offer slug, and capture reads the slug to know which
  commission rate applies. It had been surviving on a fallback that matched a
  membership offer by plan key — and with membership retired that fallback
  matches nothing, so every sale would have resolved to `no_offer` and paid
  nobody. A programme that counts clicks and pays nothing is worse than no
  programme. The slug now travels on both the share link and the payment link.

### Released
- **Release 1.2.38 (140)**, and the web deployed to Cloudflare.
- Two gaps the mobile rewrite surfaced, both fixed before shipping. The mobile
  offer had no `maxCommissionInr`, so its calculator would have quoted a figure
  above a capped offer's real maximum — the exact failure the cap exists to
  prevent, moved one screen earlier. And `0171` publishes `affiliate_partners`
  for realtime, because 0170 covered credits, payouts and enrolments but missed
  the one change a partner actually sits and waits for: their own approval.

### Database
- `0169_affiliate_application.sql` — application fields, validation helpers,
  `affiliate_apply`, and the membership offers retired. Drops the old
  `affiliate_join()` so nothing can bypass the form. **Applied.**
- `0170_affiliate_realtime.sql` — the three tables published for realtime.
  **Applied.**

### Verified
Against the live database, with every test row removed afterwards: a malformed
PAN, phone, UPI or IFSC is refused with the message the form shows; the terms
must be accepted; a complete application is stored and starts pending, not
active; an unmapped promotion channel is dropped; re-applying while pending
updates rather than duplicating; an approved partner cannot re-apply. And on the
attribution chain: a sale named against a live offer credits, a sale against a
retired offer still pays, and an unnamed sale with no live membership offer
credits nothing.

### Key files
- `src/components/growth/affiliate-application.tsx` — new. The four-step
  application, its draft recovery and its per-field validation.
- `src/components/growth/offer-calculator.tsx` — new. The "sell N and you earn
  ₹X" slider, multiplying `estimatedEarning` and nothing else.
- `src/components/growth/growth-screen.tsx` — the portal: the application
  replaces the one-tap join, click counts land on the cards and in the summary,
  and the empty catalogue explains itself.
- `src/lib/use-affiliate-home.ts` — one realtime subscription and one click-stats
  read for the whole page, shared by the portal and the three rail cards.
- `src/components/layout/rail-modules.tsx` — the affiliate rail cards pick up the
  click counts and the new "apply" wording.
- `mobile/app/refer/index.tsx` — rewritten from ~4,000 lines to ~800. One
  programme, four states, three tabs, a sticky join action and the realtime
  subscription. No import from `lib/referrals.ts` remains.
- `mobile/components/affiliate/kit.tsx` — new. Fields, chips, the bottom sheet
  and the earnings dial (a tap/drag race so the slider cannot swallow the page
  scroll). Every colour is a theme token or `alpha()` over one.
- `mobile/components/affiliate/apply-sheet.tsx` — new. The five-step
  application, with the data layer's own messages anchored to the field they
  belong to.
- `mobile/components/affiliate/offer-card.tsx` — new. One offer, its rate, the
  calculator, and the single action available right now.
- `mobile/components/affiliate/ledger.tsx` — new. Credits (a pending one says
  the date it clears), the payout floor, and history with TDS and net paid.
- `mobile/components/affiliate/offer-pitch-sheet.tsx` — new. Asking to promote
  one offer, or activating it where no application is required.
- `mobile/app/(tabs)/profile.tsx` — the growth shortcut is "Affiliate — earn on
  real sales", not "Invite members".

---

## 2026-09-09 — The affiliate programme, rebuilt so it cannot mint money

An affiliate system had been drafted and committed but never applied. Reading
it before applying it was the whole story: three of its decisions would have
lost real money, and one of them was reachable by anyone on the internet.

### Security
- **A stranger could have minted commission and withdrawn it.** The draft's
  `record_affiliate_conversion` was granted to `anon`, took the sale amount as
  a function argument, and credited the partner's balance from that argument.
  Anyone could have called it in a loop with a known affiliate code and drawn
  the proceeds. It is dropped, and the replacement is reachable only by the
  service role.
- **A partner could have written their own balance.** The draft's row-level
  policy allowed `user_id = auth.uid()` on every column of
  `affiliate_partners`, including `pending_balance_inr`. RLS cannot restrict
  columns — only column grants can — so a partner now holds `UPDATE` on exactly
  nine payout and tax fields and nothing else. Verified by reading the grants
  back out of the catalogue rather than by reading the policy.
- **Nothing was idempotent.** The same order id could be recorded repeatedly,
  crediting each time. Credits are now unique on the payment that caused them,
  so a webhook retry is free.
- **A leak of my own, caught by audit rather than by design.** Supabase's
  default privileges grant `EXECUTE` on every new function to `anon`, and
  `revoke ... from public` does not undo a grant to a named role. That left
  `affiliate_resolve` callable anonymously — an oracle for testing whether an
  affiliate code exists. Every function is now audited by role, and only the
  click tracker is reachable by `anon`.

### Added
- **The programme itself**, in the platform's own terms. An **offer** is a thing
  worth promoting: a membership plan, a course, an event, a cohort, or Uniklife
  itself. A partner **applies per offer** and staff approve — the piece the
  draft was missing, and the thing that stops a general "join once" scheme from
  putting a ₹35,000 cohort in front of someone who has never seen it. Only an
  approved enrolment earns.
- **Balances are derived, never stored.** `affiliate_balances` is a view over
  the ledger. A cached balance column is a number that can disagree with the
  truth, and the disagreement is always discovered after the payout.
- **Attribution is decided at checkout, not at capture.** The code travels with
  the checkout request, is resolved against a live partner with an approved
  enrolment and a buyer who is not the partner, and is stamped onto the payment.
  Capture then reads a decision the platform already verified — which is why it
  can afford to be strict, and why a stale referral link can never fail a
  purchase.
- **Affiliate links stopped being dropped on arrival.** Links pointed at real
  pages, but only `/signup` ever read `?ref=` out of the URL. A partner could
  send someone to the exact page they were selling and earn nothing. Capture is
  now mounted once in the root layout and covers every route.
- **Recurring commission actually recurs.** An offer can promise "20% for 12
  months"; the first design paid only the first payment, because a renewal is a
  fresh checkout months later from a browser whose stored code has expired. The
  relationship is now remembered rather than the click, with the window measured
  from the FIRST credited payment so renewing cannot extend it.
- **India's rules are in the schema, not in a policy document.** Section 194H
  TDS is recorded per payout with its rate and reason (2% past ₹20,000 in a
  financial year, **20% with no PAN on file** — the one that costs a partner
  most and is easiest to forget), deducted on commission excluding GST per CBDT
  Circular 23/2017. GSTIN is a field from day one because its presence changes
  what is paid. No 206AB non-filer check: those sections were omitted with
  effect from 1 April 2025.
- **One level, permanently.** There is no column for an affiliate's affiliate
  and the migration says there must never be one. Paying people to recruit
  earners is what the Prize Chits and Money Circulation Schemes (Banning) Act
  1978 exists to stop.
- `docs/AFFILIATE_MARKET_RESEARCH.md` — the research the numbers came from:
  commission bands by product type, why 12 months rather than lifetime, a
  60-day window, a ₹1,000 payout floor (the international $50 norm would mean a
  partner who sold two tickets never gets paid), and the India-specific tax and
  payout mechanics.
- **The admin console, rewritten against the new schema.** Six tabs in the order
  the work happens: **Offers** (what may be sold, and the full commission terms
  — percent or flat, recurring months, cookie and hold windows, landing path,
  **payment link**, whether an application is required, the eligibility note,
  and the swipe copy a partner sells with), **Applications** (the per-offer
  approval queue — who may sell what, approve or reject with a note the partner
  reads), **Partners**, **Ledger**, **Payouts**, and the old referral scheme.
  This is where staff answer the two questions the programme exists to answer:
  how much each thing pays, and what is required to sell it.
- **The commission field now argues its own case.** Beside the rate sits the
  band the research supports for that kind of offer — recorded course 30%,
  cohort 15%, membership 20%, event 10% or a flat amount per ticket — with the
  reason, a one-tap "use the suggested rate", and the rupee figure one sale
  actually hands the partner, because "20%" and "₹600" are not equally easy to
  sanity-check. Going over the band warns; over 50% is blocked in the form
  because the database refuses it anyway.
- **Recording a sale made through an external payment link.** Courses, events
  and cohorts are sold on a gateway the platform cannot see, so staff enter the
  partner code, the offer and what the buyer paid; the commission is computed in
  the database from the offer's own rate, and the gateway reference is what stops
  the same sale being credited twice.
- **TDS is surfaced before the money leaves, and never applied on its own.** The
  settle dialog shows the partner's PAN and GSTIN, what has been paid to them so
  far this financial year, and the suggested s.194H rate with its reason —
  **20% when no PAN is on file** in danger colours, since that is the deduction
  that costs a partner most and is the easiest to forget. The field starts at
  zero; a person presses "use this". Paying less than the suggestion is allowed
  and says so, because the figure recorded here is what the partner reconciles
  against their Form 26AS. Net payable after TDS is shown in full.

### Changed
- **The seeded catalogue is real.** The draft seeded six invented products — an
  export blueprint at ₹2,999, a ₹35,000 cohort, a ₹2,499 summit — none of which
  exist. A partner portal listing things nobody can buy is worse than an empty
  one, because the partner shares the link before finding out. Offers are seeded
  from `subscription_plans` instead, which is the only thing this platform
  currently sells: Pro and Max, the two active paid plans. Courses and events
  are deliberately not seeded — both exist, and every one of them is free today,
  so there is no sale to take a commission from.
- **Generated links go to pages that exist.** The draft emitted `/programmes`
  and `/checkout`; neither is a route in this app, so every cohort link and
  every payment link without an explicit URL was a 404.
- **A failed read no longer looks like an empty programme.** The old console
  destructured every response and checked none of them, so a permission error
  and "nobody has joined" rendered identically — an empty table. The read now
  returns its first error, the console says so at the top, and it blanks its own
  KPIs to dashes rather than printing zeros that read like facts.
- **The two systems stopped being averaged together.** The old console's
  headline figures were affiliate numbers `||` old-referral numbers — one of
  them was literally "affiliate GMV, or failing that the old paid total times
  three" — which produced a number nobody could reconstruct or defend. Affiliate
  KPIs are now only affiliate rows; the old referral scheme keeps its own tab
  with its own totals, still fully administrable because it is the only
  attribution that has ever actually paid anyone here.
- **The ledger no longer implies a credit can be edited.** Staff cannot change
  the amount on an existing credit, deliberately, so the console offers no
  pencil: a wrong credit is reversed with a required reason and a corrected
  entry is recorded, prefilled from the row that was reversed. Both rows stay.
- **An offer's slug is locked once it exists.** `saveOffer` upserts on the slug,
  so editing that field would have quietly created a second offer rather than
  renaming the first — while every link a partner had already shared kept
  pointing at the old one.
- **The member-facing portal, rewritten against the new schema.** `/refer` was
  still talking to the old shape — a dashboard loader, `affiliate_campaigns`,
  `pending_balance_inr` — none of which exists any more. It now renders whichever
  of four states the member is actually in: **not joined** (the offer catalogue
  as the pitch, with what each offer would really pay, and one join action —
  offers load even signed out, so the case is made with real numbers rather than
  a promise), **under review** (said plainly, with the team's note, and none of
  the earnings furniture, because zeros beside "your earnings" read as a broken
  page rather than an empty one), **suspended or rejected** (the same treatment
  with the reason staff recorded), and **active** — the working portal: apply or
  activate per offer, the share link and the payment link, WhatsApp swipe copy,
  the ledger and payouts.
- **"Milestones & Perks" was deleted rather than ported.** It promised ₹1,000 at
  five activations, ₹5,000 at twenty and ₹15,000 at fifty, in hardcoded JSX,
  matching no table, no rule and no code anywhere. A partner portal that shows
  money the platform has not agreed to pay is worse than no portal.
- **The ledger now explains why money is not spendable yet.** Each pending credit
  carries the date its refund window closes ("clears on 8 Oct 2026"), so an
  available balance of ₹0 beside a list of credits reads as a hold rather than a
  bug. Approved, paid and reversed rows each say what they mean, and a reversed
  commission is struck through instead of quietly disappearing from the total.
- **The payout panel says what actually leaves.** Available balance against the
  ₹1,000 floor, the destination form (UPI or bank, plus PAN and an optional
  GSTIN) with the reason the PAN matters, and a history showing the TDS
  deducted, its rate, and the net that reached the partner.
- **One page load now makes one read of the programme.** `/refer` renders the
  portal and three rail cards, and each of the four called the loader for itself
  — four identical round trips per page load, and four snapshots that could
  disagree with each other, so the rail could still say "not joined" seconds
  after the portal said "pending". All four now share `useAffiliateHome`, which
  joins an in-flight request rather than duplicating it, caches per member, and
  pushes a fresh snapshot to every subscriber when the portal joins, applies to
  an offer, saves payout details or requests a payout.
- **Two dead rail modules removed.** `InviteLinkModule` and
  `InviteProgressModule` were registered but referenced by no rail plan, and the
  second walked through the same invented milestone ladder.
- **A link is only ever shown when it would earn.** Every URL comes from
  `offerLink`/`offerPaymentLink` and only on an approved enrolment; an offer the
  partner cannot promote shows what state it is in and what happens next, not a
  link that would credit nobody.
- **The Expo app's half, rewritten to the same contract.** `mobile/lib/affiliates.ts`
  was still reading `pending_balance_inr` off `affiliate_partners` — a column
  that no longer exists — calling the dropped `get_or_create_affiliate_partner`,
  listing `affiliate_campaigns`, and INSERTing payout rows straight from the
  client, which the new column grants revoke outright. Every one of those was a
  silent failure on a device: a partner would have seen a working screen showing
  ₹0 forever. It now mirrors the web layer function for function and type for
  type — `loadAffiliateHome`, `joinAffiliateProgramme`, `applyToOffer`,
  `savePayoutDetails`, `requestPayout`, `offerLink`, `commissionLabel`,
  `estimatedEarning`, `shareCopy` — so the two can be read side by side, with
  the browser-only parts swapped for the app's storage layer.
- **The app's `/refer` screen is now two programmes, not one blended one.** It
  had been rendering affiliate campaign cards inside the invite-and-earn ledger
  and showing an affiliate balance under the heading "available balance" beside
  invite rewards, so a member could not tell which pot a number came from or
  which rules applied to it. A switch at the top of the screen now picks one:
  **Invite friends** (the original scheme — milestones, invites, rewards,
  rankings, all untouched, and still the only attribution that has ever fired)
  or **Affiliate partner** (offers, commissions, payouts). Nothing below the
  switch is shared — separate hero, separate tabs, separate totals — because a
  single "earnings" figure spanning both would be true of neither.
- **The app says why a balance is ₹0 while credits are sitting there.** Each
  pending commission carries the date its refund window closes ("clears on
  8 Oct 2026"), and the ledger explains the hold in words rather than leaving
  the partner to reconcile two numbers that look contradictory.
- **Apply and Activate are different words in the app too.** An offer with
  `requires_application` opens a short pitch sheet; one without it activates on
  a single tap and the button says so, rather than making a partner wait for an
  approval that was never going to be asked for.
- **A tapped invite link now records both kinds of credit.** `/i/<code>` only
  ever parked the old referral code. The same string is very often also an
  affiliate code — `affiliate_join` deliberately reuses a member's existing
  referral code so links already in circulation keep working — so the landing
  screen now also remembers the affiliate attribution and records the click
  through `affiliate_track_click`. The two are stored under separate keys
  (`ub-ref-code` and `ub-aff`) and each side no-ops when the code is not its
  own; one key holding both is how a signup bonus quietly becomes a sales
  commission.

### Released
- **Release 1.2.37 (139)** — the affiliate programme on mobile, published to R2
  and offered to every device below 139. The web is deployed to Cloudflare, and
  migrations 0162-0168 plus the checkout, webhook, verify-payment, ai-gateway,
  admin-ops, api-gateway, storage, integrations and integrations-dispatch edge
  functions are live.

### Verified
Against the live database, with every test row deleted afterwards and the
cleanup asserted:

| Rule | Result |
|---|---|
| A pending payment credits nothing | refused |
| A successful ₹4,999 payment at 20% | ₹999.80 |
| Capturing the same payment twice | one credit |
| A pending credit is drawable | no |
| Approving makes it drawable | yes |
| A partner buying through their own link | refused |
| An unapproved enrolment | earns nothing |
| A refund | removes the money again |
| A renewal carrying no code | pays the original partner |
| A renewal past 12 months | pays nothing |
| A suspended partner | earns nothing further |

### Database
- `0161_affiliate_system.sql` — **emptied to a no-op.** It was committed but
  never applied, and its table names collide with the replacement, so
  `create table if not exists` would have silently won the race on a fresh
  database and left the exploitable shape behind. A migration that is dangerous
  only depending on the order it runs in is worse than one that is simply gone.
  Kept as a numbered file so the sequence has no hole and the reasoning is
  findable.
- `0162_affiliate_programme.sql` — schema, RLS, column grants, balances view. **Applied.**
- `0163_affiliate_functions.sql` — join, apply, click, resolve, capture, payout, staff actions. **Applied.**
- `0164_affiliate_seed_membership_offers.sql` — offers from real plans. **Applied.**
- `0165_affiliate_recurring.sql` — renewals pay the original partner. **Applied.**
- `0166_affiliate_commission_cap.sql` — an optional rupee ceiling per conversion. **Applied.** Course prices on one Indian platform span ₹499 to ₹3,00,000, so a percentage with no bound means one fraudulent high-ticket sale can owe more than a month of real commission, and the ledger will be perfectly correct about it. Where the cap bites, the reason is written onto the credit, so a partner paid less than the headline rate has the answer on the row.
- `0167_affiliate_payout_tax_fields.sql` — settlement now stores the TDS rate that was actually chosen, and any GST component. **Applied.** 0162 added both columns with a comment explaining why the rate must be recorded per payout; 0163 then wrote neither, leaving the console to infer a rate back out of the amount. That inference cannot tell "0% because under the ₹20,000 threshold" from "0% because nobody entered anything". The old five-argument signature is dropped rather than left callable.
- `0168_affiliate_partner_stats.sql` — a partner can see their own click counts. **Applied.** Click rows stay staff-only because they carry a visitor key, but without any click number a partner cannot tell "nobody opens my link" from "people open it and do not buy", and those have opposite fixes. The function returns aggregates and never rows.
- Edge functions `checkout`, `payments-webhook` and `verify-payment` **deployed**
  — checkout resolves and stamps the partner; both confirmation paths capture,
  and either firing is safe.

### Key files
- `src/lib/affiliates.ts` — member data layer, links, share copy, attribution
- `src/lib/affiliates-admin.ts` — staff data layer, including the advisory TDS rate
- `src/components/growth/affiliate-capture.tsx` — reads `?ref=` on every route
- `src/components/growth/growth-screen.tsx` — the partner portal, rebuilt around the three questions a partner actually arrives with: what can I promote, what have I earned, when do I get paid
- `src/lib/use-affiliate-home.ts` — one cached read per page. `/refer` was making four identical round trips, because the screen and each of three rail cards loaded the dashboard independently, and they could disagree with each other on screen
- `src/components/admin/referrals-admin.tsx` and companions — the staff console: offers, applications, partners, ledger, payouts. The old invite-and-earn scheme is kept in its own clearly-labelled section rather than blended into shared totals, which is what the previous console did with `||` fallbacks and produced numbers nobody could explain
- `src/components/admin/referrals-admin.tsx` — the console: KPIs, six tabs, the
  ledger and payout dialogs (rewritten from 1,532 lines)
- `src/components/admin/affiliate-offer-modal.tsx` — the offer editor and the
  commission-band guidance
- `src/components/admin/affiliate-bits.tsx` — shared tones, offer-kind metadata
  and bands, the financial-year helper, the decision-note dialog
- `src/components/admin/legacy-referrals.tsx` — the old invite-and-earn scheme,
  loading and failing on its own
- `src/components/growth/growth-screen.tsx` — the member portal (rewritten): the
  four partner states, per-offer apply/activate, ledger and payouts
- `src/lib/use-affiliate-home.ts` (new) — the one shared read of the programme,
  and the ₹1,000 payout floor mirrored from `affiliate_request_payout`
- `src/components/layout/rail-modules.tsx` — three affiliate rail cards on that
  one read; the two dead invite modules removed
- `src/components/layout/right-rail.tsx`, `src/lib/rail.ts` — module registry and
  the `/refer` rail plan
- `mobile/lib/affiliates.ts` — the app's data layer (rewritten): offers,
  balances from the view, join/apply/payout RPCs, links, share copy, and the
  `ub-aff` attribution helpers on the expo-sqlite storage layer
- `mobile/app/refer/index.tsx` — the app's screen (rewritten): the programme
  switch, the old invite tabs kept intact, and the affiliate portal's offers,
  commission ledger and payouts
- `mobile/app/i/[code].tsx` — the invite landing, now recording the affiliate
  click alongside the referral code

---

## 2026-09-09 — The marketplace is gone, and members stop measuring themselves

### Added
- **Market research for the affiliate system we are about to build.** Before writing any of it, a survey of how affiliate programmes actually work for courses, coaching, memberships and event tickets — twelve platforms' published terms (Teachable, Thinkific, Kajabi, Podia, Circle, Skool, LearnWorlds, Systeme.io, GoHighLevel, Graphy, Exly and the course marketplaces), plus the India-specific money and legal mechanics that decide whether we can pay a commission at all.

  The findings that change the design: pay **12 months, not lifetime**, on memberships — the two operators with the most data, Kajabi and Circle, have both moved off flat lifetime onto a bounty plus a rolling-window ladder, and an Indian membership at ₹1,000–5,000 a year cannot carry a permanent haircut. Commission bands differ by what the product costs us to deliver, so a recorded course (30%) and a cohort with mentor hours (15%) and an event ticket with a venue behind it (10%) cannot share one number. Attribution is last-click on a 60-day cookie, but the cookie is the weak leg in India — WhatsApp browsers and app handoffs lose it — so the referral is also bound to the user row for 90 days and to a referral code that survives everything.

  The India section is the part that constrains the build rather than informing it. Commission is TDS at 2% under s.194H once one affiliate crosses ₹20,000 in a year, 20% without a PAN, deducted on the amount excluding GST; 206AB was omitted last April so there is no filing-status check to write. Affiliates with a GSTIN invoice us commission plus 18% and unregistered ones do not, which has to be a field on the affiliate from day one. And **no second tier**: paying anyone for recruiting other affiliates walks into the Prize Chits and Money Circulation Schemes (Banning) Act, which state enforcement material explicitly reads onto "referral marketing" front-ends. Payouts go over RazorpayX on UPI, verified by reverse penny drop, which also hands us a bank-verified name to match against the PAN.

  Six questions are left open rather than guessed at — chiefly whether our affiliates need compulsory GST registration as agents (practitioner opinion is genuinely split) and whether commission comes out of the creator's share or ours.

### Key files
- `docs/AFFILIATE_MARKET_RESEARCH.md` (new)

### Fixed
- **Posting a requirement failed outright, and the button to start one opened an empty box.** Two separate breaks on the same path, both in the store.

  The write: `persistPostToSupabase` inserted an `rfqs` row first and then set `posts.rfq_id` to its id. 0151 dropped the table *and* the column, so PostgREST rejected the post insert for naming a column that does not exist — the requirement was never created at all, and the only sign was a toast about saving "to marketplace". One insert into `posts` now, exactly like every other kind. `post_kind` deliberately keeps its `requirement` member: the kind says what the post is about, not what it used to be attached to.

  The route in: `SHEET_TYPES` still redirected `requirement` away from the composer to its own focused sheet — and that sheet was removed with the marketplace, so "Say what you need" opened a modal with nothing in it. Requirement is composed in the ordinary composer again, which still has the form for it.

  What a requirement carries has changed with it. Quantity, budget, city, category and deadline were columns on the `rfqs` row and are now written into the post body, because `posts` has one field for what the author wrote and anything not in it is lost on the next refresh. Nothing renders an "rfq" attachment any more, so the local attachment object went too rather than showing chips that vanish on reload.

- **The store still held four collections nothing could ever fill.** `products`, `rfqs`, `compare` and their hydration survived the marketplace removal, so components subscribed, got `[]`, and drew a confident empty state for a feature that does not exist — "0 products", a catalogue card with an Add button, an AI brief that matched a dead RFQ list against a dead catalogue. State, actions, selectors, types and hydration are gone: `toggleCompare`/`clearCompare`, `updateProduct`/`removeProduct` and their remote writes, `respondToRfq` (which inserted into `quotes` and bumped `rfqs.quote_count`), `persistProductToSupabase`/`persistProductMedia`, `sendProductCard`, `parseClosesAt`, `BusinessMetrics.productCount`, and the `compare` key in the persisted UI snapshot. `hydrated` keeps only `businesses`, its one real reader.

  Kept on purpose: **business catalogues** (`catalogue_items`, 0153) — the replacement, fetched by the business page and never in the store; **requirement posts**; **bookmarks**, which have always been local storage; and `sendEnquiry`, a plain contact action that never touched either dropped table.

  The `product` create type stays in `CreateType` because roughly thirty call sites route through it, but it no longer writes anything — it says where products live now instead of filing a row into a table that was dropped.

- **Key files:** `src/lib/store.ts`; consumers updated to match — `src/components/profile/profile-screen.tsx` (product stat tiles, catalogue card, `profileCompletion`), `src/components/business/business-profile.tsx` (product count in the header stats, dead Overview props), `src/components/layout/rail-modules.tsx` (the AI brief matches requirement posts against the business category now), `src/components/layout/overlays.tsx` (compare bar), `src/components/messages/chat-composer.tsx` (product attachment row), `src/components/ai/ai-screen.tsx` and `src/components/feed/home-screen.tsx` (dead subscriptions). No migration.

- **Every search asked for a table that no longer exists, and every result set could still hand back a 404.** The client half of the same wound 0158 fixed in the database. `liveSearch` fired a `products` query inside its `Promise.all` on every keystroke, so each search made one guaranteed-failing request, and the command palette's instant local results built `/product/<id>` links from the store. Removed the products query, its result mapping, the `product` member of the search-kind union and everything keyed by it (group label, icon, kind gate, `searchKindFromGroup`), plus the palette's `storeProducts` subscription and its always-empty "Products" category tab. People, businesses, communities, events and courses search exactly as before. Business catalogues and requirement posts are untouched — a catalogue item is reached through its business, and `requirement` is still a live post kind.

- **The moderation queue streamed a dropped table, and offered staff links into a deleted page.** `fetchModerationItems` selected from `products` and `product_media`, joined `businesses` to name the seller, and gave each product row an `href` of `/product/<slug>` — a page removed with the marketplace. Staff opening Moderation got a failing request and, when rows did arrive, review links that 404. The `product` kind is gone end to end: the queries, the row mapping, the `ModKind` member, the `Products` filter tab and kind badge in the admin, the review-flow icon map, and the realtime channel that subscribed to changes on the dropped `products` table. `productsWithMedia` comes off the analytics type to match what `moderation_analytics` returns after 0158. Posts and requirements moderate as they did.

- **Three more places still built `/product/…` links for a route that was deleted.** A dead link is worse than no link, so each was pointed at something real or dropped:
  - `business-card.tsx` kept a `productPath()` helper (plus a product icon map and price-unit/MOQ labels) left over from the `ProductCard`/`RfqCard` it used to sit beside. Nothing in the card renders a product row any more, so the helpers and their now-unused imports are deleted rather than re-pointed — there was no link to keep honest.
  - **For You** recommended catalogue items straight to `/product/<slugified title>`. The product pick is gone rather than re-pointed: the only honest destination left is the owning business, and the directory picks in the same list already recommend those businesses on their own merits — the same profile twice, once under a product's name, is noise rather than a second lead. The `product` recommendation type and its store subscription go with it (the store's product slice is being removed in parallel, so nothing could feed it anyway).
  - `app-content.tsx` still computed a wide, rail-free desktop layout for `/product` and `/product/...`. That branch can never match; removed, and the width expression simplified to the LMS/manage cases that remain.

- **Unik AI knew nothing about the member asking, and said so to nobody.** `ai_member_context` — the one call that hands the assistant this member's real profile, businesses, network, inbox and engagement — read `products`, `rfqs`, `quotes`, `product_enquiries`, `businesses.rating` and `businesses.review_count`. 0151 and 0155 dropped all six. Postgres records no dependency between a function and the tables named inside its body, so both migrations succeeded and left the function raising `relation does not exist` on its first statement, for every member, on every question. The ai-gateway edge function treats a failed snapshot as "no context" and carries on, so there was no error anywhere: the assistant just went back to generic advice, which is exactly the behaviour it was built to stop. Same cause as `ai_platform_search`, fixed in 0156 earlier today.

  Migration **0157** rebuilds it from the 0113 definition with those six references removed and the `catalogue`, `my_rfqs`, `matching_open_rfqs`, `quotes` and `enquiries` keys dropped from the returned snapshot. Everything else is byte-identical. The keys are removed rather than emptied — an empty `quotes: {}` invites the model to say "you have no quotes", a claim about a feature that no longer exists.

  The catalogue is deliberately **not** re-pointed at `catalogue_items`. 0153's shopfront has a name and photographs, no price and nothing to quote; feeding it through a key the prompt still described in trading terms would put the wrong vocabulary straight back into the assistant's mouth. Giving Unik AI the new catalogue is its own piece of work.

- **Five more functions had the same wound, found by reading every function body in the migration tree rather than waiting for the next report.** Migration **0158**:

  - **`entitlement_live_count` — the worst of them, and the least visible.** `resolve_user_access` calls it once per feature key in the member's plan, and `business.catalogue` is still a plan entitlement, so its `from public.products` aborted the whole call — for every signed-in member, on every plan resolve, on both clients. Not a dashboard: the function that answers "what is this member allowed to do". It counts `catalogue_items` now, which is what replaced products, so the entitlement keeps meaning what it always meant instead of being dropped and silently uncapped.
  - **`admin_overview_kpis`** — the admin Platform overview. Four of its ~55 metrics counted products, RFQs and quotes, and one failing subquery fails the entire `jsonb`, so the page showed nothing at all.
  - **`admin_analytics_kpis`** — the admin Analytics page, same shape, one metric (`rfqs`).
  - **`moderation_analytics`** — the moderation dashboard. Its content CTE union-alled posts with `rfqs` and `products`; posts are now the only member content there is to moderate, so it is a plain select. The media counts lose `product_media` and the `productsWithMedia` key.
  - **`seo_changed_urls`** — feeds `seo_ping_indexnow`, so **nothing has been submitted to IndexNow since 0151**, including businesses, profiles and posts, which were all fine. One dead section stopped the whole sitemap ping. The `/product/<slug>` branch and its watermark row come out.

  Removed keys are removed, not zeroed: `products_total: 0` on an admin dashboard is a lie that reads as a measurement, while an absent key makes the client render an em-dash.

- **0155 tried to drop two rating rollups and named neither of them correctly.** It ran `drop function if exists public.reviews_business_rating()` and `public.reviews_course_rollup()` — those are the *trigger* names from 0020 and 0069, not the function names. `if exists` made both statements succeed in silence, so `refresh_business_rating_from_reviews()`, `trg_course_review_rollup()` and `recompute_course_rating()` are all still installed, still writing to `businesses.rating` and `courses.rating`, columns 0155 itself dropped. Removed under their real names in **0159**.

- **The feed was empty for everyone, and had been since the marketplace came out.** Migration 0151 dropped `posts.product_id` — the column, not just the table it pointed at. The feed query still named it, so PostgREST answered `400: column posts.product_id does not exist`; the fallback query named it too, so that failed identically. Both paths returned nothing and the feed rendered zero posts.

  Confirmed against the live database rather than reasoned about: the old select returns 400, the same select without that column returns rows. Nothing writes a product link any more either — the composer lost its product kind with the marketplace — so the column reference, the attachment hydration that read it, and the `item` type it filled all come out. A type nothing can populate is a promise the code cannot keep.

  This one is mine: removing `rfq_id` from these selects earlier today, I left `product_id` in place, so the query stayed broken.

- **The reputation score silently lost 14% for everyone.** Having found one query against a dropped column, I checked every table the app still reads. The leaderboard counted rows in `products` — also dropped by 0151 — so its Marketplace pillar, worth 0.14 of the score, contributed zero for every member. It counts `catalogue_items` now, which is what replaced products, and is labelled **Catalogue** because that is what it measures. No `deleted_at` filter: that column does not exist on the new table, and asking for one is precisely the 400 that emptied the feed.

  Also removed: `fetchProductsForBusiness` and `DirectoryProduct` in the mobile lib — no callers, and both read tables that are gone.

  Checked and **not** a bug: saved posts. `saved_posts` is dropped too, but bookmarking has always been local storage, so nothing read it.

### Changed
- **One icon family across web, Android and iOS.** The apps were drawing from three sets at once — `lucide-react` on the web, `lucide-react-native` and `reicon-react-native` in Expo — so the same idea arrived in a different hand depending on which screen you were on. Everything is Ionicons now.

  **Nothing hard-codes a colour, which was the requirement.** Every glyph paints `currentColor` on the web and takes its `color` prop on mobile, so an icon is whatever colour the thing around it already decided: muted in a quiet row, brand when active, danger on a destructive control, and correct in both light and dark mode without a second definition. A `grep` for a literal hex across the icon code returns nothing.

  **No call site changed.** Rather than edit 177 web files and rewrite every mobile import, each glyph is re-exported under the exact name it already had, taking the same props — `size`, `className`, `strokeWidth`, `fill` — so the migration is one import path. Web sizing arrives as `width`/`height` attributes exactly as Lucide did, which is why 1,503 existing `size-*` classes still win: a stylesheet rule beats a presentational attribute. `strokeWidth` is accepted and ignored, because an Ionicons glyph carries its own stroke.

  Names were resolved against the installed glyph set rather than guessed — 257 on the web, 170 on mobile — so a typo fails the build instead of shipping as a blank square. 115 of the web names have no same-named Ionicon and were mapped by hand.

  Verified by rendering, not just by compiling: the homepage serves **153** Ionicons, every one of them `fill="currentColor"`. The only 24×24 SVGs left are the three hand-drawn marks (the logo and the AI glyph), which were never icon-set glyphs.

- **The marketplace is off the Explore page, on both platforms.** The web Explore screen still offered a "Marketplace — Products & quotes" destination tile pointing at a deleted route. Mobile had already lost the tile but was still shipping the artwork: five illustration ids (`marketplace`, `list-sell`, `find-supplier`, `post-requirement`, `rfq-live`), their hand-drawn SVGs, their palette entries and two WebP assets, with `ILLUSTRATION_CONFIG.marketplace` serving as the fallback for *any* unknown id — so the removed feature's amber was the default colour of the whole set. The fallback is the directory now.

### Removed
- **Twenty-two functions that had nothing left to act on.** Migration **0159**. `drop table ... cascade` removes the triggers *on* a table and the policies *over* it, never the functions that merely name it, so the whole quoting lifecycle survived 0151 intact and uncallable. Eleven of them were still granted to `authenticated`, which means the API went on advertising `accept_quote`, `send_quote`, `update_my_rfq`, `create_business_enquiry` and the rest as callable RPCs — a menu of guaranteed 500s in the shape of a working marketplace.

  Dropped: the nine RFQ/quote RPCs, the two enquiry RPCs, eight trigger functions whose only trigger was on a dropped table (`trg_notify_quote`, `trg_notify_quote_status`, `enforce_max_featured_products`, `tg_entitle_rfq/quote/product/enquiry/review`), and the three rating rollups 0155 missed. No `cascade` anywhere: if something still depends on one of these, the migration should fail and say so, which is the exact failure mode that produced this clean-up.

### Changed
- **Unik AI's prompt stopped describing data it will never be handed.** `supabase/functions/ai-gateway/index.ts` told the model the snapshot contains "catalogue, RFQs, quotes", offered "your 3 open RFQs" as the model example of citing a real figure, and asked it to prefer the member's "product titles". After 0157 none of that is in the snapshot, so those lines were instructions to look for something that is not there — and an example of a fact to state is the fastest way to get that fact invented. The grounding lines now name what the snapshot actually holds (profile, businesses, network, inbox, posts, engagement, learning), RFQ comes out of the do-not-translate term list, and the directory link-card builder loses its `products` and `rfqs` loops — one of which linked to `/marketplace`, a route that no longer exists. `EntityRef` loses the `product` and `rfq` members.

- **The homepage stopped selling the feature that was removed.** An earlier pass took the word "marketplace" out of the landing copy but left the pitch intact: the hero still opened "Post what you need. / Get real quotes.", the rail walked through posting a need and comparing responses, and a whole section laid out two transaction lanes ending in an accepted quotation. Wording changed, promise unchanged — the most-indexed page on the domain was still advertising a product that no longer ships.

  The page now leads on what Uniklife actually is: **"Verified businesses. / Real relationships. / *Run business better.*"** — a GST-verified MSME directory searchable by trade and district, a feed, district clubs, events, courses, messaging and Unik AI.

  - **The deal-lane section is off the page**, and the dark **Network flow** band (discover → connect → collaborate) takes its slot. That block already existed and was already wired through the renderer and the admin builder, but had never been placed — which also meant the hero's scroll cue pointed at `#network-flow`, an anchor no rendered section owned. It resolves now. Block count and the four full-bleed/column runs are unchanged, so the page keeps its rhythm instead of showing a gap.
  - **The `dealFlow` block type is gone entirely.** It was first kept as a retired no-op so that a layout saved before today would not lose a block at normalisation. That left the admin builder still offering "Deal lanes", which is an invitation to put buyer and supplier lanes back on a site that has neither — and the renderer strapped those lanes with fixed role labels regardless of their content. `normalizeLayout` already drops block types it does not recognise, so an old saved layout loses that one section and keeps everything else. The type, its content shape, its default copy, its normaliser arm, its admin editor and the `DealFlow` component all come out.
  - **The hero mock was redrawn.** It read "Requirement / Quotations / Roadmap" over a packaging brief — a screenshot of the removed feature, in divs. Same structure, proportions and element count; it now shows a verified profile in the directory.
  - Swept the rest of the same file for the same problem: the "why" card promising buyers with a quantity and a closing date, an owner-outcome card titled "Get quotations", the workspace spec sheet, the Unik AI grounding claim ("your open requirements, your quotations"), the messaging card, the app push examples, and a stat counting "dated stages in every deal".

  **The landing checker was re-pinned** to the page as it now ships: 19 blocks, 6 feature presets, 4 nav links, and the new hero headline. It had been asserting the pre-removal page and failing 9 of its own checks before this session even started, which is a checker that reports nothing. It passes.

- **Messages moves to the top bar; Clubs returns to the bottom.** Four tabs: **Feed · Learning · Clubs · Profile**.

  - **Messages sits beside notifications now**, the Instagram arrangement: the two things you *check* together up there, the bottom bar for the places you *go*. The screen moved from `app/(tabs)/messages.tsx` to `app/messages.tsx`, which keeps the URL `/messages` exactly as it was — a group in parentheses adds no path segment, so the move is invisible to every link that already pointed there.
  - **Search left the top bar.** Explore owns a search field of its own, and two entry points opening two different result surfaces was always a choice nobody wanted to make.

### Database
- `supabase/migrations/0157_ai_member_context_without_marketplace.sql` — rebuilds `ai_member_context`. **Not pushed.**
- `supabase/migrations/0158_functions_without_marketplace.sql` — rebuilds `entitlement_live_count`, `admin_overview_kpis`, `admin_analytics_kpis`, `moderation_analytics`, `seo_changed_urls`; deletes the dead `seo_index_state` row for `products`. **Not pushed.**
- `supabase/migrations/0159_drop_orphaned_marketplace_functions.sql` — drops the 22 orphaned functions. Independent of 0157/0158 and safe to hold back. **Not pushed.**

### Key files
- `supabase/migrations/0157_ai_member_context_without_marketplace.sql`
- `supabase/migrations/0158_functions_without_marketplace.sql`
- `supabase/migrations/0159_drop_orphaned_marketplace_functions.sql`
- `supabase/functions/ai-gateway/index.ts` — **needs redeploy**; the prompt and link-card changes ship with the function, not with the migrations.
- `src/lib/search.ts`, `src/components/layout/command-palette.tsx` — products out of global search and the palette.
- `src/lib/moderation-queue.ts`, `src/components/admin/moderation-admin.tsx`, `src/components/admin/moderation-review.tsx` — the `product` moderation kind, end to end.
- `src/components/business/business-card.tsx`, `src/components/recommend/recommend-screen.tsx`, `src/components/layout/app-content.tsx` — the last three `/product/…` link and layout sites.
- `src/components/ui/icons.tsx` — **new**, generated: 255 Ionicons under their old Lucide names. `src/components/ui/icon.tsx` is not a file; the icons ARE the module.
- `mobile/components/ui/app-icon.tsx` — the mobile half: Ionicons resolved first, 170 named exports, and seven glyph reassignments so no two icons on one screen draw the same shape.
- `src/components/explore/explore-screen.tsx`, `mobile/components/ui/explore-illustrations.tsx` — Explore, both platforms.
- `src/lib/notice-links.ts` — notifications for removed entities stop being counted as tappable.
- `src/lib/plans.ts`, `src/components/marketing/conversion-sections.tsx` — the pricing matrix stopped quoting a quotation allowance.
- `src/lib/integrations.ts`, `supabase/functions/_shared/integrations.ts` — the public API stopped offering scopes and webhook topics for routes it no longer serves.
- `scripts/landing-check.mts` — re-pinned, and passing for the first time in a while.

### Deployed
Everything above is live. The repairs were the point — until they ran, the bugs
they fix were still happening to real members.

- **Migrations 0156–0159 applied** to `tbajavepfxxgncnfunvz` via the Management
  API, one file at a time. Each was verified by calling the function afterwards
  rather than by trusting that the DDL succeeded:
  - `resolve_user_access` now returns for a real member. This is the one that
    mattered: `entitlement_live_count` was counting a dropped table, and a
    single failing subquery aborts the whole call, so **every signed-in member
    on web and mobile was failing to resolve their plan and feature limits**.
  - `ai_platform_search` returns its four surviving groups (businesses,
    events, courses, communities) and no longer names products or RFQs.
  - `ai_member_context` returns its ten surviving keys.
  - `seo_changed_urls()` returns 125 URLs, so IndexNow has something to submit
    again — it had submitted nothing since 0151.
  - `admin_overview_kpis`, `admin_analytics_kpis` and `moderation_analytics`
    reject an unprivileged caller at their staff guard, which is correct; their
    installed source was read back directly to confirm the bodies are clean.
  - All 22 orphaned functions from 0159 are gone, and no dropped table remains
    in the schema.
- **Six edge functions redeployed:** `ai-gateway`, `admin-ops`, `api-gateway`,
  `storage`, plus `integrations` and `integrations-dispatch` — the last two
  because they share `_shared/integrations.ts`, whose scope list changed. The
  public API's business routes had been returning **400** until this shipped.
- **One live config row, which no code change could have fixed.** The feed
  showcase's first card was artwork-only, badged MARKET, enabled on desktop,
  mobile web and the Expo app, and pointed at `/marketplace`. A saved
  `system_settings` row overrides the shipped default, so replacing the default
  did nothing. The card is **disabled** rather than deleted — the image is a
  custom upload that only this row references — and its href and kind were
  repointed at the directory so it cannot 404 if anyone re-enables it.
- **The web is deployed** to Cloudflare Workers (`npm run cf:deploy`, opennextjs).
  There is no CI here, so pushing to Git deploys nothing — the two are separate
  steps and it is easy to believe a push shipped something. Verified on the live
  domain rather than the workers.dev URL: `unikbiz.com` serves 153 Ionicons, zero
  mentions of the removed feature, and `/marketplace`, `/product/…` and `/rfq/…`
  all return 404. The sitemap and `llms.txt` no longer publish a single URL that
  404s, which they had been doing to crawlers since 0151.
- **Release 1.2.36 (138)** built and published to R2 at
  `app/android/unikbiz-1.2.36-138.apk`, and the in-app update manifest points
  at it. Build ordering was checked before publishing (source 19:27 < bundle
  19:49 < APK 19:50), and the Ionicons font was confirmed present in the APK by
  matching its byte size, because resource shrinking renames fonts and the name
  alone proves nothing.

  The release notes shipped mojibaked — a PowerShell here-string double-encoded
  every bullet and em dash — and were repaired by rewriting that one field
  through a UTF-8 `.sql` file. The existing note warning about exactly this was
  there to be read and was not read.

### Still open
- **A product decision, not a repair:** the `product.create` and
  `surface.products` flags, `product_posting_enabled()` and the
  `business.catalogue` entitlement rows all still exist and read surviving
  tables. Nothing is broken; they simply describe a feature that is gone.
- **Legal wording to review.** Removing Terms §5 also removed its "the sale
  contract is between buyer and seller, we are not a party" disclaimer.
  Catalogue listings and enquiries still exist, so someone should decide
  whether an equivalent clause is reworded back in rather than dropped.
- **The CLI migration ledger still records through 0111** while the database is
  at 0159, because the Management API writes no ledger row. `supabase db push`
  would replay forty-eight migrations, including the destructive 0151 and 0155.
  Keep applying files individually, or close the gap with
  `supabase migration repair --status applied`.

### Changed (earlier the same day)
- **Four tabs: Feed · Learning · Messages · Profile.**

  - **Home is "Feed".** Naming it for what it shows beats naming it for where it sits — and Explore is its other half, on the capsule at the top.
  - **Learning took the Clubs slot.** The LMS is what people come back to daily. Clubs is not gone: it keeps its route at `/communities`, and Explore, the community screens, the "up" target for a community and old promo cards all now point there, so nothing dead-ends. The screen body moved into `components/learning-hub.tsx`.

    The tab route **owns** `/learning` outright. Copying the Clubs pattern exactly would have been wrong: that works because `(tabs)/clubs` and `communities/index` are different URLs, whereas a group in parentheses adds no path segment — so a second `app/learning/index.tsx` would have collided with the tab on the same URL rather than sitting beside it. Every existing link to /learning (the course screen's "up" target, notifications, Explore, old promo cards) lands on the tab.
  - **The centre "+" is gone.** It was a fifth control duplicating the composer already at the top of the feed, and it cost the bar its symmetry to say the same thing twice.

  **The composer moved out of the tab group** to `app/create/post.tsx` rather than being hidden with `href: null`. The layout's own comment says `href: null` drops a route "from navigation" as well as from the bar — and if that is right, hiding it would have removed the only remaining way to post. As a pushed screen there is no ambiguity; the three entry points (feed composer, profile, community) point at `/create/post`.

  Profile is untouched, as asked.

- **The admin's Mobile-app editor matches the app again.** It still offered Clubs and Create toggles for tabs that no longer exist, and a "Create FAB" switch that controlled nothing. Published configs keep writing the legacy `explore`, `clubs` and `create` keys, so a device on an older build still reads a tab set its own version understands rather than losing a tab to a key it has never heard of.

### Fixed
- **The feed composer's RFQ chip opened a route that no longer exists.** `/create/requirement` went with the marketplace, and the chip was hidden only when the requirements surface was switched off — a switch that defaults **on**, so most people had a button that could only fail. It is an **Event** chip now, pointing at `/create/event`, which does exist.

### Changed
- **The lesson player, rebuilt.** It was one 1,200-line component holding transport, gestures, chrome timers and view code in a single scope, and it read like it: eight icon buttons crammed into the top-right corner — lock, fit, captions, speed, PiP, settings, share, fullscreen — every one of them one tap away. That sounds generous and lands as a toolbar. YouTube, Netflix and Hotstar all do the opposite: three regions, a handful of controls, everything else behind one gear.

  It is now four files with one job each — `player-core` (playback), `player-gestures` (touch), `player-chrome` (what is drawn), `native-cinema` (the things that are genuinely about the whole player). `lesson-player.tsx` went from 3,077 lines to 1,644.

  **The shape:** top is back · title · captions · settings; centre is prev · −10 · play · +10 · next; bottom is elapsed · scrubber · duration · PiP · fullscreen. Inline it thins further, the way an embedded YouTube player does — no metadata, no prev/next, no PiP. A 200pt-tall video cannot carry a toolbar. Everything taken out of the top row is in the settings sheet, one tap from where it always was.

  **The shortcuts:** single tap for chrome, double-tap either side to seek ∓10s (and again to keep adding, showing the running total), long-press for 2× while held, swipe up/down on the left for brightness and on the right for volume, drag horizontally to scrub with the time under your thumb. They moved from `PanResponder` to Gesture Handler, so touch is arbitrated on the UI thread instead of competing with segment parsing on the JS thread — the old scrubber stuttered during buffering for exactly that reason.

  Also added: a buffered-ahead track behind the played one, and the screen is kept awake while something is actually playing (a paused player holding the lock is a flat battery by lunchtime).

### Fixed
- **Minimising showed the controls inside the mini window.** On Android, picture-in-picture shrinks the *activity* — every React view goes into the little window with it. The player left its chrome mounted, so minimising produced a thumbnail with a play orb, a scrubber, a title bar and gradients baked into it, over a video you could then barely see. In PiP there is now exactly one child: the video.

- **Seeking backwards fought itself.** `player.currentTime = t` is a request, not an assignment: the player keeps emitting `timeUpdate` from where it still is until the decoder arrives, and every one of those was written straight into React state. Seeking forward hid it — the stale values were behind the target and were quickly overtaken. Seeking **backward** did not: ask for −10s and the next few updates still report the old, later position, so the scrubber snapped back to where it started and jumped again when the seek landed.

  A seek now records its target and ignores incoming times until the player reports within a second of it (or 2.5s pass, so a dropped confirmation cannot freeze the bar). Repeated taps accumulate from the pending target rather than each restarting from the last reported position.

- **Brightness moved the video, not the screen.** The swipe drove a black overlay at 75% opacity — it could not go brighter than the phone already was, and it dimmed the controls along with the picture. It now moves the actual screen brightness through `expo-brightness`, and restores what it found on the way out.

- **Gestures were dead in fullscreen on Android.** Fullscreen renders in a React Native `Modal`, and Gesture Handler does not reach into one without a root of its own — so the whole shortcut set would have been inert in the one place people most expect it. The modal now has its own `GestureHandlerRootView`.

- **The gesture object was rebuilt on every render**, because the handlers were inline arrows. Recreating a gesture while a finger is down loses the touch, so a scrub could die halfway through simply because a time update landed. The handlers are memoised, and the 2× flag lives in a ref so releasing a long press does not depend on state captured before the press began.

### Fixed
- **The grey band across the top of Clubs — and every other screen.** The status-bar glass reads one shared scroll value, but only Home ever *wrote* it. Scroll the feed, open Clubs, and the glass stayed at full strength over a page sitting at its top, with nothing on that screen able to clear it. It now returns to rest on every route change, so an arriving screen is responsible for its own scrim and nothing else. And because a screen that never publishes would then hold the scrim at rest while its content scrolled under the clock — the opposite failure — `GlassHeader` now mirrors its scroll value into the shared one, which covers every non-Home screen in one place.

- **Shading that appeared on Home "after some time" without touching anything.** Both Home panes are mounted at once and both are real scrollers, but they shared a single scroll handler and a single set of shared values. So the pane you were *not* looking at kept writing the header's chrome: leave the feed scrolled down, switch to Explore at its top, and the moment the feed emitted a scroll event — a row measuring, an image landing, the list windowing — the glass veil darkened over a page that had not moved.

  Each pane now owns its offset, and a worklet-side `activePane` check means only the visible one drives the chrome. Switching hands the chrome the incoming pane's **real** offset rather than zeroing it: zeroing claimed the arriving pane was at its top when it was not, so the glass came back clear over content sitting mid-scroll. The header is still always revealed on a switch, since one hidden by scrolling one pane must not stay hidden over the other.

### Removed
- **The Plan page is gone from the mobile app.** It priced a platform that is free — the billing panel, its usage meters, the payment history, the monthly/yearly cycle switch, the Plan tab and the plan pill on the settings identity hero. Settings is two tabs now: General and Security.

  Courses are still paid, so the two places that gate on a plan — enrolling from the course screen and from the Learning list — say what is needed and open `unikbiz.com/pricing`, rather than pushing at a settings tab that no longer exists. The free-access banner states its fact and is no longer a link into a screen that is gone.

### Added
- **The mobile app now matches the web build.** Everything the web lost or gained in this pass has been carried across, and the Expo app compiles for the first time since the marketplace was removed — it had been left with routes and libraries deleted out from under their consumers.

  - **Business settings — `/businesses/[slug]/settings`.** The mobile counterpart of the web page: two tabs, the business's own details (name, category, address, city, phone, email, about, **logo**, and a directory visibility switch) and the catalogue. Resolved through `resolveMyBusiness`, so opening someone else's link says "this is not one of your businesses" instead of rendering a form that fails on save.
  - **The catalogue, on both clients.** `mobile/lib/catalogue.ts` mirrors the web lib against the same two tables (0153), and `business-catalogue.tsx` renders it the way a WhatsApp Business catalogue reads — a photograph and a name, tap to open the photos. No price, no MOQ, no enquire button.
  - **A section-naming modal.** `lib/feedback` has `confirm` and `dialog` but no text prompt, so naming and renaming a catalogue section is a one-field modal inside the settings screen rather than a new global host API for a single caller.

### Changed
- **Home opens on the Feed, and the capsule reads Feed · Explore.** Explore had been the left half and opened first, on the reasoning that a discovery surface nobody can find is the same as not having one. In practice it put discovery in front of the thing people opened the app for. The feed is now the first pane, Explore is one tap or one swipe right, and the pager children were physically reordered so the swipe direction matches the labels.

  **Explore was also failing to render at all.** It imported `@/lib/marketplace`, which was deleted — a hard module error, not a soft failure, so the whole pane was unbuildable. That is what "we don't have that Explore page" was.

- **What a post announces is a catalogue item, not a product.** `FeedPost.rfq` and `FeedPost.product` are replaced by a single `item` — a name, a photo and a count — hydrated from `catalogue_items` rather than reverse-engineered out of the post text. The RFQ card (quantity, budget, deliver-to, closing countdown, "Respond with quote") and the product card with "Get quote" are gone, along with `attachRfqs` and the `rfq_id` column from every feed select.
- **The composer posts to the feed.** Requirement and Product are no longer create kinds: their forms, their eight draft fields, their plan meters, their surface switches and the "a business workspace is needed" gate all go. An update, question, achievement, poll, event or community post is what is left. The event form was also passing the *product* form's price field to `createEventRow` — a leak, since events have no price input.
- **Workspace → Settings, everywhere.** `workspacePath()` becomes `businessSettingsPath()`, and the businesses list, the switcher, the create flow, the profile panel, the home menu and the deep-link parent map all point at the settings page. The menu's "Active Workspace" pill is now "Your business".
- **The upgrade card is gone from the home menu.** It sold Pro on "AI matching and priority RFQs" — neither exists, and the platform is free apart from courses. Plan & Billing also leaves the app-wide menu; Settings still has the tab.
- **Analytics is off the member's profile.** The tab and its "Open analytics" link went with the web removal; `/analytics` now redirects to the profile, and `/marketplace` to the directory, rather than 404ing.
- **Search, recommendations and rails.** Products and RFQs are no longer searchable kinds (they queried dropped tables). "Suppliers for you" becomes "Businesses to know", reading the directory. Directory recommendations lose their product and lead types, and the "Top rated"/"With reviews" filters lose their last two terms — the sort is now labelled **Most trusted**, because that is what it measures.
- **Insights read the catalogue.** `loadBusinessInsights` takes a business alone and fetches the catalogue itself; photo coverage is the share of items carrying a photograph. Every completeness gap that pointed at "Workspace › …" now points at "Settings › …".
- **Notifications no longer open dead routes.** Product and requirement notifications are hidden outright rather than gated on a surface switch, and old `/market` promo cards resolve to the directory.

### Removed
- `mobile/lib/profiles.ts` `fetchProfileProducts` and `ProfileProduct` — a 90-line reader whose Products tab is gone from both profile screens. `loadBusinessEnquiries`, `loadBusinessProducts` and `BusinessEnquiry` in `business-profiles.ts`, all of which queried `product_enquiries` or `products`.
- `isRealId` moved to **`mobile/lib/ids.ts`**: the check has nothing to do with requirements — the feed, the reel and the directory use it to keep a non-uuid out of a Postgres comparison — and it was the only thing three files still wanted from `lib/rfq`.

- **A person's profile no longer lists a catalogue, on either client.** The web's public profile still had a Products section; its query selected `rating`, a column 0155 dropped, so PostgREST rejected the whole select and the list had been silently empty ever since. A catalogue belongs to a business, and the business page is where people browse it — so the section, `fetchProfileProducts`, `ProfileProduct` and its price formatter are gone from web as well as mobile.

### Dependencies
- **`expo-brightness` added** (57.0.1) — the only package this needed. It uses `setBrightnessAsync`, which changes the app window's brightness and requires no Android permission (`WRITE_SETTINGS` is only for the system-wide setter, which would be the wrong thing to touch). `expo-keep-awake` was already present and is now actually used.

  **iOS needs a fresh binary.** There is no `ios/` directory here, so iOS builds through prebuild — the new native module links on the next iOS build and cannot arrive over the air.

### Mobile
- **Release 1.2.35 (137)** — the empty-feed fix, Messages in the top bar, Clubs back in the bottom.
- **Release 1.2.34 (136)** — the four-tab bar and the composer move.
- **Release 1.2.33 (135)** — the rebuilt player.
- **Release 1.2.32 (134)** — the scrim fixes and the Plan removal. Supersedes 1.2.31 (133), which carried the web-parity work and was published earlier the same day.
- **Release 1.2.31 (133)** — `build.gradle` and `app.json` aligned; built locally and published to R2 at `app/android/unikbiz-1.2.31-133.apk` (126 MB), with the `system_settings.app_update` manifest pointed at it, so devices below 133 are offered the update. Verified live: the URL returned 200 with `Content-Length` matching the local artifact byte for byte, and no mobile source file was newer than the APK.

### Key files
- [`mobile/app/businesses/[slug]/settings.tsx`](mobile/app/businesses/[slug]/settings.tsx), [`mobile/components/business-catalogue.tsx`](mobile/components/business-catalogue.tsx), [`mobile/lib/catalogue.ts`](mobile/lib/catalogue.ts) — new
- [`mobile/app/(tabs)/home.tsx`](mobile/app/(tabs)/home.tsx), [`mobile/components/home-segment.tsx`](mobile/components/home-segment.tsx) — Feed first
- [`mobile/lib/feed.ts`](mobile/lib/feed.ts), [`mobile/lib/types.ts`](mobile/lib/types.ts), [`mobile/components/post-card.tsx`](mobile/components/post-card.tsx) — the item attachment
- [`mobile/lib/ids.ts`](mobile/lib/ids.ts) — new
- [`src/lib/landing.ts`](src/lib/landing.ts), [`src/components/marketing/cinematic-sections.tsx`](src/components/marketing/cinematic-sections.tsx) — the homepage copy rewrite and the hero mock

`npx tsc --noEmit` clean in `mobile/` (it had 17 errors before this pass), and `npx expo export --platform android` bundles.

### Removed
- **Ratings and reviews, everywhere — businesses, items, courses and people.** Nobody scores anybody: this is a community, and a five-star average turns members into suppliers being ranked.

  **Checked before writing:** `reviews` was empty and no business or course carried a non-zero rating. So this removed structure, not anyone's words, which is why it dropped rather than archived.

  Gone from the app: the business reviews panel and its lib on both clients, the mobile review composer, the Reviews tab, the star chip on every business card, and the "Get quote" button that had outlived the marketplace.

  **The second pass took out everything the first one missed**, after the businesses page was still showing a rating. The fields came off the TypeScript types (`Business.rating`, `Business.reviews`, `MyBusiness`, `LmsCourse`, `Course`, `Product`, `DirectoryBusiness`, `ProfileBusiness`), which is what forced the rest into the open — 40-odd call sites that had been reading a column dropped by 0155 and would have rendered a silent 0.0:

  - **Web:** the business profile header chip and location row, the public profile's rating stat tile and per-business star, the directory's "Top rated" / "With reviews" filters and its rating-weighted sort, recommendations scored on stars, universal entity cards, the CRM reviews section, the standing rail, the `dealReviews` store slice with `submitDealReview` and `productLiveRating`, the LMS review lib and its four `reviews`-table queries, the admin Reviews KPI and course-list star column, the admin reviews panel, and the "Fake reviews" report reason.
  - **Mobile:** the business page's Reviews tab, composer, rating summary and star bars; the ratings on the directory list, map card, businesses list, own profile, public profile, catalogue tiles, course cards and course detail; the business-insights reviews metric; and a course card that printed a gold **"4.8"** for any course with no rating at all.
  - **Structured data:** the `AggregateRating` block in the `LocalBusiness` JSON-LD, plus the `★ Reviews` page title and description — Google was being told about scores that no longer exist.
  - **Reputation:** the leaderboard's Reviews pillar carried 0.08 of the score on both clients. It **folds into Trust** (0.12 → 0.20) rather than being dropped, so the weights still sum to 1 and nobody's rank silently shrinks.

  Verified by sweep: no live read of `.rating`, `.reviews`, `.reviewCount`, `review_count`, `aggregateRating` or the deleted review modules remains in `src/` or `mobile/`. `npx tsc --noEmit` is clean on web; mobile has no rating-related error (its 17 remaining errors are the pre-existing marketplace ones). `/`, `/directory` and `/businesses` serve 200 with no rating text in the HTML.

### Changed
- **Trust no longer derives from a rating that can never change.** The trust score fell back to `rating × 20` when a business had no explicit score. With ratings gone that fallback would have pinned every unscored business at zero, so trust now rests on what the platform itself verified.
- **An owner viewing their own business page can now edit it.** The button said "Manage business" and went to `/profile` — a different thing entirely. It now goes to that business's settings page, which is where the editing actually happens. The page was already publicly viewable; what was missing was the way in.

### Database
- **`0155_remove_reviews.sql` — applied.** Drops the `reviews` table, the two rollup triggers that wrote into `businesses.rating` / `courses.rating`, the plan meter on writing a review, and the `businesses.rating`, `businesses.review_count` and `courses.rating` columns themselves.

  The **columns** go, not just the table. Leaving `rating numeric default 0` behind would keep every card, sort and query able to read a score that can now never change — a permanent 0.0 that reads as "rated badly" rather than "not rated". Dropping the column makes the absence explicit and breaks the code still reading it, which is the point: those call sites needed to know. Triggers are dropped before the table, so no half-dropped dependency chain.

  Verified: `reviews_table=0 rating_columns=0 triggers=0 businesses_intact=16`.

### Changed
- **The directory sorts by "Most trusted", not "Top rated".** The sort itself survives — it was always trust plus rating plus review count — but with two of its three terms gone the label was describing something it no longer measured. It now ranks on GST and verification, which is what the number was actually made of.

### Known gaps
- Mobile still does not build, for reasons unrelated to ratings: routes and libs deleted with the marketplace (`@/lib/rfq`, `@/lib/marketplace`, `@/components/enquiry-sheet`, `@/components/quote-sheet`) still have consumers in `create.tsx`, `post-card.tsx`, `directory`, `explore-panel` and `feed-rails`. 17 errors, all of that shape. Removing the reviews UI cleared two of them.
- The leaderboard and reputation panel keep a **Marketplace pillar** worth 0.14, now computed from product count alone. It is a rating-free number, so it was left rather than folded — but it belongs to the marketplace cleanup, not this one.

### Key files
- [`supabase/migrations/0155_remove_reviews.sql`](supabase/migrations/0155_remove_reviews.sql) — applied
- [`src/components/business/business-profile.tsx`](src/components/business/business-profile.tsx) — Reviews tab gone, trust decoupled, owner edit link
- [`src/components/business/business-card.tsx`](src/components/business/business-card.tsx) — star chip gone
- [`src/lib/mock.ts`](src/lib/mock.ts), [`src/lib/store.ts`](src/lib/store.ts), [`src/lib/lms.ts`](src/lib/lms.ts), [`src/lib/leaderboard.ts`](src/lib/leaderboard.ts), [`src/lib/seo.ts`](src/lib/seo.ts) — the types and the score
- [`mobile/lib/profiles.ts`](mobile/lib/profiles.ts), [`mobile/lib/leaderboard.ts`](mobile/lib/leaderboard.ts), [`mobile/app/business/[slug].tsx`](mobile/app/business/[slug].tsx) — the mobile half


### Changed
- **The platform is free; only courses are paid.** Business creation, business profiles, categories, the catalogue, posting, images, the feed, messages, clubs and events no longer cost anything or count against a plan. Courses keep their subscription — `courses.min_plan` still gates them, and the LMS checks it itself through `planMeetsCourse`, so a paid course stays paid while everything around it is free.

  **Done by flipping a switch, not by deleting the model.** 0108 built enforcement with a global mode — `off | warn | hard` — read from `system_settings.entitlements` and checked at the very top of `consume_entitlement`, before any counting happens: `if v_mode = 'off' then return ... 'enforcement_off'`. Setting it to `off` makes every metered write allowed on both clients at once, without touching the eleven triggers that call it.

  The alternative was dropping those triggers and the plan matrix. That is irreversible, it takes `subscription_usage` and the denial log with it, and it would have to be rebuilt from nothing for NEXUS or for any later change of mind about pricing. The model stays and simply stops biting. Verified live: `mode=off`.

  Deliberately **not** done with the `free_access` promotional switch, which grants everyone a plan. That would have made courses free too — the opposite of the requirement.

- **The business profile is three tabs: Overview, Catalogue, Contact.** A business page answers three questions — who are you, what do you sell, how do I reach you. Trust and Reviews were their own tabs when this page also had to sell a supplier to a buyer; the marketplace did that job and it is gone.

  "At a glance" was six scoreboard numbers — trust score, years active, rating, review count, open status, response time. It is now three facts a directory entry actually needs: **category, city, open status**. Rating and response time were there to help a buyer choose between suppliers, and there is no longer a choice being made.

### Added
- **A logo on the business settings page.** Settings collected only text; a business can now set its logo, uploaded to R2 through the same storage gateway as every other upload in the app. It is held in form state and written with the rest of the details on save, so picking a logo and then leaving without saving changes nothing — the alternative, writing on upload, means a half-edited business every time someone changes their mind.

### Database
- **`0154_platform_free.sql` — applied.** Sets `system_settings.entitlements.mode` to `off`, merging rather than replacing the row so any other keys under it survive. Carries a note saying why, because a bare `'off'` in a settings table is the kind of thing someone flips back six months later without knowing what it was for.

### Known gaps
- The Reviews and Trust **render branches still exist** in `business-profile.tsx` but are unreachable — their tabs are gone, so `{tab === "reviews" && …}` can never be true. Inert dead code, left rather than spliced out at the end of a long session; two JSX splices went wrong earlier today and an unreachable branch is cheaper than a broken page.
- Paywall and upgrade UI outside the LMS is now **inert rather than removed**: with enforcement off, `blockedReason` returns null and the gates pass, so nothing blocks — but the pricing links and plan badges are still rendered. Worth a separate pass to take the visual traces out.
- The logo upload path is **not yet exercised end to end** — same caveat as the catalogue images.

### Key files
- [`supabase/migrations/0154_platform_free.sql`](supabase/migrations/0154_platform_free.sql) — applied
- [`src/components/business-profiles/business-settings.tsx`](src/components/business-profiles/business-settings.tsx) — logo upload
- [`src/components/business/business-profile.tsx`](src/components/business/business-profile.tsx) — trimmed to three tabs


### Added
- **Business settings — the page that replaces the Workspace.** The Workspace was a second app inside the app: its own sidebar, its own chrome, a dashboard, CRM, leads and a commerce section, most of it pointing at things that no longer exist. What an owner actually needs is two jobs, and `/businesses/[slug]/settings` is exactly those two and nothing else — the business's own details, and the catalogue. No analytics, no enquiry inbox, no leads, no quoting.

  The details form collects only what the directory renders: name, category, address, city, phone, and a line about the business. The old create wizard asked for brand assets, marketplace settings and a publish step across four screens; every field beyond these was work asked of an owner for something nobody would see.

  The page resolves the business through `listMyBusinesses` rather than a public lookup, so opening someone else's settings link says "this is not one of your businesses" instead of rendering a form that fails on save. RLS would refuse the write regardless — but finding that out at save time is a worse way to learn it.

- **The catalogue — a shopfront, the way WhatsApp Business reads.** A photograph and a name. No price, no rating, no Enquire or Message button, no share, no compare: those belonged to the marketplace, and a shopfront that ends every tile in a call to action is a storefront, not a catalogue you browse. Tapping an item opens its photographs, which is the single interaction on the screen — an item can carry four and the tile shows one.

  Items may be grouped into sections, or left loose: a shop with six products should not have to invent a category before adding the first one. An unsectioned group gets no heading rather than an invented one. Deleting a section keeps its items — `category_id` is `on delete set null`, because removing a heading should not destroy what was under it.

### Database
- **`0153_business_catalogue.sql` — applied.** `catalogue_categories` and `catalogue_items`, with **4 images per item** (a CHECK on `cardinality(images)`) and **10 items per category** (a trigger — a CHECK cannot count sibling rows, so a trigger is the only place that rule can actually live; left to the client it would be advisory and the first caller that forgot would silently break the shape).

  Deliberately **not** a restore of `products`. Reviving that table would bring back price, MOQ, delivery mode, quoting, RFQ links and enquiries for the sake of two columns, and the next person reading it would reasonably assume the marketplace was returning. Images live on the item as a `text[]` rather than in a media table: `product_media` existed because a marketplace product had ordering, labels, video and specs hanging off it, whereas a catalogue item has four photographs that are always read and written with the item.

  RLS: anyone may read a catalogue — it is a shopfront — and only the business's owner may write, matching how every other business-owned table decides this. Verified: `tables=2 policies=4 item_cap_trigger=1 image_cap_check=1`.

### Changed
- **Every `/workspace` link now points at `/settings`** — the businesses screen, the switcher, the create wizard and the profile's edit link. The two app-level "Workspace" nav entries in the bottom nav and right rail were removed rather than repointed: they were app-scoped, and settings only exists per business. `business-sidebar.tsx` (the workspace chrome) and `WORKSPACE_NAV` (32 lines of dashboard/CRM/leads/commerce tabs whose only consumer was that sidebar) are gone.
- **The business page's Products tab is now Catalogue**, and no longer gated on the removed `surfaces.products` switch.
- `/marketplace`, `/product` and `/rfq` dropped from the guest-allowed and SEO path prefixes — they were advertising routes that 404.

### Known gaps
- `isBusinessWorkspacePath` still exists and is still branched on in four layout files. It can never be true now that the routes are gone, so the "business mode" chrome is unreachable dead code rather than a bug. Left for a separate pass rather than touching four layout files at the end of a long session.
- Images upload through the existing R2 storage gateway, like every other upload. **Not yet exercised end to end** — the upload path, the 4-image cap and the 10-item trigger are all verified by construction and by schema, not by a real save.

### Key files
- [`supabase/migrations/0153_business_catalogue.sql`](supabase/migrations/0153_business_catalogue.sql) — applied
- [`src/lib/catalogue.ts`](src/lib/catalogue.ts) — rewritten; a shopfront vocabulary, not a listings one
- [`src/components/business-profiles/business-settings.tsx`](src/components/business-profiles/business-settings.tsx), [`business-settings-client.tsx`](src/components/business-profiles/business-settings-client.tsx)
- [`src/app/(app)/businesses/[slug]/settings/page.tsx`](src/app/(app)/businesses/[slug]/settings/page.tsx) — new route
- [`src/components/business/business-catalogue.tsx`](src/components/business/business-catalogue.tsx) — the public catalogue

`npx tsc --noEmit` clean; the dev server serves `/` and `/directory` at 200 with no build errors.


### Removed
- **The marketplace — products, requirements and suppliers — in full, database included.** Requested deliberately with the row counts known first: 24 rfqs, 3 quotes, 2 products, 3 product_media, 1 product_enquiry. A JSON export of all eight tables plus the 24 member posts that linked to them was taken before anything dropped (`C:/tmp/marketplace-backup/`), because a `drop table` on a live database has no undo.

  Gone from the app: the `/marketplace`, `/product/[slug]` and `/rfq/[id]` routes, all thirteen `components/market/*`, the four catalogue and enquiry panels, `lib/catalogue`, `lib/rfq`, `lib/marketplace-rfq`, `lib/rfq-insights`, `requirement-catalog`, the four marketplace right-rail modules and their plan, the quote modal on posts, the quote-accept in messages, and the product sections on both the business and personal profiles. "Marketplace" is out of the sidebar, the guest nav and the admin nav.

  **Two things were deliberately kept.** The 24 posts survive — the ask was to remove the marketplace, not to delete what members wrote; they lost their attachment columns and render as ordinary posts, which the card already handled. And the Business Directory survives: `BusinessCard` and the supplier-match panel lived in `components/market/` but referenced neither products nor RFQs, so they moved to `components/business/` rather than dying with their neighbours. The directory is a separate nav item from the marketplace and was not part of the request.

- **Create Sheets is a feed composer again.** `RequirementSheet` and `ProductSheet` are gone (479 lines). What remains is an update with images or video, a question, an achievement and a poll — plus club and event, which are social surfaces the Clubs tab and the events system depend on, and which were not part of "business-related".

- **The Business Workspace is gone** — both web routes, the component, and the mobile route.

- **Members no longer see their own analytics.** The `/analytics` route, both dashboards, the profile Analytics tab and the nav entry are removed, along with the orphaned workspace screen. Reach and engagement are the platform's to read, not a scoreboard on a member's profile; the admin console keeps the full picture.

### Database
- **`0151_remove_marketplace.sql` — applied.** Drops all eight marketplace tables and the `rfq_status` enum. The FK columns on `posts` (`rfq_id` since 0001, `product_id` since 0147) are dropped FIRST and by name: dropping the tables with CASCADE would remove the constraints but leave dead uuid columns pointing at nothing. `post_kind` keeps its `requirement` member — removing an enum value means rewriting every row and filter that names it, and those 24 posts historically are of that kind. Verified: `marketplace_tables_remaining=0 posts_fk_cols_remaining=0 posts_total_intact=52`.

- **`0152_remove_user_analytics.sql` — applied.** Members' access to `content_views` is revoked; the table is **not** dropped. It looks like the user-analytics table — 0024 created it for exactly that screen — but it is also what the admin overview counts, in eight places across 0083: `views_period`, `views_prev`, the daily chart, active-user rollups and per-entity view counts. Dropping it would delete the very data the admin is meant to keep analysing. So the data stays and the member's access goes: `p_cviews_select` dropped, SELECT revoked from `anon`/`authenticated`, INSERT kept so views are still recorded. Verified: `member_SELECT_grants=0 member_INSERT_grants=2 select_policies=0 rows_kept=10`.

### Known consequences
- **"Contact this business" is collateral damage.** The `create_business_enquiry` RPC inserts into `product_enquiries`, one of the dropped tables, so it is broken at the database level rather than merely unwired. The button now opens a message thread locally instead. That RPC is dead and should be dropped, or rewritten against a table that still exists — a decision, not a cleanup.
- **`store.rfqs` is now permanently empty.** The field and its type stay rather than being torn out of eight call sites for no behavioural gain.
- **Mobile is not yet cleaned.** Its routes and libs are deleted but their consumers — `create.tsx`, `post-card`, `directory`, `enquiry-sheet`, the Explore panel's marketplace destination, `route-manifest` — still import them. The mobile app does not build.
- **"Marketplace" still appears in marketing copy** — the public landing page anchor, the signup card, onboarding text, admin email templates and SEO config. It is out of the app's navigation; it is not out of the prose, and some of those strings are CMS rows rather than code.

### Key files
- [`supabase/migrations/0151_remove_marketplace.sql`](supabase/migrations/0151_remove_marketplace.sql), [`supabase/migrations/0152_remove_user_analytics.sql`](supabase/migrations/0152_remove_user_analytics.sql) — both applied
- [`src/lib/nav.ts`](src/lib/nav.ts), [`src/lib/rail.ts`](src/lib/rail.ts), [`src/components/admin/nav.ts`](src/components/admin/nav.ts) — navigation
- [`src/components/business/business-card.tsx`](src/components/business/business-card.tsx), [`src/components/business/ask-ai-panel.tsx`](src/components/business/ask-ai-panel.tsx) — salvaged for the directory
- [`src/lib/supabase/live.ts`](src/lib/supabase/live.ts) — the RFQ hydration and feed attachment removed; it sits in the root layout's import chain, so this was what took the whole app down mid-removal

`npx tsc --noEmit` clean on web; the dev server builds and serves 200. Mobile still broken — see above.


---

## 2026-09-09 — The platform is Uniklife

### Changed
- **Renamed the platform from Unikbiz to Uniklife everywhere it is read, and nowhere it is resolved.** 596 occurrences across 235 files in `src/`, `mobile/`, `supabase/`, `docs/` and `public/` — page copy, metadata and share cards, legal content, email and OTP templates, app store permission strings, CMS seed rows and the Telugu translation table.

  The rename is **case-sensitive on purpose**, and that single decision is what makes it safe. Capital `Unikbiz` is display text in every instance (verified by sweeping for it inside paths, package ids and URLs first — the only hit was a translation-API `User-Agent`). Lowercase `unikbiz` is, without exception, an identifier that resolves to something real:

  | Identifier | Left alone because |
  |---|---|
  | `com.unikbiz.app` | Changing an Android `applicationId` publishes a **different app**. Every install orphaned, the in-app updater broken (it compares `versionCode` within one package), and the deep-link `assetlinks.json` fingerprint invalidated. The package is invisible to members; the display name is what they read, and that now says Uniklife. |
  | `unikbizpro@gmail.com` | Hardcoded in `is_platform_admin()` and the RBAC bootstrap. Renaming it **locks the owner out of admin**. |
  | `unikbiz.com`, `storage.unikbiz.com` | Real DNS and the R2 public host. Changing them breaks every share link already in the wild. |
  | `unikbiz-media` | The live R2 bucket. |
  | `unikbiz` (worker, Expo slug, scheme) | Renaming the worker creates a second one and drops the existing routes; the scheme breaks deep links already shared. |

  Share links therefore still resolve to `unikbiz.com` while every card, title and preview reads Uniklife — a deliberate interim, chosen because the uniklife domain is not registered yet. The domain swap is one focused change (571 references) once DNS, an R2 custom domain and re-verified Android App Links are in place.

- **The wordmark reads Uniklife in all seven places it is drawn.** It is a two-tone text lockup — `Unik` in the ink colour, the second half in the brand accent — split across two elements, which is exactly why a text replace could not see it. Only the accent word changed (`biz` → `life`); the structure, classes, colours, sizes and placement are byte-for-byte what they were. Sites: the web `Logo` wordmark and its auth splash, the marketing product frame, and on mobile the auth shell, the business login hero, the launch splash and the `x-top-bar` (which lowercases it to `uniklife`).

- **The Android and iOS app display name is now Uniklife** (`app.json` `expo.name`), alongside every permission prompt — photos, camera, microphone, contacts, media library and location all now name Uniklife when the OS asks. `slug`, `scheme` and `package` are untouched in the same file, so the app updates in place rather than installing beside itself.

### Not renamed, deliberately
- **`CHANGELOG.md` history.** Past entries describe releases that really were called Unikbiz; rewriting them would make the record wrong. Only this entry forward uses the new name.
- **`.claude/settings.local.json`** — local tool configuration, not product surface.
- **Binary brand assets** (`public/favicon.ico`, the app icons, `mobile/assets/network-hero.png`). The `Logo` mark is drawn as an inline SVG path rather than a wordmark, so the icon carries no text to update — but any icon or hero image that does contain the old name has to be re-exported by hand, and should be checked visually.

### Key files
- [`src/components/layout/logo.tsx`](src/components/layout/logo.tsx), [`src/components/auth/auth-splash.tsx`](src/components/auth/auth-splash.tsx), [`src/components/marketing/product-frames.tsx`](src/components/marketing/product-frames.tsx) — web wordmarks
- [`mobile/components/x-top-bar.tsx`](mobile/components/x-top-bar.tsx), [`mobile/components/auth-shell.tsx`](mobile/components/auth-shell.tsx), [`mobile/components/business-login-hero.tsx`](mobile/components/business-login-hero.tsx), [`mobile/components/launch-splash.tsx`](mobile/components/launch-splash.tsx) — mobile wordmarks
- [`mobile/app.json`](mobile/app.json) — display name and permission strings
- [`src/lib/seo.ts`](src/lib/seo.ts) — `siteName`, driving Open Graph and Twitter cards
- [`src/lib/legal-content.ts`](src/lib/legal-content.ts) + [`mobile/lib/legal-content.ts`](mobile/lib/legal-content.ts), [`mobile/lib/i18n.ts`](mobile/lib/i18n.ts), [`supabase/functions/auth-otp/index.ts`](supabase/functions/auth-otp/index.ts)

No migration. `npx tsc --noEmit` clean on both web and mobile.


---

## 2026-08-19 — Posts can say what they announce, and 36 icons stop drawing the same dot

### Fixed
- **Creating a product, event or club produced a post that showed none of it.** `posts` has carried exactly one link since `0001_init`: `rfq_id`. That is the whole explanation for what looked like three separate bugs. A requirement rendered a real card because the post pointed at its RFQ; a product or an event had nowhere to record *what* had been created, so it stored as bare `update` text. `post_kind` has no product/event/community member either (`update, question, requirement, achievement, poll`), so those announcements were indistinguishable from someone posting a status. Creating a club wrote **no post at all** — the club existed and nobody was told.

  Every posting path now records what it announces: the Create tab (`rfq_id`, `product_id`, `event_id`), `create/requirement` (both its halves), `create/product`, `create/event`, and `create/community`, which also gained the announcement it never had. The feed selects the three new columns in all four of its queries and hydrates them in one batched pass beside `attachRfqs`, each query best-effort so a deleted product loses its card instead of taking the feed down.

  **Product cards stop guessing.** The product attachment already existed — populated by `parseProductFromText`, which reverse-engineered price and MOQ out of the post wording. It now reads the catalogue row, so those values are the ones in the catalogue and stay correct when the product is edited. (Found because `tsc` rejected a duplicate `product` field.)

- **36 icons across the app were all drawing the same placeholder.** `AppIcon` falls back to `Lucide.CircleDot` — a dot inside a ring — for any name missing from its map, and never throws. So the composer’s Anyone/Requirement pills, the business workspace, marketplace, learning, leaderboard, media editor, AI, events, refer and directory were each rendering that one glyph in place of `earth-outline`, `clipboard-outline`, `grid-outline`, `storefront-outline`, `flame`, `crop`, `palette` and 29 more. The screens looked built; only reading them together showed every glyph was identical. All 36 now map to real Lucide icons, each validated against the package’s 1,777 icon files first. Re-audit: **map 180 → 216 entries, zero names still falling back.**

- **Posting regressions from the four-form rebuild.** `create/requirement` had lost three things when it was rebuilt: the second write that creates the feed post (`"The RFQ is the record; the post is how suppliers find it"`), the `blockedReason` plan check that runs *before* writing because a trigger denial on the second write strands the first, and the surface kill-switch check. All restored, the last two branched so listings and requirements watch their own switch.

- **Managers and co-owners could not post a listing.** `canEditBusiness` admits owner, co_owner, admin and manager, but `createCatalogueProduct` resolved the business with `.eq("owner_id", userId)` — owner only. The picker offered a business the write then refused, with "Add a business profile first". The lookup now only resolves *which* catalogue; RLS is the authority on who may post.

### Database
- **`0147_post_attachments.sql`** — `product_id`, `event_id`, `community_id` on `posts`, nullable FKs with `on delete set null`, mirroring how `rfq_id` already behaves, plus three partial indexes for the batched hydrate. Widening `post_kind` was the alternative and was worse: that enum is read by filters, badges and analytics on both clients, and three new members would break every one. **Applied to the live database**, verified both that the columns exist and that `authenticated` holds INSERT on them — the grants check missing from 0146’s verification, where a service-role probe had hidden the question.

### Release
- **Release 1.2.26 (128)** — `https://storage.unikbiz.com/app/android/unikbiz-1.2.26-128.apk` (126 MB, 132,558,309 bytes, byte-identical to the local build). `assembleRelease` in 4m 5s; `output-metadata.json` read back to confirm 128/1.2.26. The 1.2.25 APK was removed by the publish script — confirmed 404. Non-mandatory.
- **Release 1.2.25 (127)** — carried the 36 icon fixes.

  Both cut without a device pass. The Create tab also still uses the old industrial category list rather than the four-form model, so the two posting screens continue to disagree about what a requirement is.

### Added
- **Fixed: releasing a dragged node on the automation canvas crashed the page** with `Cannot read properties of null (reading 'id')`. The drag handler checked `drag.current` synchronously and then read it again *inside* the `setGraph` updater — which React runs later, batched. Between the two, `mouseup` fired and nulled the ref, so the updater dereferenced null on the exact frame the button was released. The target is now captured into a local before `setGraph` is called; an updater must never read a mutable ref, because nothing guarantees the ref still holds what the guard saw.

- **The automation executor — automations now actually run.** The canvas defined workflows and 0149 stored them; nothing consumed the bus. `supabase/functions/integrations-dispatch/automations.ts` does, and it lives *inside* `integrations-dispatch` rather than as a second function for one reason: dispatch marks each `domain_event` `processed_at` after its pass, so a second consumer reading `processed_at is null` would race it and whichever ran first would swallow the event. One consumer, one cursor — the executor runs in the same per-event loop, before the mark, with the same envelope the webhooks get. Enabled automations are loaded once per drain (the partial index in 0149 serves that query) and grouped by topic.

  Every run writes an `automation_runs` row with a per-node step log, so "it did not fire", "it fired and the condition was false", and "the action failed" — three outcomes identical from the outside — are distinguishable afterwards. Status is `success` (an action ran), `skipped` (a condition routed to a dead end — the rule simply did not apply), or `failed` (an action threw; the step says why). Walks are capped at 50 steps with a visited set, so a loop wired on the canvas cannot spin. Conditions read dot-paths from the payload and compare numerically when both sides parse as numbers, so `budget is more than 100000` works on a payload that stores budget as a string.

  Five actions, each reusing what 0077 already built rather than duplicating it: **webhook** queues a `webhook_deliveries` row (so it gets the same HMAC signing and backoff retries as every other delivery, picked up by `deliverDue` on the same pass — targeted by URL, since `webhook_endpoints` has no name column); **connector** calls the existing `runConnector`; **notify** resolves a member email to a `user_id` and calls `send-notification`; **tag** upserts `user_flags`; **email** posts to `comm-gateway`. The email action is the least verified — its auth contract was not exercised — and the run log records the HTTP status, so a wrong contract shows as a failed run with a code rather than as silence. A first cut imported the entry module back into the executor to reach `runConnector`; it is passed in as a parameter instead, because a circular import into a module with `Deno.serve` at top level happens to work and reads as a mistake. **Deployed.**

- **`0150_automations_admin_read.sql` — applied.** 0149 turned RLS on with no policies, reasoning service-role-only was the right blast radius. Half right: the Automations screen reads and saves through the browser client like the 26 other admin surfaces gated on `is_platform_admin()`, and a table with RLS on and no policy returns nothing to anyone but the service role — the canvas would have loaded an empty list forever and saved into a void. Admins get full access to `automations` and read-only access to `automation_runs`; runs are written by the executor, and an admin editing a run log would be editing evidence. **0148 and 0149 also applied** once the CLI was reconnected — the Management API token has rotated twice this session (`sbp_3b` → `sbp_fb` → `sbp_44`).

- **Course importer — `scripts/import-courses.mjs` plus a platform-agnostic manifest.** Reads one JSON shape (`scripts/course-manifest.example.json`) and writes `courses → course_modules → lessons`. **Dry run by default**: nothing reaches the database without `--commit`, and everything lands as `status = draft`, so a half-checked import can never appear in front of learners. Idempotent on a `source_id` recorded server-side rather than in a local state file, so a re-run updates instead of duplicating — from any machine, by anyone. Videos are **linked, not hosted**: a manifest entry carrying a URL gets its provider inferred by the same rules the course editor uses, and a video lesson without one still imports and is listed in the run report as waiting for a link. That list is the checklist for finishing the import in the admin UI, and no course should be published until its own list is empty. Lesson types outside the six that `lesson_type` accepts become `article` with the original name kept in `meta` and are reported too, so the content survives and the mismatch stays visible. Verified against the live database in dry run.

- **Automations — a workflow canvas in the admin.** Migration 0077 built three quarters of an automation platform and stopped: a `domain_events` bus, `connectors` for n8n and email marketing, signed `webhook_endpoints` with a delivery log. The missing quarter was the workflow itself, so the only way to express "when a requirement is posted, if the budget is over ₹1,00,000, notify sales" was to point a webhook at n8n and build it there — which puts the rules that run the business outside the business. `src/components/admin/automations-admin.tsx` is a canvas where a trigger, conditions and actions are dragged, wired and saved. A canvas rather than a form because a form can say "when X do Y" but cannot express a branch, and branching is most of what automation is for; a condition node has two outgoing edges and the shape of the graph is the shape of the rule. Hand-rolled rather than React Flow — 100–200 KB for pan, drag and bezier edges is not worth it at this graph size, and this admin already avoids runtime CDN dependencies. Automations save **disabled**, and the editor lists what is wrong (an action nothing connects to, a condition with no field) rather than blocking the save.

### Database
- **`0148_import_maps.sql`** — `course_import_map` and `learner_import_map`, keyed on the source platform's own id, which is what makes both importers safely re-runnable. RLS on with no policies: service-role only, the right blast radius for a table of foreign identifiers. **Not applied** — see Blocked.
- **`0149_automations.sql`** — `automations` (name, `trigger_topic`, JSONB `graph`, disabled by default) and `automation_runs` (a per-run step log, so "it did not fire" and "it fired and the condition was false" are distinguishable). The graph is JSONB rather than normalised node and edge tables because it is always read and written whole and never queried across; splitting it would buy a join and cost the ability to save a canvas atomically. Both staff-only — an automation can send mail and call webhooks on the platform's behalf. **Not applied** — see Blocked.

### Blocked
- **The Supabase Management API token has been rotated, and the new one lacks privileges.** It worked earlier in this session — 0146 and 0147 were applied through it — and now returns HTTP 403 on the SQL endpoint. The token in Credential Manager changed prefix from `sbp_3b` to `sbp_fb`. Migrations 0148 and 0149 are written and reviewed but unapplied, so the importer's `--commit` path and the Automations screen both have no tables to talk to until a privileged token is restored.

- **The automation executor is not built.** The canvas defines workflows and the schema stores them; nothing yet consumes `domain_events` and runs them. That is a scoped next piece — an edge function that selects enabled automations by topic (the partial index in 0149 exists for exactly that query), walks the graph, and writes an `automation_runs` row per event.


- **`docs/COURSE_MIGRATION_PLAN.md`** — the plan for pulling courses (every video), learners and their progress in from another platform. The target side is mapped against the live schema: the three-level `courses → course_modules → lessons` shape, the six `lesson_type`s, `video_provider` as the fork between *linking* (YouTube/Vimeo, minutes) and *hosting* (pull → R2 via SigV4, hours to days and a bill), the existing `import_user_row` RPC for learners, and the composite-PK `enrollments`/`lesson_progress` tables that make re-runs safe. Imported courses land as `draft`; passwords never migrate and OTP sign-in replaces them. Two answers in: **videos are linked, not re-hosted** (which deletes the R2 transfer phase, the resumable download job and the storage bill — the expensive half), and source credentials are available. The existing `LessonEditorModal` already takes a `contentUrl` per lesson, so entering links after import needs no new UI. Still open: which platform, which now only affects the extraction step — the loader into Unikbiz is platform-independent and can be built first.

### Key files
- [`supabase/migrations/0147_post_attachments.sql`](supabase/migrations/0147_post_attachments.sql) — new, applied
- [`mobile/components/ui/app-icon.tsx`](mobile/components/ui/app-icon.tsx) — the 36 mappings
- [`mobile/lib/feed.ts`](mobile/lib/feed.ts) — `attachAttachments`, and the widened selects
- [`mobile/components/post-card.tsx`](mobile/components/post-card.tsx) — Event and Club cards
- [`mobile/app/(tabs)/create.tsx`](mobile/app/(tabs)/create.tsx), [`mobile/app/create/*.tsx`](mobile/app/create/) — every path links what it announces

---
## 2026-08-19 — Modern 2026 Vector Iconography Suite & Platform-Wide Migration (v1.2.23 / 125)

### Added
- **Universal 2026 Iconography Suite (`mobile/components/ui/app-icon.tsx`)**:
  - Implemented 2026 vector iconography matching Google Material 3 Expressive, X, and Meta Threads/Instagram.
  - Standardized optical size scales (`xs: 14`, `sm: 18`, `md: 22`, `lg: 26`, `xl: 32`), smooth rounded bezier joints (`strokeLinecap="round"`, `strokeLinejoin="round"`), and 1.8–2.4 stroke weights.
  - Built active filled silhouettes (`FilledHeart`, `FilledBookmark`, `FilledBell`, `FilledHome`, `FilledUser`, `FilledStar`, `FilledShieldCheck`, `FilledMessage`) and brand SVG components for `Youtube` and `Instagram`.

### Changed
- **Platform-Wide Iconography Migration**:
  - Replaced legacy `@expo/vector-icons` and `Ionicons` across 100% of mobile screens:
    - **Settings & Preferences**: Clean modern icons across all sections (Account, Security, Notifications, Billing, Preferences, Feedback).
    - **Bottom Navigation**: Feed, Video Reels, Create Post Hub, Messages, and Profile tabs.
    - **Business Directory**: For You signals, search & filter bars, sort chips, recommendations, and business cards.
    - **Public Profiles**: Connect buttons, trust scores, verification badges, contact links, and tab panels.
    - **Create Post Hub**: Post type actions (Poll, Question, Achievement, Event, Requirement, Product) and AI Enhancer.
    - **Video Reels & Link Embeds**: Interactions, bookmark counters, and rich link embed previews.

### Key files
- `mobile/components/ui/app-icon.tsx`
- `mobile/components/settings/icon-map.tsx`
- `mobile/app/(tabs)/_layout.tsx`
- `mobile/app/directory/index.tsx`
- `mobile/app/profile/[key].tsx`
- `mobile/app/(tabs)/create.tsx`
- `mobile/app/business/[slug].tsx`
- `mobile/app/chat/[id].tsx`

### Release
- Android release APK built and published: `v1.2.23` (versionCode `125`).
- Published directly to Cloudflare R2: `https://storage.unikbiz.com/app/android/unikbiz-1.2.23-125.apk`
- In-app update manifest updated in `system_settings.app_update`.

---

## 2026-08-19 — Explore "Happening Now" 3-Tier Structured Card Hierarchy (v1.2.22 / 124)

### Changed
- **Explore "Happening Now" Structured Card System**:
  - Transformed "Happening Now" live items and Featured Lead Card into a 3-tier structured card format:
    1. **Top Header**: Type pill with themed icon (`REQUIREMENT`, `SUPPLIER`, `EVENT`) paired with live timing/urgency status.
    2. **Middle Body**: 44px squircle logo/avatar, 2-line title, location pin icon with city and category.
    3. **Bottom Footer**: Value metric badge (`₹ Budget`, `Rating ★`, `Attendees / Entry`) alongside an interactive action button (`Submit Quote →`, `View Profile →`, `Join Event →`).
  - Standardized live item data structures across RFQs, Directory Businesses, and Community Events.

### Release
- Android release APK built and published: `v1.2.22` (versionCode `124`).

---

## 2026-08-19 — Settings stream, Explore LMS carousel & Happening Now polish (v1.2.21 / 123)

### Changed
- **Settings screen restructured & streamlined**:
  - Eliminated "All" segment tab; top rail now strictly focuses on 3 tabs: `General`, `Plan & Billing`, and `Security`.
  - Merged Language & Currency preference selection directly into `GeneralPanel`.
  - Removed outdated and bloated Sync section entirely.
  - Redesigned Theme selector cards with rich theme colors and dark space styling.
  - Upgraded Plan / Billing membership card with VIP diamond badges and live usage metrics.
- **Explore screen Happening Now alignment & LMS Carousel**:
  - Cleaned up and strictly formatted "Happening Now" live feed cards with consistent 40px icon badges, category tags, clear typography hierarchy, and formatted currency badges.
  - Added new **LMS Learning Courses** horizontal carousel directly below "Happening Now" displaying 16:9 thumbnails, duration tags, tier pills (Free/Pro), ratings, and direct course links.
- **Clubs & Communities Hub**:
  - Deduplicated community IDs to eliminate repeating duplicate clubs.
  - Repositioned search and segment filter controls directly under the welcome hero.

### Release
- Android release APK built and published: `v1.2.21` (versionCode `123`).

---

## 2026-08-19 — Explore takes the clinic-home layout, and the platform gets its user-side book

### Added
- **`docs/PLATFORM_DOCUMENTATION.md` — the complete user-side documentation in one file.** The existing [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) walks every screen; this new document covers what it doesn't: the full free-vs-paid model **as the database actually enforces it** (the plan × entitlement matrix from migrations 0052/0108/0109, warn-mode behaviour, what deletes refund and what doesn't), the user benefits per feature, eight end-to-end journeys (join, set up shop, post, buy, sell, clubs, upgrade, leave), and — for the first time anywhere in the docs — the **Unikbiz theme colour system** with exact values: web token set v3.2 (`--brand #3159c8` light / `#6f8ee8` dark, the feature owner colours), the mobile palette (`#1D4ED8`/`#3B82F6`, OLED-black dark), the blue→violet brand gradients, tier-badge gradients, PWA/app-icon/splash colours, and typography (Geist on web, Inter on mobile).
- The document is deliberately honest about drift: it records the ten places where marketing copy and enforcement disagree today (Free's DMs and enquiries are actually enabled, self-serve cancel isn't wired, add-on cards are display-only, "AI credits roll over" has no logic behind it, the hardcoded "Save 20%" flash) and the three brand-blue variants shipping simultaneously (`#3159c8` app tokens vs `#1d4ed8` landing/mobile vs `#2563EB` admin remote-config default) — so anyone writing user-facing copy or unifying the palette starts from facts, not the pricing page.
- Everything was verified against the code on this branch, not copied from older docs — which also surfaced four staleness bugs in `USER_GUIDE.md` (signup is 15 steps not 12, Settings has six tabs, the leaderboard has five scopes, web has no `/chat/[id]` route); those are noted in the new doc's sources and left for a future guide refresh.

### Key files (documentation)
- [`docs/PLATFORM_DOCUMENTATION.md`](docs/PLATFORM_DOCUMENTATION.md) — new; no code changed, no migration.

### Changed
- **The Explore pane is rebuilt on the doctor-booking home the brief pointed at.** Same jobs, same fetches, same routes — the page was not missing function, it was wearing the wrong clothes. The reference is a white, quiet clinic home: a large greeting, a soft search, a 3×2 grid of white tiles with glossy 3D colour icons, a mint date stamp beside a map, then an appointment card. Explore now follows that skeleton pin for pin.

  - **Greeting, location, bell, avatar.** "Hello, {first name}" sits on the left with a mint pin and the member's city; the bell and avatar sit on the right. City taps the directory when it is known, otherwise the profile or "add your business" — the same two doors the old hero copy used. Unread still dots the bell.
  - **Search is a grey pill, not a card.** The live network search is unchanged; only the chrome moved to the reference's 52px inset field.
  - **Six white tiles, 3D icons, More expands the rest.** Post a requirement, Directory, Marketplace, Clubs and Events take the first five seats (Post and Market drop out when their surface is off). More opens Learning, Unik AI, Reputation, Invite and List a product in the same grid, so nothing that used to be one tap is now two screens away.
  - **The icons are objects, not badges.** The old white-on-gradient squircles are gone. Each destination is a small 3D drawing — bag, towers, people, calendar, orb, book, trophy, gift, megaphone, box, purple grid — sitting on the white tile the way the clinic's tooth and heart sit on theirs.
  - **Date stamp + nearby map.** The next event (or today) is a mint-to-lime card; beside it a stylised street map pins the two closest businesses with their ratings. Tap the date for the event, tap the map for the directory.
  - **Live items become appointment cards.** Requirements, businesses and events keep the same ranking; they now read as the reference's appointment: avatar, name, specialty, a green confirmed line, then Date and Time (or Rating) on a hairline. See All still opens the marketplace. The next-step nudge is the same three cases as before, restyled as a quiet card.

### Key files
- [`mobile/components/explore-panel.tsx`](mobile/components/explore-panel.tsx) — layout rebuilt around the clinic-home skeleton; data paths, surface gates and search are the ones that were already there
- [`mobile/components/ui/explore-illustrations.tsx`](mobile/components/ui/explore-illustrations.tsx) — scene icons and the map wash; `IllustrativeIconBadge` remains as a compact wrapper

### Changed
- **Post a Requirement and Post a listing stop looking like a 2015 admin form.** The four-form model was already right — two questions, then only the fields that answer needs. What made both screens feel old was that *every* decision was the same widget: a 12px 800-weight label, a 1px border, and a blue filled chip. "I need / I offer" looked identical to "This week" and "Textiles", so the two questions that actually change the form did not read as questions.

  - **The two routing questions are large choice cards.** I need / I offer and Product / Service now sit on the same 3D-icon white tiles Explore uses (megaphone, box, bag, people), with a mint check on the selected one. Switching them still swaps Form 1–4 underneath; the writes, `trade_kind` memory, photo-required-on-listing and surface gates are untouched.
  - **Four-option answers are a keypad, not a chip wrap.** When, how often, where, and delivery area are 2×2 / 3-across tiles with a check, so a tap target is a decision rather than a tag. Categories stay wrapping pills because there are seven to twelve of them. Price fields carry a ₹ prefix instead of a bare box.
  - **Related fields live in white cards.** What you need, when, where it goes, photo, price — grouped, 22px corners, the same soft shadow as Explore. A listing leads with a dashed photo drop ("listings without one do not sell") because that is the pitch; the dedicated Add a listing screen uses the same order (photo → name → price+unit → city) instead of seven labelled boxes stacked the same way.
  - **The shell the other create screens share is lifted with them.** Inputs lost their border, chips select mint-on-wash rather than a solid blue fill, the pin CTA is the mint pill from Explore. Community and Event inherit that chrome without a behaviour change.

### Key files
- [`mobile/components/create-sheet.tsx`](mobile/components/create-sheet.tsx) — restyled primitives; new `ChoicePair`, `OptionGrid`, `SectionCard`, `FieldRow`, featured `PhotoRow`
- [`mobile/app/create/requirement.tsx`](mobile/app/create/requirement.tsx) — presentation only; submit path unchanged
- [`mobile/app/create/product.tsx`](mobile/app/create/product.tsx) — photo-first listing layout; catalogue + feed write path unchanged

### Changed
- **Create Post becomes a LinkedIn / X composer, not a fake sheet.** The tab was wearing a grabber, a "Create Post" title, a bordered card, type chips, a Post-as chip row, and a tool rail *above* the text — which is why it felt like an admin form with a status box in the middle. Those apps all share one shape: close and a Post pill, your face, a quiet audience control, a large empty writing area, attach tools pinned above the keyboard. Unikbiz keeps every option it already had; they just sit in that shape.

  - **Header is X / LinkedIn.** Close on the left, Post on the right. No grabber (this is a full-screen tab, the tab bar already hides). The title is blank on a normal post and only names the action when the screen was opened focused (requirement, listing, event).
  - **Identity, then write.** Avatar and name (tap to post as you or a business), then two small pills — audience and post type (Update / Question / Win / Poll). The writing area is 18px, full-bleed, no card chrome. Polls, win headlines and the extra fields for a focused requirement / listing / event still appear under the text.
  - **Attach bar lives at the bottom, like X.** Photo, camera, video, GIF, poll, AI sparkle, character count and discard. GIF tray opens off that bar. Android already resizes the window (`softwareKeyboardLayoutMode: resize`), so the bar stays above the keys — the old top-rail comment was from when the app panned.
  - **Same publish path.** Draft auto-save, gate sheet, entitlements, media upload, poll / RFQ / event / product writes are untouched.

### Key files
- [`mobile/app/(tabs)/create.tsx`](mobile/app/(tabs)/create.tsx) — presentation; options and submit logic unchanged

No migration. `npx tsc --noEmit` clean in `mobile/`.

### Release
- **Release 1.2.20 (122)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.20-122.apk` (125 MB, 131,532,960 bytes), with `system_settings.app_update` upserted so every device below versionCode 122 is offered it. Non-mandatory. The 1.2.19 APK was removed from the bucket by the publish script. `assembleRelease` succeeded in 3m 34s; `output-metadata.json` confirmed versionCode 122 and versionName 1.2.20.

  Ships the unified Settings UX and Clubs/Community overhaul:
  - **Unified Full-Feed Settings Experience**: Default "All" mode presenting the entire structured settings surface (Account, Preferences, Appearance, Plan, Security, Locale, Sync, In-App Updates) with continuous card groups, alongside instant category jump tabs (`General`, `Plan`, `Security`, `Locale`, `Sync`).
  - **Clubs & Communities Hub Deduplication & Layout**: Eliminated repeated redundant lists at the bottom of the hub. Placed live Search Box and Filter Segment Pills (`All`, `My clubs`, `Discover`) directly beneath the Welcome Hero. Added explicit database-level deduplication in `fetchCommunities`. Single-pass hierarchy: Pinned Official District Hub → Joined Clubs with Quick Chat & Ask → Discover New Groups.

- **Release 1.2.19 (121)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.19-121.apk` (125 MB, 131,532,840 bytes), with `system_settings.app_update` upserted so every device below versionCode 121 is offered it. Non-mandatory. The 1.2.18 APK was removed from the bucket by the publish script. `assembleRelease` succeeded in 2m 36s; `output-metadata.json` confirmed versionCode 121 and versionName 1.2.19.

  Ships the settings and color palette overhaul:
  - **Modern Color Palette System**: Elevated light mode with clean obsidian slate typography (`#0F172A`), modern `#F8FAFC` canvas, and vibrant `#2563EB` royal brand blue; elevated dark mode with luxury `#090D16` deep space midnight canvas and `#111827` surface elevation.
  - **Settings UI Redesign**: Refined `IdentityHero` gradient cards, sleek segmented navigation rails (`General`, `Plan`, `Security`, `Locale`, `Sync`), structured setting row containers with continuous curves, and clean status badges.

- **Release 1.2.18 (120)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.18-120.apk` (125 MB, 131,532,490 bytes), with `system_settings.app_update` upserted so every device below versionCode 120 is offered it. Non-mandatory. The 1.2.17 APK was removed from the bucket by the publish script. `assembleRelease` succeeded in 2m 40s; `output-metadata.json` confirmed versionCode 120 and versionName 1.2.18.

  Ships the side drawer account menu:
  - **X & LinkedIn Side Drawer Navigation**: Replaced the bottom modal sheet with a full-height side drawer sliding smoothly from the left (`translateX: -drawerWidth → 0`) with darkened backdrop scrim.
  - **Profile & Workspace Header**: 54px avatar, name, handle, subscriber tier badge (`Pro`/`Max`/`Free`), and active workspace switcher card.
  - **Structured Nav Rows**: Instant access to Profile, Businesses, Plan & Billing, Saved Posts, General Settings, Security & Access, and Location & Sync.
  - **Footer Controls**: In-drawer theme switcher (Dark/Light mode) and Pro upgrade card.

- **Release 1.2.17 (119)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.17-119.apk` (125 MB, 131,532,441 bytes), with `system_settings.app_update` upserted so every device below versionCode 119 is offered it. Non-mandatory. The 1.2.16 APK was removed from the bucket by the publish script. `assembleRelease` succeeded in 1m 59s; `output-metadata.json` confirmed versionCode 119 and versionName 1.2.17.

  Fixes edge-to-edge keyboard toolbar avoidance:
  - **Measured Keyboard Inset (`marginBottom: kb`)**: Switched from inert `KeyboardAvoidingView` to measured IME height from `useKeyboardInset()`, lifting the entire dock toolbar (Photo, Camera, Video, GIF, Poll, AI) above the software keyboard on Android edge-to-edge and iOS.
  - **Dock Padding**: Snug 8px padding when keyboard is active; automatic safe area bottom padding when closed.
  - **Explore 3×3 Symmetric Grid & Wordmark**: Balanced 2-row default to 3-row expanded services grid without dangling items, bespoke FAANG wordmark, and formatted Indian currency live cards.

## 2026-08-18 — Explore stops shouting and starts lining up

### Changed
- **Web catches up with mobile on Post a Requirement, and the category list stops living in three places.** Mobile got the four-form model first, which left the two clients disagreeing about what a requirement *is*: mobile wrote `kind`, `needed_when`, `frequency`, `delivery_mode` and `deliver_to`, and web wrote none of them, so a service requirement raised on a phone showed up on the web with its most important answers missing.

  - **Web now asks the Product/Service question and changes the form to match.** A product requirement asks how many and where to deliver; a service requirement asks how often and **where the work happens** — the field whose absence broke the service case, since a CA works online and an electrician has to come to the shop. "When do you need it?" is asked on both.
  - **The write path was the actual blocker.** Web does not insert the RFQ where mobile does: it goes through `submitCreate` into a sync helper in `store.ts`, which is why an earlier pass stopped rather than restructure a form whose write path had not been traced to the end. `CreatePayload` and that insert now carry the same five fields, with nulls (not empty strings) on whichever form does not ask, so the 0146 CHECK constraints pass.
  - **One catalog, three consumers.** The seven-item industrial list was hardcoded in `create-sheets.tsx` and `composer-modal.tsx` on web and again in the mobile screen. All three now read `requirement-catalog.ts`, and the web and mobile copies of it are verified byte-identical. The general composer has no Product/Service question of its own, so it offers both lists rather than guessing; the focused Requirement sheet is where the question belongs.
  - **Stale-category guard.** Switching Product↔Service re-checks the selected category against the new list, so a service requirement cannot be filed under "Textiles" by leaving a pick behind.

### Changed
- **Post a Requirement becomes four forms behind two questions (mobile).** The screen was a single buyer form — what do you need, quantity, budget, category — which only a person buying a physical thing in a measurable amount could fill in. A salon owner does not buy by the metre, a caterer has never seen "GSM" or "MOQ", and neither had any way to *advertise* here at all: the screen assumed every member was a buyer of goods, when more than half of the members it is built for are service businesses. It now asks two questions and shows only what the answer needs — I need/I offer, then Product/Service, giving Form 1 (what/qty/when/deliver-to), Form 2 (what/how often/when/**where**), Form 3 (what/price/MOQ/area + photo) and Form 4 (what/price/where/**days** + photo).

  - **"Where?" is the field whose absence broke the service case.** A CA works online; an electrician has to come to the shop. It reuses `products.delivery_mode` from migration 0055 (`onsite|remote|hybrid`) rather than inventing a second vocabulary, so a requirement and a listing can be matched on one set of words.
  - **The routing premise in the brief did not hold, and the fix is in the app rather than in signup.** It assumed business type was declared at signup; it is not. Signup captures a job *title* (Founder, Consultant, Freelancer), and `businesses.business_type` is free text written only by the admin console and the CSV importer, so it is empty for essentially every real member — "I offer" had nothing to read. The question is now asked the first time someone posts and remembered in `businesses.trade_kind`, keeping the promise that nothing is asked twice without a signup change or a backfill.
  - **Categories follow the Product/Service answer instead of being replaced.** The brief said to swap the seven industrial categories for twelve local ones. Doing that literally would fix the salon owner by breaking the fabric wholesaler and the battery dealer, for whom "Textiles" and "Electronics" are the right words. Services get the twelve; products keep the seven, translated. "GSM" and "MOQ" are gone from every placeholder.
  - **Telugu leads, English sits underneath.** Option chips are Telugu only, as the mockups show, with the English in each field hint so the form stays answerable by members who read English more comfortably.

### Database
- **`0146_requirement_posting.sql`** — `rfqs` gains `kind`, `needed_when`, `frequency`, `delivery_mode` and `deliver_to` (it had carried only title/category/city/budget/quantity since 0001, so nothing the service half of the screen asks had anywhere to land); `products` gains `work_days` (ISO weekdays — a weekday set is filterable, whereas opening hours are a chat topic); `businesses` gains `trade_kind`. Deliberately not reusing `business_type`: it already holds imported free text like "Manufacturer", and constraining it would reject existing rows. Two indexes for the queries the screen creates. **Pushed to the live database** and verified by selecting every new column directly — a query that would raise 42703 on any missing one — with a deliberate bad-column control run alongside to prove the check can actually fail. Additive only (`add column if not exists` / `create index if not exists`), so no existing row or query was touched.

### Key files
- [`supabase/migrations/0146_requirement_posting.sql`](supabase/migrations/0146_requirement_posting.sql) — new
- [`mobile/lib/requirement-catalog.ts`](mobile/lib/requirement-catalog.ts) + [`src/lib/requirement-catalog.ts`](src/lib/requirement-catalog.ts) — the four forms vocabulary, mirrored the way `legal-content.ts` already is; values match the DB checks exactly
- [`mobile/app/create/requirement.tsx`](mobile/app/create/requirement.tsx) — rebuilt around the two questions, including a real multi-select `DayToggles` for Form 4: it was first written as one single-select `ChipRow` per weekday, which renders seven separate chip containers and reads as seven controls instead of one
- [`mobile/lib/rfq.ts`](mobile/lib/rfq.ts) — `createRfqRow` and `createCatalogueProduct` carry the new fields; listing photos now land in `product_media`

### Changed
- **A club now keeps its identity on screen, and its panes are a swipe apart.** The club screen put the cover, avatar, name and meta inside the page scroller, and hid the whole top bar on scroll-down. Two flicks in you were looking at an unlabelled list — no cover, no name, and no way to reach another pane without scrolling back to the top first. That is what made the screen read as bare: not a shortage of content, but the loss of the thing the content belongs to.

  - **The identity is now a fixture.** It opens expanded — cover, avatar, name, the official/paid/owner chips, the member·location·access line, the blurb and the actions — and condenses on scroll into a compact bar carrying a small avatar and the name. The pane switch is pinned underneath the entire way, so you are never more than a glance from knowing which club you are in, or one tap from any of its five panes.
  - **Built from transforms, not an animated height.** The hero and the switch ride one stack that translates up by exactly the distance which leaves the switch under the compact bar; the hero's last rows finish behind that bar rather than being unmounted. Animating a real height would re-layout on every frame and drag the pane's list with it. The height is *computed* from the same constants the layout uses (`clubHeaderHeight()`), not measured — measuring would mean laying out at the wrong offset once and visibly jumping.
  - **Five panes, swipeable, on Home's gesture.** Overview · Chat · Ask · Events · People now sit in the same `PanePager` that Home uses between Explore and the feed, and the segment thumb tracks the drag 1:1 rather than snapping after the page has already changed. A second, different way to change panes would have been a second thing to learn.
  - **Each pane owns its scroll position.** A single shared offset would have lied: scroll Chat down, swipe to Events — still at its top — and the header would stay collapsed over a list that had not moved. Every pane keeps its own offset and the header mirrors whichever pane is on screen, both writes in one worklet so the cover never trails the finger.
  - **The club's own accent colours its chrome.** The segment thumb, the primary action and the coverless fallback all take `community.accent`, which was already on every community record. Clubs are places; the chrome saying which place you are in cost nothing to add.

### Fixed
- **Post a Requirement stopped overriding the language setting.** The forms shipped with a Telugu string hardcoded beside every English one and rendered both, so a member who had chosen English or Hindi in Settings got Telugu anyway — the one screen in the app that ignored the language they picked. Labels are now plain English keys resolved through `t()` at the point of use, exactly like the rest of the app, and the Telugu moved into the `UI.te` tables both clients already use. Telugu appears when Telugu is selected, and not otherwise; it is now confined to `i18n.ts` and `legal-content.ts` with none left in any component.
- **The clubs hub joins the same palette and type scale.** The listing had the same two faults as the club pages, and one of its own. Its chrome — the welcome card, the primary action, the chat button — was painted in `colors.events`, the **events feature accent**, because the palette has feature colours for market, learn, ai and events but none for communities; clubs were wearing another product area's teal. Coverless club cards then tinted themselves with `community.accent`, so a grid of them came out a patchwork of hues belonging to no palette this app uses. Both now resolve to brand blue and `softBlue`, matching the club detail page, so the whole clubs area reads as one product area.

  Type went the way Explore's did: **14 sizes down to 4** (9, 10, 10.5, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 16, 18, 23 → a 10 stamp plus the blueprint's 14/16/18), and the 800/900 weights that carried 26 of the screen's 34 text styles dropped to 600/700 so headings lead again. Seven outer containers that were sitting at 14 or 16 now share `LIST.padH` (20), so the section headings, the district card, the tools panel and the club list finally share a left edge — the inner button paddings were left alone, since those are control geometry and not page margin.

- **The club pages use the platform palette again.** The redesign above shipped with the club's own `community.accent` tinting the pane-switch thumb, the primary action, the Paid chip and the coverless cover. That was a deliberate choice and it was the wrong one: accents are seeded per club right around the hue circle, so the one control a member navigates by changed colour on every club they opened, and most of those hues belong to no palette this app uses — the screen read as odd next to the rest of the product. Chrome is the platform's; a club's identity is carried by its cover and avatar, which are genuinely its own. The switch and the primary action are brand blue (the same fill as Home's capsule), Official is `softBlue`/`blue` and Paid is `softGold`/`#B45309` — the exact values the old club hero already used — and a coverless club gets a soft blue wash instead of a random hue. Every colour in both new components now resolves from the theme.

- **The primary action on a club no longer depends on a pane you cannot see.** Deep links carrying the web's tab ids (`feed`, `discussions`, `members`) now resolve to the app's Overview, Ask and People rather than silently falling back to Overview, so a shared club link lands where the sender was. The tab intent is routed through one `goToTab()` that moves the pager index, the mirrored scroll offset and the pane state together — setting the state alone landed `?tab=chat` on the chat pane while the header was still reading Overview's scroll position.

### Added
- **Web parity on the club pane switch.** Events and People now carry counts, as the web club page does — they are the two panes whose question is "is there anything in here", and a count answers it without a tap. The events count is reported up out of the events pane rather than refetched. The first pane is named **Overview**, matching the web instead of the app's internal "home".
- **The Explore pane now obeys the design system the repo already had.** Explore was rebuilt against the UI blueprint tokens in [`mobile/lib/design.ts`](mobile/lib/design.ts) rather than its own numbers. The screen did not look busy because it held too much — it holds exactly what it held before — it looked busy because nothing agreed with anything else:

  - **Twelve font sizes became three.** The panel was carrying 26, 15, 14, 13, 12, 11.5, 11, 10.5, 10, 9, 8.5 and 8px, with weight 800 or 900 on nearly every line. When everything is bold nothing leads, which is the exact failure the blueprint's two-weight rule was written to prevent. Type now comes from `TEXT`/`TYPE`, and hierarchy comes from size and colour as intended.
  - **Five horizontal margins became one.** The hero sat at 16, the job cards and section headings at 14, rows at 14, the nudge at 14 — so no two things on the screen shared a left edge and the page read as a stack of unrelated cards. Everything now sits on `LIST.padH` (20) and lines up top to bottom. This is the single change that does most of the work.
  - **Section rhythm became legible.** Every gap was 16–18px, so "next section" and "next row" looked identical. Now `GAP.label` (12) separates a heading from what it introduces and `GAP.section` (28) separates sections, which is what makes the pane scannable rather than merely spacious.
  - **The shortcut chips went from four across to three, and lost their badges.** Four across left 74dp for a label, which is why the labels were 11px and "Marketplace" still truncated; three leaves room for real body type so every destination reads in full. All eight chips also carried a floating 8px stamp ("B2B SHOP", "NETWORKS", "MEETUPS"…) hanging off the icon's bottom edge — eight identical shouts, which is informationally the same as none, at a size below legibility. The illustration already carries the colour and the meaning.
  - **One micro size for stamps, instead of four.** Badges are marks on an object, not text, so they legitimately sit outside the blueprint's three sizes — but the panel had 10, 9, 8.5 and 8px versions of the same idea. There is now a single `STAMP` size, used for the job-card tag and the rail's kind label and nothing else, documented in place with the reason it exists.
  - **Stamps and action text take their colour from their own illustration.** The primary job card's CTA was hardcoded `#F97316` orange regardless of which job was primary, and the badge tints were hardcoded orange-for-primary / blue-for-compact. Both now read the accent out of `ILLUSTRATION_CONFIG`, so a card's tag, arrow and icon are the same colour by construction rather than by coincidence.
  - **Only the primary job card is stamped now.** When all three cards carried a tag there was no primary, which defeated the point of having one large card and two small ones. The compact cards show their hint instead — text that was already written and previously only reachable by a screen reader.

### Fixed
- **The primary job card no longer promises the wrong action.** Its action row was the literal string `"Broadcast requirement"`, printed whichever job happened to be primary. With the requirements surface switched off in the kill-switch, "Find a supplier" became primary and still told the member it would broadcast a requirement. Each job now carries its own `action` label ("Browse the directory", "List a product", "Open the marketplace"), and it is localised like the rest of the card — the hardcoded string was also the one piece of copy on the screen that no translation could reach.
- **The live rail's height constant matches the card again.** The rail is a horizontal `ScrollView` nested in a vertical one, so it has nothing to measure against and its height must be stated — get it wrong and Android collapses the rail to zero and the section below paints on top of it. Merging the card's `proof` and `meta` onto one footer line changed the card from four children to three, so the constant was re-derived from the new box (140, from 28 padding + 36 thumbnail + 40 title + 20 footer + 2 gaps) rather than adjusted by eye. Sharing that line is also what pays for the larger body type without the rail growing.
- **A long budget no longer pushes the city out of a rail card.** The footer holds two competing strings; `meta` now yields three times as fast as `proof`, so an oversized budget truncates the location rather than the reason the card is worth tapping.

### Key files
- [`mobile/components/explore-panel.tsx`](mobile/components/explore-panel.tsx) — the whole presentation layer rebuilt on the design tokens. Every data path, fetch, surface gate and route is untouched; this is a styling and copy change, not a behaviour one.

No migration. `npx tsc --noEmit` clean.

### Release
- **Release 1.2.12 (114)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.12-114.apk` (125 MB, 131,531,217 bytes, byte-identical to the local build), with `system_settings.app_update` upserted so every device below versionCode 114 is offered it. Non-mandatory. The 1.2.11 APK was removed from the bucket by the publish script — confirmed 404 afterwards. `assembleRelease` in 2m 35s; `output-metadata.json` read back to confirm 114/1.2.12.

  Carries the clubs-hub redesign and the club palette correction above — 1.2.11 shipped the club redesign with the per-club accent chrome, so this is the build where the clubs area actually looks like the rest of the app. Still **no device pass**; the club Chat pane's composer keyboard handling remains the open risk.

- **Release 1.2.11 (113)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.11-113.apk` (125 MB, 131,531,149 bytes, byte-identical to the local build), with `system_settings.app_update` upserted so every device below versionCode 113 is offered it. Non-mandatory. The 1.2.10 APK was removed from the bucket by the publish script — confirmed 404 afterwards. `assembleRelease` in 2m 53s; `output-metadata.json` read back to confirm the artifact carries 113/1.2.11.

  Ships the club redesign above. **Cut without a device pass** — the screen typechecks and the collapse geometry is computed rather than measured, but the chat pane's composer keyboard handling was moved from the screen's single outer scroller into its own pane scroller, and that behaviour only really proves itself on hardware. Non-mandatory, so nobody is forced onto it.

- **Release 1.2.10 (112)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.10-112.apk` (125 MB, 131,519,657 bytes, byte-identical to the local build, served as `application/vnd.android.package-archive`), with `system_settings.app_update` upserted so every device below versionCode 112 is offered it. Non-mandatory. The 1.2.9 APK was removed from the bucket by the publish script — confirmed 404 afterwards.

  **1.2.9 (111) was already published, so the version had to move before building.** `mobile/android/app/build.gradle` and `mobile/app.json` both still read 1.2.9/111; building in that state would have produced an APK that uploads cleanly and is then offered to nobody, because every installed device already reports versionCode 111. Both were bumped to 1.2.10/112 and `npm run apk:check` confirmed they agree before gradle ran. The built `output-metadata.json` was read back to confirm the artifact genuinely carries 112/1.2.10 rather than trusting the build to have picked it up.

  Ships the Explore rebuild above, plus the mobile work accumulated since 1.2.9: the Clubs tab, the communities hub, the message composer and reaction tray, launch sounds, and fixes across chat, marketplace, search and settings — 71 modified files and ~20 new ones. `assembleRelease` (no `clean`) in 4m 53s.

  **Not visually verified.** The Explore pane was checked by typecheck and by construction against the design tokens, not on a device. It is the screen this release changes most.

---

## 2026-08-17 — Email templates get a studio, and the platform gets a user manual

### Added
- **The notification fan-out now actually delivers on every channel, and the Notification center is real.** Three of the five channels were fiction. `send-notification` wrote the in-app row and pushed to Expo; email, SMS and WhatsApp were status strings:

  ```ts
  channels.email = Deno.env.get("RESEND_API_KEY") ? "queued" : "no provider key"
  ```

  Nothing was sent, and the env vars consulted were never set — the real keys live in `comm_providers`. A caller saw `"queued"` and reasonably concluded the message went out. What landed:

  - **SMS** (`_shared/sms.ts`) — MSG91, Twilio, Textlocal, Fast2SMS, Kaleyra. Each surfaces the vendor's own response text rather than collapsing to ok/failed, because on Indian routes a provider can accept the request and still drop it downstream for a **TRAI DLT** template or sender-ID mismatch, and that needs a different fix from bad credentials.
  - **WhatsApp** (`_shared/whatsapp.ts`) — AiSensy, Interakt, MSG91, Gupshup, Twilio. Shaped around the constraint that matters: WhatsApp does not permit arbitrary business-initiated text, so an approved template name (from `comm_templates.provider_tpl_id`) is the real path and free-form only works inside the 24-hour service window. The vendor's rejection is passed through verbatim so "outside the window" is distinguishable from "wrong key".
  - **Phone normalisation** (`_shared/phone.ts`) — `profiles.phone` is free text ("98765 43210", "+91 98765-43210", "091-…"), and every vendor wants digits or E.164, so an unnormalised number was a silent non-delivery. Defaults to +91; a number that already carries a country code keeps it.
  - **Web push** (`_shared/webpush.ts`, `public/sw.js`, `src/lib/web-push.ts`) — VAPID-signed and encrypted via `web-push`, **lazily imported inside try/catch** so a runtime resolution failure degrades to "web push unavailable" instead of taking down the in-app notification every member depends on. The service worker had no `push` handler at all; it now shows a notification on every branch (a push that shows nothing is a Chrome `userVisibleOnly` violation and the browser substitutes its own "site updated in the background" notice), collapses repeats about one entity by tag, focuses an existing tab on click rather than opening a duplicate, and handles `pushsubscriptionchange`. That handler alone is **not** recovery, though, and the first cut treated it as if it were: it posted a `PUSH_RESUBSCRIBE` message to open clients when nothing anywhere listened for it, and the event fires precisely when the page is usually closed. `syncPushSubscription()` is the actual fix — it runs on every app start, re-subscribes when permission is already granted but no subscription exists (no user gesture is needed at that point), and re-upserts the current endpoint. The worker's message is now listened for too, as the fast path when a tab happens to be open.

    **That sync then broke multi-device push, and no longer does.** Its first version deleted every other `platform='web'` row for the member, meaning to clear a rotated endpoint — but it cannot tell "my own previous endpoint" from "my other device's current one". A member enrolled on a laptop and a phone had two valid subscriptions: opening the app on the laptop deleted the phone's, opening it on the phone deleted the laptop's, so they ping-ponged and only the most recently visited device ever received a push — while the settings screen promised each browser was enrolled separately. Nothing is pruned there now. A dead endpoint does not need guessing at: the push service reports it, `sendWebPush()` collects the `404`/`410` responses and `deliverPush()` deletes those exact rows, which is per-endpoint, authoritative, and costs one wasted attempt instead of someone else's working subscription. **Settings → Notifications now lists every enrolled device** with the current one marked and a remove button each, so per-device enrolment is checkable rather than a claim in a paragraph.

    **And turning push off then survived only until the next page load.** Unsubscribing clears the subscription but leaves *permission granted*, so the sync saw "granted, no subscription", read it as rotation, and re-subscribed — the off switch worked until you reloaded, and removing another device was undone the next time that device opened the app. In the browser those two situations are indistinguishable, so migration 0145 adds `devices.device_id`, a stable per-install id from `localStorage`. **The row is now the intent**: present means this install should be enrolled, absent means it should not. No row → do not subscribe, and unsubscribe the browser so both sides agree, which makes revoking a *remote* device real because that device sees its own row is gone. Row but no subscription → genuine rotation, re-subscribe. Rotation cleanup is scoped by `device_id`, so it prunes only this install's stale endpoints. Where `localStorage` is unavailable, automatic re-subscription is skipped rather than guessed — a member who turned push off stays off.

    **That index then broke the rotation recovery it was added to enable.** The upsert conflicts on `(user_id, push_token)`, so a rotated endpoint makes it an `INSERT` — which collided with the row still holding the old endpoint under the same `device_id`, and the prune that would have cleared it ran *afterwards*. Rotation therefore hard-failed on a unique violation. Persisting a subscription now happens in one place, `storeSubscription()`, which **prunes this install's stale rows before upserting** so there is nothing to collide with, and surfaces a prune failure instead of swallowing it. Both enrolment and sync go through it, and a test asserts the ordering plus that no other code path writes to `devices`. Subscriptions live in `devices` beside the Expo tokens, so there is one table, one RLS policy and one cleanup path; a `404`/`410` from the push service prunes the row.
  - **Quiet hours and per-channel consent**, as pure testable logic in `_shared/recipient.ts`. `planChannels()` fails **closed**: if the preference row cannot be read, nothing is mirrored outside the app. Quiet hours silence push, SMS and WhatsApp — the ones that interrupt — and deliberately leave email, which does not buzz a phone at 3am. `critical` priority and `security` type override quiet hours but **never** override a channel the member switched off. `inQuietHours()` handles the wrapping 22:00→07:00 window, which is the normal shape rather than an edge case.
  - **Every attempt is logged to `comm_logs`**, including the ones deliberately not made, with the reason (`channel_off`, `quiet_hours`, `no_phone_number`, `no_preference_record`, `preference_lookup_failed`). That required migration 0144: `comm_logs.channel` had allowed only `('email','whatsapp','sms','system')` since 0021, so **a push outcome was literally unloggable** — the new dashboard's Push tile would have read 0 sent however many devices were reached, and the skipped counts would have been permanently zero. `'push'` is now an allowed channel and both push results and suppressed channels write rows. The dashboard hides `skipped` by default behind a toggle, since it is four rows of noise per notification, but keeps them because "why didn't I get an email?" is the most common support question and there was previously nothing to answer it from.

  - **Audience targeting and template selection.** The composer sends to **one member, everyone, a community/club, a specific plan, all paid members, or all free members**, and picks which `comm_events` template supplies the email/SMS/WhatsApp wording (the picker lists only events that actually have active templates, and shows which channels each covers). The segment size is counted and shown *before* sending, and a segment send is confirmed with the real number rather than a generic prompt, because it cannot be undone.

    The split matters: an in-app notification is a row, so **the whole audience gets it in one insert** and sees it immediately. Push, email, SMS and WhatsApp are per-member API calls that cannot be, so the server handles a page of 20 and the client drives the pages with a progress bar. That means **closing the tab stops the external channels partway** — the UI says so while it runs, and the response always reports exactly how far it got. Audiences above 5,000 are refused rather than silently truncated, since beyond that a real queue is needed. Single and segment sends share one `deliverToMember()`, so a segment cannot get different consent, quiet-hours or template handling from an individual.

    **That paging first skipped and duplicated members, and no longer can.** It walked a numeric offset over an audience re-resolved on every page — two independent faults. The `community`, `plan` and `paid` queries carried **no `ORDER BY` at all**, so page boundaries were undefined even against unchanging data; and any membership change mid-broadcast (a signup, someone joining the community, a subscription lapsing) shifted every later index by one, dropping or repeating whoever straddled the boundary. The audience is now resolved **once**, and the resolved (member, notification) pairs are handed back as a frozen work-list the client pages through — so the members who get the external channels are exactly the ones who got an in-app row. Every audience query also orders by a unique key (`id` / `user_id`) rather than `created_at`, which can tie. Covered by an exactly-once invariant over 10 audience sizes × 4 mid-run mutation points.

  **Admin → Notification center** was entirely invented — "1.2M" push sent, "840k" email, a 68% WhatsApp open rate, a compose box wired to nothing and a Schedule button that toasted "No recipients yet". It now reads real counts from `notifications` and `comm_logs`, searches real members, sends through the real fan-out, and shows the **per-channel outcome** of that send. It offers one recipient at a time and says so: a segment broadcast needs batching and a queue that survives a closed tab, and a button promising otherwise would be the same lie the mock told.

- **The comms plumbing is shared, not copied.** `_shared/comm-context.ts` now owns the four things both functions need — the provider for a channel, the template for an event, the base variables, and the delivery log — and `comm-gateway` was refactored onto it, deleting its local copies. They were about to diverge the first time a variable was added.

- **An Email Template Studio in the admin, and the event tagging that makes templates actually send.** `comm_templates` has existed since migration 0021, but it was a flat list of rows: a template could be written and saved, and then nothing would ever use it. The only consumer in the entire codebase was `auth-otp`, which looked up the single hardcoded key `auth.otp.email`. There was no way for an admin to say *"this design is the welcome email"* — and so, in practice, the platform sent exactly one templated email.

  Three pieces close that gap:

  - **`comm_events` — the catalogue of moments the platform can send on.** 28 seeded events across six groups: lifecycle (welcome, follow-up, profile incomplete, re-engagement), account & security (sign-in code, verify email, password reset, password changed, new device), subscriptions & billing (started, renewed, expiring, cancelled, trial ending, payment received, payment failed, invoice), marketplace (RFQ, quote, order), engagement (follower, community invite, event reminder, course, digest) and system (staff invite, announcement).
  - **`comm_variables` — the merge-token palette**, 100+ tokens scoped either `global` (`{{user_first_name}}`, `{{app_name}}`, `{{unsubscribe_url}}`…) or to one event (`{{reset_url}}` and `{{minutes}}` only appear on password reset). Each carries a label and a realistic example, which is what lets the editor offer a palette instead of asking admins to guess token names.
  - **`comm_templates.event_key` + `is_default` — the tag itself**, with a partial unique index and a `BEFORE` trigger so promoting a template automatically demotes the previous default rather than tripping the constraint. `comm_template_for_event()` resolves the right one at send time, preferring the exact locale, then `en`, then the default.

  **The studio is organised around the event, not the template**, because the question worth answering at a glance is "what does a member actually receive when they reset their password?" — including when the answer is *nothing*. The list is the event catalogue with its live template shown inline, a **Gaps** counter, and a "Needs a template" filter.

  The editor is a split view: **blocks on the left, a live render on the right that recompiles on every keystroke** with sample values merged in, switchable between desktop and a 390px mobile frame. Ten block types (heading, text, button, list, callout, code box, image, divider, spacer, raw HTML), a theme panel (brand/page/card colours, widths, radii, logo, footer, unsubscribe), and a variable palette whose chips **insert at the cursor** of whichever field was last focused. A lint panel flags the failures that are invisible in an editor and obvious in an inbox: an unfilled token, a button pointing nowhere, a subject long enough to be truncated, a template that is active but *not* the default for its event.

  **The AI bar sits above the design**, because drafting is the step before designing. It returns *blocks*, not an HTML blob — asking a model for HTML produces a draft that opens straight into code mode and drops the admin out of the visual editor. Model output is treated as untrusted input: block types are allowlisted and unknown fields dropped, so a hallucinated `{"type":"script"}` never reaches the compiler.

  **`compileEmailDesign()` is the single source of truth for output.** The design document is authoritative and `body_html` is recompiled from it on every save, so there is one place to fix a rendering bug rather than one per saved template. It emits what email clients actually need rather than what the app UI uses — tables for layout, inline styles only, bulletproof table-cell buttons, a hidden preheader — because Gmail strips `<style>`, Outlook renders through Word, and neither has flexbox.

- **Custom templates: your own events, your own variables, and AI that knows about them.** The studio could only tag to the 28 seeded events, which cover the platform's own moments and nothing an operator invents — a festival offer, a district meetup, a partner announcement. **Custom template** now creates an event of your own (`is_system = false`, so unlike the built-ins it stays deletable) and drops you onto a blank canvas rather than a starter design pretending to know what the email is for.

  The part that makes it genuinely yours is per-event variables, added in the editor's Settings tab. One token feeds four things at once: the insert palette, the live preview's sample value, the linter (which otherwise flags it unknown and warns it will send empty), and **the AI prompt — built from the same list, so the model is told to use your token instead of inventing its own.** Tokens are slugified into the `[a-z][a-z0-9_]*` alphabet the `{{…}}` renderer actually accepts, so a name like "Diwali offer!" cannot produce a token that silently never substitutes.

  **The AI draft was failing on custom templates, and the gateway was never the problem.** `ai_usage_events` showed every `email-studio` call succeeding against the platform's configured model — so a usable reply was arriving and the *parser* was discarding it. It demanded strict JSON containing a `blocks` array whose `type` values matched this file's vocabulary exactly, extracted the JSON with a greedy first-brace-to-last-brace match, and returned "try again" for anything else. Three common shapes died there: markdown-fenced JSON, JSON with prose either side of it (the greedy match swallowed a trailing `{…}` and broke `JSON.parse`), and correct JSON using ordinary synonyms — `title`, `paragraph`, `cta` — instead of `heading`, `text`, `button`.

  **The actual root cause was the token budget, not the parser.** `ai-gateway` hardcoded `maxTokens = 1024` and the handler never overrode it, so a full block document was **cut off mid-object**. The reply was well-formed right up to where it stopped, which is why `JSON.parse` and a balanced scan both failed on it. `max_tokens` is now caller-controllable (clamped 256–4096) and the studio asks for 2048.

  Truncation is also handled rather than just avoided: `salvageBlocks()` scans the `blocks` array for balanced objects and keeps the ones that finished, so a draft cut off in its fifth block still yields four, with `subject` and `preview_text` recovered by narrow patterns since they precede the array. And a **JSON-shaped reply never goes through prose conversion** — the first version of the fallback put one Text block per line of JSON source into the designer (`{`, `"subject": "…"`, `"blocks": [`), visibly worse than the error it replaced. That path now reports that the reply was cut off.

  **And because a model only complies *most* of the time, the failure was intermittent** — which reads as random breakage rather than a gap. Two things address that. `repairJson()` undoes the defects small models actually emit, each unambiguous to reverse: a trailing comma before `}` or `]`, curly quotes, `// …` commentary inside the object, and unquoted keys. Single-quoted strings are converted **only** when the reply contains no double quotes at all, since doing it otherwise would corrupt every apostrophe in the copy — asserted by a test. And a draft that comes back empty is **retried once** with a schema-only prompt: no explanation, just the shape. A model that narrated its way out of JSON on the first pass usually complies when the request is nothing but a schema, and one retry is cheaper than making the operator press Generate again and hope.

  The parser also unfences, extracts the first *balanced* JSON span (string-aware, so a `}` inside a quoted value does not end it early), accepts a bare array of blocks, maps ~25 type synonyms and the field aliases `content`/`label`/`href`/`values` onto the real block shape, and splits a newline-joined list back into items. Critically it **no longer dead-ends**: a prose reply is converted into blocks — markdown headings become headings, bullet runs become lists, `[label](url)` becomes a button, `Subject:`/`Preview:` narration is dropped — because the words are the hard part and the structure is not. The allowlist stays closed, so `{"type":"script"}` is still rejected. 18 assertions cover each shape.

  Also fixed: the template created straight after a new event was named "New email" rather than the event's name. `load()` sets state but the follow-on call runs before React re-renders, so the lookup missed; the name is now passed through.

  Guard rails: built-in events refuse deletion (platform code resolves templates by those keys, so removing one silently stops a real email), an event with templates still tagged refuses until they are retagged or deleted, deleting an event clears its variables, and a duplicate key is refused rather than colliding. One trap caught by its own test: `EVENT_GROUPS` had no `custom` entry, and both the catalogue and the event dropdown iterate it — a created event would have rendered **nowhere at all**.

- **Ten ready-to-send starter templates** (welcome, follow-up, password reset, verify email, subscription started, subscription expiring, payment received, payment failed, new RFQ, staff invite), seeded active and default so each event works on day one. The migration is **generated** by `scripts/generate-email-seeds.mts` running the same compiler the studio uses — hand-writing the HTML in SQL would have made it a second source of truth and guaranteed drift.

- **A real send path.** `comm-gateway` gained `send-test` (renders the current editor state, unsaved edits included, through the default provider) and `send-event` (resolves the template tagged to an event, merges variables, sends) — the latter callable server-to-server with the shared `INTERNAL_FUNCTION_SECRET`, so any part of the platform can now trigger "send the welcome email" without knowing a template key. The vendor adapters moved to `_shared/email.ts` covering Resend, SendGrid, Brevo, MailerSend and Postmark.

  `send-event` takes a **`user_id`** in preference to a bare address: that is what lets it read the member's email preference and fill in their name and address automatically. It supplies a **base variable set** — `app_name`, `app_url`, `logo_url`, `support_email`, `login_url`, `preferences_url`, `year`, and the `user_*` fields from the profile — with caller-supplied vars layered on top.

- **One-click unsubscribe, and a Settings tab that makes the preference real.** Every template footer offered "Unsubscribe" and there was nowhere for it to go — `notification_prefs` had existed since migration 0001 and `send-notification` had always read it, but **nothing in web or mobile ever wrote it**, so the row sat at its defaults for every member on the platform. Two additions close that:

  - **`/unsubscribe`** — a public page, reachable with no session because the reader is in their inbox on some other device. The link carries an **HMAC-SHA256 token** over the member id (`_shared/unsubscribe.ts`), so no table and no login is needed, it cannot be guessed without the server secret, and a token for one member cannot unsubscribe another. The gateway action sits ahead of the staff gate for that reason; the worst a forged request achieves is nothing, and a valid one does exactly what the member asked. Only `email` is written, so a member's push/SMS/WhatsApp choices survive. Where no signing secret is configured the footer falls back to the settings page rather than minting a dead link.

    **The page asks for confirmation rather than acting on load, and takes the credential out of the URL immediately.** The first cut ran the unsubscribe from a mount effect, which is the classic way to get members opted out of email they never chose to leave: corporate mail scanners — Outlook Safe Links, Mimecast, Barracuda — fetch every URL in a message before the recipient ever sees it, and some render JavaScript while doing it. That is precisely why RFC 8058 requires a POST rather than a GET side effect. The mutation now runs only from a click. Separately, a signed credential sitting in a query string leaks into the `Referer` sent to every third-party resource the page loads, into browser history, and into any page-view analytics that records full URLs — this app has none today, but adding some later would have silently started harvesting live unsubscribe credentials. The token is now stashed in origin-scoped `sessionStorage` (which survives a refresh, unlike the stripped URL), removed from the address bar via `replaceState` on mount, cleared once spent, and the page is `noindex` with `referrer: no-referrer`.

    **Stripping the URL is conditional on the stash actually being readable back.** Doing it unconditionally meant that wherever `sessionStorage` is unavailable — Safari Private Mode, blocked cookies, a sandboxed iframe, an embedded webview — the page discarded the only durable copy of the token and got nothing for it: the click still worked, but a reload left the member permanently unable to unsubscribe. Storage now has to confirm the write is retrievable before the URL is given up; when it is blocked the token stays in the URL, where `noindex` and `referrer: no-referrer` still bound the exposure, and it is cleared once the unsubscribe succeeds. The decision lives in `src/lib/unsubscribe-link.ts` as a pure function so the failure matrix is testable rather than reachable only through a browser in private mode.

    **Initialisation runs once and cannot speak over a result.** Clearing the token from the address bar on success calls `replaceState`, and the App Router syncs `useSearchParams` with native History API calls — so that change re-fired the effect keyed on the params. It then found no token in the URL and no stash (just cleared, being spent), concluded the link was invalid, and replaced the "you're unsubscribed" screen with an error for someone whose unsubscribe had in fact just succeeded. Initialisation is now latched by a ref and additionally refuses to run over a `working` or `done` state, and it reads the live `window.location.search` as a fallback so a once-only run can never latch a wrong answer.
  - **Settings → Notifications** — per-channel switches for push, email, SMS and WhatsApp, with copy stating plainly that transactional mail cannot be turned off. This is what `{{preferences_url}}` now points at.

- **`comm_events.is_transactional`** — the line between mail a member may refuse and mail they may not. Security, billing and legal events (sign-in code, verify, password reset/changed, new device, all subscription and payment events, order confirmed, staff invite, account deleted) are transactional; welcome, follow-up, digests, announcements and social events are not.

- **A complete member-facing guide to the product, `docs/USER_GUIDE.md`.** Everything written about Unikbiz until now described how it is *built* — `FRONTEND_APPS.md` is a route map and a component inventory, `BACKEND.md` and `DATABASE.md` are for engineers, and the changelog is a record of deltas, not a description of the thing. Nobody could hand a new member, a partner or a salesperson a single document that answers "what is on this platform and why would I use it".

  This is that document, written strictly from the point of view of somebody with an account and no platform role. Every screen a member can reach is covered — the landing page, the twelve-step signup wizard, the three navigation shells (desktop sidebar, mobile bottom bar, the five phone tabs), and then all twenty-four sections in turn: Home feed, Explore, Marketplace, product pages, Requirements and the quote engine, Directory, business profiles, My Businesses, the Workspace back office, the Locker, Clubs, Events, Learning, Messages, Notifications, Profile, Unik AI, Analytics, the mobile Workspace hub, Leaderboard, Invite & Earn, Pricing and Billing, Settings, and the public/legal pages.

  Each section says what is on the screen, what a member can do there, and — the part the existing docs never carried — **why it earns its place**. The plan matrix, the ten reputation pillars and their weights, the full points table, the seven trust levels, the twelve translation languages, the storage and upload caps, and the proration rules are reproduced as tables so the guide can be read without the app open.

  It closes with task recipes ("I want to get found by buyers", "I want quotes instead of chasing") and an A–Z index, so it works as a reference and not only as a read-through. Admin and staff tooling is deliberately excluded throughout — nothing in the guide requires a platform role.

  No code changed and no migration was applied; this is documentation only.

- **A landing-page rebuild plan, `docs/LANDING_PAGE_PLAN.md`.** Reading the new user guide against the live homepage makes one gap obvious: **the landing page sells a business social network, and the product is a business operating system.** The requirement→quote→deal engine — the thing a buyer with a live need actually arrives for — sits ninth on the page, behind six sections of context. The Locker, the twelve content languages, and the published points table (where *Followers is weighted 6%*) appear nowhere at all.

  The plan is written against how the homepage really works rather than as a wishlist: it is an ordered list of typed blocks in the database, rendered per request, so **every proposed change is tagged `[CMS]` (a publish, minutes, no deploy) or `[CODE]` (a new block type — content type, `BLOCK_META` entry, `defaultContent` with real shipping copy, `normalizeContent` case, renderer, builder editor, or the homepage goes blank the first time somebody saves).** That split is what makes it sequenceable: an entire rewrite of the hero, the seven feature spec sheets, the support trio and the mobile block ships in Phase 1 without a deploy at all.

  It proposes a new narrative spine — hook → recognition → **mechanism** → proof → breadth → belonging → risk reversal → act — which mainly means moving *how a deal actually happens* from position nine to position three, and six new blocks: `dealFlow` (the five-stage roadmap, with the honesty footnote about never inventing a date), `pricingTeaser` (reading from `src/lib/plans.ts`, never re-typed), `trustLadder`, `faq` (with `FAQPage` schema — the cheapest rich-result win the domain has left), `reputation`, `languages` and `onboardPreview`.

  **Auditing the landing CSS for that plan turned up a live defect: the homepage is running a second palette.** The app's "Color System v3.2" gives every module one colour with one job; the `lp-*` block hardcodes a generic palette that was never part of it. The six accent names are defined **twice, differently, and both definitions render on the same page** — `landing-atoms.tsx` maps them to the real tokens while `globals.css` maps the same names to raw hex, and they disagree on five of six. The builder labels one of them **"Market rose"**: an editor who picks it gets crimson `#e11d48` on a `why` card and the marketplace ochre `#a96512` on a `feature` block. Also found: `#f59e0b` still appears 9 times — the exact value the token table retired when gold was split from market, because it made every trophy and rating star wear the Marketplace's section mark — and `#1d4ed8` is hardcoded 49 times, so the brand colour is frozen and a brand change never reaches the homepage.

  The plan's new §4 documents the evidence, states what is *not* wrong and must stay (the page is light-only by deliberate decision, and its accents were deepened on purpose because pale tints do not survive on white), and prescribes a fix that respects that: **derive** light-surface variants from the tokens with `color-mix` rather than pasting in app values tuned for a different shell. It lands as **Phase 1.5** — before any new block, so everything built after inherits the tokens instead of needing a repaint — and carries six acceptance checks, including that publishing a different brand colour must visibly change the hero button.

  It also inherits the codebase's rule about invented facts and states it explicitly: no fabricated metrics, testimonials or logos, and where there is no proof, sell the mechanism instead. Phase 0 is an audit of every number already on the page — the district count appears in three separate places today. Ends with eleven measurable success signals and six open decisions that need a call before Phase 1 starts.

### Release
- **Release 1.2.9 (111)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.9-111.apk` (125 MB, 131,520,193 bytes, byte-identical to the local build), with `system_settings.app_update` upserted so every device below versionCode 111 is offered it. Non-mandatory. The 1.2.8 APK was removed from the bucket by the publish script.

  Carries the **Explore pane layout fix**. 1.2.8 (110) shipped with the overlapping sections, so this is the release that corrects what users are seeing.

- **Release 1.2.7 (109)** — built and published to R2 at `https://storage.unikbiz.com/app/android/unikbiz-1.2.7-109.apk` (125 MB), and `system_settings.app_update` upserted, so every device below versionCode 109 is now offered it. Published **non-mandatory**. The previous 1.2.6 APK was removed from the bucket by the publish script. Notes: splash no longer traps the app; full wordmark restored.

  **1.2.6 (108) was the build with the splash defect**, so this release is the fix for it.

  Cutting it exposed a trap worth writing down: this is a **bare Expo workflow** — `mobile/android/` is committed and no prebuild runs, so **`android/app/build.gradle` is the version the APK carries** and `app.json` has no effect on the native build. Bumping `app.json` alone built another 1.2.6 that would have uploaded happily and never been offered to anyone, because the installed versionCode already matched. `scripts/check-app-version.mjs` (`npm run apk:check`) now fails the release when the two disagree.

### Fixed (mobile Explore)
- **Home's Explore pane rendered two sections on top of each other.** "Live on the network" and "Explore desk" drew at the same position — both headings, both subtitles, and the live cards painting straight over the shortcut tiles, leaving fragments like the tail of "Hyderabad" between them.

  One cause behind all of it, and not where the damage showed. The live rail is a horizontal `ScrollView` nested in the pane's vertical one, and **nothing constrained its height**: no height on the rail, none on the card, and no `lineHeight` on any of the card's three text styles, so its box depended on font metrics. Android resolved the rail to zero height. The cards still painted — outside the parent's measured bounds — so the section below was laid out as though the rail were not there and drew on top of it. Chasing the overlapping text would have fixed nothing; the measurement was the bug.

  The rail and the card now share one `LIVE_CARD_H` constant, derived from the card's own box (`12+12` padding, `36+4` thumbnail row, `2×18` title, `14` meta, `14` proof, `3×6` gaps = **146**) rather than eyeballed, and the three text styles declare explicit `lineHeight` so that arithmetic cannot be undone by a font. Guarded by a test that asserts every horizontal `ScrollView` in the file carries a height, that the rail and card share the constant, and that the constant still equals its own derivation.

### Fixed (mobile splash)
- **The splash animated perfectly and never let the app open.** `app/index.tsx` holds the splash until `onComplete` fires, and two separate pieces of `LaunchSplash` were each meant to trigger it — a mount-only 900 ms timer that tested `ready`, and a `[ready]` effect that tested a ref. Neither could see the other's update. The timer's effect runs once, so its `ready` was frozen at first render, when auth is still restoring and it is `false`; the ready-effect fired at the right moment but found the floor ref not yet set. **When auth restored in under 900 ms — the normal path with a cached session, and always when there is no session to restore — nothing dismissed and the splash sat there forever.** Slow logins worked, which is why it looked intermittent.

  One effect now owns the decision, keyed on both inputs, with the floor held in state rather than a ref so the effect actually re-runs when it flips. Dismissal is one-way behind a guard, the handover no longer depends on the fade reporting `finished` (an interrupted animation used to strand it just as effectively), and a failsafe hands control back regardless after 6 s — a splash that never leaves makes the whole app unusable, so nothing there is allowed to trap the user. Covered by a state-machine test over every ordering of auth-versus-floor, including auth at 0 ms and auth never completing.

- **The wordmark read "Unikbi".** The `z` was clipped, not missing: Android measures a nested `<Text>` inside a parent carrying negative `letterSpacing` (`-1.2`) without allowing for the tracking on the final glyph. The two halves are now sibling `<Text>` elements in a row, each measuring itself, with a little `paddingRight` to absorb the negative tracking and `includeFontPadding: false` so the two colours sit on the same baseline.

### Fixed (studio UI)
- **The AI bar's text field had collapsed to a sliver, and the status select spanned the whole toolbar.** Both are the same cause: `.input` in `globals.css` hardcodes `width: 100%`, which outranks Tailwind's `sm:w-auto`. The tone select therefore claimed the entire row as its flex base size, leaving no free space for the brief input — which, sized by `flex-1` (basis `0`), rendered as an empty box of padding. Both selects now sit in fixed-width wrapper elements that Tailwind can size without fighting that rule, so the text field is the only thing that grows. Also added the missing `aria-label`s: an unlabelled select reading "Warm and friendly" beside a placeholder-only box was a large part of why the row looked broken.
- **"Drafts a profile incomplete email**_using_** this event's variables"** — the space between the interpolated phrase and the following text was being dropped at the JSX expression boundary. The sentence is now built as a single string, which cannot lose it.
- **The AI bar's subtitle no longer tries to be prose around an event name.** Naming the event and appending a noun produced "Drafts the Verify email **email**" for the seeded `email_verify`, and guarding that with a regex would have broken the opposite case — a name containing "email" without it being the head noun ("Email preferences changed" → "Drafts the Email preferences changed"). Event names are seeded, editable and extensible, so no heuristic over them is safe. The name is now quoted as a label instead: *Drafts this email for "Verify email" using the event's variables*. Extracted as `aiBlurb()` and tested against **all 28 event names read out of migration 0139 itself** (so the test cannot drift from the database), asserting no duplicated adjacent words, no double spaces, and a sane fallback for an empty name.

### Changed
- **Communications → Templates is now two tabs.** Email moved to the new studio; the old plain editor stays for WhatsApp and SMS, which are short text plus an approved provider template id — a visual email builder would be the wrong tool for them. The studio also has its own nav entry, **Growth → Email templates**, for direct access.

### Fixed
- **`comm-gateway` returned a 500 with no CORS headers on every browser preflight.** It called `preflight()` with no argument, but that helper takes the request — so `req.method` threw a `TypeError` before any handler ran. Every other edge function passes the request; this one never did. The browser surfaced it as an opaque network failure, which is why "Test connection" could fail with nothing useful in the console. It now uses the same `const pre = preflight(req)` form as the rest.

### Security
- **Email HTML is escaped, and link schemes are allowlisted.** Admin-authored text is escaped before the small inline-formatting pass (`**bold**`, `[label](url)`), so pasted `<script>` or `<img onerror=>` renders as visible text rather than markup. `safeUrl()` permits only `http(s):`, `mailto:`, `tel:`, root-relative paths and `{{merge_tokens}}` — `javascript:`, `vbscript:` and `data:` collapse to `#`. Previews render in a fully-restricted `sandbox=""` iframe (no scripts, no same-origin), so the deliberate raw-HTML block can never execute in the admin's session.
- **Merge values are escaped at send time, not just at design time.** The first cut of the send path substituted variables into `body_html` raw. The compiler escapes what an *admin* types, but merge values are runtime data and most of them are **member-controlled** — a display name, a business name, an RFQ title. A member could set their business name to `<a href="http://evil">Click here</a>` and have it injected into an email a *different* member receives, or close the quote in `href="{{reset_url}}"` and append their own attributes. `renderHtml()` now escapes the five HTML-significant characters in every value (covering both text nodes and the double-quoted attributes the compiler emits). The plain-text part uses `renderText()`, which leaves entities alone but strips CR/LF so a value cannot inject a header line.
- **URL sanitisation is an allowlist applied in attribute position, not a scheme blocklist.** The first attempt tested values against `/^\s*(javascript|vbscript|data)\s*:/`, which is decoration: clients strip NUL, TAB, CR, LF and the other C0 controls from *inside* a scheme before parsing, so `java\tscript:alert(1)` is simply `javascript:`. Six variants — control characters inside the scheme, a leading control character, and protocol-relative `//evil.example` — went straight through and would have executed or silently retargeted the link. `renderHtml()` is now context-aware: a token sitting immediately inside `href="…"`/`src="…"` (either quote style, since raw-HTML blocks are hand-written) is normalised and then **allowlisted** to `http(s):`, `mailto:`, `tel:` or a same-site path, with `//host` rejected; anything else becomes empty. Tokens elsewhere are escaped, with the normalised scheme blocklist kept as a backstop. The design-time `safeUrl()` had the same protocol-relative hole and now normalises identically. Covered by 56 assertions: 12 payloads × 2 quote styles in attribute position, the same payloads off-attribute, and six legitimate URL shapes that must survive untouched.
- **`send-event` never logs a rendered body.** `comm_logs` is readable by every staff member and password-reset links and OTP codes live in the body; the log records the event, template key and version instead.

### Fixed (security, after review)
- **`comm_template_for_event()` bypassed the staff-only RLS on `comm_templates`, anonymously.** Migration 0050 locked that table to platform staff on purpose — reading it exposes the exact body of every transactional message. 0139 then put a `SECURITY DEFINER` resolver over the same table, which runs as the owner and ignores the policy.

  It was also reachable with nothing but the public key. The intent was to expose it to the edge function alone, and 0139 wrote `revoke all on function … from public` followed by `grant execute … to service_role, authenticated`. But `public` there is the PUBLIC pseudo-role, while Supabase's `ALTER DEFAULT PRIVILEGES` had already granted `EXECUTE` on new public-schema functions to **`anon` and `authenticated` as named roles** — so revoking PUBLIC removed a grant that was not the one doing the work, and `anon` kept its own. Confirmed against production before the fix: an unauthenticated `POST /rest/v1/rpc/comm_template_for_event` returned the full `auth.otp.email` row, `subject` and `body_html` included.

  Migration 0142 applies two independent fixes: the function is now **`SECURITY INVOKER`**, so it can never be a route around the table's own policy, and `EXECUTE` is granted to **`service_role` only** — the sole caller, since the studio reads `comm_templates` directly and the staff policy already permits that. Verified after: the same anonymous call returns `42501 permission denied`, `anon` and `authenticated` both lack `EXECUTE`, and the resolver still returns `email.password_reset` when called as `service_role`.

  A follow-up audit found **117 other `SECURITY DEFINER` functions in `public` that `anon` can execute**. Most are trigger functions (`tg_*`, `trg_*`, `sync_*`, `bump_*`) that cannot be called meaningfully outside a trigger, or deliberate helpers (`is_platform_staff`, `public_plans`, the entitlement checks). None were changed here — but the ones that return rows from a restricted table deserve the same look this one got, and the `revoke from public` trap above means the grant on any of them may not be what its migration appears to say.

### Fixed (send path, after review)
- **Marketing email ignored the member's opt-out.** Every seeded template footer offered "Unsubscribe", but `send-event` delivered to any address without ever reading `notification_prefs` — the footer promised something the send path did not honour. Non-transactional events now check `notification_prefs.email` (absent row reads as opted in, matching `send-notification`) and log a `skipped` row rather than sending. Transactional mail deliberately ignores the preference: nobody may opt out of their own password reset or payment receipt.
- **Consent could be read for one member while the email went to someone else.** `resolveRecipient()` computed the address as `to || profile.email` — the caller's `to` won — while `profile`, and therefore both the preference check *and* the `{{user_name}}`/`{{user_email}}` substitutions, came from `user_id`. Passing both with different values read member A's consent, delivered to address B, and rendered **A's name and email address into a message B receives**: an opt-out bypass and a personal-data disclosure from a single caller mistake. The resolved member's own address is now the delivery address, a `to` that disagrees is a `400` rather than something silently reconciled, and a `user_id` matching no member is a `404`. The check runs before anything is rendered, so no personal data is substituted for a recipient it is not about.
- **A member with no email address could still lend their identity to an arbitrary recipient.** The fix above guarded on `!!profileEmail` — but `profiles.email` is nullable, because phone-first signups have no address on file. With a blank one, the mismatch test short-circuited to `false`, `unknownMember` stayed `false` because the profile genuinely *was* found, and `to` fell through to whatever the caller asked for. The same leak as before, reached through the one input that skipped every guard: consent read from the member's row, their name rendered by `baseVars()`, delivered to a stranger. The branch now keys on **`profileFound`** rather than on the address being non-empty — once a member is resolved, delivery is their own address or nowhere, with no `|| requested` fallback — and a resolved member without an address is a `422`. Covered by an exhaustive assertion over blank, whitespace-only and populated member emails × four caller addresses: a resolved member must never deliver to a caller-supplied address.
- **The identity and consent decisions moved to `_shared/recipient.ts` as pure functions.** Every defect in this list was a wrong branch, not a wrong query, and a branch buried behind two awaits cannot be tested. `resolveIdentity()` and `consentDecision()` are now covered by the full 16-case consent truth table plus ten identity shapes, including the divergent-identity case above.
- **That opt-out check was then still fail-open, twice over.** It only ran when the caller supplied a `user_id`, so passing `to` instead skipped consent entirely — the gate was opt-in for the caller. And a failed preference query returned `data: null`, which read as "not opted out", so a transient database error became consent. `resolveRecipient()` now resolves the member by id *or* by address, and reports what it could not determine instead of guessing. Non-transactional sends proceed only when the preference row was genuinely read and is not `false`; a lookup error (`preference_lookup_failed`), an address belonging to no member (`no_consent_record`), or an explicit opt-out (`email_opt_out`) all suppress the send and log the reason.
- **Transactional templates no longer show an unsubscribe link at all**, since that offer cannot be honoured for them. The three opt-out-able starter templates (welcome, follow-up, new RFQ) keep it; the other seven drop it and use an automated-message footer note instead.
- **Global variables were never supplied.** `{{app_name}}`, `{{logo_url}}`, `{{preferences_url}}` and the rest appear in every seeded template, but `send-event` merged only the caller's `vars` — so a caller sending `welcome` with no vars produced an email with no brand name, a broken logo and `href=""` on the footer links. `baseVars()` now provides them.
- `comm_logs` gained a `skipped` status so a suppressed send does not have to be recorded as `failed`, which would read as a provider outage.

### Database
All three **applied to the live project** (`tbajavepfxxgncnfunvz`) via `scripts/apply-sql.mjs`, and verified after: 28 events (16 transactional / 12 opt-out-able), 83 variables, 11 default-tagged email templates, RLS on both new tables, and `comm_template_for_event('password_reset','en','email')` resolving to `email.password_reset`.

- `supabase/migrations/0139_email_template_studio.sql` — `comm_events`, `comm_variables`, six new `comm_templates` columns, the single-default trigger, `comm_template_for_event()`, staff-only RLS, and the seeded event + variable catalogues. **Pushed.**
- `supabase/migrations/0140_email_starter_templates.sql` — the ten starter templates (generated). **Pushed.**
- `supabase/migrations/0141_email_transactional_and_optout.sql` — `comm_events.is_transactional` + seeding, and `skipped` added to the `comm_logs` status check. **Pushed.**
- `supabase/migrations/0142_template_resolver_rls.sql` — `comm_template_for_event()` to `SECURITY INVOKER`, `EXECUTE` revoked from `anon`/`authenticated`/PUBLIC and granted to `service_role` alone. **Pushed**, and the anonymous exploit re-tested as closed afterwards.

**`supabase db push` was deliberately not used, and should not be used on this project without care.** `supabase migration list` reports **0112–0141** as absent from the remote ledger, but spot-checking shows objects from that range already present in the database — the repo has always applied SQL through the Management API, which does not write `supabase_migrations.schema_migrations`. So the ledger understates reality by 27 migrations of mixed, unknown applied-state, and `db push` would attempt to replay all of them against production. Applying named files was the safe path and touched nothing else. Reconciling the ledger (`supabase migration repair`) is a separate decision about the deployment process.

### Deployed
- **`comm-gateway` redeployed** with `_shared/email.ts`, `_shared/recipient.ts` and `_shared/unsubscribe.ts`. It already carried `verify_jwt = false` in `config.toml`, which the new public `unsubscribe` action requires — with verification on, the platform gateway would reject the unauthenticated POST before the handler ran.
- **`UNSUBSCRIBE_SECRET` set** (256-bit). Verified end to end against the deployed function: a genuine HMAC is accepted by Deno's WebCrypto (proven with a token minted for a non-existent member id, which passes verification and is then refused by the `notification_prefs → profiles` foreign key — so no real member was touched), a forged token returns `403`, and rotating the secret invalidates previously valid tokens.
- Live endpoint checks against the deployed function: **CORS preflight now returns `200` with `Access-Control-Allow-Origin`** (it was a `500` `TypeError` before the fix — the defect that made "Test connection" fail opaquely); `test-connection`, `send-test` and `send-event` all still `401` without a caller; `unsubscribe` reaches its public handler and rejects forgery.

### Known gaps
- **Mobile remote push cannot work on the current app build, and no code change fixes it.** `mobile/lib/push.ts` documents why: there is no `google-services.json`, no `android.googleServicesFile` in `app.json`, no google-services Gradle plugin and no EAS `projectId`. Android delivers remote push only through FCM — including Expo's service, which relays via FCM — so a token cannot be issued. `registerPushToken` is a deliberate no-op and `devices` currently holds **0 rows**. The server side is complete and will start working with no further code change once those credentials exist and the app is rebuilt. Local notifications driven by the realtime stream already work.
- **SMS and WhatsApp have no provider connected.** Only email providers exist on the project (Resend default, MailerSend), so those two channels will report "no enabled SMS/WhatsApp provider" until one is added under Communications → Providers. Separately, `sms` and `whatsapp` are `false` for all 33 preference rows (the column defaults), and only **12 of 34** profiles have a phone number, so the reachable audience is small even once a provider is connected.
- **Nothing calls `send-event` yet.** The resolution and delivery path is complete and unit-tested, but signup does not yet trigger `welcome`, checkout does not trigger `subscription_started`, and `auth-otp` still uses its own hardcoded key and its own copy of the vendor adapters rather than `_shared/email.ts`. Wiring those is a per-flow integration and is the natural next step.
- **Mobile has no notification-preferences screen.** The web Settings tab writes `notification_prefs`; the Expo app does not yet read or write it.
- **No `List-Unsubscribe` / `List-Unsubscribe-Post` headers on outbound mail.** Gmail and Yahoo expect them from bulk senders, and they are what gives a reader the client's own one-click control instead of a link. The endpoint that would back them now exists; adding the headers across the five vendor adapters is the remaining piece.
- **No email has actually been sent, so the vendor adapters remain unexercised.** Two email providers are enabled and keyed on the project (Resend as default from `support@unikbiz.com`, MailerSend second), so the route out is live — one click of **Send test** in the studio is now what proves the Resend adapter. Everything else about the send path is covered by unit tests rather than a delivered message.
- **The unsubscribe flow has never run in a browser.** The endpoint is verified live and the storage/lifecycle logic is unit-tested, but the page itself — normal window and private window, where `sessionStorage` is blocked — has only ever been reasoned about.
- **`INTERNAL_FUNCTION_SECRET` is not set**, so `send-event`'s server-to-server path is unusable; only staff-authenticated calls work. It should be set at the point something actually calls it, not before.

### Key files
- `src/components/admin/email-studio.tsx` (new) — the studio: catalogue, editor, AI bar, preview, palette
- `src/lib/email-design.ts` (new) — block document types, `compileEmailDesign()`, `renderTemplate()`, starter designs
- `src/lib/email-templates.ts` (new) — event/variable loading, AI drafting, lint, test send
- `scripts/generate-email-seeds.mts` (new) — regenerates migration 0140 from the compiler
- `supabase/functions/_shared/email.ts` (new) — multi-vendor send adapters, `renderHtml`/`renderText`, URL allowlist
- `supabase/functions/_shared/recipient.ts` (new) — `resolveIdentity()` / `consentDecision()`, the pure send-or-suppress logic
- `supabase/functions/_shared/unsubscribe.ts` (new) — HMAC one-click unsubscribe tokens
- `src/app/(public)/unsubscribe/page.tsx`, `src/components/notifications/unsubscribe-screen.tsx` (new) — the public landing page
- `src/lib/unsubscribe-link.ts` (new) — `planCredential()` / `safeSession`, the storage-failure logic
- `src/components/notifications/notification-prefs-screen.tsx`, `src/lib/notification-prefs.ts` (new) — Settings → Notifications
- `src/components/settings/tabs.ts`, `src/components/settings/settings-shell.tsx` — the new tab
- `supabase/functions/comm-gateway/index.ts` — `send-test`, `send-event`, identity + consent gates, `baseVars()`, preflight fix
- `src/lib/communications.ts` — `CommTemplate` carries `event_key`, `is_default`, `design`, `test_data`, `from_name`, `reply_to`, `version`
- `src/components/admin/communications-admin.tsx` — Email templates tab; old editor scoped to WhatsApp/SMS
- `supabase/functions/send-notification/index.ts` — real fan-out across in-app, push, email, SMS, WhatsApp
- `supabase/functions/_shared/sms.ts`, `_shared/whatsapp.ts`, `_shared/phone.ts`, `_shared/webpush.ts` (new) — channel adapters
- `supabase/functions/_shared/comm-context.ts` (new) — provider / template / variables / logging, shared with comm-gateway
- `public/sw.js` — `push`, `notificationclick` and `pushsubscriptionchange` handlers; cache bumped to v7 so clients install it
- `src/lib/web-push.ts`, `src/components/notifications/notification-prefs-screen.tsx` — browser subscribe/unsubscribe + `syncPushSubscription()` recovery
- `src/components/pwa/pwa-provider.tsx` — runs the subscription sync on start and listens for the worker's rotation notice
- `supabase/migrations/0144_notification_log_push.sql` — `'push'` allowed in `comm_logs.channel`. **Pushed**, and probed after: push and skipped rows insert, an unknown channel still rejects.
- `supabase/migrations/0145_devices_stable_id.sql` — `devices.device_id` + partial unique index, so push enrolment can be revoked and stay revoked. **Pushed.**
- `src/components/admin/notifications-admin.tsx`, `src/lib/admin-notifications.ts` (new) — the real Notification center
- `src/components/admin/nav.ts`, `src/components/admin/sections.tsx`, `src/lib/platform-rbac.ts` — the `email-templates` section, and the mock `Notifications()` removed
- `docs/USER_GUIDE.md` (new)
- `docs/LANDING_PAGE_PLAN.md` (new)

---

## 2026-08-16 — Mobile Explore becomes a business operating desk

### Changed
- **Home's Explore pane now reads as a desk for business owners, not an app menu.** The first screen greets the member by name and trade (or asks them to set up a listing), keeps search, and leads with three jobs — **Post a requirement**, **Find a supplier**, and **List or sell** — instead of a generic icon sitemap. A live strip then shows real open RFQs (first), nearby or same-trade businesses, and the next event, with no placeholder cards if the network is empty. Shortcuts stay, compressed into a dense grid under **Go somewhere**. A single next-step nudge replaces the old search tip: add a business, add GST, or list a first product, then it steps aside. Hindi and Telugu strings cover the new copy. Search behaviour is unchanged. No migration and no version bump — the next mobile release picks this up.

- **Explore ↔ feed now pages like X.** The two Home panes sit side by side and follow the finger 1:1, then spring onto the nearest page. The capsule thumb tracks the drag instead of jumping after the switch. A fling past the feed still hands off to Clubs. The old peek-and-swap (64px nudge, then `display: none`) is gone, which is why the gesture previously felt disconnected from the content.

- **Feed reactions have a punchier tray and a livelier people sheet.** Long-press still opens the picker; each emoji now springs in with a stagger, lifts when selected, and confirms with a success haptic plus the existing burst on the button. Opening the “who reacted” sheet fades the backdrop, slides the table up on a spring, ticks on filter chips, and staggers the people list.

- **Clubs is now a daily desk, not a directory.** The tab (and `/communities`) greets the member by name, shows how many clubs they are in, any open questions, and the next club event, then **Continue** with Chat / Ask on every joined club. The official district card stays its own slot. Discover is full-width join cards with a reason to join. Search and All / My clubs / Discover sit below that, so the first screen is participation. Inside a club, six generic tabs are gone: a **Room** home shows chat, questions and the next event together; **Chat** is the primary button for members (Join for visitors); Ask, Post and Share sit beside it. Feed and About are demoted — About lives in the menu. Hindi and Telugu cover the new copy. Join, chat deep links (`tab=chat`) and official-district resolution are unchanged.

- **Messages inbox now behaves like X.** Rows are a full-width list (bold name + pip for unread), not floating cards. Swipe **left** and the conversation follows the finger; X-red Delete grows behind with a trash that scales. Release to snap open and tap Delete, or fling to commit — both still confirm before the chat is removed. Swipe **right** is left for the Clubs tab. Threads no longer swipe-delete bubbles (that was the ugly gradient trash); long-press still copies or deletes for everyone. Compose is a sheet that searches people and opens or creates the DM, instead of dumping you on Directory. Send plays a short whoosh, incoming a quieter tick.

- **The Expo app now shares one screen grammar, the way X is structured.** Headers are a title plus at most one action — the tint icon chip and crowding subtitles are gone, so names (clubs, businesses, products, people) keep the bar. Lists use a shared identity row: 48pt avatar, name takes leftover width, verified does not shrink, time stays compact (`3h` / `Mon`). Empty states are one sentence and one button. Fetch failures stay off the page (toast after pull-to-refresh). Messages, Home feed bylines, Clubs, Profile, Notifications, Search, Directory, Marketplace, and stack entity pages follow that grammar. Create no longer paints a publish error banner — Retry lives in a toast. The blueprint in `lib/design.ts` / `ui/layout.tsx` is finally what screens import (`IdentityLine`, `ScreenEmpty`, `ScreenSearch`).

- **Status bar frost matches X, not a white slab.** Scrolling a feed no longer stacks an opaque fill, a blur, a second white veil, and a full-opacity overlay on the clock. The sticky header is one glass layer (content still reads through it). The extra status-bar band only appears while that header has slid away, so scrolling back up does not paint two white layers over the icons.

### Key files
- `mobile/components/glass-surface.tsx`
- `mobile/components/system/status-bar-overlay.tsx`
- `mobile/components/system/system-glass.tsx`
- `mobile/components/explore-panel.tsx`
- `mobile/lib/i18n.ts`
- `mobile/components/pane-pager.tsx`
- `mobile/app/(tabs)/home.tsx`
- `mobile/components/home-segment.tsx`
- `mobile/components/reaction-tray.tsx`
- `mobile/components/post-card.tsx`
- `mobile/components/reaction-summary.tsx`
- `mobile/components/communities-hub.tsx`
- `mobile/app/community/[slug].tsx`
- `mobile/lib/community-ops.ts`
- `mobile/app/(tabs)/messages.tsx`
- `mobile/app/chat/[id].tsx`
- `mobile/components/swipe-delete-row.tsx`
- `mobile/components/new-message-sheet.tsx`
- `mobile/lib/message-sounds.ts`
- `mobile/components/ui/layout.tsx`
- `mobile/components/glass-header.tsx`
- `mobile/app/(tabs)/profile.tsx`
- `mobile/app/notifications.tsx`
- `mobile/app/search.tsx`
- `mobile/app/directory/index.tsx`
- `mobile/app/marketplace/index.tsx`
- `mobile/app/(tabs)/create.tsx`
- `mobile/components/reaction-summary.tsx`
- `mobile/components/communities-hub.tsx`
- `mobile/app/community/[slug].tsx`
- `mobile/lib/community-ops.ts`
- `mobile/app/(tabs)/messages.tsx`
- `mobile/app/chat/[id].tsx`
- `mobile/components/swipe-delete-row.tsx`
- `mobile/components/new-message-sheet.tsx`
- `mobile/lib/message-sounds.ts`

---

## 2026-08-13 — Home becomes Explore · For You, and Clubs takes a bottom tab

Release 1.2.5 (107). *(1.1.98 (100) through 1.2.4 (106) were published earlier the
same day; 1.2.3 (105) was built but never published.)*

### Changed
- **Settings stops hardcoding white on the brand colour.** Every primary button
  and CTA on the page fills with `colors.blue` — which is the *live* brand colour
  an admin can publish from the web panel — and then painted its label, icon and
  spinner a literal `#fff`. Publish a light brand and those buttons become white
  text on a pale fill. They now derive their ink with `onColor()`, the helper the
  tab bar and top bar already use. The AI usage meter also stopped carrying a
  literal violet and reads `colors.ai`.

- **A neutral settings group no longer draws itself on a blue wash.** `accentSoft`
  had no case for the `muted` accent, so it fell through to the blue tint while
  its rail and glyphs stayed grey — "About & legal" was the one group on the
  screen whose accent and background disagreed. Neutral groups now get the
  neutral surface. The per-tab accent families are deliberate and untouched:
  green for security, gold for billing, red for the danger zone.

### Fixed
- **The keyboard covered the box you were typing into.** Tap a field in any sheet
  — send an enquiry, write a review, quote an RFQ, report a post, comment, edit
  your profile, start a club, start a discussion, add members — and the keyboard
  came up over the input. You typed blind.

  The cause is one line repeated across the app:
  `behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}`. On Android
  that behavior is **undefined**, which makes `KeyboardAvoidingView` do nothing at
  all — and Android is the platform we ship. Ordinary screens got away with it
  because `softwareKeyboardLayoutMode: "resize"` shrinks the window for them. A
  `Modal` never gets that: on Android it is its own window, resize never reaches
  it, and the KeyboardAvoidingView inside measures a parent whose height never
  changed. Every sheet in the app is a Modal.

  There is now one `useKeyboardInset()` hook — the fix already proven in
  edit-post-sheet, lifted out of it — and **13 screens and sheets** use it to lift
  by the real keyboard height on both platforms. The bottom safe-area padding is
  dropped while the keyboard is up, since the keys already cover the home
  indicator and paying for both leaves a dead band above them.

  The `KeyboardAvoidingView` wrappers came out at the same time. Left in place
  they would have applied a second correction on iOS on top of the lift — eight
  sheets pushed a whole keyboard too high — while still doing nothing on Android.
  One mechanism, both platforms.

  Bottom-anchored composers needed the same treatment as the sheets, because
  **edge-to-edge changes the rules**: it has been the Android default since Expo
  SDK 54, and under it the window is *not* resized when the IME opens — so
  `softwareKeyboardLayoutMode: "resize"` never fires and the keyboard simply
  draws over the composer. Chat, Unik AI and thread replies each lift their
  composer, which sits as a sibling of the message list and can therefore be
  moved directly.

  A club's chat is the exception and needed a different fix: it renders *inside*
  the club page's scroller, so lifting it would only have added space to content
  that is itself behind the keys. The scroller grows by the keyboard height
  instead — and, because room to scroll is not the same as being shown, the page
  scrolls to the composer as well. That scroll is driven by the keyboard inset
  arriving, not by the tap: on Android, focus fires the moment the field is
  touched while `keyboardDidShow` only lands once the keyboard has finished
  animating in, so anything scheduled on the focus frame runs against content
  that has not grown yet, stops short, and never tries again.

  Not yet converted: `locker-panel`, whose modals are full-screen previews rather
  than bottom sheets and need their own look.

### Changed
- **Clubs speaks one language now, and it is plain.** The same object was called
  four different things, often on one screen: a **club** in the tab, a
  **community** in the buttons and the create form, a **circle** in the hub
  greeting, and a **room** once you were inside one. For members who run a
  business and do not use social apps, that is four things to learn instead of
  one. It is a **club** everywhere.

  The invented phrases went with it. "Your circles" and "Your daily club desk"
  are now **Clubs** and *Meet other business owners*. "Continue · Pick up where
  you left off" is **Your clubs · Tap a club to open it**. "Jump into chat" is
  **Open chat**. Inside a club, the **Room** tab is **Overview**, "Your club
  room" is *You are a member*, and "The room is open — chat, ask, or show up"
  is *Ask a question, chat with members, or see the next meeting.*

  Someone who has never joined one is now told what a club actually is —
  *A club is a group of business owners. Join one to ask questions and meet
  people near you* — rather than being sold "where members come back every day".

- **The create form asks in words an owner would use.** *Name / Category /
  Description* are now **Club name**, **Trade or place** and **What is this club
  for?**, and the description hint shows a real example instead of restating the
  label. The form's heading was "Create community" while the button that opened
  it said something else again.

### Fixed
- **The whole create-club form was untranslated.** Every string in it — the
  title, all three labels, the placeholders, Cancel and Create — was raw English
  sitting next to neighbours that went through `t()`, so a Hindi or Telugu member
  hit an English form. Same for the club menu: *Edit*, *Delete*, *Copy invite
  link*, *Share* and the delete confirmation. All now translate, and the 33 new
  and reworded strings ship with Hindi and Telugu.

- **A club that no longer exists said "Community not found" and offered "Back to
  communities"**, which pushed to `/communities` rather than the Clubs tab. It now
  says *This club is not available* and returns to Clubs.

- **Deleting a club dropped you onto a screen pointing back at it.** The handler
  ran `router.replace("/communities")` — a pushed screen whose back chevron aimed
  at the club that had just been destroyed. It now returns to the Clubs tab.

- **The inner club panels were still English, and still said "community".** The
  first pass covered the hub and the club's outer chrome; chat, events,
  discussions, members and About were untouched — *Members only*, *Join this
  community to use group chat*, *Message the group…*, *Events hosted by this
  community show up here*, *About this community*, *Community rules*, *Leave
  community*, every placeholder in the edit form, and every toast and confirm
  button (*Delete*, *Cancel*, *Remove*, *Could not send*). All of it now says
  club, and all of it translates: 61 strings across the Clubs surfaces ship with
  Hindi and Telugu. Seven sub-components were calling for translated copy without
  ever having called `useT()`.

### Added
- **Explore is now a business operating desk, not a menu of links.** It opens
  with the owner's name and the time of day, then the one search field, then the
  three jobs somebody actually comes here to do — **Post a requirement**, **Find
  a supplier**, **List or sell** — with the first of them promoted to a full-width
  card. Each job respects the platform kill-switches, so a disabled requirements
  or products surface removes its job rather than offering a dead end, and
  whichever job survives first becomes the primary one.

- **A live network strip, matched to the member's own business.** Open RFQs,
  verified businesses and upcoming events are scored against the city and
  category on the member's business profile, so the strip shows work near them in
  their trade instead of a generic list. The member's own RFQs are excluded — an
  owner does not need to be shown their own request as an opportunity.

- **One next-step nudge, chosen from what is actually missing.** A member with no
  business profile is asked to add one; a business without GST is asked for GST,
  because that is what buyers look for; a business with no catalogue is asked to
  list its first product. One nudge at a time, and none once there is nothing
  left to fix.

- **The eight destinations compressed into shortcut chips.** With the jobs, the
  live strip and the nudge carrying the screen, the full destination cards were
  spending most of the scroll on things people already know how to find. They are
  chips now — Marketplace, Directory, Clubs, Events, Unik AI, Learning,
  Reputation, Invite — each still exactly once.

### Changed
- **Communities now leads with participation on mobile and web.** Mobile Clubs
  opens with a plain-language engagement panel, puts **My clubs** and **Start a
  club** up front, adds search across names, industries, descriptions, locations
  and activity, and provides **All · My clubs · Discover** filters with live
  counts. The old two-column discover tiles were too cramped to explain why a
  club mattered; they are now full-width cards with readable context, membership
  and activity signals, and clear **Join club**, **Chat now** and **View** actions.
  Joined cards can deep-link directly into the community chat tab, removing six
  tabs of navigation from the most common return visit.

  Web now treats contribution as the main job too: **Ask a question** is the
  primary hero action, joined groups get a **Continue conversations** list with
  active clubs first, and discovery cards show joined/access state plus current
  activity or an invitation to start a practical conversation. Search results
  also rank joined and active communities first while preserving district,
  verified-community and membership behavior.

  No migration and no mobile version bump — the next release picks up this
  post-1.1.98 interface change.

- **Explore now shows each destination exactly once, sized by what it is worth.**
  The screen used to open with a four-card shortcut grid and then repeat all four
  in the grouped list underneath — every shortcut rendered twice within one
  screenful, which reads as a bug and pushed the destinations nobody had seen yet
  below the fold. **Buy & sell** and **Find suppliers** are now promoted *out* of
  the list into two full cards under a *Trade* heading, because they are the only
  two entries that move money; the remaining six sit once each in *Meet people*
  and *Grow your business*. Size is how the screen says what matters, instead of
  repetition.

  The hero lost its gradient **Find suppliers** button for the same reason — it
  opened `/directory`, which is the second of the two cards directly beneath it.
  The heading is now a question, *What do you need today?*, over the one search
  field, and it fades and lifts away as you scroll into the content.

- **Explore explains each destination through an action, an illustration and
  motion.** Labels are plain and task-based — learn skills, build reputation,
  invite and earn, ask AI. Every destination has a purpose-matched vector illustration
  with a small action badge. Pressing one moves the illustration, badge, arrow and
  card together with a restrained spring and haptic, making taps feel responsive
  without delaying navigation. The remaining destinations use the same plain,
  task-based language: learn skills, build reputation, invite and earn, or ask AI.
  The new labels and descriptions are translated in Hindi and Telugu, and motion
  stays off when the member enables the device's Reduce Motion setting.

- **The mobile Home screen is now two panes behind one capsule: Explore and the
  feed.** The top of Home used to be four chips with a sliding underline — For
  You, Following, Trending, Latest — which spent the most valuable row in the app
  on four variations of the same thing. It is now a two-segment capsule: **Explore**
  on the left, the **feed** on the right. Swiping still works, and it now moves
  between the two panes rather than cycling ranking modes.

  Both panes stay mounted, with the inactive one hidden rather than unmounted, so
  switching back returns to the post you were reading instead of scrolling you to
  the top. Video playback is tied to the visible pane — without that, a video kept
  playing (audibly, holding an Android decoder) underneath Explore.

- **The four ranking modes moved into a picker behind the capsule's chevron.**
  Tapping the feed half when it is already active opens a sheet with **For you ·
  Latest · Following · Trending · Saved**, each with a one-line description and
  the current one ticked; Saved shows how many posts are on the shelf. The capsule
  is labelled with whichever mode is active, so you can see where you are without
  opening the picker. Saved was previously reachable only from the account menu;
  that entry still works and now also switches to the feed pane.

- **Explore stopped being a bottom tab; Clubs (communities) took the slot.** A
  list of links to other screens is a weak use of one of five permanent tabs, and
  communities are somewhere people come back to. The bottom bar is now **Home ·
  Clubs · Create · Messages · Profile**. Explore lost nothing — the hero, search,
  quick launches and grouped destinations are all on the Home capsule.

  Home opens on **Explore**, so the discovery surface is the first thing you see;
  the feed is one tap or one swipe away and remembers the mode you last chose.

- **Admin → Mobile app follows.** The "Bottom tabs" switch list now reads *Clubs —
  Communities & district groups* instead of *Explore*. A config published before
  the rename is respected rather than overwritten: the old `explore` flag is read
  as the `clubs` flag by both the editor and the app, so an admin who had switched
  that slot off does not silently get the tab back.

### Fixed
- **The "Market" shortcut on the feed opened a menu instead of the marketplace.**
  It pointed at the Explore tab. It now opens `/marketplace`. The same stale
  redirect lived in the promo-card path mapper, where every admin-published
  "Shop now" card was being diverted from the marketplace to Explore — from a time
  when the app genuinely had no marketplace route. Both now go where they say.
- **"See all" on the feed's People-to-know rail** opened Explore rather than the
  list of people; it now opens the Business Directory.
- **Dead ends left by the tab removal are all rerouted**: a finished course and a
  gated learning screen no longer bounce to a tab that does not exist, a
  connection notification with no actor opens the Directory, and an unresolvable
  profile link lands on Home. `/explore` itself is kept alive as a redirect into
  Home's Explore pane, so old shared links, notification payloads and published
  promo cards do not dead-end.
- **The free-access banner is shown on the Explore pane too.** It lived only in
  the feed's header, and with Explore as the landing pane most members with a
  giveaway would never have seen it. Because Home keeps both panes mounted, the
  strip now exists twice at once, so dismissal moved out of each copy's local
  state into one shared value — otherwise pressing X on Explore left the copy in
  the feed showing, and switching panes brought back a banner the member had just
  dismissed. The server flag was always account-wide and permanent; this makes
  the live screen agree with it instead of waiting for a relaunch.

- **A bottom tab switched off in Admin → Mobile app was never actually hidden.**
  `href: null` in the tab layout is expo-router shorthand that compiles to
  `tabBarItemStyle: { display: "none" }` and a tab button that renders nothing —
  both instructions to the tab *bar*. Ours is a custom bar and it was mapping
  `state.routes` directly, honouring neither, so a disabled tab kept its button:
  unreachable by navigation, still sitting in the bar. It now skips any tab the
  navigator has marked hidden. Pre-existing, and found because the new Clubs tab
  inherits the flag from a legacy `explore: false`.

- **A course link with Learning switched off bounced through the disabled hub.**
  The guard sent it to `/learning`, which is the one screen guaranteed to be no
  better than where it started; it goes to Home.

- **The tab rename is published under both keys, so the rollout can't disagree
  with itself.** Reading a legacy `explore` flag covers a new app against an old
  config; the rollout has the opposite case and for much longer. The app is
  sideloaded and self-updating, so 1.1.97 installs keep polling this row for
  months and only ever read `screens.explore` — publishing `clubs` alone would
  mean an admin switching that tab off did nothing at all on every device that had
  not updated, with nothing on screen to say which version a toggle applied to.
  Publishing now mirrors the two keys. The `explore` half comes out once
  pre-1.1.98 installs are gone.

- **A promo card pointing at Explore opened the feed.** The native path mapper
  rewrote `/explore` straight to `/(tabs)/home`, dropping the pane, so the card
  landed on whichever pane Home happened to be showing. It now falls through to
  the real `/explore` route, whose one job is to open Home *on Explore* — one
  definition of what that link means instead of two that drifted.

- **Switching the market-search toggle off could leave Explore with no way to
  search at all.** Hiding the top bar's search icon on Explore is only correct
  while Explore is showing a search field of its own — and that field sits behind
  the admin's `marketSearch` flag. With the flag off the pane drew no field and
  the bar had already withdrawn its icon, so the screen Home opens on had zero
  search entry points, removed by a remote toggle with nothing in the app to
  explain it. The bar now defers to Explore's field only when that field exists.
  The rule is exported from the pane that renders it, so the two cannot drift.

- **Explore could be left with no way to search at all.** The top bar hides its
  search icon on Explore because Explore has its own field — but that field sits
  behind the admin's market-search toggle. With the toggle off, Explore drew no
  field and the top bar hid its icon anyway, so the pane the app *opens on* had no
  search entry point whatsoever. The top bar now asks `useExploreHasSearch()`
  rather than assuming, and only stands down when a field is really there.

- **Six screens had lost their `Touchable` import.** `directory`, `marketplace`,
  `notifications`, `search`, the communities hub and the settings primitives all
  referenced `Touchable` — 146 call sites between them — with no import in any of
  the six. Every one of those screens would have failed to render. The imports are
  restored; nothing else in those files needed changing.

- **Six duplicate translation keys, one of which changed screens nobody touched.**
  The new Clubs strings re-declared `Discover`, `Business` and `Events` in both
  Hindi and Telugu, where those keys already existed. Five of the pairs held
  identical text and were merely dead weight, but Hindi `Discover` did not: the
  new `"खोजें"` silently overrode the existing `"डिस्कवर"` for *every* caller of
  that key, so the Settings section heading and the nav label quietly changed
  wording as a side effect of a Clubs edit. The accidental re-declarations are
  removed and the original values stand again. If the Clubs **Discover** tab
  should read `"खोजें"` rather than `"डिस्कवर"`, that is now a deliberate one-line
  change instead of a collision.

- **A crash-on-open in the reaction summary sheet.** It reached for
  `StyleSheet.absoluteFillObject`, which this React Native version's types do not
  export — every other file in the app uses `StyleSheet.absoluteFill`. It failed
  the typecheck and would have shipped broken.

### Removed
- **The reworked header glass, by request — the previous header is back.** A pass
  had replaced the sticky bar's layered material with a single `SystemGlass`
  layer, lightened the scroll veil from a 0.18→0.88 ramp to 0→0.32, raised blur
  intensity (40→64 on iOS, 18→28 on Android) and changed the status-bar cap to
  appear only while the header was hidden. All four files — `glass-surface`,
  `system-glass`, `status-bar-overlay` and the `glass-header` title tweak — are
  restored to what they were.

- **The feed's four "network shortcuts" — Directory, Clubs, Learning, Market.**
  Every one of them is a destination on the Explore pane, which is no longer a
  separate tab you might never open but the other half of the same screen, one
  swipe left. Keeping both offered the same four links twice within a thumb's
  reach, in two different visual languages, and the feed paid for it in vertical
  space before a single post.

- **The second search box.** The top bar carries a search icon that opens the
  search overlay, and Explore has its own live search field in its hero — two
  entry points stacked in one screenful, opening two different result surfaces.
  The icon is now hidden while Explore is showing: the pane that owns a search
  field owns the search. On the feed pane, where there is no field, it is
  unchanged. A magnifier glyph also stopped standing in for the supplier
  directory, where it competed with the one icon on the pane that really does
  mean search; the directory is drawn as buildings with a verified badge.

### Key files
- `mobile/components/communities-hub.tsx`, `mobile/app/community/[slug].tsx` — mobile discovery, filters, engagement cards and chat deep links.
- `src/components/communities/communities-screen.tsx`, `src/components/communities/community-card.tsx` — web contribution entry, returning-member rail and activity-rich cards.
- `mobile/components/home-segment.tsx` *(new)* — the Explore/feed capsule.
- `mobile/components/feed-filter-sheet.tsx` *(new)* — the five feed modes and their picker.
- `mobile/components/explore-panel.tsx` *(new)* — Explore's body, extracted from the deleted tab.
- `mobile/lib/i18n.ts` — Hindi and Telugu copy for Explore's action-first labels.
- `mobile/components/communities-hub.tsx` *(new)* — the communities screen, shared by the Clubs tab and `/communities`.
- `mobile/app/(tabs)/clubs.tsx` *(new)*, `mobile/app/(tabs)/explore.tsx` *(deleted)*, `mobile/app/explore.tsx` *(new redirect)*.
- `mobile/app/(tabs)/home.tsx`, `mobile/app/(tabs)/_layout.tsx`, `mobile/app/communities/index.tsx`.
- `mobile/components/x-top-bar.tsx`, `mobile/components/glass-tab-bar.tsx`, `mobile/components/swipe-tab-pager.tsx`, `mobile/components/feed-rails.tsx`, `mobile/components/free-access-banner.tsx`.
- `mobile/lib/mobile-config.ts`, `mobile/lib/navigation.ts`, `mobile/lib/feed-promo.ts`, `mobile/lib/notifications.ts`, `mobile/lib/profiles.ts`, `mobile/lib/route-manifest.ts`, `mobile/lib/onboarding.ts`.
- `src/lib/mobile-config.ts`, `src/lib/store.ts`, `src/components/admin/mobile-config.tsx`.

No migration. Shipped as **Release 1.1.99 (101)** — APK published to R2 and the
`system_settings.app_update` manifest repointed, replacing 1.1.97 (99).

### Known, not yet done
- **Search is implemented three times over.** An audit of the mobile app found
  that only the `liveSearch()` backend is shared: the top-bar overlay
  (`providers/search-provider.tsx`, 220 ms debounce, 4 hits per kind), Explore's
  inline field (`components/explore-panel.tsx`, 260 ms, 8 per kind) and the
  deep-linkable `/search` route (`app/search.tsx`, 260 ms, 10 hits) each own their
  own debounce, limits and result-rendering tree. The provider's own comment
  claims there is "one search implementation", which is not true. Consolidating
  orchestration and result rendering onto `SearchProvider` — leaving `/search` as
  a route shell — is the fix; it is a refactor of a core surface and was
  deliberately kept out of this release rather than shipped untested.

---

## 2026-08-12 — kie.ai joins Admin → AI as a generation route

### Added
- **kie.ai is now a provider you can pick in Admin → AI, with its models
  selectable underneath.** It is not another chat backend: kie.ai has no text
  models at all — `/chat/completions` answers "this feature is currently not
  supported", and every text id tried (including the `gpt-5.6-luna` on its
  pricing table, plus gpt-4o, gpt-5 and claude) is rejected as unsupported. What
  it does sell is image and video generation behind one key, so it is wired in as
  a **generation** route while chat carries on through the existing default.

  **It speaks a job queue, not a completion.** A request submits a task
  (`POST /jobs/createTask`) and then polls (`GET /jobs/recordInfo`) until a file
  URL appears — two-plus round trips, tens of seconds. The gateway's new `kie`
  adapter does that polling with a backoff and a 2-minute ceiling, and returns the
  result as Markdown images so existing chat surfaces render it with no new
  message type. Streaming is skipped for kie the way it already is for Google:
  there is no token stream, the result only exists when the job finishes.

  **Seeded with model ids that were actually verified, not copied from a page.**
  kie.ai publishes no model-list endpoint, so each id was probed against the live
  API: `google/nano-banana` and `google/nano-banana-edit` are accepted (Nano
  Banana was run end to end and returned a real image), and `sora-2-text-to-video`
  is recognised but upstream reports it paused. All three land **disabled** —
  enable what you want. More can be added from the editor without a migration.

  **Test connection costs nothing.** kie.ai bills per generation, so the usual
  "say OK" probe would burn credits on every click. For kie it instead reads the
  credit balance (proving the key) and submits an empty input (proving the model
  id — kie.ai validates the model before the input, so a real model complains
  about the missing prompt while an unknown one is rejected). Nothing is
  generated, and the result reports the live credit balance.

- **A request can now name which AI service answers it.** The gateway only ever
  loaded the one default row, so a generation provider — which can never hold
  that row, since the whole chat stack reads it — would have been configured,
  enabled and permanently unreachable. Passing `service: "<key>"` picks an
  enabled service for that request; omitting it keeps the existing behaviour
  exactly. Naming a missing or disabled service is a 400 rather than a silent
  fall back to the default, because quietly answering as a different model, and
  billing for it, is worse than refusing. Verified on the live function with a
  throwaway session: unknown and disabled keys are both refused, and no
  generation was submitted to prove it.

### Changed
- **Gemini 2.5 Flash is the Google chat model.** kie.ai lists `gemini-2.5-flash`
  and its job API even accepts the id, but every task fails instantly with
  "generate playground failed" (422, no credits charged) on both the jobs and
  playground endpoints — so it cannot serve text. Gemini therefore comes from
  Google's own API, which the gateway already speaks. The seeded Google row now
  points at `gemini-2.5-flash` and it heads the model list. It stays disabled and
  keyless on purpose: it needs a Google AI Studio key (Admin → AI, or the
  `GOOGLE_AI_API_KEY` secret) before it can answer anything.

### Security
- **The model is taken from configuration, not from the caller.** `body.model`
  was passed straight through to the provider. That was survivable while the
  default row was the only reachable service, but once a request could also name
  the service, any signed-in member could have run any model string on the
  platform's own keys — something pricier than the admin enabled, or a model the
  admin had deliberately turned off — leaving Admin → AI describing a
  configuration nothing was held to. Staff keep the override (they can edit the
  row anyway); for everyone else the configured model wins. Nothing was taken
  away: no application caller sends `model` on this path, the admin's own is
  `config.model` on the separate test-connection action. Verified on the live
  function with a throwaway non-staff session — the request asked for
  `claude-opus-4-20250514` and `ai_usage_events` recorded the configured
  `abhibots-model`.
- **A generation route can never become the chat default.** `ai_services` allows
  exactly one default row and the whole chat stack reads it — Unik AI, personas,
  RFQ insights, the mobile assistant. Pointing that at a job-queue provider would
  leave all of them with nothing to answer with, and it would look like "AI is
  down" rather than a bad setting. A database trigger now refuses any default
  whose kind is not chat/completion, so the mistake is impossible from any client
  including raw SQL. Verified live: the update is rejected with a hint.
- The API key is held as the `KIE_API_KEY` edge-function secret (with the usual
  per-row override in the admin), never committed to the repo.

### Database
- `supabase/migrations/0138_gemini_25_flash.sql` — **applied to the live DB.**
  Points the seeded `google-gemini` row at `gemini-2.5-flash`, and only when the
  model is still the seeded default, so a deliberate choice is never clobbered.
- `supabase/migrations/0137_kie_ai_provider.sql` — **applied to the live DB.**
  Seeds the three kie.ai rows, widens `ai_services.kind` to allow `video` (it had
  no value for it, and filing Sora under "other" would make the catalogue lie),
  and adds `ai_services_block_media_default()` + its trigger. The old `kind`
  constraint is dropped by lookup rather than by guessed name, since it was
  declared inline and Postgres named it.

### Key files
- `supabase/functions/ai-gateway/index.ts` (`callKie`, dispatch, free test path,
  `KIE_API_KEY` resolution) — **redeployed**
- `src/lib/ai-services.ts` (vendor label, key-only setup, verified model presets,
  `video` kind), `src/components/admin/ai-admin.tsx` (vendor + kind pickers)

---

## 2026-08-12 — Chat bubbles hug their words

### Changed
- **Message bubbles now size to their content instead of the whole column.** A
  bubble was a plain block, so it filled the column up to its max width no matter
  how little it held — a two-letter "Hey" became a wide rectangle with the
  timestamp stranded alone at the bottom, and a run of short replies read as a
  stack of big empty boxes. The bubble now uses `w-fit`, so it hugs its text: a
  short message is a small bubble, a long one still wraps at the same maximum.
- **The time and delivery ticks ride the bottom-right corner of the last line**,
  the way WhatsApp and iMessage place them, rather than sitting on their own line
  underneath. Text wraps in the left column and the meta tucks into the gutter
  beside the final line, so nothing floats in dead space. Voice notes and AI
  (Markdown) replies keep the meta on its own line below, since they set their
  own width. The deleted-message tombstone hugs its content too, for consistency.
- **The voice note got a real "playing" life.** While a note plays, the whole
  waveform now runs a staggered equalizer ripple (each bar scales from its own
  amplitude, delayed by position so the motion sweeps across), the play button
  sends out a soft radar pulse in the bubble's own colour, and the play/pause
  icon pops when it flips. All of it is GPU-friendly `transform`/`box-shadow`
  animation and is switched off under `prefers-reduced-motion`.

### Key files
- `src/components/messages/message-bubble.tsx`,
  `src/components/messages/voice-note.tsx`, `src/app/globals.css`

---

## 2026-08-12 — The communities page shows your district, not all of India

**Release 1.1.97 (99)** — the mobile half of the communities restructure, with
the review-caught fixes below.

### Changed
- **Members see one official community — their own — not the national
  directory.** The communities page led with every district community in the
  country (grouped by state, ~700 rows at full coverage). Now it shows a single
  Official section with the member's own district community at the top, a
  divider line, and the community groups other members made below it.
  Web and mobile both. On web the district directory, its state filters and the
  state-grouped list are gone; search now scopes the member-made groups. On
  mobile the "Discover everything" list becomes "Community groups", with the
  member's auto-joined district community (migration 0134) promoted to the
  Official slot above the line. Nothing was deleted — every official community
  still exists, is still reachable by direct link, and members are still
  auto-joined to theirs; it just isn't a list everyone scrolls.
- **The district card now reads as the platform's own, on web and in the app.**
  It used to lead with "Recommended for you", which framed the platform's own
  verified community as a mere tip. Rebuilt so every fact is stated once: the
  section heading says "Your district", the card carries a single "Official"
  pill (the duplicate verified tick beside the name is gone), the initials tile
  is solid state colour instead of a pale wash, and an accent rail marks it as
  platform-run before a word is read. The name leads, place and member count sit
  under it, and one primary action closes the row — no more wide card with a
  stranded button and dead space. **The app now uses the same card** instead of a
  plain list row, which was why it read as one more group in a list.

### Fixed
- **Review catch: the community list could silently hide a valid community —
  including a member's brand-new one.** Collapsing the ~700-row district
  directory into a single card meant excluding it from the list below, but the
  exclusion was drawn wider than the card: first "anything official"
  (`verified || isDistrict`), which dropped platform-run *topic* communities, and
  then "anything with a district", which was worse — the create form records the
  state and district a member picks, so a community someone had just made was
  excluded from the list while the card, which only ever shows a *verified*
  community, would never show it either. It disappeared from the page.

  The two are now exact complements of one test, `verified && isDistrict`: the
  card shows precisely that set, and the list shows precisely everything else. A
  community cannot fall between them. Web and mobile both.
- **Review catch: mobile could show the wrong district as your Official
  community.** The first cut picked "the first official community you happen to
  have joined" for the Official slot — so a member who once joined another
  district's community was shown *that* district as their own. It now resolves
  the slot from the member's profile city, exactly the way web does: the city
  runs through the district aliases first ("Secunderabad" → Hyderabad), exact
  district-name matches beat loose ones, and join state is irrelevant (the card
  shows a Join button when they aren't a member yet). To do this the web
  district registry (`resolveDistrict` + aliases) was ported to the app as
  `mobile/lib/districts.ts`, and the signed-in profile now carries its `city`.
- **Review catch: a saved city didn't reach the Official slot until relaunch.**
  Because that slot now reads the app-wide profile city, saving a city had to
  update it there too — it didn't. Editing your profile only patched name and
  avatar into the session, and finishing signup never refreshed the session at
  all, so a member who set their city saw an empty Official slot (or their old
  district) until the app was reopened. Saving a profile now patches the new
  city into the session, and the signup finish step refreshes it — so the
  district community appears the moment the city is set.
- **Review catch: the Official slot didn't require a genuinely verified
  community.** Both web and mobile chose the slot from any community carrying a
  district, so a member-made group that named a district could out-rank the real
  platform community and take the Official slot by list order. The slot now
  requires `verified === true` — the staff-only flag the trust badge and
  auto-join already hang off — so only a real platform-run district community can
  ever fill it. Confirmed against live data: all 58 district communities are
  verified and none of the member-made ones carry a district, so no member's slot
  goes empty.
- **Review catch: the mobile Learning hub let a below-tier member tap Enrol on
  a plan-gated course.** The course screen gated it but the hub's inline
  enrol did not — the server trigger still refused the row, so it was a raw
  error rather than a hole, but the courteous path was missing. The hub now
  routes a below-tier member to billing, like the course screen.

### Key files
- `src/components/communities/communities-screen.tsx`,
  `mobile/app/communities/index.tsx`
- `mobile/lib/districts.ts` (new — mirror of `src/lib/districts.ts`),
  `mobile/providers/session-provider.tsx` (profile now carries `city`)
- `mobile/app/(tabs)/profile.tsx`, `mobile/app/(auth)/signup.tsx`
  (a saved city now reaches the session immediately)
- `mobile/app/learning/index.tsx`

---

## 2026-08-12 — Courses can require a plan

**Release 1.1.93 (95)** — the mobile half.

### Added
- **Per-course minimum plan: Free / Pro / Max, cumulative.** Every course was
  free to enrol for anyone; now an admin sets a minimum tier per course in the
  editor ("Who can enrol" — Everyone / Pro & up / Max only, right beside the
  Free/Price controls). Cumulative by design: a Max member can take Pro and Free
  courses, a Pro member takes Free and Pro — paying more never removes access to
  a lower tier. Tiers reuse `plan_tier_rank`, the one ordering the whole
  platform already ranks plans by, so a course tier and a subscription tier can
  never disagree about what "pro" means.

  **Learners below the tier get preview + upgrade, not a locked door.** The
  course page still opens: cover, description, curriculum and preview lessons
  all stay visible, and Enrol becomes "Upgrade to Pro/Max" (→ pricing on web,
  billing on mobile). Nothing is hidden and nothing is charged inside the app —
  the gate is on enrolment, not on browsing. Already-enrolled members are never
  re-gated: raising a tier can't evict someone mid-course.

  **Enforced at the row, not just the button.** A BEFORE INSERT trigger on
  `enrollments` (migration 0136) resolves the enrolling member's real plan and
  refuses when it out-ranks the course — so an old app build or a direct write
  can't slip past the client gate. It resolves through the same
  `resolve_user_access` the whole app uses, so a Max free-access campaign
  unlocks Max courses while it runs and stops when it stops. Service role and
  staff are exempt, like every other gate. New courses default to Free — nothing
  existing was locked; tiers are an admin decision made per course.

  Verified live: all nine tier×plan combinations enforce correctly (Free open to
  all; Pro blocks free, admits Pro and Max; Max blocks free and Pro, admits
  Max). Note: the platform is currently in a Max-for-everyone free-access
  campaign, so gating is masked until that ends — by design.

### Database
- `supabase/migrations/0136_course_min_plan.sql` — applied to live; column +
  enrollment gate verified.

### Key files
- `src/lib/lms.ts`, `mobile/lib/lms.ts` — `CoursePlan`, `minPlan`,
  `planMeetsCourse`, `coursePlanLabel`
- `src/components/admin/lms-admin.tsx` — the "Who can enrol" control
- `src/components/learning/{learning-screen,course-detail}.tsx`,
  `mobile/app/course/[slug].tsx` — badges + gated enrol + upgrade CTA

---

## 2026-08-12 — Dismissals that stay dismissed, and districts that fill themselves

**Release 1.1.92 (94)** — the mobile half of both changes.

### Added
- **Official communities can be hidden and shown from the admin panel.** A
  "Visible to members" switch on Admin → Communities → community detail (plus
  a "Hidden" pill in the list). Off removes the community from every
  member-facing surface — the communities directory, universal search, on web
  and in the app — while membership, content and auto-joins keep accumulating
  untouched, so a district being seeded launches with real numbers instead of
  as a ghost town. Staff-only end to end: the RPC re-checks staff server-side
  and the official-communities guard pins the column against everyone else.

- **Members auto-join their district's official community.** The signals are
  the ones the platform already trusts: the city on their profile, or the city
  on a business they own — both of which the GPS location pickers populate, so
  a lat/lng arrives here as a city too. Database triggers fire when either
  city is set or changed; the join logic is the bulk importer's
  production-proven pattern (case-insensitive district match, idempotent
  insert, count only joins that actually happened) factored into one function.
  Matching is deliberately conservative — exact district or "District, State"
  prefix, never substring, because a wrong auto-join is worse than a missed
  one. Auto-join only ever ADDS: moving cities joins the new district and
  never removes the old one — leaving is the member's decision alone.

  Backfilled on apply after a dry run (9 new memberships; Hyderabad 4→9), and
  official communities' `member_count` was recomputed from real membership,
  fixing existing drift (several showed 1–2 against 2–4 actual members).

### Fixed
- **Dismissing the free-access banner now sticks — permanently, on every
  device.** Dismissal was a device-local key scoped to the campaign, so it
  broke its promise twice: dismissing on a phone did nothing for the same
  member's laptop, and a new campaign (or just an extended end date)
  resurrected a banner already waved away. One X now writes a row to the new
  `user_flags` table (migration 0133, owner-only RLS); every device honours
  it and no future campaign brings it back. Old device-level dismissals are
  migrated up to the account on first sight. `user_flags` is generic — the
  next "seen it, never again" surface uses the same table.

### Security
- **Closed a privilege-escalation hole in 0134 before it mattered.** The
  auto-join helpers `auto_join_official_community(user, city)` and
  `official_community_for_city(city)` were `SECURITY DEFINER` and left at
  Postgres's default PUBLIC execute grant, so any signed-in client could have
  called `auto_join_official_community('<any-user>', 'Hyderabad')` and forced
  strangers into communities. Migration 0135 revokes execute from
  anon/authenticated (the triggers run as owner and keep working — verified by
  a live before/after trigger test) and tightens `user_flags` grants to
  SELECT/INSERT/DELETE for the owner, anon revoked.
- **The web banner check is keyed on the resolved user, not mount.** Running
  the account-flag lookup once at `[]` meant a cold load where auth had not
  restored yet queried with no session, got "not dismissed", and never
  re-checked — so a device the account had already dismissed on still showed
  the banner. It now re-runs when the user id lands, matching mobile.

### Database
- `supabase/migrations/0133_user_flags.sql` — applied to live.
- `supabase/migrations/0134_official_community_visibility_and_autojoin.sql` —
  applied to live; triggers verified installed, backfill verified (counts
  above).
- `supabase/migrations/0135_autojoin_lockdown.sql` — applied to live; the
  escalation fix above.

### Key files
- `src/lib/user-flags.ts`, `mobile/lib/user-flags.ts`
- `src/components/billing/free-access-banner.tsx`, `mobile/components/free-access-banner.tsx`
- `src/lib/community-official.ts`, `src/components/admin/community-admin.tsx`
- `src/lib/supabase/live.ts`, `mobile/lib/communities.ts`,
  `src/lib/search.ts`, `mobile/lib/search.ts` — hidden-community filtering

---

## 2026-08-04 — The landing page goes light

### Changed
- **The landing page adopted the design language of the reference the owner
  pointed at (junotix.ai / ZunoPilot): light, centred, product-first.** The
  dark cinema — photograph hero, scrim, left-anchored copy — became a light
  page on `#fafbff` washes: centred extrabold headlines with brand-gradient
  emphasis words, pill CTAs (solid brand + brand outline), a white blur nav
  with a brand pill, and the reference's signature hero — a **dashboard
  preview in a brand-shadowed card with floating badge chips around it**.

  The preview is the product drawn with divs (browser chrome, sidebar rail,
  stat tiles, one requirement, one quote sent), not a screenshot: a screenshot
  ages with every UI change, ships hundreds of kilobytes beside the LCP, and
  needs an image binding the Worker doesn't have. The chips are the hero's
  stored `rail` items — same CMS content, promoted from a bottom bar to the
  composition's signature.

  Every section converted with it: NetworkFlow, Why Unikbiz, the editorial
  band, owner-needs, and the mobile showcase all moved from dark glass to
  white cards on soft washes, with their accent palettes deepened for light
  backgrounds (pale #60a5fa-style tints don't survive on white). The closing
  CTA card deliberately stays dark — the page's one dark accent, as a
  finisher. The hero photograph remains in the composition as a faint
  atmosphere wash, so the stored photo and caption keep their meaning.

  **The CMS schema did not change.** Every stored block renders in the new
  system; nothing an admin published is invalidated. The 3D scroll, the
  district marquee and the feature spec-sheets (already token-based or
  deliberately dark) carry over.

  Caught right after the first deploy (review + the owner's screenshot) and
  fixed in a follow-up: the wordmark was still wearing its on-dark white in
  the now-light nav; the hero chips silently dropped the rail items' stored
  body line; and the store badges in the mobile showcase were still white
  glass on what had become a white panel — the platform names were literally
  unreadable. All three were dark-hero leftovers the light pass missed.

### Added
- **Cursor motion on both device stages.** Hovering the phone showcase
  straightens the device toward the viewer and lifts it while its floating
  chips drift outward; hovering the hero stage lifts the preview frame and
  drifts its chips the same way. The chip drift rides the separate
  `translate` property so the chips' positioning transforms are untouched,
  and the whole choreography is disabled under `prefers-reduced-motion`.

- **The vertical rhythm tightened for light.** The dark design's generous
  section paddings read as atmosphere on near-black and as dead bands on
  white — the owner's screenshot showed a viewport-tall gap between the hero
  and "Why we built Unikbiz". Hero tail, why-section padding, card offsets and
  the showcase/editorial margins all came down (~40%), and the deal-stage
  bottom followed.
- **Review catch, twice: the hero rail vs its three floating slots.** First: a
  fourth CMS rail item stacked exactly onto the third chip, since only three
  absolute positions exist. Second, in the fix itself: the overflow row showed
  only items four-plus, but below 900px the floats don't render at all — so a
  phone displayed the tail of the rail with its head missing. Final shape: one
  static row carries EVERY item in stored order; on wide screens it hides the
  first three (they're floating around the frame) and appears only when
  overflow exists, below 900px it is the rail. Every stored item renders
  exactly once at every width. (The first cut of the accompanying padding pass
  also broke the page outright — a scripted edit swallowed the
  `.lp-deal-stage > .relative` selector and PostCSS refused the stylesheet;
  caught by the render-before-deploy check, never shipped.)

- **Review catch: the verified chip resurrected deleted CMS copy.** It rendered
  `signals[0] ?? "Verified MSME profiles"` — so an admin who deleted every
  signal got the hardcoded phrase back, which turns the CMS into a suggestion.
  The chip now exists only while a first signal does.

### Key files
- `src/app/globals.css` — the `.lp-*` system, rewritten light (~600 lines)
- `src/components/marketing/cinematic-sections.tsx` — hero rebuild + HeroFrame
- `src/components/marketing/store-badges.tsx` — ink-on-white badges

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
