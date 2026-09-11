/* ---------------------------------------------------------------------------
   Feed flip-card showcase — mobile mirror of the web config.

   ONE source of truth: `system_settings.feed_promo` (JSONB), edited from
   Admin → CMS / Feed showcase and published to Supabase. Both the web app and
   this Expo app read the same row, so changing a card in admin changes it here
   too. Shape is kept in sync with `src/lib/feed-promo.ts`.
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
};

/** Same numbers as `src/lib/feed-promo.ts` — 280×168 cards, 160px banner. */
export const SHOWCASE_CARD = {
  w: 280,
  h: 168,
  gap: 16,
  artW: 1400,
  artH: 840,
} as const;

export const SHOWCASE_BANNER = {
  h: 160,
  artW: 1500,
  artH: 500,
} as const;

export type PromoBannerMode = "design" | "image";

export type FeedFixedBanner = {
  enabled: boolean;
  mode: PromoBannerMode;
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: string;
  imageUrl: string;
  gradientFrom: string;
  gradientTo: string;
  placements: { home: boolean; events: boolean };
};

export function defaultFixedBanner(): FeedFixedBanner {
  return {
    enabled: true,
    mode: "design",
    title: "Meet buyers at Uniklife events",
    subtitle: "Expos, summits and factory visits — RSVP in one tap.",
    ctaLabel: "See events",
    href: "/events",
    imageUrl: "",
    gradientFrom: "#14406E",
    gradientTo: "#06101C",
    placements: { home: true, events: true },
  };
}

export type FeedPromoConfig = {
  enabled: boolean;
  autoplayMs: number;
  autoFlip: boolean;
  surfaces: FeedSurfaceVisibility;
  cards: FeedFlipCard[];
  banner: FeedFixedBanner;
};

const FEED_PROMO_KEY = "feed_promo";

export function defaultFeedPromo(): FeedPromoConfig {
  return {
    enabled: true,
    autoplayMs: 7000,
    autoFlip: true,
    surfaces: { desktop: true, mobileApp: true, mobileWeb: true },
    cards: [],
    banner: defaultFixedBanner(),
  };
}

/** Cards that are on, in display order. */
export function enabledFlipCards(cfg: FeedPromoConfig): FeedFlipCard[] {
  return [...cfg.cards].filter((c) => c.enabled).sort((a, b) => a.order - b.order);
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
  const rawBanner = (o.banner ?? {}) as Partial<FeedFixedBanner>;
  const rawPlace = (rawBanner.placements ?? {}) as Partial<FeedFixedBanner["placements"]>;
  const defB = defaultFixedBanner();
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
    banner: {
      ...defB,
      ...rawBanner,
      enabled: asBool(rawBanner.enabled, defB.enabled),
      mode: rawBanner.mode === "image" ? "image" : "design",
      placements: {
        home: asBool(rawPlace.home, defB.placements.home),
        events: asBool(rawPlace.events, defB.placements.events),
      },
    },
  };
}

export function bannerOn(
  cfg: FeedPromoConfig,
  placement: "home" | "events",
): FeedFixedBanner | null {
  const b = cfg.banner;
  if (!b?.enabled) return null;
  if (!b.placements?.[placement]) return null;
  if (b.mode === "image" && !(b.imageUrl || "").trim() && !(b.title || "").trim()) return null;
  return b;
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

/**
 * A few web paths differ on native. Map those to their Expo equivalents;
 * everything else passes through.
 *
 * /marketplace has been redirected twice for opposite reasons. It first went to
 * /explore because the app had no marketplace route; that was removed once it
 * did, since it dumped every promo on a list of links instead of the thing the
 * card advertised. The route is gone again now, permanently, so the redirect is
 * back — pointing at the directory rather than /explore, which is itself no
 * longer a tab.
 */
const WEB_TO_MOBILE: Record<string, string> = {
  /* The market is gone; an old promo card pointing at it lands on the
     directory, which is the nearest thing that still exists. */
  "/market": "/directory",
  "/marketplace": "/directory",
  /* `/explore` is deliberately absent: the app has a real /explore route whose
     only job is to redirect into Home with the Explore pane open. Mapping it
     straight to /(tabs)/home here instead would drop the pane, so a promo card
     pointing at Explore landed on whichever pane Home was already showing —
     usually the feed, i.e. not Explore at all. One definition, in app/explore.tsx. */
  "/home": "/(tabs)/home",
  /* The web feed moved to the root when the marketing homepage was removed, so
     a card authored as "/" means the feed — not the app's launch route, which
     would re-run the splash gate on the way there. */
  "/": "/(tabs)/home",
};

export function toMobilePath(href: string): string {
  const clean = href.split("?")[0].replace(/\/+$/, "") || "/";
  return WEB_TO_MOBILE[clean] ?? href;
}
