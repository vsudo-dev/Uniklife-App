/* ---------------------------------------------------------------------------
   Mobile app remote config — single source of truth for the hybrid mobile CMS.

   Admin edits live in the web store; Publish upserts to Supabase
   system_settings.key = 'mobile_app'. The Expo client loads the same shape
   (defaults → AsyncStorage cache → live Supabase).
--------------------------------------------------------------------------- */

export const MOBILE_SETTINGS_KEY = "mobile_app";

/**
 * Real Expo bottom tabs — keep in sync with mobile/app/(tabs).
 *
 * `clubs` (communities) replaced `explore` in that slot: Explore was a list of
 * links to other screens, which is a weak use of one of five permanent tabs, and
 * it is now the left half of the app's Home capsule. The Expo client still reads
 * a stored `explore` flag as the clubs flag so an older published payload does
 * not silently switch the tab back on — see mobile/lib/mobile-config.
 */
export type MobileTab = "home" | "learning" | "clubs" | "profile";

export type MobileHeroSlide = {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  ctaTab: MobileTab | "";
  enabled: boolean;
  order: number;
  accent: string;
};

export type MobileGalleryItem = {
  id: string;
  label: string;
  url: string;
  kind: "image" | "icon" | "splash" | "banner" | "story";
  enabled: boolean;
};

export type MobileBranding = {
  appName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  iconUrl: string;
  splashUrl: string;
  adaptiveIconBg: string;
  logoLetter: string;
};

export type MobileFeatures = {
  stories: boolean;
  createFab: boolean;
  heroSlideshow: boolean;
  galleryStrip: boolean;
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
  heroSlides: MobileHeroSlide[];
  gallery: MobileGalleryItem[];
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
  heroAutoplayMs: number;
  heroShowDots: boolean;
};

export function defaultMobileConfig(): MobileConfig {
  return {
    version: 1,
    publishedAt: null,
    branding: {
      appName: "Uniklife",
      tagline: "India's Business Operating System",
      primaryColor: "#2563EB",
      secondaryColor: "#7C3AED",
      iconUrl: "",
      splashUrl: "",
      adaptiveIconBg: "#2563EB",
      logoLetter: "U",
    },
    features: {
      stories: true,
      createFab: true,
      heroSlideshow: true,
      galleryStrip: true,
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
    screens: {
      home: true,
      learning: true,
      clubs: true,
      profile: true,
    },
    heroSlides: [
      {
        id: "hs1",
        title: "Source smarter",
        subtitle: "Verified suppliers across India with live enquiries.",
        imageUrl: "",
        ctaLabel: "Open Explore",
        // Explore is a pane of Home now, not a tab of its own.
        ctaTab: "home",
        enabled: true,
        order: 0,
        accent: "#F59E0B",
      },
      {
        id: "hs2",
        title: "Grow your network",
        subtitle: "Connect with founders, buyers and communities.",
        imageUrl: "",
        ctaLabel: "View Home",
        ctaTab: "home",
        enabled: true,
        order: 1,
        accent: "#2563EB",
      },
      {
        id: "hs3",
        title: "Unik AI ready",
        subtitle: "Business insights that feel premium and native.",
        imageUrl: "",
        ctaLabel: "Explore",
        ctaTab: "home",
        enabled: true,
        order: 2,
        accent: "#7C3AED",
      },
    ],
    gallery: [
      { id: "g1", label: "App icon", url: "", kind: "icon", enabled: true },
      { id: "g2", label: "Splash screen", url: "", kind: "splash", enabled: true },
      { id: "g3", label: "Feed banner", url: "", kind: "banner", enabled: true },
      { id: "g4", label: "Market promo", url: "", kind: "image", enabled: true },
    ],
    minAppVersion: "3.0.0",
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
    heroAutoplayMs: 4500,
    heroShowDots: true,
  };
}

/** Deep-merge partial remote payloads so older published configs stay valid. */
export function mergeMobileConfig(base: MobileConfig, patch: Partial<MobileConfig> | null | undefined): MobileConfig {
  if (!patch) return base;
  /**
   * A payload published before the explore→clubs rename carries the old key.
   * Reading it as `clubs` is what stops the editor from showing the tab as ON
   * when the admin had switched that slot OFF — and then re-publishing that lie.
   *
   * `explore` is destructured OUT rather than spread through: the in-memory shape
   * is `MobileScreens` and nothing else, so `enabledTabs` cannot report a phantom
   * sixth tab after a stored payload round-trips. The legacy key is re-attached at
   * publish time only — see `toStoredMobileConfig`.
   */
  const {
    explore: legacyExplore,
    create: _legacyCreate,
    messages: _legacyMessages,
    ...storedScreens
  } = (patch.screens ?? {}) as Partial<MobileScreens> & {
    explore?: boolean;
    create?: boolean;
    messages?: boolean;
  };
  const screens: MobileScreens = {
    ...base.screens,
    // `explore` was this slot two renames ago; `clubs` is its current name.
    ...(typeof legacyExplore === "boolean" ? { clubs: legacyExplore } : {}),
    ...storedScreens,
  };
  return {
    ...base,
    ...patch,
    branding: { ...base.branding, ...(patch.branding ?? {}) },
    features: { ...base.features, ...(patch.features ?? {}) },
    screens,
    heroSlides: patch.heroSlides ?? base.heroSlides,
    gallery: patch.gallery ?? base.gallery,
  };
}

export function enabledHeroSlides(cfg: MobileConfig): MobileHeroSlide[] {
  return [...cfg.heroSlides]
    .filter((s) => s.enabled)
    .sort((a, b) => a.order - b.order);
}

export function enabledGallery(cfg: MobileConfig): MobileGalleryItem[] {
  return cfg.gallery.filter((g) => g.enabled && g.url);
}

/**
 * The config as it must be STORED, which is not the shape we model in memory.
 *
 * The second tab slot was `explore` up to app 1.1.97 and is `clubs` from 1.1.98.
 * Reading the old key (see `mergeMobileConfig`) only covers a NEW app against an
 * OLD payload. The rollout has the opposite case too, and for far longer: the app
 * is sideloaded and self-updates, so 1.1.97 installs keep polling this row for
 * months, and they only ever look at `screens.explore`. Publishing `clubs` alone
 * would mean an admin switching that tab off silently did nothing on every device
 * that had not updated yet — the toggle would disagree across versions with no
 * indication which one an admin was looking at.
 *
 * So both keys go out, always mirroring each other. Drop the `explore` half once
 * pre-1.1.98 installs are gone.
 */
/**
 * Publish with the legacy keys still attached.
 *
 * Older builds read `explore` for what is now `clubs`, and read `create` and
 * `messages` for tabs that have since moved out of the bar. Writing them all
 * means a device that has not updated keeps the tab set its own build expects
 * instead of losing a tab to a key it has never heard of.
 */
export function toStoredMobileConfig(
  cfg: MobileConfig,
): MobileConfig & {
  screens: MobileScreens & { explore: boolean; create: boolean; messages: boolean };
} {
  return {
    ...cfg,
    screens: {
      ...cfg.screens,
      explore: cfg.screens.clubs,
      create: true,
      messages: true,
    },
  };
}

export function enabledTabs(cfg: MobileConfig): Array<keyof MobileScreens> {
  return (Object.keys(cfg.screens) as Array<keyof MobileScreens>).filter((k) => cfg.screens[k]);
}

export function uidMobile(prefix = "m"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}
