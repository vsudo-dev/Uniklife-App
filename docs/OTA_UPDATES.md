# Shipping without a new APK

Set up 2026-09-22. Before this, every change — a colour, a typo, a layout bug —
cost a 154 MB APK build and a manual sideload.

## What can and cannot go out over the air

A React Native app is a native shell plus a JavaScript bundle. Almost all the
work in this repo is the bundle.

| Change | Over the air | Needs a new APK |
|---|---|---|
| Screens, layout, copy, styling | yes | |
| Business logic, new queries | yes | |
| Images and fonts bundled in JS | yes | |
| A new Expo module or native library | | yes |
| A permission, an intent filter | | yes |
| React Native or Expo SDK upgrade | | yes |
| `app.json` native config | | yes |

## The safety latch

`runtimeVersion` (currently **1.4.0**) lives in
`android/app/src/main/AndroidManifest.xml` and in `app.json`. A bundle is only
served to a shell advertising the **same string**, so an update can never land
on a binary that lacks the native code it needs.

**Bump it whenever anything in the right-hand column above changes.** Forgetting
is the one way to ship a bundle that crashes on launch: the shell accepts an
update built against native code it does not have.

It is a literal, not a `policy`. A policy is computed by `expo prebuild`, and
prebuild regenerates the whole `android/` directory — discarding the
hand-written `versionCode` in `build.gradle` and the App Link hosts in the
manifest. Do not run prebuild here without reading both first.

## Publishing an update

From `mobile/`:

```bash
npm run ota -- "Fixed the water board wrapping on small screens"
```

That is `eas update --channel production --message …`. It bundles, uploads and
publishes. Devices pick it up on the next launch or the next return to
foreground, and the member sees a "Update ready — Restart" bar.

Try it on the preview channel first if the change is risky:

```bash
npm run ota:preview -- "Testing the new hero"
```

## Rolling one back

Republish the previous bundle — `eas update:republish` — or point the channel
at an older branch. There is no way to "unsend" an update, so a rollback is
always another publish. This is the main reason to keep updates small.

## How it behaves on the device

`lib/ota.ts` checks on launch AND on return to foreground. The second one
matters: the default only applies an update on a cold start, and on a phone
where the app is never really closed that can be days — the fix ships, the
member never gets it, and neither end can tell.

`EXPO_UPDATES_LAUNCH_WAIT_MS` is 0, so a slow connection never delays the
splash; the update simply applies next time. Failures are silent by design —
an update that cannot download is not the member's problem, and they keep
running a bundle that works.

## This does not replace the APK path

Two mechanisms, two jobs:

- `lib/ota.ts` — JS changed. Seconds. No reinstall.
- `lib/app-update.ts` — native changed. A whole APK from R2, a real install.
  See `mobile/scripts/publish-apk.mjs`.

Both prompts can be live at once in principle; the gate suppresses the OTA bar
while the APK sheet is open, because two update prompts a member cannot tell
apart is worse than one.

## The catch, once

OTA cannot bootstrap itself. Every install from **1.4.0 (204) or earlier has no
updates client**, so it will never receive one. Those devices need **one** more
APK — the first build with this enabled. After that they stop needing them for
anything that is not native.

## Store policy

Both stores permit this explicitly. Google Play's Device and Network Abuse
policy carves out interpreted languages; Apple's guideline 3.3.2 allows code
executed by their frameworks. It is how most large React Native apps ship.
It is not a way around review: anything that changes what the app *is* still
belongs in a store release.
