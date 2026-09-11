/**
 * Metro config for the Expo app.
 *
 * The tracker module lives in `../packages/*` — outside this project — and
 * reaches the bundler as ordinary dependencies: `mobile/package.json` declares
 * each one as `file:../packages/<name>`, so `npm install` puts a symlink in
 * `mobile/node_modules/@uniklife/`. Resolution is then plain node resolution,
 * and each package's `main` points at its TypeScript source, which `sourceExts`
 * already covers.
 *
 * WHY NOT A RESOLVER SHIM
 *
 * This file used to map `@uniklife/tracker-*` onto `../packages/<name>/src`
 * with `extraNodeModules` and a `resolveRequest` hook. It resolved the names
 * correctly and the build still failed:
 *
 *   Unable to resolve module @uniklife/tracker-ui-native ...
 *   None of these files exist: ..\packages\tracker-ui-native\src\index.ts
 *
 * naming a file that was sitting on disk. Pointing the hook straight at the
 * absolute path moved the failure one step later:
 *
 *   Failed to get the SHA-1 for: ...\packages\tracker-ui-native\src\index.ts
 *
 * which is Metro saying the file is not in its file map. `watchFolders` is
 * supposed to put it there and, under `expo export:embed`, did not — so a
 * `npx expo start` session worked while the release bundle Gradle runs could
 * not be built. A dependency needs no map entry of its own, which is why this
 * is now a package rather than a path rewrite.
 *
 * `watchFolders` stays: editing a file in `packages/` should still reload the
 * app, and the symlink target is outside the project root.
 */

const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [path.join(repoRoot, "packages")];

/* Metro follows the symlinks npm wrote for the `file:` dependencies. */
config.resolver.unstable_enableSymlinks = true;

/**
 * One copy of React, and of the other things that must be singletons.
 *
 * A symlinked package resolves its own imports from beside its REAL location,
 * so `react` from `packages/tracker-ui-native` would be looked up in
 * `packages/…/node_modules`, then at the repo root — where the web app keeps
 * its own React. Two Reacts in one bundle is a white screen and an invalid-hook
 * error, so the shared ones are pinned here.
 *
 * Only the shared ones. Cutting hierarchical lookup off wholesale
 * (`disableHierarchicalLookup`) also severed every nested dependency the Expo
 * runtime relies on — the bundle died one module in, unable to find
 * `@expo/metro-runtime` from inside `expo-router`.
 */
const SINGLETONS = [
  "react",
  "react-dom",
  "react-native",
  "react-native-reanimated",
  "react-native-svg",
  "expo",
  "expo-router",
  "@supabase/supabase-js",
];

config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];
config.resolver.extraNodeModules = Object.fromEntries(
  SINGLETONS.map((name) => [name, path.join(projectRoot, "node_modules", name)]),
);

module.exports = config;
