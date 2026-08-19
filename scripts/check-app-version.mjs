/* Fail if the Android version is out of step with app.json.
 *
 *   node scripts/check-app-version.mjs
 *
 * This is a bare Expo workflow: `mobile/android/` is committed and no prebuild
 * runs, so `android/app/build.gradle` is what the APK actually carries.
 * `mobile/app.json` is read by JS (the in-app updater compares against it) but
 * has no effect on the native build.
 *
 * Bumping app.json alone therefore produces a release that looks new and is
 * byte-identical in version to the last one — the updater never offers it,
 * because the installed versionCode already matches. That happened while
 * cutting 1.2.7: app.json said 109, gradle still said 108, and the build
 * cheerfully emitted another 1.2.6.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const appJson = JSON.parse(readFileSync(join(root, "mobile", "app.json"), "utf8"));
const gradle = readFileSync(join(root, "mobile", "android", "app", "build.gradle"), "utf8");

const jsonName = String(appJson?.expo?.version ?? "");
const jsonCode = Number(appJson?.expo?.android?.versionCode ?? NaN);

const gradleCode = Number(/^\s*versionCode\s+(\d+)/m.exec(gradle)?.[1] ?? NaN);
const gradleName = String(/^\s*versionName\s+"([^"]+)"/m.exec(gradle)?.[1] ?? "");

const problems = [];
if (!jsonName || !Number.isInteger(jsonCode)) problems.push("app.json is missing expo.version or expo.android.versionCode");
if (!gradleName || !Number.isInteger(gradleCode)) problems.push("build.gradle is missing versionName or versionCode");
if (jsonName && gradleName && jsonName !== gradleName) {
  problems.push(`versionName differs — app.json "${jsonName}" vs build.gradle "${gradleName}"`);
}
if (Number.isInteger(jsonCode) && Number.isInteger(gradleCode) && jsonCode !== gradleCode) {
  problems.push(`versionCode differs — app.json ${jsonCode} vs build.gradle ${gradleCode}`);
}

if (problems.length) {
  console.error("Android version mismatch:\n  - " + problems.join("\n  - "));
  console.error("\nThe APK takes its version from build.gradle. Update both, then rebuild.");
  process.exit(1);
}

console.log(`Android version OK: ${gradleName} (${gradleCode}) — app.json and build.gradle agree`);
