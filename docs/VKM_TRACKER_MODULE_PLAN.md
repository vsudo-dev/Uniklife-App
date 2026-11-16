# VKM Tracker → Uniklife Module Plan

Status: **built and live on 2026-09-11.** The module exists in `frontend/packages/`, the
database is installed, the schema is exposed, and both apps mount it. Section C
records what was built and where it differs from the plan below.

Goal: extract VKM's habit tracker, weekly tracker, weekly submission and daily
submission into one installable, versioned module that plugs into Unikbiz's
Uniklife journey (Next.js web + Expo mobile, one Supabase project, R2 for files)
without forking either codebase.

The original plan is reproduced in section B. Section A is what changes once the
plan meets the actual Unikbiz codebase. Read A first; it overrides B wherever
they disagree.

---

## C. What was built

| Package | What it is |
|---|---|
| `frontend/packages/tracker-core` | Zero-dependency logic: day and week maths, streaks with exemptions, the weekly state machine, points windows, validators, the VKM preset and habit set, and every port interface. 16 unit tests. |
| `frontend/packages/tracker-data` | React hooks over the ports, with a small query cache and realtime invalidation. No client, no UI, no router. |
| `frontend/packages/tracker-adapter-supabase` | The db, auth and profile ports on supabase-js, schema-scoped. |
| `frontend/packages/tracker-adapter-gateway` | The storage port on the existing `storage` edge function, browser and React Native. |
| `frontend/packages/tracker-ui-web` | Habit screen, program screen, grid, water, exemptions, submit sheet. CSS variables from theme tokens. |
| `frontend/packages/tracker-ui-native` | The same screens in React Native, on the same hooks. |
| `frontend/packages/tracker-admin-web` | Staff review queues for weekly, daily and days off, plus the participant viewer. |
| `frontend/packages/tracker-db` | The whole schema in one idempotent file. |

Host wiring, web: `frontend/src/lib/tracker/config.tsx` (the config and the VKM gate),
routes `/habits` and `/progress`, and Admin → Tracker. Mobile: `mobile/lib/tracker.tsx`
and one `/tracker` route with Habits and Program as tabs. A `metro.config.js`
now resolves the packages from outside the Expo project.

Database: `0208_tracker_module.sql` (the module), `0209_tracker_install.sql`
(this host's role, event and XP wiring, the `surface.tracker` flag, the seeded
week plan) and `0210_tracker_guard_selftest.sql`. All three are applied to the
live project.

### Decisions made while building

- **Coach is a permission, not a table.** `tracker.review` and `tracker.manage`
  were added to the platform permission registry, so staffing the tracker is
  done in the existing Staff & roles screen.
- **Points stay with the host.** An approved weekly proof writes to
  `public.xp_ledger` through `tracker.on_event`, which also writes every
  tracker event to `public.domain_events`. The module's own `points_ledger`
  was dropped from the port rather than shipped empty.
- **No TanStack Query.** A ~100-line cache in `tracker-data` covers sharing,
  refetching and realtime invalidation, so neither app gains a second data
  paradigm.
- **Two tabs, not two screens, on mobile**, because moving between today's
  habits and the program is constant.
- **The guards are stricter than the plan assumed.** Writing a review column
  directly raises rather than being silently reset, which the self-test now
  locks in.

### Not done

- ~~The `tracker` schema is not yet exposed.~~ **Done** in 0211–0213. It is
  normally a dashboard setting, but `supabase config push` was not an option:
  `config.toml` is the local development config, and pushing it would have set
  the live site URL to `127.0.0.1` and broken authentication for every real
  user. PostgREST reads its own settings from the database, so the change was
  made there instead, appending to the exposed list rather than replacing it.
  Note that the settings cache and the table-list cache reload separately.
- ~~**Pedometer is off.**~~ **Done.** `expo-sensors` is installed. The phone
  counts steps on iOS (historical CMPedometer, including time the app was
  closed) and on Android (live sessions, persisted). Members can still type a
  correction. A native rebuild is required for the permission to land in the
  binary.
- **VKM has not migrated onto the module** (plan decision 7.2). Its source was
  not on this machine, so the extraction was written from the plan's audit
  rather than lifted file by file.

---

## A. Review against Unikbiz (what the plan gets wrong about the host)

