# Uniklife — the technical stack

What this platform is built from, at what version, and why each piece is there.
Current as of **2026-09-10**. Where a choice has a non-obvious reason, the
reason is written down — those are the ones that get undone by someone who does
not know why they were made.

There are three deployable things (web, mobile, backend) and one database. They
share a schema and almost nothing else.

---

## 1. At a glance

| Layer | What | Version | Runs on |
| --- | --- | --- | --- |
| Web app | Next.js (App Router) | `next@16.2.10`, `react@19` | Cloudflare Workers |
| Mobile app | Expo (bare workflow) | `expo@57`, `react-native@0.86.0`, `react@19.2.3` | Android; iOS not yet built |
| Backend | Supabase — Postgres, Auth, Storage, Realtime, Edge Functions | project `tbajavepfxxgncnfunvz` (ap-south-1) | Supabase cloud |
| Media & binaries | Cloudflare R2, via a storage gateway | — | `storage.unikbiz.com` |
| Database | PostgreSQL with row-level security throughout | 183 migrations | Supabase |

**Region matters.** Supabase is `ap-south-1` (Mumbai) because the audience is
Indian MSMEs and round-trip latency to a US region is felt on every screen.

---

## 2. Web

### Framework and hosting

- **Next.js 16, App Router**, TypeScript 5.7, React 19.
- Deployed to **Cloudflare Workers** through `@opennextjs/cloudflare`, not
  Vercel. `npm run cf:deploy` builds with OpenNext and ships with `wrangler`.
- **There is no CI.** `git push` deploys nothing. The two steps are separate,
  and the gap between them is where someone concludes a fix is live when it is
  not. Deploying is always an explicit `cf:deploy`.

### Styling and UI

- **Tailwind CSS 4** via `@tailwindcss/postcss`. Design tokens are CSS custom
  properties in `frontend/src/app/globals.css`; components reference tokens, never hex.
- **Ionicons** (`ionicons@8`) is the icon set, exposed through a generated
  `frontend/src/components/ui/icons.tsx` that re-exports each glyph under the Lucide name
  it replaced. That is why `lucide-react` is still in `package.json` and no
  longer imported anywhere — the module wears the old API so 177 files did not
  have to change. Every glyph paints `currentColor`, so icons inherit theme
  colour and follow light/dark without a second definition.
- **Geist** is the typeface. **MapLibre GL** draws the directory map — no
  Mapbox token, no per-view billing.

### Data

- `@supabase/supabase-js` from the browser, under the signed-in user's JWT, so
  **row-level security is the authorisation layer**. The client is never trusted
  with a rule the database does not also enforce.
- A Zustand-shaped store in `frontend/src/lib/store.ts` holds hydrated app state.
  Feature data layers (`frontend/src/lib/chat.ts`, `affiliates.ts`, …) own their own
  queries and types rather than routing everything through the store.

---

## 3. Mobile

### Framework

- **Expo SDK 57**, React Native 0.86, React 19.2.3, TypeScript.
- **Bare workflow**: `mobile/android/` is committed and is what actually builds.
  There is **no `mobile/ios/`** — iOS has never been generated. See
  `docs/MOBILE_RELEASE.md`.
- **`expo-router`** for file-based navigation, mirroring the web's route names
  where the two overlap.

### The version trap

The APK's version comes from **`mobile/android/app/build.gradle`**, not
`app.json`. `app.json` is read by JavaScript — the in-app updater compares
against it — and has no effect on the native build. Bumping only `app.json`
produces a build that succeeds, uploads, and is never offered to anyone.
`node mobile/scripts/check-app-version.mjs` fails when the two disagree; run it before
every build.

### Native modules in use

`expo-video`, `expo-audio`, `expo-image`, `expo-image-picker`,
`expo-image-manipulator`, `expo-media-library`, `expo-document-picker`,
`expo-file-system`, `expo-notifications`, `expo-location`, `expo-contacts`,
`expo-secure-store`, `expo-sqlite`, `expo-screen-orientation`, `expo-haptics`,
`expo-blur`, `expo-glass-effect`, `expo-linear-gradient`, `expo-brightness`,
`expo-clipboard`, `expo-device`, `expo-application`, `expo-intent-launcher`,
`expo-web-browser`, `expo-linking`, plus `react-native-gesture-handler`,
`react-native-reanimated` 4 with `react-native-worklets`,
`react-native-safe-area-context`, `react-native-screens`, `react-native-svg`,
`react-native-webview`, `react-native-view-shot`.

**Adding any of these requires a native rebuild.** They cannot arrive in a
JavaScript-only update, and a development client that predates one will crash
rather than warn.

### Icons

