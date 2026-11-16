/* ---------------------------------------------------------------------------
   Feed flip-card showcase & banners — editable from Admin → CMS / Feed showcase.
   Used on the web home feed above the composer; reusable elsewhere.
--------------------------------------------------------------------------- */

export type FlipLinkKind =
  | "page"
  | "blog"
  | "video"
  | "event"
  | "community"
  | "learning"
  | "external";

/**
 * Legacy global surface toggle:
 * - desktop   → web app on wide viewports (≥ 640px)
 * - mobileApp → the Expo iOS / Android app
 * - mobileWeb → web app on phone-width viewports (< 640px)
 */
export type FeedSurface = "desktop" | "mobileApp" | "mobileWeb";

export type FeedSurfaceVisibility = Record<FeedSurface, boolean>;

export const SURFACE_META: Record<FeedSurface, { label: string; hint: string }> = {
  desktop: { label: "Desktop web", hint: "Web app on screens ≥ 640px" },
  mobileApp: { label: "Mobile app", hint: "Expo iOS & Android home feed" },
  mobileWeb: { label: "Mobile web", hint: "Web app on phones < 640px" },
};

export function defaultSurfaces(): FeedSurfaceVisibility {
  return { desktop: true, mobileApp: true, mobileWeb: true };
}

/**
 * Granular Per-Banner & Per-Card Publishing Target:
 * - all: All platforms (desktop web, mobile web browser, Expo mobile app)
 * - web: Desktop web only (screen ≥ 640px)
 * - mobile_web: Mobile phone browser only (< 640px)
 * - web_and_mobile_web: Both desktop web and mobile web
 * - only_app: Only inside the Expo iOS / Android app
 */
export type PublishTarget =
  | "all"
  | "web"
  | "mobile_web"
  | "web_and_mobile_web"
  | "only_app";

export const PUBLISH_TARGET_META: Record<
  PublishTarget,
  { label: string; shortLabel: string; hint: string; iconKey: string }
> = {
  all: {
    label: "In all these (Web, Mobile Web & App)",
    shortLabel: "All platforms",
    hint: "Published across desktop web, mobile web, and mobile app",
    iconKey: "globe",
  },
  web: {
    label: "Desktop web only",
    shortLabel: "Web only",
    hint: "Published only on desktop web (screens ≥ 640px)",
    iconKey: "monitor",
  },
  mobile_web: {
    label: "Mobile web only",
    shortLabel: "Mobile web",
    hint: "Published only on mobile phone browsers (< 640px)",
    iconKey: "smartphone",
  },
  web_and_mobile_web: {
    label: "Both web and mobile web",
    shortLabel: "Web & Mobile Web",
    hint: "Published on any web browser (desktop and mobile)",
    iconKey: "browser",
  },
  only_app: {
    label: "Only in app",
    shortLabel: "App only",
    hint: "Published only inside the Expo iOS & Android mobile app",
    iconKey: "app",
  },
};

/**
 * Uniklife user levels / membership programmes.
 */
export const USER_LEVEL_TARGETS = [
  { key: "all", code: "ALL", label: "Everyone (All users)", color: "#64748B" },
  { key: "boss", code: "BOSS", label: "BOSS", color: "#64748B" },
  { key: "ubm", code: "UBM", label: "UBM", color: "#2563EB" },
  { key: "msgb", code: "MSGB", label: "MSGB", color: "#0D9488" },
  { key: "sip", code: "SIP", label: "SIP", color: "#D97706" },
  { key: "vkm", code: "VKM", label: "VKM", color: "#7C3AED" },
] as const;

export type FeedFlipCard = {
  id: string;
  /** Front title */
  title: string;
  /** Short line under title on front */
  subtitle: string;
  /** Back-side copy */
  backText: string;
  /** Optional cover image (URL or data URL from admin upload) */
  imageUrl: string;
  /** Accent for gradient fallback & ring */
  accent: string;
  /** Badge on front (e.g. NEW, LIVE) */
  badge: string;
  ctaLabel: string;
  linkKind: FlipLinkKind;
  /** Internal path (/directory) or full URL */
  href: string;
  enabled: boolean;
  order: number;
  /** False = image alone without overlay text */
  overlay: boolean;
  /** Specific platform targeting (defaults to "all") */
  publishTarget?: PublishTarget;
  /** Specific user levels targeting (defaults to ["all"]) */
  userLevels?: string[];
};