### A1. "Uniklife" is not a separate app. It is a level inside Unikbiz.

Uniklife is the five-step member journey BOSS → UBM → MSGB → SIP → VKM
(`frontend/src/lib/uniklife.ts`, mirrored in `mobile/lib/uniklife.ts` and
`uniklife_journey_rank()` in Postgres). VKM is rank 5, the summit. Since
migration 0195 every member holds one level and it decides what they can see.

Consequences:

- The host is **Unikbiz**, and the tracker is a feature for members who have
  reached the VKM level. Gate every mount behind `hasReached(level, 'vkm')`
  and a surface flag in the kill-switch, the same way courses, events and rooms
  are gated (`audience_allows()`).
- There is no `student | mentor | admin` role set to map. Members have a level,
  not a role. Staff are platform staff (RBAC V3, migration 0028,
  `public.is_platform_staff(uid)`, with permission keys). "Coach" does not
  exist today and has to be defined: either a platform staff permission key
  (`tracker.review`) or a new membership table the module owns. Recommend the
  permission key: it reuses the admin RBAC UI for free.
- `tracker.is_staff(uid)` should be overridden at install to
  `public.is_platform_staff(uid)`; `tracker.is_admin` likewise. Lock both the
  way every definer RPC here is locked (revoke from anon/authenticated
  explicitly; "revoke from public" alone does nothing on Supabase).

### A2. There is no presign flow, and there must not be a second upload path.

Every upload in Unikbiz, web and mobile, goes through the `storage` edge
function as multipart form data. It routes to R2 by kind from admin storage
settings, has a private bucket with `r2SignGet()` presigned GET URLs (10 min),
and on mobile is called with a raw `fetch` because `functions.invoke` mangles
React Native FormData (`mobile/lib/storage-upload.ts`). All Supabase-Storage,
Bunny and base64 fallbacks were deliberately removed.

So `@uniklife/tracker-adapter-r2` with `presignEndpoint: '/api/r2/presign'`
is wrong for this host. Replace it with `tracker-adapter-gateway`: the
`StoragePort` is implemented over the existing gateway.

| Port method | Host implementation |
|---|---|
| `upload` | multipart POST to `functions/v1/storage` with `visibility=private`, key prefix `tracker/{userId}/{scope}/` |
| `signedUrl` | the gateway's private-object GET, which wraps `r2SignGet` |
| `remove` | the gateway's delete route |

Compression still happens client-side before upload (`image-compress.ts` on
web, `expo-image-manipulator` on mobile). The "compress before presign because
R2 binds content-type" note is moot here.

### A3. Unikbiz already has two points systems. Do not add a third.

- `xp_ledger` + `streaks` (migration 0001).
- `learning_xp_events` + `claim_learning_xp()` SECURITY DEFINER RPC (0189),
  the only writer, feeding the Learning leaderboard (`frontend/src/lib/leaderboard.ts`).
- Plus a localStorage gamification cache (`learning-gamification.ts`).

Decision 7.4 in the plan is therefore made: **`features.points: false`**. The
module emits events (`weekly_proof_approved`, `habit_logged`,
`daily_submission_approved`) and the host writes to its own ledger. Unikbiz has
an outbox already, `domain_events` (migration 0077), which webhooks and
connectors consume. The module's approval trigger should insert into
`domain_events`; a host-side trigger or edge function awards XP. This also
means `tracker.points_ledger`, `milestones` and `milestone_awards` ship but stay
empty on this host, or are dropped from the port entirely if VKM does not
migrate onto the module (decision 7.2).

### A4. The `tracker` schema needs a live-project setting and explicit grants.

`backend/supabase/config.toml` exposes only `public` and `graphql_public`. Adding
`tracker` to the exposed schemas is a dashboard/API setting on the live project
(ref `tbajavepfxxgncnfunvz`) as well as a config.toml change, and it has to be
done before any client call to `.schema('tracker')` works.

The upside of a separate schema is real here: Unikbiz's default privileges give
`anon` and `authenticated` ALL on every new `public` table and view. A fresh
schema has no such defaults, so the module grants exactly what it means to,
and nothing is exposed by accident. Keep the rule from the plan: no table
without RLS in the same migration that creates it.

### A5. The repo is not a monorepo and has no test runner or query library.

