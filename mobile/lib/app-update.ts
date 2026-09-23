/* ---------------------------------------------------------------------------
   In-app APK updates (Android).

   ONE source of truth: `system_settings.app_update` (JSONB, public read via RLS),
   published from the desktop with `scripts/publish-apk.mjs` after the release APK
   is uploaded to Cloudflare R2. The app compares the manifest's Android
   versionCode / versionName to the installed build and, if newer, offers an
   update. What "update" means depends on how the app was installed: the Play
   build opens the Play listing, the sideload build downloads the APK in-app
   and hands it to the system installer. See openStoreUpdate().
--------------------------------------------------------------------------- */

import { Linking, Platform } from "react-native";
import * as Application from "expo-application";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { supabase } from "@/lib/supabase";
import { fetchMobileConfig } from "@/lib/mobile-config";

const APP_UPDATE_KEY = "app_update";

export type AndroidRelease = {
  versionCode: number;
  versionName: string;
  url: string;
  notes: string;
  mandatory: boolean;
  sizeMb?: number;
};

export type AppUpdateConfig = {
  enabled: boolean;
  android?: AndroidRelease;
};

export type CurrentVersion = { versionName: string; versionCode: number };

export type UpdateCheck =
  | { status: "current"; current: CurrentVersion }
  | { status: "available"; current: CurrentVersion; release: AndroidRelease }
  | { status: "unsupported"; current: CurrentVersion }
  | { status: "error"; current: CurrentVersion; error: string };

const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};

/** Parse semantic version strings ("1.2.6" vs "1.2.7") */
function isSemverNewer(installed: string, candidate: string): boolean {
  const parse = (v: string) =>
    v
      .replace(/^v/i, "")
      .split(/[.-]/)
      .map((part) => parseInt(part, 10))
      .filter((n) => !Number.isNaN(n));
  const inst = parse(installed);
  const cand = parse(candidate);
  for (let i = 0; i < Math.max(inst.length, cand.length); i++) {
    const a = inst[i] ?? 0;
    const b = cand[i] ?? 0;
    if (b > a) return true;
    if (b < a) return false;
  }
  return false;
}

/** Installed build — versionName ("1.2.6") + numeric Android versionCode. */
export function getCurrentVersion(): CurrentVersion {
  return {
    versionName: Application.nativeApplicationVersion ?? "1.0.0",
    // Android: nativeBuildVersion is the integer versionCode (as a string).
    versionCode: num(Application.nativeBuildVersion, 1) || 1,
  };
}

function coerceAndroid(raw: unknown): AndroidRelease | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const url = s(o.url).trim();
  const versionCode = num(o.versionCode);
  if (!url || !/^https?:\/\//i.test(url) || versionCode <= 0) return undefined;
  return {
    versionCode,
    versionName: s(o.versionName, String(versionCode)),
    url,
    notes: s(o.notes),
    mandatory: o.mandatory === true,
    sizeMb: o.sizeMb != null ? num(o.sizeMb) : undefined,
  };
}

/** Read the published update manifest from Supabase (public read via RLS). */
export async function fetchUpdateConfig(): Promise<AppUpdateConfig | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", APP_UPDATE_KEY)
      .maybeSingle();
    if (error || !data) return null;
    const value = (data as { value: unknown }).value as Record<string, unknown> | null;
    if (!value || typeof value !== "object") return null;
    return {
      enabled: value.enabled !== false,
      android: coerceAndroid(value.android),
    };
  } catch {
    return null;
  }
}

/** Compare the published manifest to the installed build. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const current = getCurrentVersion();
  if (Platform.OS !== "android") {
    // In dev / iOS, still verify if the config exists
    try {
      const cfg = await fetchUpdateConfig();
      const release = cfg?.enabled ? cfg.android : undefined;
      if (release && (release.versionCode > current.versionCode || isSemverNewer(current.versionName, release.versionName))) {
        return { status: "available", current, release };
      }
      return { status: "current", current };
    } catch (e) {
      return { status: "error", current, error: e instanceof Error ? e.message : "Check failed" };
    }
  }

  try {
    const cfg = await fetchUpdateConfig();
    const release = cfg?.enabled ? cfg.android : undefined;
    if (!release) return { status: "current", current };

    const hasHigherCode = release.versionCode > current.versionCode;
    const hasHigherSemver = isSemverNewer(current.versionName, release.versionName);

    if (hasHigherCode || hasHigherSemver) {
      return { status: "available", current, release };
    }
    return { status: "current", current };
  } catch (e) {
    return { status: "error", current, error: e instanceof Error ? e.message : "Check failed" };
  }
}

/**
 * Take the member to the update, by whichever route their install supports.
 *
 * TWO ROUTES, AND THE REMOTE FLAG DECIDES — NOT A BUILD CONSTANT.
 *
 * `androidOnPlay` is remote config, so it is the one signal that cannot drift
 * when an OTA bundle lands on a binary it was not built for. A constant baked
 * into the JS would: publish an OTA from the Play build, let it install on a
 * sideload shell, and the update button silently points at a Play listing the
 * member cannot use.
 *
 *   androidOnPlay = true  -> open the Play listing. Play does the updating,
 *                            and the `play` flavour deliberately lacks
 *                            REQUEST_INSTALL_PACKAGES so it could not install
 *                            an APK even if asked.
 *   androidOnPlay = false -> download the APK in-app with progress and hand
 *                            it to the system installer. Only the `sideload`
 *                            flavour can do this; its manifest declares
 *                            REQUEST_INSTALL_PACKAGES.
 *
 * The two align because the flag flips to true exactly when the store listing
 * goes live. If it is ever wrong for a given binary, `downloadAndInstall`
 * falls back to the browser rather than dead-ending.
 *
 * It must not fail silently: when the gate is showing with `forceUpdate`, this
 * button is the only way out of the app.
 */
