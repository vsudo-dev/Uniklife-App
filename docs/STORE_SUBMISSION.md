# Publishing Uniklife to the App Store and Google Play

Everything needed to submit the Uniklife app, with the real values from this
repository rather than placeholders. Read the blockers first — three of them
will stop a submission dead, and two are not quick fixes.

Facts in this document were read from `mobile/app.json`,
`mobile/android/app/build.gradle`, the built `AndroidManifest.xml` and
`mobile/assets/` on 2026-09-22, at version **1.3.0 (199)**.

> **Updated 2026-09-22.** `app.json` has been synced to `build.gradle`
> (`1.4.2` / `206`) and both must be kept in step. For **local** builds
> `build.gradle` is what ships. For **EAS** builds `appVersionSource: remote`
> means EAS owns the number and increments it — but it *seeds* from
> `app.json` the first time, which is why a stale value there is dangerous
> rather than merely untidy. Play rejects a re-used or lowered versionCode.
> Currently on Play: **`1.4.2 (208)`**, uploaded as a draft release.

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

The `sha256_cert_fingerprints` in `frontend/public/.well-known/assetlinks.json` is the
debug keys. **It must be replaced with the new keys fingerprint** when the
keystore changes, or Android App Links stop verifying and shared links open in
the browser instead of the app. With Play App Signing, use the fingerprint Play
shows you, not your upload keys.

**✅ RESOLVED 2026-09-22 — but not the way this section assumed.** The first
EAS production build (`1.4.2 (207)`) reported *"Created keystore"*: EAS
generated a private upload key in the cloud, because the project had no EAS
Android credentials, and signed the AAB with it. Play-bound builds are no
longer debug-signed.

The Gradle side is also wired up — `app/build.gradle` reads a `release`
signing config from a gitignored `android/keystore.properties` and falls back
to the debug key when it is absent — but that path is now for **local
sideload APKs only**.

> **Do not run the `keytool` command to make a second upload key.** A package
> has one upload key: the first bundle Play accepts fixes it permanently. A
> locally generated key and the EAS key cannot both be it. See the warning at
> the top of `docs/RELEASE_SIGNING.md`.

**What still has to happen:** *back up the EAS keystore before the first Play
upload* — `cd mobile && npx eas-cli credentials --platform android` →
Keystore → Download — and keep it somewhere you will still have in five years.
With Play App Signing enrolled, Google can reset a lost upload key; without
it, losing the file means never updating this package again.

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
APK from R2 (`system_settings.app_update`, `mobile/scripts/publish-apk.mjs`). Google
Play's Device and Network Abuse policy requires apps distributed through Play to
update **through Play**. The permission alone triggers a manual review and is
granted only to apps whose core purpose is installing software — a file manager
or a browser, not a community app.

**RESOLVED 2026-09-22.** `REQUEST_INSTALL_PACKAGES` is out of `app.json` and
the native manifest, and `downloadAndInstall()` is replaced by
`openStoreUpdate()`, which opens the Play listing. The update *check* and the
force-update gate are unchanged. Nothing was lost: the self-updater compares
`versionCode` within one package, and the rename to `com.uniklife.app` already
meant no existing install could be offered the new build.

### 1.3 The app is invitation-only, and reviewers cannot sign up

Public registration is closed (`platform_auth_config.public_signup_enabled =
false`), so a reviewer who installs the app cannot get in.

- **Apple, Guideline 2.1:** you must supply a working demo account in App Store
  Connect under *App Review Information*. An app that rejects the reviewer is
  rejected in turn, usually within a day.
- **Google Play:** the same, under *App content* → **Sign-in details**
  (renamed from *App access*) → "Yes, part of my app is restricted", with
  credentials and instructions. **The exact answers, and the reviewer-facing
  text to paste, are in `docs/PLAY_APP_ACCESS.md`.**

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
| Current version | `1.3.0`, versionCode `199` — set in `build.gradle`, not `app.json` |
| Min Android | API 24 — Android 7.0 |
| Target Android | API 36 — Android 16 ✅ **compliant** |
| Min iOS | Whatever Expo SDK 57 sets — confirm from the EAS build log, since there is no `ios/` project here to read it from |
| Framework | Expo SDK 57, React Native 0.86 |
| Website | `https://app.uniklife.com` |
| Support email | `info@uniklife.com` |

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
| iPhone 6.9" screenshots | **1320×2868** portrait | 2–10. Required. Apple wants the largest display in the family; 1290×2796 was the older 6.7" spec and is no longer the one to design to. |
| iPad 13" screenshots | **2064×2752** portrait | 2–10. **Required, because `supportsTablet: true` is set** in `app.json`. Set it to `false` if you do not want to design and maintain iPad shots — but then the app installs on iPad at phone size. |