- Web is one Next.js app at the root; mobile is a separate npm project in
  `mobile/` with its own `node_modules` and `@/*` mapped to `mobile/`. There
  are no npm workspaces. Phase 0 "create the monorepo packages" therefore
  includes: a `frontend/packages/` folder, workspaces in both package.json files, and a
  Metro `watchFolders` / resolver change so Expo can bundle a package outside
  `mobile/`. Budget two extra days.
- Neither app uses TanStack Query or SWR. Data flows through supabase-js
  directly plus the `store/live.ts` hydration pattern. Adding TanStack Query
  only for the tracker is acceptable but it is a second data paradigm; decide
  explicitly rather than inheriting it from VKM.
- There is no vitest or jest anywhere. Phase 2's "lock behaviour in unit tests
  first" needs a runner added to the workspace before any core extraction.

### A6. There are no batches or cohorts.

Unikbiz has no `batch_members` equivalent, so `enrollments.start_date` has no
source to project from. Start with `dayZero: 'enrollment'`, where enrollment is
the moment the member reaches VKM (or first opens the tracker), and let
`program_settings` override with a fixed date for a cohort run later.

### A7. What already matches, and can be reused as-is

- `profiles` in `public` holds name and avatar: `ProfilePort` is a one-liner.
- Surface kill-switch and level entitlements (0202) give the on/off and
  who-sees-it gates without new tables.
- Admin shell, RBAC and the audience picker exist for the staff surfaces.
- Mobile already has the private-upload, compression and orientation patterns
  the native UI needs.

### A8. Revised build order

| Phase | Plan estimate | Revised | Why |
|---|---|---|---|
| 0 Contracts | 2–3 d | 4–5 d | workspaces, Metro resolution, test runner, coach-permission decision |
| 1 Database | 3–4 d | 3–4 d | plus exposing the schema on the live project |
| 2 Core | 4–5 d | 4–5 d | unchanged |
| 3 Data + adapters | 4–5 d | 3–4 d | gateway adapter is thinner than a presign flow |
| 4 Web UI | 1.5–2 w | 1.5–2 w | unchanged |
| 5 Admin UI | 1 w | 1 w | mounts in the existing admin shell |
| 6 Expo UI | 1.5–2 w | 1.5–2 w | unchanged |
| 7 Install | 3–4 d | 2–3 d | no presign endpoint or points system to wire |

Total stays 7–9 weeks for web and mobile. The decisions that must be made before
Phase 1: coach = permission key or table (A1); points = events only (A3);
TanStack Query yes or no (A5); does VKM itself migrate onto the module (7.2).

---

## B. The plan as proposed

### B1. What is being extracted

Audit of the current VKM source, with line counts, so the port has an honest size.

#### Habit tracker (daily)

| File | Lines | Role |
|---|---|---|
| `frontend/src/components/habits/habit-tracker.ts` | 870 | Habit definitions, day math, streaks, all data hooks |
| `frontend/src/components/habits/habit-tracker-page.tsx` | 1003 | Participant screen |
| `frontend/src/components/habits/participant-habits-viewer.tsx` | 1057 | Coach/admin read-only view |
| `frontend/src/components/habits/habit-grid.tsx` | 391 | 90-day grid |
| `frontend/src/components/habits/exemption-request-card.tsx` | 234 | Sick/travel day requests |
| `frontend/src/components/habits/habit-exemptions-data.ts` | 187 | Exemption queries |
| `frontend/src/components/habits/water-tracker.tsx` | 203 | Hydration sub-tracker |
| `frontend/src/components/habits/use-pedometer.ts` | 192 | Step counting |

Tables: `habit_logs`, `daily_steps`, `daily_water`, `water_events`, `workout_logs`,
`habit_exemptions`.

#### Weekly tracker + weekly submission

| File | Lines | Role |
|---|---|---|
| `frontend/src/components/participant/program-progress.tsx` | 1362 | Weekly tasks, week-by-week progress, submission entry point |
| `frontend/src/components/participant/program-plan-data.ts` | 109 | Per-week plan provider |
| `frontend/src/components/coach/coach-data.ts` | 954 | `useMyProofs`, review queries (only part is module-owned) |
| `frontend/src/lib/vkm/program.ts` | 389 | Weeks, phases, points, stages, milestones |

