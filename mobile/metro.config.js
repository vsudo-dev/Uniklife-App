/**
 * Metro config for the Expo app.
 *
 * The tracker module lives in `../packages/*` — outside this project — so
 * three things have to be told to Metro:
 *
 *  1. `watchFolders`: the packages directory, or edits there never trigger a
 *     reload and Metro refuses to read files outside the project root.
 *  2. `extraNodeModules`: maps `@uniklife/tracker-*` to those source folders,
 *     since there is no node_modules symlink (no npm workspaces here).
 *  3. `resolveRequest`: everything ELSE a package imports (react,
 *     react-native, @supabase/supabase-js) must resolve to THIS project's
 *     node_modules. Without it Metro would look beside the package source,
 *     find the web app's copy of React, and the app would mount two Reacts.
 *
 * The packages ship TypeScript source rather than a build, so `sourceExts`
 * already covers them — Metro compiles them like any app file.
 */

const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "..");
const packagesRoot = path.join(repoRoot, "packages");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [packagesRoot];

const trackerPackages = {
  "@uniklife/tracker-core": path.join(packagesRoot, "tracker-core", "src"),
  "@uniklife/tracker-data": path.join(packagesRoot, "tracker-data", "src"),
  "@uniklife/tracker-adapter-supabase": path.join(packagesRoot, "tracker-adapter-supabase", "src"),
  "@uniklife/tracker-adapter-gateway": path.join(packagesRoot, "tracker-adapter-gateway", "src"),
  "@uniklife/tracker-ui-native": path.join(packagesRoot, "tracker-ui-native", "src"),
};

config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];
config.resolver.extraNodeModules = new Proxy(trackerPackages, {
  get: (target, name) =>
    name in target ? target[name] : path.join(projectRoot, "node_modules", String(name)),
});

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const hit = Object.keys(trackerPackages).find((k) => moduleName === k || moduleName.startsWith(`${k}/`));
  if (hit) {
    const rest = moduleName.slice(hit.length);
    const target = rest ? path.join(trackerPackages[hit], rest) : path.join(trackerPackages[hit], "index.ts");
    return context.resolveRequest(context, target, platform);
  }
  return (defaultResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