export async function openStoreUpdate(
  release?: AndroidRelease,
  onProgress?: (fraction: number) => void,
): Promise<{ ok: boolean; error?: string }> {
  const cfg = await fetchMobileConfig().catch(() => null);

  /* WHY THIS BRANCHES ON A FLAG AND NOT ON WHAT OPENS.
     The first version tried `market://`, then the store URL, then the release
     URL, on the theory that a failed `openURL` would fall through to the next.
     It does not: `market://` opens the Play app SUCCESSFULLY even when the
     listing does not exist — Play just shows "item not found" — so the promise
     resolves, the function reports success, and the release URL is never
     reached. On a build that is not on Play yet, every update button was a
     dead end.

     So the destination is decided by whether the app is actually on the store,
     which is a fact about the world that only the config knows. */
  const onStore = Platform.OS === "ios" ? true : cfg?.androidOnPlay === true;

  if (onStore) {
    const store =
      Platform.OS === "ios"
        ? cfg?.storeUrlIos
        : cfg?.storeUrlAndroid;
    const candidates = [
      Platform.OS === "android" ? "market://details?id=com.uniklife.app" : null,
      store || null,
    ].filter(Boolean) as string[];
    for (const url of candidates) {
      try {
        await Linking.openURL(url);
        return { ok: true };
      } catch {
        /* try the next */
      }
    }
    return { ok: false, error: "Could not open the store listing" };
  }

  /* Direct distribution: download here, install here. Falls back to the
     browser on its own if the installer intent is refused, which is what
     would happen if this ever ran on a `play` build. */
  if (release?.url) return downloadAndInstall(release, onProgress);
  return { ok: false, error: "No download is available yet" };
}

/**
 * Download the APK with progress and launch the system installer.
 *
 * Every failure path ends at the browser rather than at an error, because
 * this is sometimes the only way out of a forced-update gate. The one thing
 * it must never do is leave the member with a spinner and no route forward.
 */
export async function downloadAndInstall(
  release: AndroidRelease,
  onProgress?: (fraction: number) => void,
): Promise<{ ok: boolean; error?: string }> {
  const toBrowser = async () => {
    try {
      await Linking.openURL(release.url);
      return { ok: true };
    } catch {
      return { ok: false, error: "Could not start the download" };
    }
  };

  if (Platform.OS !== "android") return toBrowser();

  try {
    const dest = `${FileSystem.cacheDirectory}uniklife-${release.versionName}-${release.versionCode}.apk`;

    /* A half-written file from an interrupted attempt installs as a corrupt
       package, so start clean rather than resuming. */
    try {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    } catch {
      /* nothing to delete */
    }

    const task = FileSystem.createDownloadResumable(release.url, dest, {}, (prog) => {
      if (!onProgress || !prog.totalBytesExpectedToWrite) return;
      onProgress(Math.min(1, prog.totalBytesWritten / prog.totalBytesExpectedToWrite));
    });

    const res = await task.downloadAsync();
    if (!res?.uri) return toBrowser();

    /* A file:// URI throws FileUriExposedException on API 24+; the installer
       needs a content:// URI from a FileProvider, which expo-file-system
       already registers. */
    const contentUri = await FileSystem.getContentUriAsync(res.uri);
    const FLAG_GRANT_READ_URI_PERMISSION = 1;

    for (const action of [
      "android.intent.action.INSTALL_PACKAGE",
      "android.intent.action.VIEW",
    ]) {
      try {
        await IntentLauncher.startActivityAsync(action, {
          data: contentUri,
          flags: FLAG_GRANT_READ_URI_PERMISSION,
          type: "application/vnd.android.package-archive",
        });
        return { ok: true };
      } catch {
        /* try the next action, then the browser */
      }
    }
    return toBrowser();
  } catch {
    return toBrowser();
  }
}