`@expo/vector-icons` (Ionicons), surfaced through
`mobile/components/ui/app-icon.tsx`, which validates every glyph name against
the installed glyph map. This app has previously shipped 36 icons all silently
drawing the same placeholder, because the resolver falls back rather than
throwing; names are now checked against the map instead.

### Storage on device

`expo-secure-store` for tokens. `expo-sqlite` backs a `localStorage` polyfill
used for small preferences and attribution codes.

---

## 4. Backend

### Postgres, and what carries the rules

- **183 migrations** in `backend/supabase/migrations/`, applied in order.
- **Row-level security on everything**, with `security definer` functions for
  operations a policy cannot express. The rule of thumb throughout: a client
  check is a courtesy to the person using the app; the database check is what
  decides.
- Two recurring patterns worth knowing before writing a policy:
  - A policy that reads another RLS-protected table reads it **filtered**. A
    join policy that checked `conversations` refused every legitimate join,
    because the person joining an open group cannot yet see it.
  - A policy that queries **its own table** recurses (`42P17`). Both are solved
    by putting the lookup in a `security definer` helper.
- Supabase's default privileges **grant EXECUTE on every new function to
  `anon`**, and `revoke ... from public` does not undo a grant to a named role.
  Every new function needs an explicit `revoke ... from anon`.

### Edge Functions (14)

`admin-import`, `admin-ops`, `ai-gateway`, `api-gateway`, `auth-otp`,
`checkout`, `comm-gateway`, `integrations`, `integrations-dispatch`,
`payments-webhook`, `send-notification`, `storage`, `verify-gst`,
`verify-payment`.

Deployed with `npx supabase functions deploy <name> --project-ref …`. They run
under the **service role**, so anything they do bypasses RLS and must check its
own permissions.

### Auth

Email OTP through the `auth-otp` function with MailerSend, **not** Supabase
magic links. Sessions are minted server-side.

### Realtime

Postgres logical replication via the `supabase_realtime` publication. Two things
bite here:

- A subscription to a table **not in the publication** succeeds, stays open and
  delivers nothing. It looks live and is only wrong when something happens.
- A subscription **filtered on a non-primary-key column** needs
  `REPLICA IDENTITY FULL`, or updates and deletes arrive without the column the
  filter needs and are dropped.

### Storage

All uploads go to **Cloudflare R2** through the `storage` edge function. There
are no Supabase Storage or base64 fallbacks; that was deliberate consolidation.
Release APKs are published to the same bucket by `mobile/scripts/publish-apk.mjs`
(SigV4, unsigned payload, so a 126 MB file never passes through a function).

### Payments

Razorpay. `checkout` prices server-side from `subscription_plans` and writes a
pending `payments` row; `payments-webhook` and `verify-payment` both confirm and
grant, and either can win the race, so both paths are idempotent.

---

## 5. Applying migrations — read this before `db push`

**Do not run `supabase db push`.** The CLI's migration ledger records through
**0111**, while the live database is at **0182**: everything since was applied
through the Management API, which writes no ledger row. A push would try to
replay seventy-odd migrations, including destructive ones that drop tables.

Apply one file at a time:

```
SUPABASE_ACCESS_TOKEN=<pat> node backend/scripts/apply-sql.mjs backend/supabase/migrations/0183_x.sql
```

The token is the Supabase CLI login token in Windows Credential Manager under
`Supabase CLI:supabase`. To close the ledger gap without executing anything, use
`supabase migration repair --status applied <versions…>` — never a replay.

---

## 6. Conventions that are not obvious

- **Balances and counts are derived, not stored.** A cached number can disagree
  with the ledger, and the disagreement is always discovered after the payout.
- **Deletions are soft** where history matters — leaving a group, retiring an
  offer, removing a member. A row that vanishes takes the answer to "what
  happened" with it.
- **Money is never client-supplied.** Amounts come from a row the platform
  already trusts (a successful `payments` row) or from a staff member.
- **The changelog is the record.** `CHANGELOG.md`, newest first, every session.
  A pre-commit hook refuses a commit that does not touch it.
- **Two columns describing one fact will drift.** When a transition needs both,
  a trigger keeps them in step until the old one is dropped.

---

## 7. Environments

| | Value |
| --- | --- |
| Production web | `https://unikbiz.com` (Cloudflare Worker `unikbiz`) |
| Supabase project | `tbajavepfxxgncnfunvz`, region ap-south-1 |
| Media / APK CDN | `https://storage.unikbiz.com` (R2 bucket `unikbiz-media`) |
| Android package | `com.unikbiz.app` |
| iOS bundle id | `com.unikbiz.app` (reserved in config; not yet built) |

Local development: `npm run dev` (web, port 3000) and `npx expo start` in
`mobile/`. Both talk to the **live** Supabase project — there is no staging
database, so treat local work as production access.
