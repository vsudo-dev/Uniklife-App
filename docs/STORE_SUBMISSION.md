# Publishing Uniklife to the App Store and Google Play

Everything needed to submit the Uniklife app, with the real values from this
repository rather than placeholders. Read the blockers first — three of them
will stop a submission dead, and two are not quick fixes.

Facts in this document were read from `mobile/app.json`,
`mobile/android/app/build.gradle`, the built `AndroidManifest.xml` and
`mobile/assets/` on 2026-09-22, at version **1.2.95 (198)**.

---

## 1. Blockers — resolve before you start

### 1.1 The app is signed with a public debug keystore

`mobile/android/app/build.gradle` uses the debug keystore for **release**
builds:

```gradle
signingConfigs {
    debug {
        storeFile file('debug.keystore')   // ships with React Native, public
    }
}
buildTypes {
    release { signingConfig signingConfigs.debug }
}
```

Google Play will reject this outright. It also matters beyond the rejection:
that keystore ships inside React Native and its password is public, so anyone
could sign an "update" to this package.

The `sha256_cert_fingerprints` in `public/.well-known/assetlinks.json` is the
debug keys. **It must be replaced with the new keys fingerprint** when the
keystore changes, or Android App Links stop verifying and shared links open in
the browser instead of the app. With Play App Signing, use the fingerprint Play
shows you, not your upload keys.

**What has to happen:** generate a private upload keystore, sign release builds
with it, and keep it backed up somewhere you will still have in five years —
lose it and you cannot update the app without Play's key-reset process.

**The cost of fixing it now:** every existing install was signed with the debug
key. Android refuses to update an app whose signing key changed, so **everyone
currently using the APK must uninstall and reinstall once.** That is unavoidable
and it gets worse the longer it waits, because more people will be on the old
key. Do it before the store launch, not after.

If you enrol in **Play App Signing** (recommended, and the default) Google holds
the distribution key and you keep only an upload key, which makes a lost upload
key recoverable.

### 1.2 The in-app APK updater violates Play policy

The app declares `REQUEST_INSTALL_PACKAGES` and updates itself by downloading an
APK from R2 (`system_settings.app_update`, `scripts/publish-apk.mjs`). Google
Play's Device and Network Abuse policy requires apps distributed through Play to
update **through Play**. The permission alone triggers a manual review and is
granted only to apps whose core purpose is installing software — a file manager
or a browser, not a community app.

**What has to happen:** the Play build must not contain the self-updater. The
permission goes, and the in-app "update available" path is switched off for
store builds. The R2 mechanism can stay for any APK you distribute directly
outside the store, but the two distributions then diverge and need separate
build configuration.

### 1.3 The app is invitation-only, and reviewers cannot sign up

Public registration is closed (`platform_auth_config.public_signup_enabled =
false`), so a reviewer who installs the app cannot get in.

- **Apple, Guideline 2.1:** you must supply a working demo account in App Store
  Connect under *App Review Information*. An app that rejects the reviewer is
  rejected in turn, usually within a day.
- **Google Play:** the same, under *App access* → "All or some functionality is
  restricted", with credentials and any steps.

**What has to happen:** create a real member account for review, at the VKM
level so reviewers see the full app, enrolled in at least one course and one
community so no screen is empty. Keep it alive — Apple re-uses it for every
update review. Put the credentials in both consoles, not in the description.

> Apple sometimes pushes membership-restricted apps toward Apple Business
> Manager custom distribution. A demo account and a clear note that Uniklife is
> a paid membership community, open to anyone who joins, is normally enough to
> stay on the public store. Say so in the review notes rather than waiting to be
> asked.

### 1.4 There is no iOS project in this repository

`mobile/` contains `android/` only. iOS has never been prebuilt here, and it
cannot be built on Windows.

**What has to happen:** build through **EAS** (`mobile/eas.json` already has the
profiles) with an Apple Developer Program membership (₹8,900/year or $99). EAS
builds iOS in the cloud, so no Mac is needed — but an Apple account, a bundle ID
registered to it, and the certificates are.

---

## 2. Identity — use these exact values

| Field | Value |
|---|---|
| App name | **Uniklife** |
| Android package | `com.uniklife.app` |
| iOS bundle ID | `com.uniklife.app` |
| URL scheme | `uniklife` |
| Current version | `1.2.95`, versionCode `198` |
| Min Android | API 24 — Android 7.0 |
| Target Android | API 36 — Android 16 |
| Min iOS | Whatever Expo SDK 57 sets — confirm from the EAS build log, since there is no `ios/` project here to read it from |
| Framework | Expo SDK 57, React Native 0.86 |
| Website | `https://lms.uniklife.com` |
| Support email | `support@unikbiz.com` |