Tables: `weekly_progress`, `program_weeks`, `program_settings`, `points_ledger`,
`milestones`, `milestone_awards`.

#### Submissions (daily proof + weekly proof)

| File | Lines | Role |
|---|---|---|
| `frontend/src/components/participant/proof-submit.tsx` | 419 | Submit sheet (daily vs weekly) |
| `frontend/src/components/participant/proof-attachments.tsx` | 528 | File tiles, picker, previews |
| `frontend/src/components/coach/proof-reviews.tsx` | — | Coach approve/reject queue |
| `frontend/src/lib/storage-upload.ts` | — | Upload abstraction, already R2-aware |

Rough total: ~8,000 lines of feature code plus ~15 migrations.

#### Coupling to break

| Dependency | Why it blocks reuse | Fix |
|---|---|---|
| `@/integrations/supabase/client` (module-level singleton) | Module would create a second auth session | Inject the host's client |
| `@/hooks/use-auth` (`AppRole`, `has_role`) | VKM's role names are not the host's | Auth port + role mapping (see A1) |
| `@tanstack/react-router` (`Link`) | Next uses its own router; Expo another | Navigation port |
| `@/components/ui/*` (shadcn), Tailwind classes, `oklch()` colors | Not portable to React Native | Split UI per platform |
| `framer-motion`, `recharts`, `lucide-react` | Web-only | Web UI package only |
| `@/lib/vkm/program.ts` — 16 weeks, 90 days, 250 pts hardcoded | The host's program differs | Config-driven |
| `frontend/src/integrations/supabase/types.ts` (2829 lines, whole DB) | Drags in all of VKM | Module generates types from its own schema |
| `supabase.functions.invoke("storage")` | Assumes VKM's edge function | Storage port (see A2) |

### B2. Module architecture

One brain, two faces.

```
@uniklife/tracker-core        pure TypeScript. no React, no network, no DOM.
        |                     habit defs, day_no math, week math, streaks,
        |                     points, validation, status machines.
        v
@uniklife/tracker-data        React hooks. Platform-neutral. Talks only to ports.
        |
        +-- @uniklife/tracker-adapter-supabase   implements the ports on Supabase
        +-- @uniklife/tracker-adapter-gateway    storage port over the storage edge fn (A2)
        v
+-----------------------------+-----------------------------+
| @uniklife/tracker-ui-web     | @uniklife/tracker-ui-native |
| React DOM, Tailwind,         | Expo, RN primitives,        |
| host components slot         | Reanimated, expo-pedometer  |
+-----------------------------+-----------------------------+

@uniklife/tracker-admin-web   staff review + exemption approval (web only)
@uniklife/tracker-db          SQL migrations, RLS, seed, type generation
```

Rules that keep it a plugin:

1. `core` has zero dependencies. Testable with plain unit tests.
2. `data` never imports a Supabase client, `next/*`, `expo-*`, or any UI library.
3. UI packages never call the network directly, only `data` hooks.
4. Nothing in the module imports from the host. The dependency arrow points one way.
5. Everything VKM-specific becomes config, not code.

#### The host contract (`TrackerConfig`)

```ts
export type TrackerConfig = {
  program: ProgramConfig;
  habits: HabitDef[];
  ports: {
    auth: AuthPort;
    db: DbPort;
    storage: StoragePort;
    nav: NavPort;
    profiles: ProfilePort;
    resources?: ResourcesPort;
    notify?: NotifyPort;
    analytics?: AnalyticsPort;
  };
  features: {
    exemptions: boolean;
    pedometer: boolean;
    water: boolean;
    weeklyProof: boolean;
    dailyProof: boolean;
    points: boolean;        // false on Unikbiz, see A3
    leaderboard: boolean;
  };
  theme: ThemeTokens;
};

export type AuthPort = {
  userId(): string | null;
  roles(): TrackerRole[];              // 'member' | 'staff' | 'admin'
  onChange(cb: () => void): () => void;
};

export type StoragePort = {
  upload(input: {
    bucket: string;
    key: string;
    file: Blob | File | { uri: string; type: string; name: string };
    contentType?: string;
  }): Promise<{ url: string }>;
  signedUrl(url: string, ttlSeconds?: number): Promise<string>;
  remove(url: string): Promise<void>;
};

export type NavPort = {
  href(route: TrackerRoute, params?: Record<string, string>): string;
  navigate(route: TrackerRoute, params?: Record<string, string>): void;
  Link: ComponentType<{ route: TrackerRoute; params?: object; children: ReactNode }>;
};

export type DbPort = {
  select<T>(table: TrackerTable, q: Query): Promise<T[]>;
  upsert<T>(table: TrackerTable, rows: Partial<T>[], onConflict?: string): Promise<T[]>;
  remove(table: TrackerTable, q: Query): Promise<void>;
  rpc<T>(fn: TrackerRpc, args: object): Promise<T>;
  subscribe(table: TrackerTable, q: Query, cb: (row: unknown) => void): () => void;
};
```

