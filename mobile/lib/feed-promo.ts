/* ---------------------------------------------------------------------------
   Feed flip-card showcase & banners — mobile mirror of the web config.

   ONE source of truth: `system_settings.feed_promo` (JSONB), edited from
   Admin → CMS / Feed showcase and published to Supabase. Both the web app and
   this Expo app read the same row, so changing a card in admin changes it here
   too. Shape is kept in sync with `frontend/src/lib/feed-promo.ts`.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase";

export type FlipLinkKind =
  | "page"
  | "blog"
  | "video"
  | "event"
  | "community"
  | "learning"
  | "external";

export type FeedSurface = "desktop" | "mobileApp" | "mobileWeb";
export type FeedSurfaceVisibility = Record<FeedSurface, boolean>;

export type PublishTarget =
  | "all"
  | "web"
  | "mobile_web"
  | "web_and_mobile_web"
  | "only_app";

export type FeedFlipCard = {
  id: string;
  title: string;
  subtitle: string;
  backText: string;
  imageUrl: string;
  accent: string;
  badge: string;
  ctaLabel: string;
  linkKind: FlipLinkKind;
  href: string;
  enabled: boolean;
  order: number;
  /** False = the image alone, tap opens href directly. Absent (older configs) = on. */
  overlay: boolean;
  publishTarget?: PublishTarget;
  userLevels?: string[];
};

/** Same numbers as `frontend/src/lib/feed-promo.ts` — 280×168 cards, 160px banner. */
export const SHOWCASE_CARD = {
  w: 280,
  h: 168,
  gap: 16,
  artW: 1400,
  artH: 840,
} as const;

export const SHOWCASE_BANNER = {
  h: 160,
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
  publishTarget: PublishTarget;
  userLevels: string[];
  order: number;
  aspectRatio?: string;
  overlay?: boolean;
};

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
  autoplayMs: number;
  autoFlip: boolean;
  surfaces: FeedSurfaceVisibility;
  cards: FeedFlipCard[];
  banner: FeedBanner;
  banners: FeedBanner[];
};

const FEED_PROMO_KEY = "feed_promo";

export function defaultFeedPromo(): FeedPromoConfig {
  const initial = defaultFixedBanner();
  return {
    enabled: true,
    autoplayMs: 7000,
    autoFlip: true,
    surfaces: { desktop: true, mobileApp: true, mobileWeb: true },
    cards: [],
    banner: initial,
    banners: [initial],
  };
}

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

export function isUserLevelEligible(
  levels: string[] | undefined,
  userLevel: string | null | undefined,
): boolean {
  if (!levels || levels.length === 0 || levels.includes("all")) return true;
  if (!userLevel) return false;
  const norm = userLevel.toLowerCase().trim();
  return levels.some((l) => l.toLowerCase().trim() === norm);
}