Xcode generates every smaller icon size from the 1024×1024, so one file is
enough. Apple no longer needs the 5.5"/6.5" screenshot sets separately — only
the largest display in each family.

> **A privacy manifest is mandatory, and this repo has none.**
> `PrivacyInfo.xcprivacy` declares the data the app collects and, for every
> "required reason" API it touches, why. Apple's automated binary analysis
> checks for it at submission, so a missing or incomplete manifest is an
> upload-time rejection rather than a review note.
>
> It matters here because the app uses several of the flagged APIs through
> Expo modules — file timestamps (`expo-file-system`), `UserDefaults`
> (`expo-secure-store`, AsyncStorage) and disk space. Expo's own modules ship
> their manifests, but the **app-level** one still has to exist and has to
> agree with the Data Safety answers in `docs/PLAY_DATA_SAFETY.md` — the two
> describe the same collection to two different stores, and a reviewer who
> finds them contradicting each other has a reason to reject both.
>
> It cannot be written until the iOS project exists (§1.4).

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

Questions: info@uniklife.com
Privacy policy: https://app.uniklife.com/privacy
Terms: https://app.uniklife.com/terms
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

### 5.2 Google Play Data Safety — see docs/PLAY_DATA_SAFETY.md

> **Superseded 2026-09-22.** The full answer sheet, with the evidence behind
> every line, is now **`docs/PLAY_DATA_SAFETY.md`**. It answers all five
> sections of the form rather than sketching the data types, and it corrects
> two things the summary below got wrong:
>
> · **Location is Precise, not approximate.** The app requests
>   `Accuracy.Balanced` (~100 m), finer than the 3 km² threshold Play uses for
>   "approximate".
> · **The collecting surface is the business location picker, not "near me".**
>   The directory position never leaves the device, so it is not collected at
>   all; the picker saves coordinates to the business record, so it is.
>
> It also records that **Payment info is not collected** — Razorpay takes the
> card on its own page and `payments` holds only amount, status, method and a
> gateway reference — and that **nothing is shared**, because every recipient
> is a processor rather than a third party.

### 5.2a The original sketch (kept for history)

| Question | Answer |
|---|---|
| Does the app collect or share user data? | **Yes** |
| Is data encrypted in transit? | **Yes** (HTTPS throughout) |
| Can users request deletion? | **Yes** — in the app and at `https://app.uniklife.com/delete-account` |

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

Every one verified **200 on 2026-09-22**, signed out, on the live host.

| Field | URL | Play | App Store |
|---|---|---|---|
| Privacy policy | `https://app.uniklife.com/privacy` | **required** | **required** |
| Account deletion | `https://app.uniklife.com/delete-account` | **required** | — |
| Support URL | `https://app.uniklife.com/contact` | required | **required** |
| Marketing / app website | `https://app.uniklife.com` | optional | **required** |
| Terms of service (EULA) | `https://app.uniklife.com/terms` | optional | optional |
| Refunds & cancellation | `https://app.uniklife.com/refund` | optional | optional |
| Help centre | `https://app.uniklife.com/content/help/getting-started` | optional | optional |
| FAQ | `https://app.uniklife.com/faq` | optional | optional |
| About / company | `https://app.uniklife.com/about` | optional | optional |
| All legal in one place | `https://app.uniklife.com/legal` | optional | optional |

Support email for both consoles: **info@uniklife.com**.

> Use `app.uniklife.com` in both consoles, not `lms.uniklife.com`,
> `uniklife.dev` or `unikbiz.com`. All four serve the same app, but the store
> listing is the most-copied place the address appears and it should be the one
> the product publishes under. `uniklife.dev` is the Worker origin, not the
> published address.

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
- **In-app purchases: yes** — paid event tickets. Courses are free and
  level-gated, so they are not a purchase. **See §8**, which works through what
  each store allows here
- Expected rating: **Everyone / 4+**