/**
 * Universal showcase sizes — the same numbers on web and in the app.
 *
 * Slider cards are 280×168 (5:3). Upload one 1400×840 cover and it crops
 * identically everywhere.
 *
 * The fixed banner is a 3:1 strip, 160px tall on every surface. Upload
 * 1500×500. Mode is either a designed gradient + type, or that image alone.
 */
export const SHOWCASE_CARD = {
  w: 280,
  h: 168,
  gap: 16,
  artW: 1400,
  artH: 840,
} as const;

/**
 * The wide promo strip on Home.
 *
 * WHY `h` IS NO LONGER WHAT DECIDES THE SHAPE
 *
 * Both renderers set a fixed `height: 160` on a full-width element, so the
 * rendered aspect changed with the viewport — about 2.2:1 on a 390pt phone,
 * 3.75:1 on a wide desktop column — while the upload spec said 1500x500, a
 * fixed 3:1. `object-cover` then cropped a correctly-sized banner differently
 * on every screen, which is the "banners do not fit the recommended size"
 * report. Anything composed to the edges of a 1500x500 canvas lost its edges.
 *
 * `aspect` is the shape now; `maxH` only stops it growing absurdly tall on a
 * very wide column, and `minH` keeps it legible on a narrow phone. A banner
 * uploaded at artW x artH fills the frame exactly at any width between those.
 */
export const SHOWCASE_BANNER = {
  /** Retained for callers that still want a nominal height. */
  h: 160,
  ratio: "3 / 1",
  /** The number the renderers use. Keep in step with artW / artH. */
  aspect: 3,
  minH: 120,
  maxH: 200,
  artW: 1500,
  artH: 500,
} as const;

export type PromoBannerMode = "design" | "image";

export type FeedBanner = {
  id: string;
  enabled: boolean;
  /** design = gradient + title/CTA; image = uploaded artwork (tap opens href). */
  mode: PromoBannerMode;
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: string;
  imageUrl: string;
  gradientFrom: string;
  gradientTo: string;
  placements: {
    home: boolean;
    events: boolean;
    directory?: boolean;
    learning?: boolean;
  };
  /** Where this banner is published */
  publishTarget: PublishTarget;
  /** Target user levels e.g. ["all"] or ["boss", "ubm", "msgb", "sip"] */
  userLevels: string[];
  order: number;
  /** Aspect ratio hint: "3/1", "16/9", "5/3", "auto" */
  aspectRatio?: string;
  /** True = show title/subtitle/CTA overlay on image; false = clean artwork only */
  overlay?: boolean;
};

/** Type alias for full backwards compatibility */
export type FeedFixedBanner = FeedBanner;

export function defaultFixedBanner(partial?: Partial<FeedBanner>): FeedBanner {
  return {
    id: partial?.id || "bn_default",
    enabled: partial?.enabled ?? true,
    mode: partial?.mode || "design",
    title: partial?.title || "Meet buyers at Uniklife events",
    subtitle: partial?.subtitle || "Expos, summits and factory visits — RSVP in one tap.",
    ctaLabel: partial?.ctaLabel || "See events",
    href: partial?.href || "/events",
    imageUrl: partial?.imageUrl || "",
    gradientFrom: partial?.gradientFrom || "#14406E",
    gradientTo: partial?.gradientTo || "#06101C",
    placements: {
      home: true,
      events: true,
      directory: false,
      learning: false,
      ...(partial?.placements ?? {}),
    },
    publishTarget: partial?.publishTarget || "all",
    userLevels: partial?.userLevels && partial.userLevels.length > 0 ? partial.userLevels : ["all"],
    order: partial?.order ?? 0,
    aspectRatio: partial?.aspectRatio || "3/1",
    overlay: partial?.overlay ?? false,
  };
}

