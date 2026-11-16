# Building Uniklife with EAS (Android + iOS)

One-line cloud builds for the Play Store and the App Store. Run everything
from `mobile/`.

> Two different Android pipelines exist — don't mix them up:
>
> | | EAS (this doc) | Local sideload |
> |---|---|---|
> | For | Play Store `.aab`, App Store `.ipa` | APK on R2 for members outside the store |
> | Source of native config | `app.json` + config plugins (EAS runs `expo prebuild`) | the gitignored `mobile/android/` folder |
> | Version number | EAS remote counter (`appVersionSource: remote`) | `android/app/build.gradle` |
> | How | `npm run eas:android` | `docs/MOBILE_RELEASE.md`, `mobile/scripts/publish-apk.mjs` |
>
> EAS never sees `mobile/android/` — edits there (flavours, manifest tweaks)
> do **not** reach Play builds. Put native config in `app.json`.

## Commands

| Command | What it does |
|---|---|
| `npm run eas:android` | Production Android App Bundle (Play) |
| `npm run eas:ios` | Production iOS build (App Store / TestFlight) |
| `npm run eas:all` | Both at once |
| `npm run eas:ship` | Both, then auto-submit to Play (draft) and App Store Connect |
| `npm run eas:preview` | Internal test builds (Android APK + iOS ad-hoc) on the `preview` channel |
| `npm run eas:dev` | Development-client builds |
| `npm run submit:android` / `npm run submit:ios` | Submit the latest finished build |
| `npm run ota -- "message"` | Over-the-air JS update to production (no store review) |

Every profile is pinned to its EAS environment (`development` / `preview` /
`production`), each holding `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `mobile/.env` is gitignored and is
**not** uploaded — change build-time values with `eas env:create` /
`eas env:update`, not `.env`.

## Versions

- **App version** (`1.x.y`) — `expo.version` in `app.json`.
- **Build number** — EAS remote counter, auto-incremented per production
  build. Android was aligned with the R2 APKs so a Play build is never numbered
  below an installed sideload (see "One-time setup").
- **`runtimeVersion`** — currently **`1.6.0`** (app.json and the local
  AndroidManifest). An OTA update only reaches binaries with the same runtime.
  **Bump it on any native change** (new Expo module, SDK/React Native upgrade,
  permission), or an OTA can crash a binary lacking the native code.

## One-time setup (needs a person at a terminal)

1. **Android build counter → 213.** EAS asks interactively, which can't be
   scripted:
   ```bash
   npx eas-cli build:version:set -p android   # type 213
   ```
   The next Play build is then 214.
2. **iOS first build.** `npm run eas:ios` the first time signs in to your
   Apple account and creates the distribution certificate, provisioning
   profile and push (APNs) key — answer "yes" to letting EAS manage them.
3. **Apple submit details** in `eas.json` → `submit.production.ios`:
   `appleId`, `ascAppId` (the number in the App Store Connect app URL),
   `appleTeamId` (developer.apple.com → Membership).
4. **iOS Universal Links** — publish
   `frontend/public/.well-known/apple-app-site-association` (no extension,
   served as JSON) so `app.uniklife.com` / `unikbiz.com` links open the app:
   ```json
   { "applinks": { "details": [ { "appIDs": ["<TEAM_ID>.com.uniklife.app"], "components": [ { "/": "/*" } ] } ] } }
   ```
   then deploy the web (`cd frontend && npm run cf:deploy`).
5. **Play** — `mobile/google-play-service-account.json` must exist locally
   (gitignored) for `submit:android`.

## Health checks before a store build

```bash
npx expo-doctor            # expect 20/21 — the Metro symlink check is intentional
npm run typecheck
npx expo export --platform android --platform ios --output-dir /tmp/check
```

The one expected doctor warning: `resolver.unstable_enableSymlinks = true` in
`metro.config.js`. It is how the app loads the shared
`@uniklife/tracker-*` packages from `../frontend/packages` (see
`metro.config.js`); removing it breaks the tracker.

## What's configured (app.json)

- Bundle / package id `com.uniklife.app` on both platforms.
- Deep links: Android App Links (`autoVerify`) and iOS Associated Domains for
  `app.uniklife.com`, `lms.uniklife.com`, `unikbiz.com`, `www.unikbiz.com`.
- Background audio (iOS `UIBackgroundModes: audio`, expo-video background
  playback + PiP), notifications, camera/photos/location/contacts/motion
  permission strings, encryption export compliance
  (`usesNonExemptEncryption: false`), splash via the `expo-splash-screen`
  plugin.
- EAS Update: project `909fbf05-fd99-4101-a0d6-3ea929c0b85b`, channels
  `production` / `preview`.
