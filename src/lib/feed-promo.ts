/* ---------------------------------------------------------------------------
   Feed flip-card showcase — editable from Admin → CMS / Feed showcase.
   Used on the web home feed above the composer; reusable elsewhere.
--------------------------------------------------------------------------- */

export type FlipLinkKind =
  | "page"
  | "blog"
  | "video"
  | "marketplace"
  | "event"
  | "community"
  | "learning"
  | "external";

/**
 * Where the showcase rail may appear. One shared config drives every surface,
 * so an admin can, say, keep it on desktop but hide it inside the mobile app.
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
  /** Internal path (/marketplace) or full URL */
  href: string;
  enabled: boolean;
  order: number;
  /**
   * Whether the card wears its text layer (badge, title, subtitle, flip).
   *
   * Designed artwork — an event poster, a campaign graphic — already carries
   * its own typography, and the overlay's gradient + white text fought it.
   * With this off the card is the image alone, edge to edge, and tapping it
   * opens `href` directly instead of flipping. Absent in older stored configs,
   * so every reader treats "missing" as ON — the layer is the behaviour all
   * existing cards were built on.
   */
  overlay: boolean;
};

export type FeedPromoConfig = {
  enabled: boolean;
  /** Auto-advance focus across the rail */
  autoplayMs: number;
  /** Brief auto-flip of the focused card */
  autoFlip: boolean;
  /** Per-surface visibility (desktop / mobile app / mobile web) */
  surfaces: FeedSurfaceVisibility;
  cards: FeedFlipCard[];
};

export const LINK_KIND_META: Record<
  FlipLinkKind,
  { label: string; hint: string }
> = {
  page: { label: "App page", hint: "Internal route e.g. /explore" },
  blog: { label: "Blog", hint: "Article or CMS blog URL" },
  video: { label: "Video", hint: "YouTube / stream / learning video" },
  marketplace: { label: "Marketplace", hint: "Product or market path" },
  event: { label: "Event", hint: "Event detail page" },
  community: { label: "Community", hint: "Community profile" },
  learning: { label: "Learning", hint: "Course or lesson" },
  external: { label: "External link", hint: "Any full URL" },
};

export function defaultFeedPromo(): FeedPromoConfig {
  return {
    enabled: true,
    /** Higher = slower news-crawl + longer rest between cards. */
    autoplayMs: 7000,
    autoFlip: true,
    surfaces: defaultSurfaces(),
    cards: [
      {
        id: "fc1",
        title: "Source smarter",
        subtitle: "Verified suppliers · live RFQs",
        backText:
          "Browse catalogues, send enquiries, and close deals with GST-verified partners across India.",
        imageUrl: "",
        accent: "#F59E0B",
        badge: "MARKET",
        ctaLabel: "Open marketplace",
        linkKind: "marketplace",
        href: "/marketplace",
        enabled: true,
        overlay: true,
        order: 0,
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
      },
      {
        id: "fc5",
        title: "MSME Summit",
        subtitle: "Events near you",
        backText:
          "Reserve a seat at the next Unikbiz expo — meet buyers, demo products, and book factory visits.",
        imageUrl: "",
        accent: "#EC4899",
        badge: "LIVE",
        ctaLabel: "View events",
        linkKind: "event",
        href: "/events",
        enabled: true,
        overlay: true,
        order: 4,
      },
    ],
  };
}

export function mergeFeedPromo(
  base: FeedPromoConfig,
  patch: Partial<FeedPromoConfig> | null | undefined,
): FeedPromoConfig {
  if (!patch) return base;
  return {
    ...base,
    ...patch,
    // Merge (not replace) so a partial/legacy payload keeps the missing surfaces on.
    surfaces: { ...base.surfaces, ...(patch.surfaces ?? {}) },
    cards: Array.isArray(patch.cards) ? patch.cards : base.cards,
  };
}

export function enabledFlipCards(cfg: FeedPromoConfig): FeedFlipCard[] {
  return [...cfg.cards]
    .filter((c) => c.enabled)
    .sort((a, b) => a.order - b.order)
    // Cards saved before the overlay option exist without the field — they
    // were built for the layer, so absent means on.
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
