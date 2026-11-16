# Uniklife — shipping to Google Play and the App Store

A plan for putting the Android and iOS apps in the stores, written against what
this repository actually contains on **2026-09-10**, not against a greenfield
project.

Store-side numbers — target API levels, fees, deadlines, exact policy wording —
are in [`docs/STORE_REQUIREMENTS_RESEARCH.md`](STORE_REQUIREMENTS_RESEARCH.md),
researched against primary sources with every claim linked, and with an explicit
list of what could **not** be confirmed rather than filled in with a
plausible-sounding number. Re-check the dated ones before you act; they change
annually. This document is about **our side**: what is blocking, why, and in what
order to fix it.

Two things that research added to §1, both worse than they first look:

- `REQUEST_INSTALL_PACKAGES` is not merely hard to justify — it is a **restricted**
  permission with a closed list of qualifying core purposes, none of which we
  meet, and the documented penalty runs to account termination rather than a
  rejection letter. It is a second, independent reason the self-updater cannot
  ship on Play.
- A **personal** Play account cannot reach production without 12 testers running
  the app for 14 continuous days. Register as an organisation, which needs a
  D-U-N-S number on both stores and is the slowest item on the whole list.

Read §1 before scheduling anything. Two of the blockers are architecture, not
paperwork, and one of them cannot be fixed without every existing member
reinstalling the app.

---

## 1. Hard blockers

### 1.1 The app updates itself, and Play does not allow that

**Severity: architectural. This is the big one.**

Today the Android app reads `system_settings.app_update`, downloads an APK from
`storage.unikbiz.com`, and installs it with `REQUEST_INSTALL_PACKAGES`. That is
how every release since 1.1.x has reached members, and it works well for
sideloaded distribution.

Google's Device and Network Abuse policy does not permit an app distributed
through Play to update itself by any mechanism other than Play's own. The
`REQUEST_INSTALL_PACKAGES` permission additionally requires a declaration, and
"so the app can update itself" is not an accepted justification for an app on
Play.

**This is not a setting.** The distribution model has to fork:

| | Play build | Sideload build (today's) |
| --- | --- | --- |
| Updates | Play, plus EAS Update for JS-only changes | APK from R2, as now |
| `REQUEST_INSTALL_PACKAGES` | removed from the manifest | kept |
| Update sheet in-app | hidden | shown |

The cleanest implementation is a build-time flag (a Gradle product flavour, or
an `app.config.js` reading an env var) that (a) drops the permission from the
merged manifest and (b) compiles out the updater UI and its check. A remote
kill-switch is **not** sufficient — the permission is in the manifest either
way, and reviewers read the manifest.

**Do not simply delete the updater.** The existing sideloaded population is
updated by it. It has to keep working for them until they have migrated to the
Play build, which is §1.2's problem.

### 1.2 Release builds are signed with a public debug key

**Severity: blocks upload, and forces a reinstall for every existing member.**

`mobile/android/app/build.gradle` points the `release` build type at
`signingConfigs.debug`, which is the keystore committed in the React Native
template: `CN=Android Debug`, alias `androiddebugkey`, password `android`. Its
private key is public knowledge.

Two consequences:

1. **Play will not accept it.** Uploads signed with the debug key are rejected.
2. **Anyone can forge an update today.** Because the app accepts any
   `com.unikbiz.app` APK signed with that key, and the key is public, anyone can
   publish a build Android will treat as a genuine update — same identity, same
   verified deep links, same app-local data. This is a live issue independent of
   the store plan.

Fixing it means a **new signing identity**, and Android refuses an update signed
by a different key. Every member on the current build must uninstall and
reinstall, losing app-local data (cached lists, drafts, preferences; the account
and its server data are untouched).

There is no way to avoid that, and withholding a release does not mitigate the
forgery risk either — the vulnerable binary is already installed everywhere. It
needs its own planned release with member communication in front of it.

**Do this once, properly:**

1. Generate an upload keystore. Keep it out of the repository and back it up
   somewhere that is not this laptop; losing it means losing the ability to
   update the listing.
2. Enrol in **Play App Signing** so Google holds the app signing key. Your
   upload key can then be rotated if it leaks; the app signing key cannot be,
   which is the point.
3. Update `frontend/public/.well-known/assetlinks.json` — see §1.3.
4. Cut the release, warn members, and keep the old sideload channel alive until
   uptake is high enough.

### 1.3 Deep links will break the moment signing changes

`frontend/public/.well-known/assetlinks.json` pins exactly one SHA-256:
`FA:C6:17:45:…`, which is the debug key. Android App Links verify against that
file, so a build signed with anything else stops opening `unikbiz.com` links
until the file is redeployed.

With Play App Signing the fingerprint that matters is **Google's app signing
certificate**, which you can only read from the Play Console after the first
upload — not your upload key's.

The file accepts an array. List **both** the current debug fingerprint and the
Play one, so links keep working for members on either build during the overlap,
and drop the debug entry when the sideload channel is retired. Deploy the web
app after editing it; `assetlinks.json` is served by the Worker, so a Git push
alone changes nothing.

### 1.4 iOS has now compiled — once, for the simulator

**Superseded 2026-09-10.** This section used to say iOS had never been built and
to budget for it being the longest task in the plan. It compiled on the first
attempt, on EAS, with no source changes:

| | |
| --- | --- |
| Build | `2ff87cf2-e97a-41a5-9073-cabd97c4e901` |
| Profile | `ios-simulator` (release, simulator target) |
| Result | **FINISHED**, v1.2.39 build 1 |
| Apple account | **not required** |

Every native module in §4 compiled for iOS. The single Android-only dependency,
`expo-intent-launcher`, binds its native module lazily and its one call site is
already behind `Platform.OS === "android"`, so it neither broke the build nor
needs removing.

There is still **no `mobile/ios/` directory here, and there does not need to be.**
Both native projects are gitignored, so EAS generates them from `app.json` at
build time. Note that `npx expo prebuild -p ios` **cannot run on Windows** —
Expo refuses outright and tells you to use macOS or Linux — so EAS is not a
convenience on this machine, it is the only route.

**What this does not prove.** A simulator build is x86/arm64 code that never gets
signed, never runs on real hardware and never faces App Review. Still unproven:
code signing and provisioning, device-only behaviour (camera, push notifications,
background audio, deep links), performance on real hardware, and every App Store
guideline. Those need the Apple Developer Program at $99/year, which is the actual
remaining blocker — and it is now the *only* one standing between here and
TestFlight.

### 1.5 The build produces an APK; Play wants an App Bundle

`gradlew assembleRelease` is what every script and document here uses. Play
requires an `.aab` for new apps: `gradlew bundleRelease`, output at
`mobile/android/app/build/outputs/bundle/release/app-release.aab`.

Keep `assembleRelease` — the sideload channel still needs an APK. They are two
outputs of the same build, not a migration.

---

## 2. Sensitive permissions to justify or remove

The merged manifest currently requests:

`ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `FOREGROUND_SERVICE`,
`FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `INTERNET`, `READ_CONTACTS`,
`READ_EXTERNAL_STORAGE`, `READ_MEDIA_AUDIO`, `READ_MEDIA_IMAGES`,
`READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, `RECORD_AUDIO`,
`REQUEST_INSTALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `VIBRATE`, `WRITE_CONTACTS`,
`WRITE_EXTERNAL_STORAGE`.

Checked against the code rather than assumed:

| Permission | What the code shows | What to do |
| --- | --- | --- |
| `REQUEST_INSTALL_PACKAGES` | the self-updater, and nothing else | **Remove from the Play build** (§1.1) |
| `SYSTEM_ALERT_WINDOW` | **declared in our own `AndroidManifest.xml` line 15, and used by nothing.** No `canDrawOverlays`, no `TYPE_APPLICATION_OVERLAY`, no overlay code anywhere in `mobile/` | **Delete the line.** Asking to draw over other apps is one of the most scrutinised permissions on Play, and we are asking for it to do nothing |
| `READ_CONTACTS` / `WRITE_CONTACTS` | `expo-contacts` is imported in exactly one file, `app/business/[slug].tsx`, and only calls `presentFormAsync` — which opens the **system's own** "New contact" screen prefilled, so the user does the writing | Very likely reducible to read-only, possibly removable entirely. Worth confirming, because "why does a business directory want my contacts?" is a question a reviewer will ask and a member will ask louder |
| `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` | already capped at `maxSdkVersion="32"` with `tools:replace` | **No action.** This is correct already |
| Location, mic, media | real features — directory map, voice notes, image upload | Keep. Make sure each has a plain-language rationale on screen *before* the system prompt; both stores expect the "why" to precede the ask |

Every one of these must also be declared accurately in Play's **Data safety**
form and Apple's **privacy nutrition labels**. Those two forms are read by
reviewers against the manifest, and a mismatch is a rejection.

---

## 3. What is already in good shape

Worth knowing so it does not get re-litigated:

- **In-app account deletion exists on both platforms.** Mobile has it in
  Settings, and `/delete-account` deep-links to `/settings?tab=security`; the
  server side is migration `0073_account_deletion.sql`. Apple requires deletion
  to be initiable *in the app*, and it is.
- **Privacy policy, terms and refund pages exist** and are public
  (`/privacy`, `/terms`, `/refund`, `/legal`), with the same content mirrored in
  the app so it reads natively.
- **Target API 36, min 24.** Current, and comfortably inside Play's window.
- **`usesNonExemptEncryption: false`** is already declared, which saves an export
  compliance round-trip on every App Store upload.
- **Associated domains and intent filters** are configured for both platforms.
- **Nothing in the product is sold, which removes the worst Apple risk there
  was.** Apple's guideline 3.1.1 requires in-app purchase for digital content
  unlocked in an app, and it is the most expensive rule on the list to get
  wrong. It is not engaged here, and that is a product decision rather than a
  reading of the wording. Checked against production on 2026-09-10:

  | Checked | Count |
  | --- | --- |
  | Courses that are not free | **0** |
  | Courses with a price | **0** |
  | Courses gated behind a plan (`min_plan`) | **0** |
  | Events with a price | **0** |
  | Active affiliate offers with a price | **0** — the two priced ones are the retired Pro and Max memberships, both `active = false` |

  Entitlement enforcement has been held at `off` since migration
  `0154_platform_free.sql`, so the metered limits do not bite either.

  **Three pieces of residue have to go before an iOS submission**, because Apple
  reviews the binary and the pages it opens, not the intention behind them:

  1. `mobile/app/course/[slug].tsx` still has a locked branch that renders
     `Upgrade to Pro` and calls
     `Linking.openURL("https://unikbiz.com/pricing")`. No course is gated, so
     the branch is unreachable today — but it is a purchase call-to-action
     linking out of the app, which is the specific thing 3.1.1 prohibits, and it
     becomes reachable again the moment somebody sets `min_plan` on a course.
  2. `mobile/lib/plans.ts` still carries prices and `formatInr`. It is imported
     by **nothing** — dead code that quotes ₹499 and ₹799.
  3. `subscription_plans` still has Pro (₹499) and Max (₹799) with
     `active = true`, which is what the web pricing page reads. This one is a
     production data change and a product decision, so it is flagged here rather
     than made.

  Do those three and the iOS app has no purchase and no purchase CTA anywhere in
  it, which is the lowest-risk position available under 3.1.1.

- **No social login, so Sign in with Apple is not required.** Guideline 4.8 only
  applies once a third-party login service is offered, and mobile sign-in is our
  own email OTP. This stops being true the day Google Sign-In is added.

---

## 4. Expo and EAS

### Why EAS is the sensible route

This is a bare workflow with a committed `android/`, which EAS Build supports —
it will use the native project as-is rather than regenerating it. What EAS
gives us that the current setup does not:

- **iOS builds without a Mac.** There is no Mac in this workflow; that alone
  makes EAS the practical path to an iOS binary.
- **Managed credentials.** Keystores and provisioning profiles held and rotated
  by EAS rather than living next to the source.
- **EAS Submit** uploads the artefact to both consoles from the command line.

### EAS Update, and the line it must not cross

EAS Update ships **JavaScript** changes over the air. Both stores permit that
within limits: the update may not change the app's purpose or add features the
reviewed binary did not have. Used for fixes and copy, it is fine and is the
correct replacement for the APK self-updater on the Play build.

It cannot carry native changes. Every module in §4 — and there are twenty-five —
requires a store release. Treat "does this need a native rebuild?" as the first
question about any change.

### Setup order

1. `npx eas login`, `npx eas init` — links the project, writes `eas.json`.
2. Define profiles: `development`, `preview` (internal APK / TestFlight),
   `production` (AAB / App Store).
3. `npx eas credentials` — generate and store the Android upload keystore
   (§1.2) and the iOS certificates.
4. `npx eas build -p android --profile production` → `.aab`.
5. `npx eas build -p ios --profile production` → `.ipa`. **Expect this to fail
   several times** before it succeeds; it is the first iOS build this codebase
   has ever had.
6. `npx eas submit` for each.

`app.json` may need to become `app.config.js` to read the build-flavour flag
from §1.1.

---

## 5. Store listing — what has to be produced

Neither store will accept a build without this, and it is usually the part
nobody has scheduled.

**Both:** app name, subtitle, short and full description, support URL, privacy
policy URL, category, content rating questionnaire, and screenshots for every
required device size. Screenshots must show the real app.

**Play only:** feature graphic (1024×500), Data safety form, target audience
declaration, and — for a new personal developer account — the closed-testing
requirement before production access. Check the current rule; an organisation
account is treated differently.

**App Store only:** App Privacy labels, export compliance (already answered by
config), demo account credentials for review, and **a reviewer note explaining
what a B2B MSME network is**. Apple rejects apps it cannot make sense of under
guideline 4.2, and a directory-plus-community app for Indian small businesses
needs its purpose spelled out with a working login.

Prepare a **permanent review account** with realistic data — a business profile,
a community, a couple of conversations. A reviewer who lands in an empty app
concludes there is nothing here.

---

## 6. Sequence

Roughly ordered by dependency, not by effort.

**Stage 1 — unblock Android, no store yet**
1. Generate the upload keystore, store it safely, back it up.
2. Add the build flavour that removes `REQUEST_INSTALL_PACKAGES` and the
   in-app updater.
3. Audit `SYSTEM_ALERT_WINDOW` and the contacts/storage permissions.
4. `bundleRelease` alongside `assembleRelease`.

**Stage 2 — Play**
5. Create the developer account and complete verification early; this has a
   waiting period and it is the thing that silently sets the timeline.
6. First upload to internal testing, read back Google's app signing SHA-256.
7. Add that fingerprint to `assetlinks.json` **alongside** the existing one, and
   deploy the web app.
8. Data safety, content rating, listing assets, screenshots.
9. Closed testing if the account type requires it, then production.

**Stage 3 — the reinstall**
10. Tell members, in the app, before the Play build goes live: what is changing,
    why they have to reinstall once, and that their account is unaffected.
11. Keep the sideload channel running through the overlap. Retire it only when
    uptake justifies it, then drop the debug fingerprint from `assetlinks.json`.

**Stage 4 — iOS, in parallel from the start**
12. Apple Developer Program enrolment (organisation enrolment needs a D-U-N-S
    number and takes real time — start it on day one).
13. `expo prebuild -p ios` or EAS Build; get *any* build to compile.
14. Work through the native modules until the app runs on a device.
15. TestFlight internal, then external, then submit.

**Stage 5 — after both are live**
16. EAS Update wired to the production channel for JS fixes.
17. Decide what happens to `system_settings.app_update` — it should serve only
    the sideload build, and the Play build must ignore it entirely.

---

## 7. Honest risks

- **The reinstall is a real cost.** Some members will not do it, and will sit on
  an unsupported build indefinitely. Plan the messaging properly, and consider
  keeping the sideload updater serving them for longer than feels comfortable.
- **iOS is less unknown than it was.** The first build succeeded, so "does any
  of this compile" is answered and the compile risk is largely retired. What is
  still unmeasured is everything a simulator cannot show: signing, real hardware,
  push, background audio, and App Review itself. Keep the estimate a range, but
  a narrower one.
- **Play account verification and Apple enrolment are the long poles**, and both
  are calendar time rather than work. Start them before the engineering.
- **The self-update fork adds a permanent second build to maintain.** That is
  the price of not abandoning existing members, and it should be an explicit
  decision rather than a surprise.
