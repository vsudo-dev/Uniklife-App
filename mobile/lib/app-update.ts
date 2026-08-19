/* ---------------------------------------------------------------------------
   In-app APK updates (Android).

   ONE source of truth: `system_settings.app_update` (JSONB, public read via RLS),
   published from the desktop with `scripts/publish-apk.mjs` after the release APK
   is uploaded to Cloudflare R2. The app compares the manifest's Android
   versionCode / versionName to the installed build; if newer, it downloads the
   APK from R2 and hands it to the system package installer.
--------------------------------------------------------------------------- */

import { Linking, Platform } from "react-native";
import * as Application from "expo-application";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { supabase } from "@/lib/supabase";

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
 * Download the APK (with progress) and launch the system installer.
 */
export async function downloadAndInstall(
  release: AndroidRelease,
  onProgress?: (fraction: number) => void,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const dest = `${FileSystem.cacheDirectory}unikbiz-${release.versionName}-${release.versionCode}.apk`;

    // Drop any half-written file from a previous attempt.
    try {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    } catch {
      /* ignore */
    }

    const task = FileSystem.createDownloadResumable(
      release.url,
      dest,
      {},
      (p) => {
        if (!onProgress || !p.totalBytesExpectedToWrite) return;
        onProgress(Math.min(1, p.totalBytesWritten / p.totalBytesExpectedToWrite));
      },
    );

    const res = await task.downloadAsync();
    if (!res?.uri) {
      // Direct browser fallback if FileSystem fails
      await Linking.openURL(release.url);
      return { ok: true };
    }

    // FileProvider content:// URI so the installer can read the cached APK.
    if (Platform.OS === "android") {
      try {
        const contentUri = await FileSystem.getContentUriAsync(res.uri);
        await IntentLauncher.startActivityAsync("android.intent.action.INSTALL_PACKAGE", {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: "application/vnd.android.package-archive",
        });
        return { ok: true };
      } catch {
        // Fall back to ACTION_VIEW
        try {
          const contentUri = await FileSystem.getContentUriAsync(res.uri);
          await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
            data: contentUri,
            flags: 1,
            type: "application/vnd.android.package-archive",
          });
          return { ok: true };
        } catch {
          // Open in system browser / installer
          await Linking.openURL(release.url);
          return { ok: true };
        }
      }
    } else {
      await Linking.openURL(release.url);
      return { ok: true };
    }
  } catch (e) {
    // Ultimate fail-safe: open the direct R2 APK download URL in browser
    try {
      await Linking.openURL(release.url);
      return { ok: true };
    } catch {
      return { ok: false, error: e instanceof Error ? e.message : "Install failed" };
    }
  }
}