> **Apple's commission rule.** If members buy courses or event tickets *inside
> the iOS app*, Apple requires In-App Purchase and takes 15–30%. Selling digital
> content through your own payment gateway in the app is a rejection. The common
> answer for a membership product is that purchases happen on the website and
> the app only unlocks what the account already has — the app must then not
> link to or mention buying elsewhere. **Decide this before submitting**, because
> it changes what the iOS build may contain.

---

## 7. Google Play Console — every question it asks

This is the list people are surprised by. Play does not just take an `.aab` and
a listing; before it will let you publish it walks you through **App content**,
a page of declarations that are each a legal statement. Most are one click, but
every one of them has to be answered or the release stays blocked, and a wrong
answer is a policy strike rather than a validation error.

Answers below are derived from what this repository actually does. Re-read each
one before you click it — they are declarations, not guesses.

| Declaration | Answer for Uniklife | Why |
|---|---|---|
| **Privacy policy** | `https://app.uniklife.com/privacy` | Mandatory for every app |
| **App access** | Restricted — provide reviewer credentials | Invite-only, §1.3 |
| **Ads** | **No** | The app serves no advertising. The feed promo rail (`system_settings.feed_promo`) is first-party content, not an ad network — no third-party SDK, no targeting |
| **Content rating** | Questionnaire — see §6 | |
| **Target audience and content** | **18+ only** | Pick no age band under 18. The moment you tick 13–17 you are in the Families policy, which brings its own content review, an ads SDK allow-list, and a ban on collecting most data. Uniklife is a business-owner community; there is no reason to go near it |
| **News app** | **No** | Not a news publisher |
| **COVID-19 contact tracing / status** | **No** | |
| **Data safety** | See §5.2 | |
| **Government apps** | **No** | |
| **Financial features** | **No** | See §8 — the app is not a lending, banking, crypto or investment product. Selling a ticket is not a financial feature |
| **Health apps** | **Probably yes — check** | `ACTIVITY_RECOGNITION` and the 90-day walk habit put step counts in the app. This declaration exists for health research and medical apps; a step counter for a habit tracker normally answers "no" to every sub-question, but the form must still be completed rather than skipped |
| **Photo and video permissions** | **Declaration required** | `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` are broad-access permissions. Play wants you to justify why the system photo picker is not enough. Uniklife uses `expo-image-picker`, which *does* use the picker — so the honest answer may be that these permissions can be dropped entirely. Worth checking before writing a justification for something you do not need |
| **Sensitive permissions** | `READ_CONTACTS` / `WRITE_CONTACTS` — justification | §5.1 has the wording |
| **`REQUEST_INSTALL_PACKAGES`** | **Must be gone** | §1.2. There is no justification that works for a community app |
| **Advertising ID** | **No** | The app does not declare `AD_ID` and does not use it. If a dependency ever adds it, this answer changes |
| **Data deletion** | In-app **and** `https://app.uniklife.com/delete-account` | Both are required when accounts exist; the URL must work signed out, and `/delete-account` is a public route |

### 7.1 Store listing fields

Separate from the declarations, and all mandatory unless noted:

| Field | Value / note |
|---|---|
| App name | **Uniklife** (30 characters max) |
| Short description | §4.2 (80 max) |
| Full description | §4.3 (4000 max) |
| App icon | 512×512, §3.3 |
| Feature graphic | 1024×500, §3.3 — **the one people forget**; you cannot publish without it |
| Phone screenshots | Minimum **2**, §3.4 |
| Tablet screenshots | Only if you declare tablet support |
| Promo video | Optional, YouTube URL |
| App category | §4.5 |
| Tags | Up to 5, chosen from Play's fixed list |
| Contact email | Public on the listing — use a monitored address, not a personal one |
| Contact phone / website | Optional / `https://app.uniklife.com` |

---

## 8. Payments — what each store will and will not allow

This is the section most likely to get a submission rejected, and the answer is
better than you might fear because of what the app actually does.

**What was checked, in the code, on 2026-09-22:**

- **Courses are free in the app.** `mobile/app/course/[slug].tsx` calls
  `enrollInCourse()` with no price and no payment step. Access is gated by
  *member level* (the BOSS → UBM → MSGB → SIP → VKM journey), not by a
  purchase. Nothing is sold.
- **Subscription plans are not reachable.** `mobile/lib/plans.ts` still exists,
  but nothing in `mobile/app/` or `mobile/components/` imports it — a leftover
  from the subscriptions that were removed on 2026-09-11.
