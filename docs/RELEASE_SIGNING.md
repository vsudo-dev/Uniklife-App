# Release signing

> ## ⚠️ Read this before running any `keytool` command
>
> **As of 2026-09-22, EAS holds the Play upload key.** The first EAS
> production build (`1.4.2 (207)`) reported *"Created keystore"* — EAS
> generated one in the cloud because the project had no Android credentials,
> and signed the AAB with it.
>
> **Do not generate a second upload key with `keytool`.** A package has
> exactly one upload key: whichever key signs the *first* bundle Play accepts
> becomes it permanently, and every later upload signed with anything else is
> rejected. Creating a local key now and uploading a locally-built AAB would
> either lock out EAS builds forever or be locked out by them, depending only
> on which one you happened to upload first. There is no undo short of Play's
> key-reset process.
>
> **What to do instead — in this order:**
>
> 1. Back the EAS key up *before* the first upload:
>    ```bash
>    cd mobile && npx eas-cli credentials --platform android
>    # Keystore → Download, then store the .jks and its passwords in a
>    # password manager AND a second physical location.
>    ```
> 2. Build and submit through EAS (`eas build` / `eas submit`), not
>    `npm run build:aab`.
> 3. If you later want local builds to match, point
>    `android/keystore.properties` at **the keystore you downloaded in step
>    1** — never at a freshly generated one.
>
> The rest of this document describes generating a key from scratch. It now
> applies **only** if you deliberately abandon the EAS key *before* the first
> Play upload, or for signing sideloaded APKs that will never go through Play.

## 1. Create the upload key (only per the warning above)

From `mobile/android/` (this doc lives in `docs/` because `mobile/android/`
is gitignored):

```bash
keytool -genkeypair -v \
  -keystore uniklife-upload.keystore \
  -alias uniklife-upload \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Uniklife, O=Uniklife, L=Hyderabad, ST=Telangana, C=IN"
```

`keytool` comes with the JDK. If it is not on `PATH`, use the one in Android
Studio's bundled runtime — the same `JAVA_HOME` the Gradle build uses.

It will ask for a password twice. Use one password for both the store and the
key; a different key password is supported but buys nothing here.

## 2. Point the build at it

Create `mobile/android/keystore.properties`:

```properties
storeFile=uniklife-upload.keystore
storePassword=<the password you just chose>
keyAlias=uniklife-upload
keyPassword=<the same password>
```

Both this file and `*.keystore` are gitignored. **Do not commit either.**

Confirm it took effect:

```bash
cd mobile/android && ./gradlew signingReport | grep -A4 "Variant: release"
```

The release variant should show your alias, not `androiddebugkey`.

## Then the bundle, and the submission

Play needs an **App Bundle**, not an APK, for a new app:

```bash
cd mobile && npm run build:aab
# → android/app/build/outputs/bundle/release/app-release.aab
```

Check it picked up the real key, not the debug fallback:

```bash
cd mobile/android && ./gradlew signingReport | grep -A4 "Variant: release"
```

To submit, `eas submit` needs a **Google Play service account**: Play Console
→ Setup → API access → create a service account, grant it release permissions,
download the JSON to `mobile/google-play-service-account.json`. That path is
gitignored — it is a credential that can publish to your listing, and it must
never be committed.

```bash
cd mobile && npm run submit:android
```

`eas.json` targets the **production** track (changed from `internal` on
2026-09-22). The 12-testers-for-14-days rule that would otherwise force a
detour through internal testing applies only to *personal* accounts opened
after November 2023 — this is an **Organisation account**, so it does not
apply and production is reachable directly. See `docs/STORE_SUBMISSION.md` §9.

`eas submit` uploads to a listing that already exists. It cannot create the
*listing* — but it **can** make the first upload into one, which is a common
misconception worth stating plainly: on 2026-09-22 build `1.4.2 (208)` was
uploaded by `eas submit` into a listing that had never had a bundle. The
requirement is `"releaseStatus": "draft"` in `eas.json`. With the default
`completed`, Play refuses with *"The app is missing the required metadata"*
until the store listing and content declarations are finished; `draft` gets
the bundle in first so the listing can be completed around it.
**The listing now exists** — created in Play Console on 2026-09-22 as
*Uniklife*, package `com.uniklife.app`, app / free, default language
`en-IN`. The §7 declarations and the reviewer account still have to be filled
in there, since this app is invite-only and a reviewer cannot sign up.

## Back it up, properly

Copy `uniklife-upload.keystore` and the password somewhere that survives this
laptop — a password manager, and a second physical location. Not the repo.

With **Play App Signing** (the default for new apps, and what you should
enrol in) Google holds the real distribution key and this is only the *upload*
key, which Google can reset if you lose it. Without Play App Signing, losing
this file means you can never update the app again under this package name.

## After the first Play upload

`frontend/public/.well-known/assetlinks.json` currently carries the **debug** key's
SHA-256 fingerprint:

```
FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C
```

Once you enrol in Play App Signing, the fingerprint that matters is the one
**Play shows you** (Test and release → Setup → App signing → *App signing key
certificate*), not this one and not your upload key's. With Play App Signing
Google re-signs the bundle, so the certificate on a Play-installed device is
Google's — adding the upload key here achieves nothing.

It is **not** available through the Play Developer API: `edits.bundles.list`
returns the SHA-256 of the uploaded *file*, which is a different value and will
not verify. The console is the only source.

Do not hand-edit the JSON. The array holds several keys on purpose — the debug
key signs the sideloaded R2 APKs and has to stay — so add to it:

```bash
node scripts/set-applink-fingerprint.mjs add <SHA-256 from Play Console>
npm run cf:deploy
node scripts/set-applink-fingerprint.mjs check   # asks Google directly
```

The failure mode is what makes this worth a script: a missing or malformed
fingerprint throws no error anywhere. App Links simply stop opening in the app
and every shared `app.uniklife.com` link quietly opens in a browser, with
nothing in the app, the build or the listing to point at afterwards. `check`
asks Google's Digital Asset Links API whether it actually verifies, rather
than assuming.