> **Renamed from `com.unikbiz.app` on 2026-09-22, before any store release** —
> a package name is permanent once published, so this was the last moment it
> could be done. The URL scheme moved from `unikbiz://` to `uniklife://` with
> it, and Supabases redirect allow list now carries both so Google sign-in
> keeps working either way.
>
> **Consequence for existing APK users.** `com.uniklife.app` is a
> *different app* to Android. It installs alongside the old one rather than
> updating it, and the in-app updater compares `versionCode` within a single
> package, so a device holding `com.unikbiz.app` will never be offered this
> build. Everyone on the direct APK has to install the new app once and remove
> the old one. Since the keystore fix in §1.1 forces a reinstall too, **do both
> in the same release** and ask people to reinstall once, not twice.

**Google Play requires an `.aab` (Android App Bundle), not an `.apk`,** for new
apps. `./gradlew bundleRelease` produces it at
`mobile/android/app/build/outputs/bundle/release/app-release.aab`. The APK build
stays for direct distribution.

---

## 3. Icons and graphics

### 3.1 What already exists

| File | Size | Use |
|---|---|---|
| `mobile/assets/icon.png` | 1024×1024 | iOS app icon, Play icon source |
| `mobile/assets/adaptive-icon.png` | 1024×1024 | Android adaptive foreground |
| `mobile/assets/brand-mark.png` | 512×512 | splash |
| `mobile/assets/brand-mark-transparent.png` | 1024×1024 | — |
| `mobile/assets/uniklife-wordmark-dark.png` | 422×112 | — |

Adaptive icon background is `#0A1424`; splash background `#050E21`.

### 3.2 Apple App Store

| Asset | Size | Rules |
|---|---|---|
| App icon | **1024×1024** PNG | **No alpha channel, no transparency, no rounded corners.** Apple rounds it. A PNG with an alpha channel is rejected at upload. |
| iPhone 6.9" screenshots | **1290×2796** portrait | 2–10. Required. Covers iPhone 16/15 Pro Max. |
| iPad 13" screenshots | **2064×2752** portrait | 2–10. **Required, because `supportsTablet: true` is set** in `app.json`. Set it to `false` if you do not want to design and maintain iPad shots — but then the app installs on iPad at phone size. |

Xcode generates every smaller icon size from the 1024×1024, so one file is
enough. Apple no longer needs the 5.5"/6.5" screenshot sets separately.

> **Already checked: `icon.png` has no alpha channel** (PNG colour type 2, RGB),
> so it will pass Apples upload validation as it is. `adaptive-icon.png` is
> RGBA, which is correct — the Android foreground layer needs transparency.
> Re-check if the icon is ever re-exported; an alpha channel here is the single
> most common first-submission failure, and Expo does not strip it.

### 3.3 Google Play

| Asset | Size | Rules |
|---|---|---|
| App icon | **512×512** 32-bit PNG | Under 1 MB. Transparency allowed. |
| Feature graphic | **1024×500** PNG or JPG | **Required.** Shown at the top of the listing. No alpha. Keep text away from the edges — it is cropped on some surfaces. |
| Phone screenshots | 2–8, **1080×1920** recommended | 16:9 or 9:16, each side between 320 and 3840 px. |
| 7" tablet | 2–8, 1200×1920 | Only if you declare tablet support. |
| 10" tablet | 2–8, 1600×2560 | Only if you declare tablet support. |

Android generates launcher densities from the adaptive icon at build time; the
512×512 is the *store listing* icon and is uploaded separately.

### 3.4 Screenshots to take

Eight screens that show the product honestly, in this order:

1. **Learning** — a course with its curriculum
2. **A lesson playing** — the video player
3. **Business directory** — the district tiles
4. **A business profile**
5. **Events** — the list, then a detail with tickets
6. **Community / channels** — a real conversation
7. **Feed** — posts from members
8. **Profile** — member level and progress

Do not use the throwaway test accounts. Real Telugu/English content reads as a
real product; lorem ipsum reads as an empty one.

---

## 4. Store listing copy

### 4.1 App name and subtitle