- **Event tickets are the one thing money changes hands for.**
  `mobile/app/event/[slug].tsx` holds an order, then opens an external Razorpay
  payment link with `Linking.openURL(held.link)`.

So there is exactly one payment path to defend.

### 8.1 Google Play

Play Billing is required for **in-app digital** goods and content. It is **not**
required for physical goods or real-world services — and Play's policy names
*"tickets to a live event"* as an example of what is exempt.

- **In-person events: exempt.** Selling a ticket to a workshop in Hyderabad
  through Razorpay is the same as selling a cinema ticket. No Play Billing, no
  30%.
- **Online events: the sharp edge.** `event.mode === "Online"` is supported
  (`mobile/app/event/[slug].tsx:404`), and a ticket to an online-only session is
  much closer to digital content. This is the one case a reviewer could
  reasonably challenge.

**The safe course:** keep paid ticketing for in-person events in the app, and
for online-only paid events either make them free-to-register (monetised
outside the app) or hide the paid purchase on the store build. Do not argue the
grey area in a review reply — you will lose time you do not get back.

### 8.2 Apple

Apple applies the same physical-versus-digital line, but polices **steering**
much harder: an app may not send the user out to a web page to pay for anything
Apple considers digital.

- In-person event tickets: fine, and the external link is fine too.
- Online events: an external payment link here is a Guideline 3.1.1 rejection.

Apple also reads the app for *mentions* of buying elsewhere. Since courses are
free and level-gated, there is nothing to strip — but if a "Upgrade" or
"Pricing" string ever comes back into the mobile build, it becomes a problem.

> The practical answer for the first release: **ship with paid tickets for
> in-person events only.** It is one condition to hold, it needs no billing
> integration, and it keeps both reviews short.

---

## 9. The timeline nobody budgets for

> **✅ Settled 2026-09-22: this is an Organisation account, so the closed-test
> requirement below does not apply.** Production is reachable directly and
> `eas.json` targets the `production` track. The rest of this section is kept
> because it is the single fact that most often moves a launch date by a
> month, and because it explains why the track setting is what it is.

**If the Play Console account is a personal (individual) account opened after
November 2023, you cannot publish to production until you have run a closed
test with at least 12 testers who stayed opted in for 14 continuous days.**

That is not a formality you can shortcut:

- 12 real Google accounts, opted in for 14 **consecutive** days. "Opted in"
  means the tester accepted the invite AND installed the app under the matching
  Google account — invited-but-not-installed does not count. Someone dropping
  out resets the clock.
- The rule applies to **personal accounts created after 13 November 2023**.
  Organisation accounts and older personal accounts publish straight to
  production. Check which yours is before planning anything.
- It was 20 testers until 11 December 2024; it is 12 now. Older guides still
  say 20.
- Production access is then a three-section application, reviewed in **7 days
  or less** per Google.
- Only then does Play unlock "Apply for production access", which is itself a
  manual review of a short questionnaire about the app and its testing.
- Budget **three to four weeks** from first upload to production for this path.

An **organisation** account (registered business, D-U-N-S number) is exempt.
Check which type yours is before planning a launch date — this single fact is
usually the difference between "next week" and "next month".

Rough shape of the whole thing, assuming the §1 blockers are cleared:

| Stage | Google Play | Apple |
|---|---|---|
| Account set-up and verification | $25, identity check, days | $99/yr, D-U-N-S for org, **1–2 weeks** |
| First build uploaded | Same day | Same day (EAS) |
| Closed testing requirement | ~~14 days, 12 testers~~ — **N/A, Organisation account** | — |
| Review of a submission | Hours to ~3 days | ~1–3 days |
| Realistic first publish | **3–4 weeks** (personal) / ~1 week (org) | **2–3 weeks** |

---

## 10. After you publish

The work does not stop at approval, and two of these will take the app down if
they are missed.

- **Target API level, every year.** Play requires new releases to target an API
  level within one year of the latest Android release. Miss the annual deadline
  (typically 31 August) and existing installs keep working but **you can no
  longer ship updates**, and eventually the listing stops being discoverable on
  new devices. The app targets API 36 today, which is current.
- **Data Safety stays accurate.** It is a standing declaration, not a one-time
  form. Every new SDK, analytics tool or processor means revisiting it. An
  inaccurate Data Safety form is one of the more common reasons for a
  suspension rather than a warning.