export type FeedPromoConfig = {
  enabled: boolean;
  /** Auto-advance focus across the rail */
  autoplayMs: number;
  /** Brief auto-flip of the focused card */
  autoFlip: boolean;
  /** Per-surface visibility (desktop / mobile app / mobile web) */
  surfaces: FeedSurfaceVisibility;
  cards: FeedFlipCard[];
  /** Fixed strip above the slider (home) and/or on Events. Legacy primary banner */
  banner: FeedBanner;
  /** Multi-banner list */
  banners: FeedBanner[];
};

export const LINK_KIND_META: Record<
  FlipLinkKind,
  { label: string; hint: string }
> = {
  page: { label: "App page", hint: "Internal route e.g. /explore" },
  blog: { label: "Blog", hint: "Article or CMS blog URL" },
  video: { label: "Video", hint: "YouTube / stream / learning video" },
  event: { label: "Event", hint: "Event detail page" },
  community: { label: "Community", hint: "Community profile" },
  learning: { label: "Learning", hint: "Course or lesson" },
  external: { label: "External link", hint: "Any full URL" },
};

export function defaultFeedPromo(): FeedPromoConfig {
  const initialBanner = defaultFixedBanner();
  return {
    enabled: true,
    autoplayMs: 7000,
    autoFlip: true,
    surfaces: defaultSurfaces(),
    banner: initialBanner,
    banners: [initialBanner],
    cards: [
      {
        id: "fc1",
        title: "Find who you need",
        subtitle: "GST-verified businesses",
        backText:
          "Search the directory by trade and district, then message a verified business straight from its profile.",
        imageUrl: "",
        accent: "#F59E0B",
        badge: "DIRECTORY",
        ctaLabel: "Open directory",
        linkKind: "page",
        href: "/directory",
        enabled: true,
        overlay: true,
        order: 0,
        publishTarget: "all",
        userLevels: ["all"],
      },
      {
        id: "fc2",
        title: "Grow your circle",
        subtitle: "Communities that convert",
        backText:
          "Join industry groups, post wins, and meet buyers who already speak your category language.",
        imageUrl: "",
        accent: "#10B981",
        badge: "NETWORK",
        ctaLabel: "Explore communities",
        linkKind: "community",
        href: "/communities",
        enabled: true,
        overlay: true,
        order: 1,
        publishTarget: "all",
        userLevels: ["all"],
      },
      {
        id: "fc3",
        title: "Unik AI brief",
        subtitle: "Insights in your pocket",
        backText:
          "Ask Unik AI for supplier shortlists, outreach drafts, and market pulse — native to your workspace.",
        imageUrl: "",
        accent: "#7C3AED",
        badge: "AI",
        ctaLabel: "Open Unik AI",
        linkKind: "page",
        href: "/ai",
        enabled: true,
        overlay: true,
        order: 2,
        publishTarget: "all",
        userLevels: ["all"],
      },
      {
        id: "fc4",
        title: "Export masterclass",
        subtitle: "Learning · 45 min",
        backText:
          "Ship your first export order with GST, paperwork, and buyer readiness covered in one tight session.",
        imageUrl: "",
        accent: "#4F46E5",
        badge: "LEARN",
        ctaLabel: "Start learning",
        linkKind: "learning",
        href: "/learning",
        enabled: true,
        overlay: true,
        order: 3,
        publishTarget: "all",
        userLevels: ["all"],
      },
      {
        id: "fc5",
        title: "MSME Summit",
        subtitle: "Events near you",
        backText:
          "Reserve a seat at the next Uniklife expo — meet buyers, demo products, and book factory visits.",
        imageUrl: "",
        accent: "#EC4899",
        badge: "LIVE",
        ctaLabel: "View events",
        linkKind: "event",
        href: "/events",
        enabled: true,
        overlay: true,
        order: 4,
        publishTarget: "all",
        userLevels: ["all"],
      },
    ],
  };
}