/** Cards that are on, in display order, filtered for mobile app & user level. */
export function enabledFlipCards(
  cfg: FeedPromoConfig,
  opts?: { userLevel?: string | null },
): FeedFlipCard[] {
  return [...cfg.cards]
    .filter((c) => {
      if (!c.enabled) return false;
      if (!isPlatformEligible(c.publishTarget, "mobileApp")) return false;
      if (opts?.userLevel !== undefined && !isUserLevelEligible(c.userLevels, opts.userLevel)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.order - b.order);
}

/** True when the rail is on globally AND allowed on this surface (here: mobile app). */
export function isSurfaceEnabled(cfg: FeedPromoConfig, surface: FeedSurface): boolean {
  return cfg.enabled && (cfg.surfaces?.[surface] ?? true);
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function coerceCard(raw: unknown, i: number): FeedFlipCard | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
  return {
    id: s(o.id, `fc_${i}`),
    title: s(o.title),
    subtitle: s(o.subtitle),
    backText: s(o.backText),
    imageUrl: s(o.imageUrl),
    accent: s(o.accent, "#14406E"),
    badge: s(o.badge),
    ctaLabel: s(o.ctaLabel, "Open"),
    linkKind: s(o.linkKind, "page") as FlipLinkKind,
    href: s(o.href, "/"),
    enabled: asBool(o.enabled, true),
    order: typeof o.order === "number" ? o.order : i,
    overlay: asBool(o.overlay, true),
    publishTarget: s(o.publishTarget, "all") as PublishTarget,
    userLevels: Array.isArray(o.userLevels) ? o.userLevels.map(String) : ["all"],
  };
}

function coerceBanner(raw: unknown, i: number): FeedBanner | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
  const rawPlace = (o.placements ?? {}) as Partial<FeedBanner["placements"]>;
  const def = defaultFixedBanner();
  return {
    id: s(o.id, `bn_${i}`),
    enabled: asBool(o.enabled, def.enabled),
    mode: o.mode === "image" ? "image" : "design",
    title: s(o.title, def.title),
    subtitle: s(o.subtitle, def.subtitle),
    ctaLabel: s(o.ctaLabel, def.ctaLabel),
    href: s(o.href, def.href),
    imageUrl: s(o.imageUrl, ""),
    gradientFrom: s(o.gradientFrom, def.gradientFrom),
    gradientTo: s(o.gradientTo, def.gradientTo),
    placements: {
      home: asBool(rawPlace.home, def.placements.home),
      events: asBool(rawPlace.events, def.placements.events),
      directory: asBool(rawPlace.directory, false),
      learning: asBool(rawPlace.learning, false),
    },
    publishTarget: s(o.publishTarget, "all") as PublishTarget,
    userLevels: Array.isArray(o.userLevels) ? o.userLevels.map(String) : ["all"],
    order: typeof o.order === "number" ? o.order : i,
    aspectRatio: s(o.aspectRatio, "3/1"),
    overlay: asBool(o.overlay, false),
  };
}

/** Merge a raw JSON payload from Supabase over the safe defaults. */
export function coerceFeedPromo(value: unknown): FeedPromoConfig {
  const base = defaultFeedPromo();
  if (!value || typeof value !== "object") return base;
  const o = value as Record<string, unknown>;
  const surfaces = (o.surfaces ?? {}) as Partial<FeedSurfaceVisibility>;
  const cards = Array.isArray(o.cards)
    ? o.cards.map(coerceCard).filter((c): c is FeedFlipCard => c !== null)
    : base.cards;

  let banners: FeedBanner[] = [];
  if (Array.isArray(o.banners) && o.banners.length > 0) {
    banners = o.banners.map(coerceBanner).filter((b): b is FeedBanner => b !== null);
  } else if (o.banner && typeof o.banner === "object") {
    const single = coerceBanner(o.banner, 0);
    if (single) banners = [single];
  }
  if (banners.length === 0) banners = [defaultFixedBanner()];

  return {
    enabled: asBool(o.enabled, base.enabled),
    autoplayMs: typeof o.autoplayMs === "number" ? o.autoplayMs : base.autoplayMs,
    autoFlip: asBool(o.autoFlip, base.autoFlip),
    surfaces: {
      desktop: asBool(surfaces.desktop, base.surfaces.desktop),
      mobileApp: asBool(surfaces.mobileApp, base.surfaces.mobileApp),
      mobileWeb: asBool(surfaces.mobileWeb, base.surfaces.mobileWeb),
    },
    cards,
    banner: banners[0],
    banners,
  };
}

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
      if (b.mode === "image" && !(b.imageUrl || "").trim() && !(b.title || "").trim()) return false;
      if (opts.platform && !isPlatformEligible(b.publishTarget, opts.platform)) return false;
      if (opts.userLevel !== undefined && !isUserLevelEligible(b.userLevels, opts.userLevel)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function bannerOn(
  cfg: FeedPromoConfig,
  placement: "home" | "events",
): FeedBanner | null {
  const list = activeBannersFor(cfg, { placement, platform: "mobileApp" });
  return list[0] ?? null;
}

let promoCache: FeedPromoConfig | null = null;
let promoInflight: Promise<FeedPromoConfig> | null = null;

/** Read the published showcase config from Supabase (public read via RLS). */
export async function fetchFeedPromo(): Promise<FeedPromoConfig> {
  if (promoCache) return promoCache;
  if (promoInflight) return promoInflight;
  promoInflight = (async () => {
    if (!supabase) return defaultFeedPromo();
    try {
      const { data, error } = await supabase
        .from("system_settings")
        .select("value")
        .eq("key", FEED_PROMO_KEY)
        .maybeSingle();
      if (error || !data) return defaultFeedPromo();
      const cfg = coerceFeedPromo((data as { value: unknown }).value);
      promoCache = cfg;
      return cfg;
    } catch {
      return defaultFeedPromo();
    } finally {
      promoInflight = null;
    }
  })();
  return promoInflight;
}

export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith("//");
}

const WEB_TO_MOBILE: Record<string, string> = {
  "/market": "/directory",
  "/marketplace": "/directory",
  "/home": "/(tabs)/home",
  "/": "/(tabs)/home",
};

export function toMobilePath(href: string): string {
  const trimmed = href.trim();
  if (WEB_TO_MOBILE[trimmed]) return WEB_TO_MOBILE[trimmed];
  return trimmed;
}
