# `@uniklife/tracker-*` — the VKM tracker module

A habit tracker, a weekly program and a proof-review workflow, packaged so it
can be mounted in more than one application. Unikbiz is the first host; the
module knows nothing about it beyond what the host hands over in one config
object.

```
tracker-core                pure TypeScript. no React, no network, no DOM.
  |                         day/week math, streaks, points, status machines,
  |                         the VKM preset, and every port interface.
  v
tracker-data                React hooks. Platform-neutral. Talks only to ports.
  |
  +-- tracker-adapter-supabase   ports on supabase-js (db, auth, profiles)
  +-- tracker-adapter-gateway    storage port on the host's upload gateway
  v
tracker-ui-web   (React DOM)          tracker-ui-native  (Expo / React Native)
tracker-admin-web (staff review, web only)
tracker-db       (SQL: schema, RLS, guards, RPCs)
```

On native the member sees three tabs: **Today** (the daily loop, with
sound and motion for water, steps, workout, reading and the journal),
**90 days** (a winding path of habit days) and **Program** (the 16-week
path). Staff edit that week plan and the programme settings from
Admin → Tracker → Programme (`tracker.manage`). The phone counts steps
when the host wires `ports.pedometer` and turns `features.pedometer` on.

Rules that keep it a module rather than a folder:

1. `tracker-core` has zero dependencies and is unit-tested (`npm test`).
2. `tracker-data` imports no Supabase client, no `next/*`, no `expo-*`, no UI.
3. UI packages never touch the network; they only call `tracker-data` hooks.
4. Nothing in `packages/` imports from `src/` or `mobile/`. The arrow points
   one way, always.
5. Anything VKM-specific is config: the program, the habits, the theme.

## Installing it in a host

One object and one provider. See `src/lib/tracker/config.tsx` (web) and
`mobile/lib/tracker.tsx` (Expo) — they are the complete worked example, and
between them the only files in either app that know the module exists, apart
from the route files.

```ts
const config: TrackerConfig = {
  program: VKM_PRESET,      // or your own ProgramConfig
  habits: VKM_HABITS,
  ports: { auth, db, storage, nav, profiles, notify, pedometer },
  features: { exemptions, pedometer, water, weeklyProof, dailyProof, points, leaderboard },
  theme: tokens,            // colours as values, never class names
};
```

Then the database, once per project:

1. Apply `packages/tracker-db/migrations/000_tracker_module.sql`. It creates
   the `tracker` schema, its tables with RLS, the guards and the RPCs, and
   three overridable seams: `tracker.is_staff`, `tracker.is_admin` and
   `tracker.on_event`, all shipped as "nobody" / "do nothing".
2. Override those three for your host. Unikbiz does it in
   `supabase/migrations/0209_tracker_install.sql`: staff come from the
   platform RBAC permissions `tracker.review` and `tracker.manage`, and events
   are written to `public.domain_events` with approved weekly proofs also
   landing in `public.xp_ledger`.
3. **Expose the schema**, or every `.schema("tracker")` call fails with
   "Invalid schema: tracker" and the feature is dark. Either add `tracker`
   under Settings → API → Exposed schemas in the dashboard, or do it in SQL so
   it travels with the migrations, as Unikbiz does in
   `supabase/migrations/0211_expose_tracker_schema.sql`:

   ```sql
   alter role authenticator set pgrst.db_schemas = 'public, graphql_public, tracker';
   notify pgrst, 'reload config';
   notify pgrst, 'reload schema';
   ```

   Append to the existing list rather than replacing it, and send both
   signals — the settings and the table list are separate caches, and
   reloading only the first leaves the API insisting the tables do not exist
   while suggesting them by name. Do not reach for `supabase config push`:
   `config.toml` is the local development config, and pushing it overwrites
   live settings such as the site URL.

## Points belong to the host

The module tallies its own points for display, but it does not own a ledger.
Approvals are announced through `tracker.on_event`, and the host decides what
that is worth. Unikbiz already had two points systems, so a third would have
double-awarded; its install writes to `xp_ledger` and nothing else.

## Testing

`npm test` at the repo root runs the `tracker-core` unit tests: day maths,
streaks with exemptions folded in, the weekly state machine, points windows and
both validators.

The database guards are tested against the real database by
`supabase/migrations/0210_tracker_guard_selftest.sql`, which attempts seven
cheats — self-approval, self-awarded points, writing the review columns
directly, calling the review RPC without being staff, keeping points through a
resubmission, and logging a day outside the program — and fails the migration
if any of them is allowed. It cleans up every row it writes.
