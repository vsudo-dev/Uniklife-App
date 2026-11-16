/* ---------------------------------------------------------------------------
   Mobile app remote config — mobile mirror of the admin panel.

   ONE source of truth: `system_settings.mobile_app` (JSONB, public read via RLS),
   edited in Admin → Mobile app and published to Supabase. This Expo client reads
   the same row, so changing a toggle in admin changes it here too. Shape is kept
   in sync with `frontend/src/lib/mobile-config.ts` (web/admin).

   Only fields the app actually acts on are consumed here (branding, features,
   tabs, ops gates). Hero slides / gallery live in the payload but the app has no
   such surface yet, so they are ignored on this side.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase";

export const MOBILE_SETTINGS_KEY = "mobile_app";

export type MobileTab = "home" | "learning" | "clubs" | "profile";

export type MobileBranding = {
  appName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  logoLetter: string;
};

export type MobileFeatures = {
  createFab: boolean;
  marketSearch: boolean;
  pushNotifications: boolean;
  haptics: boolean;
  blurEffects: boolean;
  liveBadge: boolean;
  trustScores: boolean;
  composer: boolean;
  profileTrustRing: boolean;
  pullToRefresh: boolean;
  /** Feed "Suppliers for you" recommended-products rail (For You tab). */
  suppliersRail: boolean;
  /** Feed "People to know" suggested-people rail (For You tab). */
  peopleRail: boolean;
};

export type MobileScreens = Record<MobileTab, boolean>;

export type MobileConfig = {
  version: number;
  publishedAt: string | null;
  branding: MobileBranding;
  features: MobileFeatures;
  screens: MobileScreens;
  minAppVersion: string;
  forceUpdate: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  supportEmail: string;
  supportPhone: string;
  storeUrlIos: string;
  storeUrlAndroid: string;
  /** Is the Android app actually live on Play yet? Decides where the in-app
      update button sends people. False until the listing is published. */
  androidOnPlay: boolean;
};

export const MOBILE_TABS: MobileTab[] = ["home", "learning", "clubs", "profile"];

export function defaultMobileConfig(): MobileConfig {
  return {
    version: 1,
    publishedAt: null,
    branding: {
      appName: "Uniklife",
      tagline: "India's Business Operating System",
      primaryColor: "#14406E",
      secondaryColor: "#14406E",
      logoLetter: "U",
    },
    features: {
      createFab: true,
      marketSearch: true,
      pushNotifications: true,
      haptics: true,
      blurEffects: true,
      liveBadge: true,
      trustScores: true,
      composer: true,
      profileTrustRing: true,
      pullToRefresh: true,
      suppliersRail: true,
      peopleRail: true,
    },
    screens: { home: true, learning: true, clubs: true, profile: true },
    minAppVersion: "1.0.0",
    forceUpdate: false,
    maintenanceMode: false,
    maintenanceMessage: "We're upgrading Uniklife. Back shortly.",
    supportEmail: "info@uniklife.com",
    supportPhone: "",
    storeUrlIos: "https://apps.apple.com/app/uniklife",
    storeUrlAndroid: "https://play.google.com/store/apps/details?id=com.uniklife.app",
    /* Default false, and it must stay false until the listing is really live:
       sending someone to a Play page that does not exist is a dead end with
       no way back, which is exactly the bug this flag fixes. */
    androidOnPlay: false,
  };
}

const asBool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const asStr = (v: unknown, d: string) => (typeof v === "string" && v.trim() ? v : d);
const asNum = (v: unknown, d: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};

/** Merge a raw JSON payload from Supabase over the safe defaults. */
export function coerceMobileConfig(value: unknown): MobileConfig {
  const base = defaultMobileConfig();
  if (!value || typeof value !== "object") return base;
  const o = value as Record<string, unknown>;
  const b = (o.branding ?? {}) as Record<string, unknown>;
  const f = (o.features ?? {}) as Record<string, unknown>;
  const sc = (o.screens ?? {}) as Record<string, unknown>;

  return {
    version: asNum(o.version, base.version),
    publishedAt: typeof o.publishedAt === "string" ? o.publishedAt : base.publishedAt,
    branding: {
      appName: asStr(b.appName, base.branding.appName),
      tagline: asStr(b.tagline, base.branding.tagline),
      primaryColor: asStr(b.primaryColor, base.branding.primaryColor),
      secondaryColor: asStr(b.secondaryColor, base.branding.secondaryColor),
      logoLetter: asStr(b.logoLetter, base.branding.logoLetter),
    },
    features: {
      createFab: asBool(f.createFab, base.features.createFab),
      marketSearch: asBool(f.marketSearch, base.features.marketSearch),
      pushNotifications: asBool(f.pushNotifications, base.features.pushNotifications),
      haptics: asBool(f.haptics, base.features.haptics),
      blurEffects: asBool(f.blurEffects, base.features.blurEffects),
      liveBadge: asBool(f.liveBadge, base.features.liveBadge),
      trustScores: asBool(f.trustScores, base.features.trustScores),
      composer: asBool(f.composer, base.features.composer),
      profileTrustRing: asBool(f.profileTrustRing, base.features.profileTrustRing),
      pullToRefresh: asBool(f.pullToRefresh, base.features.pullToRefresh),
      suppliersRail: asBool(f.suppliersRail, base.features.suppliersRail),
      peopleRail: asBool(f.peopleRail, base.features.peopleRail),
    },
    /**
     * Missing/legacy tab keys default to visible so an old payload never hides a
     * tab.
     *
     * `learning` now holds the slot that was `clubs`, which itself held
     * `explore` — so a config published before either rename still decides it.
     * An admin who switched that slot off meant "three tabs, not four", and a
     * rename must not silently switch it back on.
     */
    screens: {
      home: asBool(sc.home, true),
      learning: asBool(sc.learning, true),
      clubs: asBool(sc.clubs, asBool(sc.explore, true)),
      profile: asBool(sc.profile, true),
    },
    minAppVersion: asStr(o.minAppVersion, base.minAppVersion),
    forceUpdate: asBool(o.forceUpdate, base.forceUpdate),
    maintenanceMode: asBool(o.maintenanceMode, base.maintenanceMode),
    maintenanceMessage: asStr(o.maintenanceMessage, base.maintenanceMessage),
    supportEmail: asStr(o.supportEmail, base.supportEmail),
    supportPhone: asStr(o.supportPhone, base.supportPhone),
    androidOnPlay: asBool(o.androidOnPlay, base.androidOnPlay),
    storeUrlIos: asStr(o.storeUrlIos, base.storeUrlIos),
    storeUrlAndroid: asStr(o.storeUrlAndroid, base.storeUrlAndroid),
  };
}

/** Read the published mobile config from Supabase (public read via RLS). */
export async function fetchMobileConfig(): Promise<MobileConfig | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", MOBILE_SETTINGS_KEY)
      .maybeSingle();
    if (error || !data) return null;
    return coerceMobileConfig((data as { value: unknown }).value);
  } catch {
    return null;
  }
}

/**
 * Compare a semver-ish "1.2.3" string. Returns true when `current` is BELOW
 * `min`. Non-numeric / missing parts are treated as 0.
 */
export function isBelowMinVersion(current: string, min: string): boolean {
  const parse = (v: string) => v.split(".").map((p) => parseInt(p, 10) || 0);
  const a = parse(current);
  const b = parse(min);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y) return true;
    if (x > y) return false;
  }
  return false;
}