| Field | Text | Limit |
|---|---|---|
| App name (both stores) | `Uniklife` | 30 |
| Apple subtitle | `Learn, network and grow` | 30 |
| Apple promotional text | `New: browse the business directory by district, and courses that unlock lesson by lesson as you finish them.` | 170 |

Promotional text can be changed any time without a new build — use it for
announcements.

### 4.2 Short description (Google Play, 80 characters max)

```
Courses, events and a verified business directory for Uniklife members.
```

*(71 characters.)*

### 4.3 Full description (both stores, 4000 characters max)

```
Uniklife is the app for Uniklife members — a business community across Andhra
Pradesh and Telangana where owners learn, meet and find each other.

LEARN
Structured courses taught by Venu Kalyan and the Uniklife team, with video
lessons, downloadable worksheets and progress tracking that picks up where you
left off. Courses can be set to open one lesson at a time, so you finish what
you start. Earn a certificate when you complete a course.

MEET
Live events, workshops and sessions with registration and ticketing in the app.
See what is coming up, register in a few taps, and keep your tickets with you.

FIND BUSINESSES
A directory of member businesses you can browse by district and then by trade —
manufacturing, retail, professional services and more. Every listing shows what
the business does, where it is, and how to reach it. Call or message straight
from the profile.

BELONG
District communities and interest groups, with channels for announcements and
conversation. You are placed in your district's community automatically, so you
are among people doing business where you are.

YOUR MEMBERSHIP
Your Uniklife level — BOSS, UBM, MSGB, SIP or VKM — travels with you and decides
what you can reach. Track your progress, see the leaderboard, and refer other
business owners.

BUILT FOR HOW YOU WORK
Available in English and Telugu. Works on a slow connection — content you have
opened is kept on the device. Dark mode. Notifications you can turn off per
kind.

MEMBERSHIP REQUIRED
Uniklife is an invitation-based community. Accounts are created by the Uniklife
team — ask your Uniklife contact to add your email address, and you can sign in
with a code we email you or with Google. The app is not usable without a
membership.

Questions: support@unikbiz.com
Privacy policy: https://lms.uniklife.com/privacy
Terms: https://lms.uniklife.com/terms
```

*(Roughly 1,650 characters — well inside both limits.)*

> The **MEMBERSHIP REQUIRED** paragraph is not optional. Both stores reject apps
> that look unusable to someone who downloads them, and being upfront prevents
> one-star "can't even sign up" reviews from people who were never eligible.

### 4.4 Apple keywords (100 characters max, comma-separated, no spaces)

```
business,community,courses,learning,networking,MSME,directory,Telugu,events,training
```

*(84 characters.)* Do not repeat words already in the name or subtitle — Apple
indexes those anyway and the space is wasted.

### 4.5 Category

| Store | Primary | Secondary |
|---|---|---|
| Apple | Business | Education |
| Google Play | Business | — |

Education is defensible given the courses, but the directory and communities
make Business the better primary on both.

---

## 5. Privacy and data disclosure

### 5.1 Permissions this app declares

Read from the built manifest. Every one needs a reason, and two need a written
justification in Play Console.

| Permission | Why the app has it | Notes |
|---|---|---|
| `INTERNET` | Everything | No disclosure needed |
| `POST_NOTIFICATIONS` | Announcements, messages | Runtime prompt |
| `CAMERA` | Profile and business photos | Runtime prompt |
| `RECORD_AUDIO` | Video posts | Runtime prompt |
| `READ_MEDIA_IMAGES` / `_VIDEO` / `_AUDIO` | Picking media to upload | Android 13+ |
| `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` | Same, pre-Android 13 | |
| `ACCESS_FINE_LOCATION` / `_COARSE` | "Near me" in the directory | Runtime prompt |
| `ACTIVITY_RECOGNITION` | Tracker / habit features | Runtime prompt |
| `READ_CONTACTS` / `WRITE_CONTACTS` | "Save to contacts" on a business profile | **Needs justification** — see below |
| `FOREGROUND_SERVICE` + `_MEDIA_PLAYBACK` | Audio continues when backgrounded | Declare the type |
| `VIBRATE` | Haptics | No disclosure needed |
| `REQUEST_INSTALL_PACKAGES` | **Remove for Play — see §1.2** | |

**Contacts is the one to think about.** It comes from one feature:
`mobile/app/business/[slug].tsx` offers "save this business to your phone
contacts" and calls `Contacts.presentFormAsync`.