export function mergeFeedPromo(
  base: FeedPromoConfig,
  patch: Partial<FeedPromoConfig> | null | undefined,
): FeedPromoConfig {
  if (!patch) return base;

  // Normalize banners array
  let banners: FeedBanner[] = base.banners;
  if (Array.isArray(patch.banners) && patch.banners.length > 0) {
    banners = patch.banners.map((b, idx) => defaultFixedBanner({ ...b, order: b.order ?? idx }));
  } else if (patch.banner) {
    banners = [defaultFixedBanner({ ...patch.banner, id: patch.banner.id || "bn_primary" })];
  }

  const primaryBanner = banners[0] || defaultFixedBanner();

  return {
    ...base,
    ...patch,
    surfaces: { ...base.surfaces, ...(patch.surfaces ?? {}) },
    cards: Array.isArray(patch.cards)
      ? patch.cards.map((c, idx) => ({
          ...c,
          order: c.order ?? idx,
          publishTarget: c.publishTarget || "all",
          userLevels: c.userLevels && c.userLevels.length > 0 ? c.userLevels : ["all"],
        }))
      : base.cards,
    banner: primaryBanner,
    banners,
  };
}

/** Check if item's publishTarget matches current platform */
export function isPlatformEligible(
  target: PublishTarget | undefined,
  platform: "desktop" | "mobileWeb" | "mobileApp",
): boolean {
  if (!target || target === "all") return true;
  if (target === "web") return platform === "desktop";
  if (target === "mobile_web") return platform === "mobileWeb";
  if (target === "web_and_mobile_web") return platform === "desktop" || platform === "mobileWeb";
  if (target === "only_app") return platform === "mobileApp";
  return true;
}

/** Check if item's userLevels matches current user's journey */
export function isUserLevelEligible(
  levels: string[] | undefined,
  userLevel: string | null | undefined,
): boolean {
  if (!levels || levels.length === 0 || levels.includes("all")) return true;
  if (!userLevel) return false;
  const norm = userLevel.toLowerCase().trim();
  return levels.some((l) => l.toLowerCase().trim() === norm);
}

/**
 * Filter all active banners for a given placement, platform, and user level.
 */
export function activeBannersFor(
  cfg: FeedPromoConfig,
  opts: {
    placement: "home" | "events" | "directory" | "learning";
    platform?: "desktop" | "mobileWeb" | "mobileApp";
    userLevel?: string | null;
  },
): FeedBanner[] {
  const list = Array.isArray(cfg.banners) && cfg.banners.length > 0
    ? cfg.banners
    : cfg.banner
    ? [cfg.banner]
    : [];

  return list
    .filter((b) => {
      if (!b || !b.enabled) return false;
      if (!b.placements?.[opts.placement]) return false;
      if (b.mode === "image" && !b.imageUrl?.trim() && !b.title?.trim()) return false;
      if (opts.platform && !isPlatformEligible(b.publishTarget, opts.platform)) return false;
      if (opts.userLevel !== undefined && !isUserLevelEligible(b.userLevels, opts.userLevel)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Legacy helper: returns first matching banner or null */
export function bannerOn(
  cfg: FeedPromoConfig,
  placement: "home" | "events",
): FeedBanner | null {
  const list = activeBannersFor(cfg, { placement });
  return list[0] ?? null;
}

export function enabledFlipCards(
  cfg: FeedPromoConfig,
  opts?: {
    platform?: "desktop" | "mobileWeb" | "mobileApp";
    userLevel?: string | null;
  },
): FeedFlipCard[] {
  return [...cfg.cards]
    .filter((c) => {
      if (!c.enabled) return false;
      if (opts?.platform && !isPlatformEligible(c.publishTarget, opts.platform)) return false;
      if (opts?.userLevel !== undefined && !isUserLevelEligible(c.userLevels, opts.userLevel)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.order - b.order)
    .map((c) => ({ ...c, overlay: c.overlay !== false }));
}

/** True when the rail is on globally AND allowed on this specific surface. */
export function isSurfaceEnabled(cfg: FeedPromoConfig, surface: FeedSurface): boolean {
  return cfg.enabled && (cfg.surfaces?.[surface] ?? true);
}

export function uidFlip(prefix = "fc"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Normalize href for Next Link vs external anchors. */
export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith("//");
}