Role mapping on Unikbiz (replaces the plan's student/mentor/admin example):

```ts
auth: supabaseAuthPort(client, {
  roles: async (uid) => {
    if (await isPlatformAdmin(uid)) return ['admin'];
    if (await hasPermission(uid, 'tracker.review')) return ['staff'];
    return ['member'];
  },
})
```

#### Program config

`frontend/src/lib/vkm/program.ts` hardcodes 16 weeks, 90 habit days, 250 pts/week for
14 weeks, 4 phases, named milestones and stage thresholds. All of it moves into
config, with the VKM values shipped as a preset.

```ts
export type ProgramConfig = {
  weeks: number;                 // VKM: 16
  scoringWeeks: number;          // VKM: 14
  habitDays: number;             // VKM: 90
  points: { weeklyProof: number; habitTask: number }; // VKM: 250 / 10
  phases: PhaseDef[];
  stages: StageDef[];
  milestones: MilestoneDef[];
  weekPlan: WeekDef[];
  dayZero: 'batch_start' | 'enrollment' | 'fixed_date';   // 'enrollment' here, see A6
};

export const VKM_PRESET: ProgramConfig = { /* current values, verbatim */ };
```

Weeks can also come from `tracker.program_weeks` so admins edit them at runtime.
Config sets defaults, DB overrides.

### B3. Database plan

#### Own schema

```sql
CREATE SCHEMA IF NOT EXISTS tracker;
GRANT USAGE ON SCHEMA tracker TO authenticated, service_role;
```

Expose `tracker` in the project's exposed-schemas setting (A4), then the client
calls `client.schema('tracker').from('habit_logs')`.

#### Tables

| `tracker.` table | From VKM | Notes |
|---|---|---|
| `habit_logs` | `public.habit_logs` | `day_no` check becomes a trigger against `program.habitDays` |
| `daily_steps` | same | goal default moves to config |
| `daily_water` / `water_events` | same | |
| `workout_logs` | same | |
| `habit_exemptions` | same | monthly limit read from settings, not the constant `3` |
| `weekly_progress` | same | `task_done`, `proof_url`, `proof_status`, `coach_id`, `reviewed_at`, `points` |
| `daily_submissions` | new | daily and weekly become symmetrical; one review queue |
| `submission_files` | from `proof_files` | one row per attachment, R2 key + metadata |
| `program_weeks` | same | admin-editable week plan |
| `program_settings` | same | per-program knobs |
| `points_ledger` | same | unused on Unikbiz (A3) |
| `enrollments` | from `batch_members` | minimal: `user_id`, `program_id`, `start_date` |

#### Identity boundary

Every table has `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`.
No FK crosses into the host's tables. Name and avatar come through `ProfilePort`.

#### RLS without knowing the host's roles

```sql
-- Shipped by the module, member-only default. Overridden at install (A1).
CREATE OR REPLACE FUNCTION tracker.is_staff(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS 'SELECT false';

CREATE POLICY habit_logs_read ON tracker.habit_logs FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR tracker.is_staff((SELECT auth.uid())));

CREATE POLICY habit_logs_write ON tracker.habit_logs FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
```

Integrity guards to carry over from VKM. These are load-bearing:

- `guard_weekly_progress()`: stops a member self-approving or self-awarding
  points. Port this first; without it the feature is exploitable.
- Proof resubmission reopens review.
- Exemption day-sets and their effect on streaks.
- `day_no` realignment to the program start.
- `(SELECT auth.uid())` wrapping in every policy, from day one.

#### Migrations

```
000_schema.sql         schema, grants, role hooks (overridable stubs)
010_habits.sql         habit_logs, daily_steps, daily_water, water_events, workout_logs
020_exemptions.sql
030_weekly.sql         program_weeks, program_settings, weekly_progress
040_submissions.sql    daily_submissions, submission_files
050_points.sql         points_ledger, milestones, milestone_awards
060_rls.sql            all policies, in one reviewable file
070_guards.sql         triggers: anti-self-approval, resubmit-reopens, day_no realign
080_realtime.sql       publication adds
090_indexes.sql
100_retention.sql      water-alert + notification retention jobs
seed/vkm_preset.sql    optional: VKM's 16 weeks as starting content
```

On Unikbiz these are applied with the usual `apply-sql.mjs` recipe and also
recorded as numbered files under `backend/supabase/migrations/` so the history stays in
one place.

#### Storage

See A2. Keys stay `tracker/{userId}/{scope}/{ts}-{name}` so objects are
attributable and purgeable per user. Compress client-side before upload.

### B4. Feature-by-feature port notes

#### Habit tracker

- Pure logic to `core`: `day_no` from start date, streak computation with
  exemption day-sets folded in, category grouping, completion rules. Extract
  first and test against current behaviour before moving any UI.
- Habit definitions become config. Icons become string keys resolved by the UI
  package (`lucide` on web, `@expo/vector-icons` on native).
- Pedometer: DeviceMotion on web, `expo-sensors` + HealthKit/Health Connect on
  native. One `PedometerPort`, two impls.
- Water tracker ports as-is.
- Exemptions need a staff approval surface in `tracker-admin-web`.

#### Weekly tracker

`program-progress.tsx` is 1362 lines and mixes four concerns. Split:

```
WeeklyOverview      week cards, progress ring, phase grouping
WeekDetail          tasks, resources, videos for one week
WeekResources       host-supplied through ResourcesPort
SubmissionLauncher  opens the submit sheet for week N
```

Videos and resources are not module scope. Ship a no-op `ResourcesPort`.

#### Weekly submission

One `weekly_progress` row per user per week. State machine
`pending → approved | rejected`, resubmission reopens review, points only on
approval and only within `scoringWeeks`. Carry over the recent VKM fixes: the
submit sheet lands on the picked week; Back closes the sheet; daily vs weekly
is asked explicitly on mobile.

#### Daily submission

Give it `tracker.daily_submissions` with the same status machine as weekly so
one review queue handles both. Provide a backfill for VKM's habit-log
attachments if VKM adopts the module.

#### Staff surfaces

Participant habit viewer, proof reviews, exemption approvals and the
per-participant files tab go into `@uniklife/tracker-admin-web`. Mounted inside
Unikbiz's admin shell; the module supplies page bodies, the host the chrome.

### B5. Integration

Web: one provider in `app/providers.tsx` and six thin page files
(`/habits`, `/progress`, `/submit`, `/admin/tracker/reviews`,
`/admin/tracker/exemptions`, `/admin/tracker/participants/[id]`), each behind
the VKM level gate and a surface flag.

Expo: the same provider with `nav: expoNavPort()` and screens from
`tracker-ui-native`. `core` and `data` are byte-identical between the apps.

Theming: no raw Tailwind classnames or `oklch()` literals inside module
components. CSS variables on web, a token object on native.

### B6. Decisions worth making now

1. UI primitives: inject Unikbiz's Button/Sheet/Input through a `components`
   slot. Recommended.
2. Does VKM itself migrate onto the module? Recommended yes, as a Phase 8;
   otherwise expect drift within months.
3. Program content ownership stays with the host behind `ResourcesPort`.
4. Points: decided, events only (A3).

### B7. Risks

| Risk | Mitigation |
|---|---|
| Streak/`day_no` math silently changes during extraction | Lock current behaviour in unit tests before moving code |
| Missing the anti-self-approval guard | Phase 1 acceptance criteria, tested by attempting the exploit |
| A third points system double-awards | A3: events only |
| Exposing the `tracker` schema widens the PostgREST surface | Every table RLS-enabled in the migration that creates it |
| RN/web UI drift | Both consume the same `data` hooks |
| A second upload path bypasses the R2-only gateway | A2: storage port over the gateway, no presign endpoint |
| Expo bundle size from web-only deps | `ui-web` and `ui-native` are separate entry points |
