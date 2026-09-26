# Uniklife — how it actually works

The operational half of the picture: what happens when someone signs in, buys
something, uploads a file or gets a notification, and what you have to do to
ship a change. `docs/TECH_STACK.md` says what the parts are; this says how they
move.

---

## 1. The shape of it

```
   Web browser                     Android app
   Next.js on Cloudflare           Expo / React Native
        │                               │
        └───────────────┬───────────────┘
                        │  supabase-js, as the signed-in user
                        ▼
              ┌───────────────────────┐
              │  Supabase (ap-south-1)│
              │  Postgres + RLS       │◄──── Edge Functions (service role)
              │  Auth · Realtime      │        checkout, webhooks, admin ops
              └───────────┬───────────┘
                          │
                          ▼
                Cloudflare R2  (media, release APKs)
```

**Authorisation lives in Postgres.** Both clients hold a normal user JWT and are
restricted by row-level security. Nothing that matters is enforced only in the
app, because there are two apps and they would drift.

**Edge Functions are the exception, deliberately.** They run as the service role
and bypass RLS, so each one checks its own permissions — usually
`is_platform_staff()` or a signature. Anything that creates money lives here and
nowhere else.

---

## 2. Signing in

1. The member enters an email. `auth-otp` mints a code and sends it via
   MailerSend.
2. They enter the code. The function verifies it and **mints a session
   server-side**, which is why this is not Supabase magic links: the flow had to
   work identically in a native app and in a browser, without a link round-trip.
3. The client stores the session — `expo-secure-store` on mobile, the Supabase
   client's own storage on web.

Accounts created by the bulk importer are created **confirmed** and are never
emailed. Ten thousand unsolicited emails would burn the sending domain; those
members sign in through the same OTP flow when they choose to.

---

## 3. Paying for something

**First, the important part: nothing is currently for sale.** The platform is
free, with no user-level paid tier. Migration `0154_platform_free.sql` holds
entitlement enforcement at `off`, and as of 2026-09-10 production has no priced
course, no plan-gated course, no priced event, and no active affiliate offer
above ₹0.

The machinery below is therefore accurate and still worth understanding — it
runs, it is what affiliate attribution is built on, and it is what any future
pricing would go through — but it should not be read as a live revenue path.
Two places still contradict the free position and need clearing before an iOS
submission: a `subscription_plans` row for Pro and Max still marked active, and
an unreachable "Upgrade to Pro" branch in the mobile course screen that opens
`unikbiz.com/pricing`. See `docs/MOBILE_RELEASE.md` §3 — under Apple's guideline
3.1.1 a purchase call-to-action is a problem whether or not anyone can reach it.

Money never originates in a client.

1. The browser calls the **`checkout`** function with a plan key and cycle —
   never a price. The function reads the real price from `subscription_plans`,
   re-validates any coupon, applies proration, and writes a **pending**
   `payments` row.
2. It also resolves any affiliate code carried by the buyer, checks it against a
   live partner with an approved enrolment who is not the buyer, and stamps the
   result onto the payment. Attribution is decided here, where it can be
   verified, rather than at capture.
3. Razorpay takes the payment.
4. **Two paths confirm it** — `payments-webhook` (Razorpay calls us) and
   `verify-payment` (the browser comes back first). Either can win. Both flip
   the row to `success` with a conditional update, so exactly one owns the
   grant, then both call `affiliate_capture_payment`, which is idempotent on the
   payment id.

A commission is therefore always computed from a payment row the platform
already trusts, never from a number in a request.

---

## 4. Uploading a file

Every upload goes to **R2 through the `storage` function**. There is no
Supabase Storage path and no base64 fallback — those existed once and were
removed, because three ways to store a file means three sets of bugs and one of
them is always the one in production.

Large binaries (a 126 MB release APK) are **PUT directly to R2 with SigV4** by
`mobile/scripts/publish-apk.mjs`, so their bytes never pass through a function with a
wall-clock limit.

---

## 5. Realtime

Clients subscribe to `postgres_changes` on tables in the `supabase_realtime`
publication, filtered to rows they may read. RLS is applied per subscriber, so a
filter is a performance choice, not a security one.

Two failure modes, both of which look like success:

- **Table not in the publication.** The subscription opens, stays open, and
  delivers nothing. It is only wrong when something happens — which is exactly
  when someone is watching.
- **Filtered on a non-primary-key column without `REPLICA IDENTITY FULL`.** The
  old row is not written to WAL, so updates and deletes arrive missing the
  column the filter needs and are silently dropped. Inserts still work, which
  makes it look half-alive.

Currently published: conversations, participants, messages, affiliate
conversions, payouts, enrolments, partners, and the older social tables.