That detail helps you. `presentFormAsync` hands off to the system contact
form — the member types nothing into Uniklife and the app never reads their
address book. Say exactly that in the Play justification, because "we open the
OS contact editor pre-filled" is a far easier review than "we access contacts".

It is worth checking whether `READ_CONTACTS` is needed at all for that call, or
whether `expo-contacts` declares it for the rest of its API you do not use. If
it can be removed with a manifest override, a sensitive permission disappears
from the review entirely. If you would rather not deal with it, the feature is
one button on one screen.

### 5.2 Google Play Data Safety — the answers

| Question | Answer |
|---|---|
| Does the app collect or share user data? | **Yes** |
| Is data encrypted in transit? | **Yes** (HTTPS throughout) |
| Can users request deletion? | **Yes** — in the app and at `https://lms.uniklife.com/delete-account` |

Data types to declare as **collected**:

- **Personal info** — name, email, phone, address (city/district)
- **Photos and videos** — uploaded to profiles, businesses and posts
- **Messages** — in-app chat and community messages
- **Location** — approximate, only when the member uses "near me"
- **App activity** — course progress, events attended
- **Device IDs** — push notification tokens

Declare **none** as sold. Declare sharing only for the processors you actually
use (Supabase for hosting, Cloudflare R2 for media, your payment gateway, your
email provider). Data Safety answers are a legal declaration — have someone
confirm each line against reality rather than copying this table.

### 5.3 Apple privacy nutrition labels

Same substance, Apple's wording. For each type say whether it is linked to the
user and whether it is used for tracking. **Uniklife does not track across other
companies' apps or sites, so answer "No" to tracking** and do not add the App
Tracking Transparency prompt — adding it when you do not track is its own
rejection.

### 5.4 Required URLs

| Field | URL |
|---|---|
| Privacy policy | `https://lms.uniklife.com/privacy` |
| Terms of service | `https://lms.uniklife.com/terms` |
| Support | `https://lms.uniklife.com/contact` |
| Account deletion | `https://lms.uniklife.com/delete-account` |
| Refunds | `https://lms.uniklife.com/refund` |

All five are live. The account-deletion URL is **mandatory** for Play if the app
lets people create an account, and it must be reachable without signing in —
`/delete-account` is a public route, so it qualifies.

---

## 6. Content rating

Both stores ask a questionnaire rather than letting you pick. Answer honestly:

- **User-generated content: yes** — posts, comments, community chat. This is the
  answer that matters. It obliges you to have a way to report content, a way to
  block a user, and a moderation process. The platform has reports and
  moderation in the admin console, so say yes and point at them.
- Violence, sexual content, gambling, drugs: no
- **In-app purchases: yes** if courses or event tickets are sold in the app —
  see the warning below
- Expected rating: **Everyone / 4+**

> **Apple's commission rule.** If members buy courses or event tickets *inside
> the iOS app*, Apple requires In-App Purchase and takes 15–30%. Selling digital
> content through your own payment gateway in the app is a rejection. The common
> answer for a membership product is that purchases happen on the website and
> the app only unlocks what the account already has — the app must then not
> link to or mention buying elsewhere. **Decide this before submitting**, because
> it changes what the iOS build may contain.

---

## 7. Order of work

1. **Generate the upload keystore** and switch release signing to it (§1.1).
   Tell existing users they must reinstall once.
2. **Strip the self-updater and `REQUEST_INSTALL_PACKAGES`** from the store
   build (§1.2).
3. **Decide the payments question** for iOS (§6).
4. **Create the reviewer account** and put it in both consoles (§1.3).
5. **Produce the graphics** — 512×512, 1024×500 feature graphic, and the
   screenshot sets (§3).
6. **Build**: `bundleRelease` for the `.aab`; EAS for iOS (§1.4).
7. **Fill Data Safety and privacy labels** — verified, not copied (§5).
8. **Submit.** Expect 1–3 days at Apple and a few hours to a few days at Google.
   First submissions are rejected more often than not; budget for one round.

---

## 8. What is not covered here

- **Apple Developer Program enrolment** — needs a D-U-N-S number for an
  organisation account, which can take a week or two on its own. Start early.
- **Google Play Console** — one-off $25, plus identity verification, and new
  personal developer accounts need 12 testers for 14 days before production. An
  organisation account avoids that; check which type yours is.
- Whether the **Uniklife** name conflicts with an existing listing on either
  store. Search both before committing to it.
