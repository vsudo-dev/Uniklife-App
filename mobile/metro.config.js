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
 *
 * WHERE A PACKAGE'S OWN IMPORTS COME FROM
 *
 * Metro resolves a symlink to its real path, so `import "react"` inside
 * `packages/tracker-ui-native` is resolved from
 * `C:…Unikbizpackages	racker-ui-native` — and walking up from there
 * reaches the REPO ROOT's `node_modules`, where the Next.js app keeps its own
 * React. The app shipped with two: 19.2.7 from the web app and 19.2.3 from
 * here, in one bundle. The tracker screen rendered
 * "Cannot read property 'useState' of null", which is a hooks call landing on
 * a React whose dispatcher belongs to the other copy.
 *
 * `extraNodeModules` does not prevent this and was the first attempt. It is a
 * FALLBACK — Metro consults it only when normal resolution fails, and here
 * normal resolution succeeds, at the wrong file. The override has to happen
 * before the lookup, which means `resolveRequest`.
 */

const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "..");

const config = getDefaultConfig(projectRoot);

// The shared tracker packages live with the web app since the 2026-09-26
// frontend/ backend/ mobile/ split; the web resolves their deps from there.
const packagesRoot = path.join(repoRoot, "frontend", "packages");

config.watchFolders = [packagesRoot];

/* Metro follows the symlinks npm wrote for the `file:` dependencies. */
config.resolver.unstable_enableSymlinks = true;

config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];


/* Only the directory matters: it is where the node_modules walk starts. */
const APP_ORIGIN = path.join(projectRoot, "metro-origin.js");

/**
 * A package in `packages/` imports as if it lived in this app.
 *
 * Every bare specifier — `react`, `react-native`, `@expo/vector-icons`,
 * `@uniklife/tracker-core` — is resolved from the app root instead of from the
 * package's real location on disk, so there is exactly one copy of each and it
 * is the one the native runtime was built against.
 *
 * Deliberately a rule rather than a list of singletons: the list was the first
 * attempt and it only covers what someone remembered to add. Relative and
 * absolute imports are untouched, so a package's own files still resolve
 * beside themselves.
 */
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const bare = !moduleName.startsWith(".") && !path.isAbsolute(moduleName);
  const origin = context.originModulePath;
  const fromPackage = typeof origin === "string" && origin.startsWith(packagesRoot);

  if (bare && fromPackage) {
    /* Inside a custom resolver, context.resolveRequest IS Metro's default
       one -- getDefaultConfig sets no resolveRequest of its own -- so this
       chains rather than recursing. */
    return context.resolveRequest(
      { ...context, originModulePath: APP_ORIGIN },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