---

## 6. Shipping a change

There is **no CI**. Every target is deployed by hand, and pushing to Git deploys
nothing.

### Web

```
npm run cf:deploy          # opennext build + wrangler deploy
```

Verify against `https://unikbiz.com`, not the `workers.dev` URL — the custom
domain is what members use and what carries the routes.

### Edge functions

```
npx supabase functions deploy <name…> --project-ref tbajavepfxxgncnfunvz
```

The CLI reads its own stored credential; no token needed in the environment.

### Database

One file at a time, through the Management API. **Never `db push`** — see
`docs/TECH_STACK.md` §5 for why.

```
SUPABASE_ACCESS_TOKEN=<pat> node backend/scripts/apply-sql.mjs backend/supabase/migrations/NNNN_x.sql
```

### Android

```
node mobile/scripts/check-app-version.mjs        # app.json and build.gradle must agree
cd mobile/android
JAVA_HOME="C:\Program Files\Android\Android Studio\jbr" ./gradlew.bat assembleRelease
```

Then **check the build ordering before publishing**: newest source must be older
than the JS bundle, which must be older than the APK. Editing a file while
Gradle is mid-build produces an APK containing the previous bundle — it uploads
happily and ships the old code.

```
stat -c '%y' <newest source>   <  index.android.bundle  <  app-release.apk
```

Publish:

```
SUPABASE_ACCESS_TOKEN=<pat> node mobile/scripts/publish-apk.mjs <apk> <versionName> <versionCode> --notes "…"
```

Release notes must **not** be passed as a PowerShell string — it double-encodes
every bullet and dash into mojibake in the published manifest. Pass them from
Bash, or set the field afterwards through a UTF-8 `.sql` file.

---

## 7. How the app updates itself today

The Android app is distributed outside any store. `system_settings.app_update`
holds a manifest — version name, version code, R2 URL, size, notes, mandatory
flag — and the app compares its own `app.json` version against it, downloads the
APK and installs it using `REQUEST_INSTALL_PACKAGES`.

This works, and it is **the single largest obstacle to a Play Store listing**.
Google's Device and Network Abuse policy does not allow an app distributed
through Play to update itself by any mechanism other than Play's. See
`docs/MOBILE_RELEASE.md` — it is not a setting to change, it is an architecture
that has to fork.

---

## 8. Bulk import

The admin Users screen imports up to ten thousand rows: account, profile,
business page, plan, district community, programme stage, and now group and
channel membership.

**The browser drives the loop** because ten thousand auth-admin calls take about
half an hour, far past any function's wall clock. `admin-import` exposes
`start` / `chunk` / `finish`; the dialog sends a hundred rows per call.
Everything after account creation happens in one transaction per row, so a row
cannot half-import.

The rules that matter when a corrected sheet is re-run:

- a user is matched by **email**; a business by `profiles.active_business_id`,
  never by name — matching on name created a second business whenever one was
  renamed
- a business slug is never regenerated, because it is already in shared URLs
- duplicate emails are dropped **client-side**, since the server sees one chunk
  at a time and would treat the second as pre-existing
- a sheet that says "free" never cancels a plan somebody paid for
- setting the programme column adds the member to that cohort's group and
  announcements channel, and a re-run **never puts back someone who left**

---

## 9. Where things are when something breaks

| Symptom | Look at |
| --- | --- |
| A list is empty that should not be | A PostgREST 400 — usually a column that a migration dropped and a client still selects |
| A screen shows zeros rather than an error | A data layer swallowing an error; check for `catch` returning an empty shape |
| Realtime never fires | Is the table in `supabase_realtime`, and is the filter on the primary key |
| A policy refuses something it should allow | It probably reads another RLS-protected table, and reads it filtered |
| A new function is reachable by `anon` | Supabase default privileges; needs an explicit `revoke … from anon` |
| The app updated but behaves like the old build | Bundle older than the source — rebuild and check mtimes |
| Release notes are full of `â€¢` | They were passed through PowerShell |

---

## 10. What has no automation yet

Stated plainly, because these are the gaps that surprise people:

- **No CI, no automated tests.** Verification in this project means driving the
  live database with a script and asserting the result, then removing the test
  rows. Several such harnesses live in the session scratchpads rather than the
  repo.
- **No staging environment.** Local development points at the production
  Supabase project.
- **No error tracking or uptime monitoring** wired up.
- **iOS builds only in the cloud.** The first one succeeded on EAS on
  2026-09-10 (simulator profile). `npx expo prebuild -p ios` cannot run on
  Windows at all, and no iOS build has ever been signed or run on a device.
