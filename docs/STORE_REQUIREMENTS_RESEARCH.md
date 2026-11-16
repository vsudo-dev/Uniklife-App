# Store requirements research — Google Play & Apple App Store

**Researched:** 2026-09-10
**Subject:** Uniklife (`com.unikbiz.app`), Expo bare workflow, India-based B2B app
**Method:** primary sources only — `developer.android.com`, `support.google.com/googleplay/android-developer`, `developer.apple.com`, `docs.expo.dev`, `expo.dev`. Every claim below carries a link. Anything not verifiable against a primary source is listed in [Could not confirm](#could-not-confirm) rather than guessed at.

---

## 1. Hard blockers — read this first

These are the things that stop a submission dead, in order of severity.

### BLOCKER 1 — The in-app APK self-updater will get the app rejected and can get the account terminated

The app today ships `mobile/lib/app-update.ts`, which reads a manifest from `system_settings.app_update`, downloads a release APK from Cloudflare R2, and hands it to the system package installer via `expo-intent-launcher`. `mobile/android/app/src/main/AndroidManifest.xml:14` declares `android.permission.REQUEST_INSTALL_PACKAGES`. Entry points: `mobile/components/app-gate.tsx`, `mobile/components/update-sheet.tsx`, `mobile/app/settings.tsx`.

Google Play's **Device and Network Abuse** policy says, verbatim:

> "An app distributed via Google Play may not modify, replace, or update itself using any method other than Google Play's update mechanism."

> "Likewise, an app may not download executable code (such as dex, JAR, .so files) from a source other than Google Play."

> "This restriction does not apply to code that runs in a virtual machine or an interpreter where either provides indirect access to Android APIs (such as JavaScript in a webview or browser)."

Listed as a common violation:

> "Apps or third party code (for example, SDKs) that download executable code, such as dex files or native code, from a source other than Google Play."

> "Apps that install other apps on a device without the user's prior consent."

Source: [Device and Network Abuse — Play Console Help](https://support.google.com/googleplay/android-developer/answer/9888379) (also reachable at [answer/16559646](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en); `play.google.com/about/privacy-security/device-network-abuse/` 301-redirects to answer/9888379).

**Is there an exemption?** The only exemption in the policy text is the interpreter/VM carve-out quoted above — that covers JavaScript bundles (which is why EAS Update is legitimate), **not** downloading and installing a signed APK. Downloading a whole APK and invoking the package installer is precisely "modify, replace, or update itself using any method other than Google Play's update mechanism." No exemption for B2B apps, no exemption for user consent, no exemption for "we also plan to be on Play." I found **no** carve-out that would cover this app.

**Required action before any Play submission:** strip the APK download-and-install path and `REQUEST_INSTALL_PACKAGES` from the Play build entirely. Keep the manifest-driven *nudge* (a "new version available" sheet that deep-links to the Play Store listing) if you want the same UX; that is allowed. Replace the payload delivery with either a Play update or EAS Update (JS-only) — see §5.

### BLOCKER 2 — `REQUEST_INSTALL_PACKAGES` is a restricted permission this app does not qualify for

> "To use this permission, your app must fall within permitted uses below, and have a core purpose to enable installation of packages."

Permitted uses listed: **Web browsing or search; Communication services that support attachments; File sharing, transfer or management; Enterprise device management; Backup & restore; Device Migration / Phone Transfer.** The permitted functionality "must all be prominently documented and promoted in the app's description."

Invalid uses:

> "Where the use of the permission is not directly related to the core purpose of the app" — explicitly including "Peer-to-Peer (P2P) sharing … P2P must be the core purpose of the app in order to qualify as a permitted use", and use "when the required task can be done with a less intrusive method."

Developers with a permitted use "will be required to declare this and any other high-risk permissions using the **Permissions Declaration Form** in Play Console." Enforced since **July 11, 2022**. Non-compliance can mean "removal … or account termination."

Source: [Use of the REQUEST_INSTALL_PACKAGES permission](https://support.google.com/googleplay/android-developer/answer/12085295?hl=en).

Uniklife is a B2B social/marketplace app. Installing packages is not its core purpose, it does not appear in the store description as such, and the task ("keep the app up to date") has a less intrusive method (Play's own updater). **The most common rejection reason is exactly the one that applies here: "Permission use is not directly related to your app's core functionality."** Remove the permission; do not attempt to declare it.

### BLOCKER 3 — No `ios/` directory exists *(compile risk cleared 2026-09-10)*

> **Update.** iOS has since compiled on EAS on the first attempt (build
> `2ff87cf2`, `ios-simulator` profile, no Apple account needed), so the
> "zero iOS validation has ever happened" premise below no longer holds for
> compilation. It still holds for signing, device behaviour and App Review.
> Since both native directories are gitignored, EAS generates them from
> `app.json` and no committed `ios/` is required. See
> [`MOBILE_RELEASE.md`](MOBILE_RELEASE.md) §1.4.

`mobile/ios` does not exist in the repo; only `mobile/android/` is committed. `mobile/app.json` already sets `ios.bundleIdentifier = com.unikbiz.app`. An iOS project has to be generated (`npx expo prebuild -p ios`) or built by EAS with prebuild — see §5.2. Nothing has ever been built for iOS, so **assume zero iOS validation has happened**: no Apple entitlements, push certs, `Info.plist` usage strings, or App Transport Security review.

### BLOCKER 4 — Self-signed debug-keystore APK history collides with Play App Signing

Per the project's own record ([`unikbiz-apk-signing-debt` memory](../CHANGELOG.md)), releases so far were signed with React Native's **public debug keystore** and distributed outside Play. Consequences on joining Play:

- Play App Signing splits the keys: an **upload key** you hold ("Must be an RSA key of 2048 bits or more"), and an **app signing key** Google holds and uses to sign the APKs delivered to users ("Google-generated keys are RSA 4096-bit. Custom keys must be RSA 2048-bit or higher"). Source: [Use Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en).
- Because the Play-delivered build will be signed with a *different* key than the sideloaded builds, **every existing user must uninstall and reinstall** to move to the Play version. Android will refuse the install otherwise (signature mismatch). This is unavoidable, and it is worse than the pre-existing debt because a public debug key must never be uploaded as a custom app signing key.
- Any API provider keyed to a certificate fingerprint must be re-registered against the Google-held key: Google "signs the final APK, so you must register the Google-held app signing key fingerprint with your API providers." **This includes `frontend/public/.well-known/assetlinks.json`** for the Android App Links deep-link setup, which the project currently pins to the debug keystore's SHA-256. Deep links will break on the Play build until assetlinks.json carries the Play app signing certificate fingerprint.

### BLOCKER 5 — If the Play account is a *personal* account, production is 14+ days away minimum

> Personal Google Play Console accounts created after **November 13, 2023** must "run a closed test for their app with a minimum of **12 testers** who have been opted in continuously for at least **14 days**" before applying for production access. After applying, "Review usually takes seven days or less."

Source: [App testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).

That page is scoped by its title to **personal** accounts; it does not state an organisation exemption either way (see [Could not confirm](#could-not-confirm)). Given Uniklife is a business, **register an organisation account** — it also pre-empts BLOCKER 6.

### BLOCKER 6 — Organisation registration needs a D-U-N-S number on *both* stores

- **Google Play:** organisations must supply a **D-U-N-S number** and keep "developer account information … up to date and consistent with the details stored on your Dun & Bradstreet profile." Certain categories *must* register as an Organization: "Financial products and services", "Health apps", "Apps approved to use the VpnService class", "Government apps". Sources: [Play Console Requirements](https://support.google.com/googleplay/android-developer/answer/10788890), [Preview: Play Console Requirements](https://support.google.com/googleplay/android-developer/answer/17125096).
- **Apple:** "Your organization must have a D‑U‑N‑S Number so that we can verify your organization's identity and legal entity status." Apple "doesn't accept DBAs, fictitious businesses, trade names, or branches." The enroller must be "the organization's owner/founder, executive team member, senior project lead, or an employee with legal authority granted to you by a senior employee," and must supply a public website "and the domain name must be associated with your organization." Source: [Apple Developer Program enrollment](https://developer.apple.com/programs/enroll/).

D-U-N-S issuance is free but takes time. **Start this first** — it gates everything else on the Apple side and the org path on the Play side.

### Not a blocker (already satisfied)

- **Target API level.** `mobile/android/app/build/…/AndroidManifest.xml` merges to `targetSdkVersion="36"`, `minSdkVersion="24"`. That already meets the August 31, 2026 requirement (API 36 for new apps and updates). Nothing to do.
- **AAB.** `mobile/eas.json` already has `production.android.buildType = "app-bundle"`.
- **In-app account deletion.** `mobile/app/settings.tsx` already exposes account deletion, satisfying Apple 5.1.1(v).
- **Sign in with Apple.** No third-party/social sign-in is present in the mobile app (no `GoogleSignin`, no `expo-apple-authentication`); auth is the project's own email-OTP flow. Apple 4.8 therefore does not bite — see §4.4.

---

## 2. Numbers table

| Item | Value | Effective / deadline | Source |
|---|---|---|---|
| Play target API — **new apps & updates** | Android 16 (**API 36**) or higher | from **Aug 31, 2026** | [target-sdk](https://developer.android.com/google/play/requirements/target-sdk) |
| Play target API — **existing apps** (to stay available to new users on newer OS) | Android 15 (**API 35**) or higher | by **Aug 31, 2026** | [target-sdk](https://developer.android.com/google/play/requirements/target-sdk) |
| Play target API extension | extension available | to **Nov 1, 2026** | [target-sdk](https://developer.android.com/google/play/requirements/target-sdk) |
| Play Console registration fee | **US$25**, one-time | — | [Get started with Play Console](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) |
| Play closed-test gate (personal accounts) | **12 testers, 14 continuous days** | accounts created after **Nov 13, 2023** | [answer/14151465](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) |
| Play production-access review | "seven days or less" | — | [answer/14151465](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) |
| Play `REQUEST_INSTALL_PACKAGES` policy enforcement | in force | since **July 11, 2022** | [answer/12085295](https://support.google.com/googleplay/android-developer/answer/12085295?hl=en) |
| AAB required for new apps | APKs not accepted for new apps | since **Aug 2021** | [App Bundle FAQ](https://developer.android.com/guide/app-bundle/faq), [EAS Submit Android](https://docs.expo.dev/submit/android/) |
| Play Console Requirements revision | new requirements text | effective **Sept 30, 2026** | [answer/17125096](https://support.google.com/googleplay/android-developer/answer/17125096) |
| Android developer verification — first enforcement wave | Brazil, Indonesia, Singapore, Thailand | **Sept 30, 2026** | [developer-verification](https://developer.android.com/developer-verification) |
| Android developer verification — global | all certified Android devices | **2027 and beyond** | [developer-verification](https://developer.android.com/developer-verification) |
| Play — app package registration in Play Console | required to remain distributed; unregistered apps risk global removal | announced **July 15, 2026**, effective **Aug 14, 2026** | [Policy announcement July 15, 2026](https://support.google.com/googleplay/android-developer/answer/17134731) |
| Apple Developer Program fee | **US$99/yr** ("in local currency where available") | — | [Apple Developer Program](https://developer.apple.com/programs/) |
| Apple Developer Enterprise Program fee | **US$299/yr** | — | [Apple Developer Program](https://developer.apple.com/programs/) |
| Apple SDK minimum for App Store Connect uploads | **Xcode 26+**, SDK for iOS 26 / iPadOS 26 / tvOS 26 / visionOS 26 / watchOS 26 | **April 28, 2026** *(already in force)* | [Upcoming Requirements](https://developer.apple.com/news/upcoming-requirements/) |
| Apple age-rating questionnaire | responses required for every app | **January 31, 2026** *(already past)* | [Upcoming Requirements](https://developer.apple.com/news/upcoming-requirements/) |
| Play service fee reduction, India alternative billing | **−4 percentage points** (e.g. 15% → 11%) | — | [Billing requirements for users in India](https://support.google.com/googleplay/android-developer/answer/13306652?hl=en) |
| EAS Free | $0/mo, 15 Android + 15 iOS builds, 1 concurrency, 60 CI/CD min, 1K update MAUs | — | [expo.dev/pricing](https://expo.dev/pricing) |
| EAS Starter | **$19/mo** + usage, 1 concurrency, 3K update MAUs | — | [expo.dev/pricing](https://expo.dev/pricing) |
| EAS Production | **$199/mo** + usage, 2 concurrencies, 50K update MAUs | — | [expo.dev/pricing](https://expo.dev/pricing) |
| EAS extra build concurrency | **$50** each (max 5 extra on Starter/Production) | — | [expo.dev/pricing](https://expo.dev/pricing) |

---

## 3. Google Play — full requirements

### 3.1 Target API level

From [Meet Google Play's target API level requirement](https://developer.android.com/google/play/requirements/target-sdk) and [Target API level requirements for Google Play apps](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en):

Starting **August 31, 2026**:
- **New apps and app updates** must target **Android 16 (API level 36)** or higher.
  - Exceptions: Wear OS and Android Automotive OS → API 35+; Android TV and Android XR → API 34+.
- **Existing apps** must target **Android 15 (API level 35)** or higher "to remain available to new users on devices running Android OS higher than your app's target API level." Apps targeting API 34 or lower "will only be available on devices running Android OS that are the same or lower than the app's target API level."
- Extension available on request **to November 1, 2026**.
- Permanently private apps distributed only inside a specific organisation are exempt.

The umbrella policy ([Google Play's Target API Level Policy](https://support.google.com/googleplay/android-developer/answer/16561298?hl=en)) frames this as a rolling rule: new apps/updates must target within **one year** of the latest major Android release; existing apps within **two years** to stay discoverable. Google recommends starting migration "at least 3 months before the deadline."

**Uniklife status:** merged manifest already at `targetSdkVersion="36"` — compliant.

### 3.2 App Bundle (AAB)

New apps must publish as an Android App Bundle; plain APK upload for a **new** app has not been possible since **August 2021** ([App Bundle FAQ](https://developer.android.com/guide/app-bundle/faq)). Expo states it plainly: "Google Play mandates that new apps use `.aab` … rather than `.apk`" ([EAS Submit Android](https://docs.expo.dev/submit/android/)). `mobile/eas.json` already builds `app-bundle` for the production profile; the `preview` profile builds an APK, which is fine for internal distribution but must never be the Play artifact.

Note: AAB implies Play App Signing — Google must hold a signing key to generate the per-device APKs.

### 3.3 Play App Signing

Source: [Use Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en).

- **Upload key** — you hold it; signs the bundle you upload so Play can verify it came from you. "Must be an RSA key of 2048 bits or more."
- **App signing key** — Google holds it in Google KMS; signs the APKs that reach users. "Google-generated keys are RSA 4096-bit. Custom keys must be RSA 2048-bit or higher."
- You may upload your own existing key as the app signing key, but **do not** — the existing key here is React Native's *public* debug keystore, which is compromised by definition. Let Google generate a fresh app signing key and mint a brand-new private upload key.

**Consequence of the prior self-signed distribution** (see BLOCKER 4): sideloaded installs cannot be upgraded in place by the Play build. Plan for a forced uninstall/reinstall migration, and re-publish `frontend/public/.well-known/assetlinks.json` with the Play app signing certificate SHA-256 (Play Console → Setup → App signing shows it) so Android App Links keep working.

### 3.4 Store-listing compliance items

- **Privacy policy** — required in the Play Console field *and* linked or shown inside the app; must be on "an active, publicly accessible and non-geofenced URL (no PDFs)". ([Play Console Requirements](https://support.google.com/googleplay/android-developer/answer/10788890))
- **Data safety form** — mandatory for every app, "Even developers with apps that do not collect any user data must complete this form and provide a link to their privacy policy." ([Provide information for Google Play's Data safety section](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)). It must accurately cover the app's own collection **and** third-party SDKs. The July 15, 2026 policy update notes the User Data policy "now explicitly covers third-party AI integrations" — relevant if Uniklife's AI features send user content to a model provider.
- **Content rating (IARC)** — "All apps must have a content rating from the IARC to be on Google Play"; complete the Play Console questionnaire and keep it updated when content changes. ([Content Ratings](https://support.google.com/googleplay/android-developer/answer/9898843?hl=en)). The July 15, 2026 announcement reiterates "Unrated apps prohibited on Google Play." A UGC/social app will need honest answers on user interaction and user-generated content.
- **Demo account for review** — "Provide an active demo account, login information, and all other resources needed for Google Play to review your app." With email-OTP-only login this matters: reviewers cannot receive your OTP. Provide a bypass/test account with a fixed code, documented in the review notes.
- **Package registration** — the July 15, 2026 announcement (effective **Aug 14, 2026**) requires apps to be registered in Play Console to remain distributed; unregistered apps risk removal. Play Console registers ~99% of Play apps automatically. ([announcement](https://support.google.com/googleplay/android-developer/answer/17134731), [developer-verification](https://developer.android.com/developer-verification))

### 3.5 Developer account & verification

- **Fee:** US$25 one-time. ([Get started with Play Console](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en))
- **Account info:** legal name and address, contact details, a linked Google payments profile. ([Play Console Requirements](https://support.google.com/googleplay/android-developer/answer/10788890))
- **Organisation:** D-U-N-S number required; account details must match the Dun & Bradstreet profile. Government orgs with an unverified payments profile are excused the D-U-N-S. ([answer/10788890](https://support.google.com/googleplay/android-developer/answer/10788890), [Verify your developer identity information](https://support.google.com/googleplay/android-developer/answer/10841920?hl=en))
- **Mandatory-organisation categories:** financial products and services, health apps, apps using `VpnService`, government apps. Uniklife is none of these *as long as* it does not add lending/payments/insurance features — a B2B app that adds any financing feature would be pushed into the "Financial products and services" bucket with its own extra documentation.
- **Personal accounts:** the 12-tester / 14-day closed test gate above.
- **Android developer verification** (separate from Play account verification): identity verification plus **package-name registration**, so that apps installing on certified Android 7+ devices come from a verified developer. Enforcement begins **Sept 30, 2026** in Brazil, Indonesia, Singapore and Thailand; **"2027 and beyond"** for global rollout to all certified Android devices. **India is not in the first wave**, but this eventually affects sideloaded distribution too — the current out-of-Play APK channel has a shelf life. There is a "Limited Distribution Account" for students/hobbyists sharing with up to 20 devices (no government ID or fee), which is not a fit for a commercial app. ([developer.android.com/developer-verification](https://developer.android.com/developer-verification), [Understanding Android developer verification](https://support.google.com/android-developer-console/answer/16561738?hl=en))

### 3.6 India specifics (Play)

Sources: [Changes to Google Play's billing requirements for developers serving users in India](https://support.google.com/googleplay/android-developer/answer/13306652?hl=en), [Understanding user choice billing](https://support.google.com/googleplay/android-developer/answer/13821247), [Account verification, taxes, and FIRC for sales in India](https://support.google.com/paymentscenter/answer/7421525?hl=en-IN).

- Developers selling digital content to users **in India** may offer an **alternative billing system alongside** Google Play's billing; the user picks per purchase.
- Service fee is **reduced by 4 percentage points** on alternative-billing transactions (15% → 11% in Google's own example).
- Transactions via alternative billing must be **reported to Google Play within 24 hours** using the alternative billing APIs.
- **GST:** Google collects applicable GST on in-app purchases to customers in India processed on alternative billing systems. If you are located in India, "it is your responsibility to determine whether you need to obtain a Goods and Services Tax Identification Number (GSTIN)" and to determine/pay tax on sales, and to determine and pay applicable taxes on the Google Play service fees Google charges you.
- India-based developers must submit their **PAN** to Google.
- Digital-goods purchases (Uniklife's Pro/Max plans, if sold inside the Android app) fall under Play's Payments policy and must use Play Billing or the India user-choice alternative — you cannot simply route to your existing web checkout inside the Android app. ([Understanding Google Play's Payments policy](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en))

---

## 4. Apple App Store — full requirements

### 4.1 SDK / Xcode minimum

From [Upcoming Requirements](https://developer.apple.com/news/upcoming-requirements/): since **April 28, 2026**, apps uploaded to App Store Connect must be built with **Xcode 26 or later** using an SDK for **iOS 26 / iPadOS 26 / tvOS 26 / visionOS 26 / watchOS 26**. This is already in force as of today (2026-09-10) — it is a build-machine requirement, not a future deadline. EAS Build image selection must therefore pin an Xcode 26+ image.

Also already past: **January 31, 2026** was the deadline to answer Apple's updated age-rating questions for each app, "to avoid interruption when submitting app updates."

### 4.2 Program enrollment

[Apple Developer Program](https://developer.apple.com/programs/) / [enroll](https://developer.apple.com/programs/enroll/):

- **US$99/year**, "in local currency where available." (Enterprise Program: US$299/year — that is for internal-only distribution, not the App Store.)
- **Individual:** enrol as yourself; your personal legal name becomes the seller name.
- **Organisation:** legal entity that can contract with Apple (no DBAs, fictitious names, trade names, or branches); **D-U-N-S Number**; account holder with legal authority to bind the organisation; HQ address and phone; a publicly available website on a domain associated with the organisation.

For a B2B product sold under a company name, the organisation route is the right one — but budget for D-U-N-S issuance and Apple's identity verification call/email round-trip.

### 4.3 Guideline 4.2 — Minimum Functionality

> "Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or 'app-like,' it doesn't belong on the App Store."
>
> **4.2.2** "Other than catalogs, apps shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links."
>
> **4.2.3(i)** "Your app should work on its own without requiring installation of another app to function."
> **4.2.3(ii)** "If your app needs to download additional resources in order to function on initial launch, disclose the size of the download and prompt users before doing so."

Source: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

**Risk for Uniklife:** the app is a native Expo build with real native features (media, contacts, location, video), so it is not a web clipping. The specific 4.2 trap for a B2B app is *gating*: if a reviewer signs in and sees an empty feed, no products, no communities and no RFQs, "not particularly useful" is a plausible rejection. Seed the demo account with real content across every tab before submission.

### 4.4 Guideline 4.8 — Login Services / Sign in with Apple

> "Apps that use a third-party or social login service (such as Facebook Login, Google Sign-In, Log in with X, Sign In with LinkedIn, Login with Amazon, or WeChat Login) to set up or authenticate the user's primary account with the app must also offer as an equivalent option another login service with the following features: the login service limits data collection to the user's name and email address; the login service allows users to keep their email address private as part of setting up their account; and the login service does not collect interactions with your app for advertising purposes without consent."
>
> "Another login service is not required if: Your app exclusively uses your company's own account setup and sign-in systems. … Your app is an education, enterprise, or business app that requires the user to sign in with an existing education or enterprise account. …"

**Status:** Uniklife's mobile app currently uses only the project's own email-OTP auth (`auth-otp` edge function). No `GoogleSignin`, no `expo-apple-authentication`, no social login found in `mobile/`. That lands squarely in the "exclusively uses your company's own account setup and sign-in systems" exception — **4.8 does not require Sign in with Apple today.** The moment Google Sign-In is added to the iOS app, Sign in with Apple (or an equivalent meeting the three bullets) becomes mandatory.

### 4.5 Guideline 5.1.1(v) — Account deletion

> "If your app doesn't include significant account-based features, let people use it without a login. If your app supports account creation, you must also **offer account deletion within the app**. Apps may not require users to enter personal information to function, except when directly relevant to the core functionality of the app or required by law."

`mobile/app/settings.tsx` already exposes account deletion backed by the project's deletion RPC. Two things to verify before submission: (a) the flow is reachable **inside the app**, not by sending the user to a website; (b) it deletes the account, not just deactivates it, and communicates any legal retention clearly.

### 4.6 Guideline 1.2 — User-Generated Content

> "Apps with user-generated content or social networking services must include:
> - A method for filtering objectionable material from being posted to the app
> - A mechanism to report offensive content and timely responses to concerns
> - The ability to block abusive users from the service
> - Published contact information so users can easily reach you"
>
> "It is your responsibility to remove content that violates this guideline, your terms of service, or your community standards."

**This is the single most likely Apple rejection for Uniklife after 4.2.** Posts, clubs/communities, catalogues, RFQs and enquiries are all UGC. Before submitting, confirm the iOS app ships all four: content filtering, in-app report, in-app block, and visible contact info. A reviewer will look for a "Report" affordance on an individual post and a "Block user" affordance on a profile — an admin moderation console does not satisfy this; the controls must be in the app.

### 4.7 Code download — 2.5.2

> "Apps should be self-contained in their bundles, and may not read or write data outside the designated container area, nor may they download, install, or execute code which introduces or changes features or functionality of the app, including other apps."

This is the App Store analogue of BLOCKER 1. It is why the APK self-updater must not have any iOS counterpart, and it constrains what EAS Update may carry — see §5.3.

### 4.8 Payments — 3.1.1 / 3.1.3

> **3.1.1** "If you want to unlock features or functionality within your app … you must use in-app purchase. Apps may not use their own mechanisms to unlock content or functionality, such as license keys …"
>
> **3.1.3(c) Enterprise Services:** "If your app is only sold directly by you to organizations or groups for their employees or students (for example professional databases and classroom management tools), you may allow enterprise users to access previously-purchased content or subscriptions. Consumer, single user, or family sales must use in-app purchase."
>
> **3.1.3(e) Goods and Services Outside of the App:** "If your app enables people to purchase physical goods or services that will be consumed outside of the app, you must use purchase methods other than in-app purchase to collect those payments, such as Apple Pay or traditional credit card entry."
>
> **3.1.3(f) Free Stand-alone Apps:** "Free apps acting as a stand-alone companion to a paid web based tool … do not need to use in-app purchase, provided there is no purchasing inside the app, or calls to action for purchase outside of the app."

**Reading for Uniklife — resolved 2026-09-10.** This section originally ended by
saying an explicit product decision was needed. It has been made: **the platform is
free, with no user-level paid tier.** That puts us on 3.1.3(f) — "no purchasing
inside the app, or calls to action for purchase outside of the app" — which is the
lowest-risk position 3.1.1 allows, and it is reached by not selling anything rather
than by arguing an exception.

Confirmed against production the same day: zero courses are priced or plan-gated,
zero events are priced, the only active affiliate offer is ₹0, and entitlement
enforcement has been held at `off` since `0154_platform_free.sql`. The 3.1.3(c)
enterprise argument — which would not have covered sole-proprietor sign-ups anyway —
is moot.

What remains is residue, and residue still matters, because Apple reviews the binary
and the pages it opens rather than the intention behind them:

- `mobile/app/course/[slug].tsx` renders `Upgrade to Pro` and opens
  `https://unikbiz.com/pricing` on the locked branch. Unreachable while no course is
  gated; it is still a purchase CTA linking out of the app, and setting `min_plan` on
  one course brings it back.
- `mobile/lib/plans.ts` quotes ₹499 and ₹799 and is imported by nothing.
- `subscription_plans` still marks Pro and Max `active = true`, which is what the web
  pricing page reads.

Clear those three before the first iOS submission. Tracked in
[`MOBILE_RELEASE.md`](MOBILE_RELEASE.md) §3.

One part of the original reading still stands and is unaffected: transactions between
buyers and sellers for **physical goods** fall under 3.1.3(e) and must *not* use IAP.

### 4.9 Privacy

- **App Privacy Details ("nutrition labels")** are required: "App privacy information is required to submit new apps and app updates to the App Store." You must identify all data you *or your third-party partners* collect. ([App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/), [Manage app privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/))
- **Privacy manifests** — required approved reasons for certain APIs since May 1, 2024 ([Upcoming Requirements](https://developer.apple.com/news/upcoming-requirements/)). Third-party SDKs in the Expo dependency tree must ship their own manifests; on Expo SDK 57 / RN 0.86 this is generally handled upstream, but verify at build time.
- Every `Info.plist` usage-description string must be present and specific: camera, photo library, microphone, contacts, location. The Android manifest already requests contacts, location, microphone and media — the iOS equivalents will be requested at prebuild time and vague strings ("we need access") are a routine rejection.

### 4.10 India (Apple)

The only India-specific Apple developer requirement I could source is payments-related: the **RBI directive on recurring card transactions** (effective October 2021) requires banks/gateways to run e-mandates and Additional Factor of Authentication for auto-renewable subscriptions charged to Indian credit/debit cards. Apple's guidance is to promote paying with Apple ID balance, which "will not be impacted by these RBI requirements at this time"; users can top up via credit/debit cards, Net Banking, RuPay and UPI. ([Upcoming changes to recurring transactions via credit cards and debit cards in India](https://developer.apple.com/news/?id=f0axrahc))

App Store Connect supports localized metadata for Indian languages including Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bangla, Odia, Punjabi and Urdu — relevant given the app's Telugu support.

No India-specific App Review requirement beyond the global guidelines was found.

---

## 5. Expo / EAS

### 5.1 EAS Build and EAS Submit with a committed `android/` directory

Source: [EAS Build introduction](https://docs.expo.dev/build/introduction/), [Expo Prebuild](https://docs.expo.dev/workflow/prebuild/), [EAS Submit Android](https://docs.expo.dev/submit/android/), [Using existing credentials](https://docs.expo.dev/app-signing/existing-credentials/), [Using local credentials](https://docs.expo.dev/app-signing/local-credentials/).

- EAS Build works with bare React Native projects; it does not require Continuous Native Generation.
- **When `android/` and/or `ios/` already exist, EAS Build skips prebuild** so it will not overwrite your native edits. Uniklife's committed `mobile/android/` is therefore built as-is — good, because the project has hand-maintained native changes.
- **Credentials:** `credentialsSource: "remote"` (default) has EAS generate and store the keystore and iOS certificates/provisioning profiles on Expo's servers; `credentialsSource: "local"` reads a `credentials.json` in the project pointing at your own keystore / distribution certificate, uploaded per build and "disposed of once that build job has completed."
- **EAS Submit (Android)** needs: a Play Console account, an app created in Play Console, a **Google Service Account key** (upload via EAS dashboard → Credentials → Android → Service Credentials, or `eas credentials --platform android`), the package name in `app.json`, and EAS CLI. "The default `eas submit` command works out of the box and creates your app's first release on the internal testing track" — but the app stays in draft until the Play Console store listing and setup tasks are complete.
- `mobile/eas.json` currently has `submit.production.ios` filled with `REPLACE_WITH_…` placeholders and points `serviceAccountKeyPath` at `./google-play-service-account.json` (not present in the repo, and it must never be committed).

### 5.2 Generating the missing `ios/`

`npx expo prebuild -p ios` generates the iOS project from `app.json` + config plugins. Notes from [Expo Prebuild](https://docs.expo.dev/workflow/prebuild/):

- `--clean` deletes existing native directories before regenerating, "generally recommended because some config plugins aren't idempotent."
- For projects with manually-managed native code, Expo's guidance is **do not** use prebuild against those directories, or you will overwrite the customisations — instead convert manual changes into app config and config plugins first.

**Practical implication:** it is safe to prebuild `ios/` (there is nothing to overwrite), but running a bare `npx expo prebuild` without `-p ios` would regenerate `android/` too and destroy the hand-maintained Android changes. **Always pass `-p ios`.**

### 5.3 EAS Update vs. store policy

Source: [EAS Update introduction](https://docs.expo.dev/eas-update/introduction/).

- EAS Update pushes **non-native content only** — JavaScript, styling, images — to apps using `expo-updates`. It **cannot** change native code or native dependencies, app permissions, the Expo SDK version, or anything requiring a new binary; those need a new EAS Build.
- Expo's own statement: "your updates need to follow the App Store and Play Store guidelines, including the content of the updates and how you use them" — i.e. behavioural changes still require store review, exactly as in a native app.
- **Google Play:** allowed by the interpreter exemption in the Device and Network Abuse policy quoted in §1 — "This restriction does not apply to code that runs in a virtual machine or an interpreter where either provides indirect access to Android APIs." A JS bundle is interpreted, so it is not the prohibited "executable code (such as dex, JAR, .so files)". **This is the legitimate replacement for the current APK self-updater for JS-only changes.**
- **Apple:** guideline 2.5.2 forbids downloading code that "introduces or changes features or functionality of the app." In practice JS OTA updates are ubiquitous and tolerated for bug fixes and content, but **using EAS Update to introduce new features or to change behaviour materially is against the letter of 2.5.2 and is the actual risk boundary.** Keep OTA to fixes and content; ship features through binaries.
- **Not currently installed:** `expo-updates` does not appear in `mobile/package.json`. Adding it is a native change requiring a new build.

### 5.4 EAS pricing

From [expo.dev/pricing](https://expo.dev/pricing):

| Plan | Price | Builds / concurrency | EAS Update MAUs | CI/CD |
|---|---|---|---|---|
| Free | $0 | 15 Android + 15 iOS builds, 1 concurrency | 1K | 60 min |
| Starter | $19/mo + usage | 1 concurrency | 3K | usage-based per minute |
| Production | $199/mo + usage | 2 concurrencies | 50K | usage-based per minute |
| Enterprise | custom | unlimited extra concurrency | 1M+ | usage-based |

Extra concurrency: **$50 each**, up to 5 extra on Starter/Production, unlimited on Enterprise. Update MAU overage is graduated — on Starter the 3,001–200,000 band is **$0.005 per MAU**.

**For this project:** iOS builds require macOS build machines, which is the main reason to use EAS at all here (no Mac in the toolchain). Free tier's 15 iOS builds/month is enough to get through initial iOS bring-up; Starter is the realistic ongoing tier.

---

## 6. Recommended submission sequence

1. **Remove** the APK self-updater and `REQUEST_INSTALL_PACKAGES` from `mobile/` (both `AndroidManifest.xml` and `app.json` permissions array). Replace with a Play-Store deep-link nudge.
2. **Apply for a D-U-N-S number** (free, slow) — gates Apple organisation enrolment and the Play organisation account.
3. **Create a Google Play organisation developer account** ($25) and an **Apple Developer Program organisation** membership ($99/yr).
4. Generate a **fresh upload keystore**; opt in to Play App Signing with a Google-generated app signing key. Re-publish `frontend/public/.well-known/assetlinks.json` with the Play app signing SHA-256.
5. `npx expo prebuild -p ios` (never without `-p ios`), add `Info.plist` usage strings, run an EAS iOS build on an **Xcode 26+** image.
6. Complete Data safety, privacy policy, IARC questionnaire, Apple privacy nutrition labels and age-rating answers.
7. Audit UGC surfaces for Apple 1.2: in-app report, in-app block, content filtering, published contact info.
8. Decide the iOS monetisation posture (IAP vs. no in-app purchasing at all under 3.1.3(f)) before writing any paywall.
9. Prepare a **reviewer demo account** that bypasses email OTP, seeded with content on every tab.
10. Plan and communicate the **forced reinstall** for existing sideloaded users.

---

## Could not confirm

Stated explicitly, because guessing here would be worse than a gap.

- **Whether Google Play organisation accounts are exempt from the 12-tester / 14-day closed-test requirement.** The help article is titled and scoped to *personal* developer accounts, and the page does not state either way what organisation accounts must do. Community threads asking exactly this exist but are not primary sources. **Verify in Play Console after creating the organisation account** before building a timeline around it.
- **Apple Developer Program License Agreement §3.3.1 / §3.3.2** text on interpreted code. The DPLA is a login-gated PDF; I could not fetch it. The operative *public* rule is **App Review Guideline 2.5.2**, quoted in §4.7. Do not rely on any specific DPLA section number without reading the current agreement in your Apple developer account.
- **The exact Google Play service fee percentage that would apply to Uniklife** (15% vs 30% band depends on annual earnings and subscription status). The India alternative-billing 4-point reduction is confirmed; the base rate for this app is not.
- **Whether India will be included in a specific later wave of Android developer verification.** Confirmed: Brazil, Indonesia, Singapore, Thailand on Sept 30, 2026, and "2027 and beyond" globally. No dated India commitment was published on the pages I read.
- **Apple App Review turnaround times.** Not published as a commitment on the pages consulted.
- **Whether the Play `REQUEST_INSTALL_PACKAGES` help article has been renumbered under the 2026 policy reorganisation.** answer/12085295 is live and current as of today, but Play has been migrating policy articles to new answer IDs (e.g. the Device and Network Abuse policy now exists at both answer/9888379 and answer/16559646). Re-check the article ID before quoting it in an appeal.
- **Whether Expo's build images currently default to Xcode 26+.** The April 28, 2026 Apple requirement is confirmed; I did not verify Expo's current default image version. Pin `image` explicitly in `eas.json` for the iOS production profile.
- **The current `rootProject.ext.targetSdkVersion` source value.** `mobile/android/build.gradle` inherits it from the `expo-root-project` Gradle plugin rather than declaring it, so I read it from the merged manifest of the last release build (`targetSdkVersion="36"`, `minSdkVersion="24"`). It is correct for that build; a dependency bump could change it silently.
