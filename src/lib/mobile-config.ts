/* ---------------------------------------------------------------------------
   Mobile app remote config — single source of truth for the hybrid mobile CMS.

   Admin edits live in the web store; Publish upserts to Supabase
   system_settings.key = 'mobile_app'. The Expo client loads the same shape
   (defaults → AsyncStorage cache → live Supabase).
--------------------------------------------------------------------------- */

export const MOBILE_SETTINGS_KEY = "mobile_app";

/** Real Expo bottom tabs — keep in sync with mobile/app/(tabs). */
export type MobileTab = "home" | "explore" | "create" | "messages" | "profile";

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
  heroAutoplayMs: number;
  heroShowDots: boolean;
};

export function defaultMobileConfig(): MobileConfig {
  return {
    version: 1,
    publishedAt: null,
    branding: {
      appName: "Unikbiz",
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
      explore: true,
      create: true,
      messages: true,
      profile: true,
    },
    heroSlides: [
      {
        id: "hs1",
        title: "Source smarter",
        subtitle: "Verified suppliers across India with live enquiries.",
        imageUrl: "",
        ctaLabel: "Open Explore",
        ctaTab: "explore",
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
    maintenanceMessage: "We're upgrading Unikbiz. Back shortly.",
    supportEmail: "support@unikbiz.com",
    supportPhone: "",
    storeUrlIos: "https://apps.apple.com/app/unikbiz",
    storeUrlAndroid: "https://play.google.com/store/apps/details?id=com.unikbiz.app",
    heroAutoplayMs: 4500,
    heroShowDots: true,
  };
}

/** Deep-merge partial remote payloads so older published configs stay valid. */
export function mergeMobileConfig(base: MobileConfig, patch: Partial<MobileConfig> | null | undefined): MobileConfig {
  if (!patch) return base;
  return {
    ...base,
    ...patch,
    branding: { ...base.branding, ...(patch.branding ?? {}) },
    features: { ...base.features, ...(patch.features ?? {}) },
    screens: { ...base.screens, ...(patch.screens ?? {}) },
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

export function enabledTabs(cfg: MobileConfig): Array<keyof MobileScreens> {
  return (Object.keys(cfg.screens) as Array<keyof MobileScreens>).filter((k) => cfg.screens[k]);
}

export function uidMobile(prefix = "m"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}