- **Policy deadlines arrive by email to the account owner.** They have hard
  dates and Play does not chase. Whoever owns the console needs to actually read
  that inbox.
- **Android vitals thresholds.** Above roughly 1.09% user-perceived crash rate
  or 0.47% ANR rate, Play demotes the listing in search and recommendations.
  Worth watching after each release rather than after the drop in installs.
- **Staged rollout.** Release to 5–10% first. A bad release caught at 5% is a
  halted rollout; the same release at 100% is a support queue.
- **Keep the reviewer account alive.** Apple re-uses it on every update. An
  expired demo account is a rejection on a release that had nothing wrong with
  it.
- **The keystore.** Back it up somewhere that survives a laptop dying. With Play
  App Signing a lost *upload* key is recoverable; without it, a lost key means
  you cannot update the app at all, ever.
- **`assetlinks.json` must match the signing key Play actually uses.** After
  enrolling in Play App Signing the fingerprint changes to Google's, not your
  upload key's. Update `frontend/public/.well-known/assetlinks.json` or deep links
  silently stop opening in the app.

---


## 11. Order of work

1. ~~Generate the upload keystore~~ — **done**, EAS created one (§1.1).
   Instead: **download and back it up** before the first Play upload.
   Tell existing users they must reinstall once.
2. **Strip the self-updater and `REQUEST_INSTALL_PACKAGES`** from the store
   build (§1.2).
3. **Decide the payments question** for both stores (§8).
4. **Create the reviewer account** and put it in both consoles (§1.3).
5. **Produce the graphics** — 512×512, 1024×500 feature graphic, and the
   screenshot sets (§3).
6. **Build**: `bundleRelease` for the `.aab`; EAS for iOS (§1.4).
7. **Fill Data Safety and privacy labels** — verified, not copied (§5).
8. **Work through App content** — every declaration in §7, not just the ones
   Play highlights in red.
9. **Start closed testing** if the account needs it (§9). Do this early; the
   14-day clock runs regardless of what else you are finishing.
10. **Submit.** Expect 1–3 days at Apple and a few hours to a few days at Google.
    First submissions are rejected more often than not; budget for one round.

---

## 12. What is not covered here

- **Apple Developer Program enrolment** — needs a D-U-N-S number for an
  organisation account, which can take a week or two on its own. Start early.
- **Google Play Console** — one-off $25, plus identity verification. The
  12-testers-for-14-days rule that follows from account type is worked through
  in §9; it is the single biggest influence on the launch date.
- Whether the **Uniklife** name conflicts with an existing listing on either
  store. Search both before committing to it.

---

## Requirement check — 2026-09-22

Re-verified against current Google and Apple documentation rather than from
memory, because both move:

| Requirement | Status |
|---|---|
| Play target API 36 by 31 Aug 2026 (new apps and updates) | **Met** — the APK reports `targetSdkVersion 36` |
| Play: App Bundle, not APK, for a new app | ✅ Built — `1.4.2 (207)` AAB, EAS production profile |
| Play: closed test, 12 testers, 14 consecutive days | Applies only if the account is personal and post-13 Nov 2023 |
| Play: account-deletion URL, reachable signed out | **Met** — verified 200 |
| Play: Data safety complete and accurate | Answered in `docs/PLAY_DATA_SAFETY.md` |
| Apple: privacy manifest `PrivacyInfo.xcprivacy` | **Missing** — cannot exist until the iOS project does |
| Apple: 6.9" screenshots at 1320×2868 | Not produced |
| Apple: 13" iPad screenshots at 2064×2752 | Not produced (required while `supportsTablet: true`) |
| Both: privacy policy and support URLs live | **Met** — all ten verified 200 |

### Sources

- [Target API level requirements for Google Play apps](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- [Google Play Target API Level Policy](https://support.google.com/googleplay/android-developer/answer/16561298?hl=en)
- [App testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
- [Adding a privacy manifest to your app or third-party SDK](https://developer.apple.com/documentation/bundleresources/adding-a-privacy-manifest-to-your-app-or-third-party-sdk)
- [Apple: privacy updates for App Store submissions](https://developer.apple.com/news/?id=3d8a9yyh)
- [Apple third-party SDK requirements](https://developer.apple.com/support/third-party-SDK-requirements/)
- [App Store screenshot sizes and requirements 2026](https://aso.dev/app-store-connect/screenshots/)
