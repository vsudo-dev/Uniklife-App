"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";
import {
  type Business,
  type ChatMessage,
  type Community,
  type Course,
  type EventItem,
  type Notice,
  type Person,
  type Post,
  type PostMediaItem,
  type Product,
  type Rfq,
} from "./mock";
import {
  getPlan,
  seedPlanPrices,
  SEED_COMPS,
  SEED_COUPONS,
  type BillingCycle,
  type CompMember,
  type Coupon,
  type PlanId,
  type PlanPrices,
} from "./plans";
import { langName, nativeLangName, type LocaleId, type NativeLangId } from "./i18n";
import { parseJourney, type JourneyKey } from "./uniklife";
import { haptic } from "./haptics";
import { EMPTY_GATE, fetchPostGate, isGateError, type PostGate } from "./post-gate";
import {
  defaultMobileConfig,
  mergeMobileConfig,
  toStoredMobileConfig,
  MOBILE_SETTINGS_KEY,
  type MobileConfig,
} from "./mobile-config";
import {
  defaultFeedPromo,
  mergeFeedPromo,
  type FeedPromoConfig,
} from "./feed-promo";
import { supabase } from "./supabase/client";
import {
  agentConvId,
  askAgent,
  isAgentConv,
  latestAgentThreadId,
  listAiPersonas,
  previewOf,
  MIN_TYPING_MS,
  type AiPersona,
} from "./agent-chat";
import { loadAiThread } from "./ai-history";
import { slugify } from "./entities";
import { parseBusinessHours, type BusinessHours } from "./business-hours";
import {
  applyLocalReactionChange,
  type Reaction,
  type ReactionCounts,
  type Reactor,
} from "./reactions";

export type { Reaction } from "./reactions";

/* ---------------------------------------------------------------------------
   Types
--------------------------------------------------------------------------- */

/** Connection edge from the signed-in user's perspective. */
export type ConnState = "none" | "requested" | "incoming" | "connected";

export type FeedComment = {
  id: string;
  author: Person;
  text: string;
  time: string;
};

export type PollOption = {
  /** Supabase poll_options.id when persisted */
  id?: string;
  label: string;
  votes: number;
};

export type Poll = {
  question: string;
  options: PollOption[];
  /** When true, voters may select several options (toggle on/off). */
  allowMultiple: boolean;
  /** Option indices the signed-in user currently has selected. */
  myVotes: number[];
  /** @deprecated use myVotes — kept for old local snapshots */
  voted?: number;
};

export type Visibility = "public" | "connections" | "communities" | "followers";

export type MediaKind = "image" | "video" | "doc" | "gif";
export type MediaItem = {
  id: string;
  kind: MediaKind;
  label: string;
  grad: string;
  /** Public URL when media is real (Supabase Storage / remote). */
  url?: string;
  /** Poster/thumbnail frame for videos. */
  thumb?: string;
};

/** Editable identity for the signed-in user (profile hero + overview). */
export type UserProfile = {
  name: string;
  /** Public @username (profiles.handle) — unique, user-editable */
  handle: string;
  role: string;
  company: string;
  city: string;
  headline: string;
  about: string;
  phone: string;
  email: string;
  website: string;
  skills: string[];
  certifications: string[];
  available: boolean;
  /** Profile DP — public URL after crop/upload */
  avatarUrl: string;
  /** Profile cover banner — public URL after crop/upload */
  coverUrl: string;
  /** From profiles.verified (cloud) */
  verified?: boolean;
  /** From profiles.trust_score (cloud) */
  trust?: number;
  /** Enrolled with the Uniklife programme at all. */
  uniklifeEnrolled?: boolean;
  /** Stage reached: boss | ubm | msgb | sip | vkm. Null until one is recorded. */
  uniklifeJourney?: JourneyKey | null;
};

/** Editable business page owned by the user (catalogue, directory card).
 *  Response time, rating and product count are NOT stored here — they are
 *  derived from messaging behaviour, marketplace reviews and catalogue size. */
export type UserBusiness = {
  name: string;
  category: string;
  city: string;
  blurb: string;
  years: number;
  website: string;
  phone: string;
  email: string;
  gst: boolean;
  exporter: boolean;
  /** Business logo — public URL after crop/upload */
  logoUrl: string;
  /** Business cover banner — public URL after crop/upload */
  coverUrl: string;
  /** Supabase businesses.id when synced */
  id?: string;
  slug?: string;
  /** Map pin (WGS84) */
  lat?: number | null;
  lng?: number | null;
  /** Human-readable pin address / area */
  address?: string;
  /** Weekly opening hours */
  hours?: BusinessHours;
};

/** Marketplace review left by a counterparty after a deal / product experience. */
export type DealReview = {
  id: string;
  productId: string;
  productTitle: string;
  from: string;
  rating: number; // 1–5
  text: string;
  createdAt: number;
};

/** Public metrics computed from behaviour — never manually edited. */
export type BusinessMetrics = {
  productCount: number;
  reviewCount: number;
  rating: number | null; // null = no reviews yet
  responseLabel: string; // e.g. "~45 min"
  responseMinutes: number | null;
  responseRate: number; // 0–100 % of threads they reply to
  repliedCount: number;
  pendingCount: number;
};

export function defaultUserProfile(): UserProfile {
  // Neutral until the user signs in (then applySessionProfile fills the real row).
  return {
    name: "",
    handle: "",
    role: "",
    company: "",
    city: "",
    headline: "",
    about: "",
    phone: "",
    email: "",
    website: "",
    skills: [],
    certifications: [],
    available: false,
    avatarUrl: "",
    coverUrl: "",
    verified: false,
    trust: undefined,
  };
}

export function defaultUserBusiness(): UserBusiness {
  // Lazy import avoided — hours filled when edit opens if missing
  return {
    name: "",
    category: "",
    city: "",
    blurb: "",
    years: 0,
    website: "",
    phone: "",
    email: "",
    gst: false,
    address: "",
    lat: null,
    lng: null,
    exporter: false,
    logoUrl: "",
    coverUrl: "",
  };
}

export function formatResponseLabel(minutes: number | null): string {
  if (minutes == null || !Number.isFinite(minutes)) return "No data yet";
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `~${Math.max(1, Math.round(minutes))} min`;
  const hrs = minutes / 60;
  if (hrs < 24) return `~${hrs < 10 ? hrs.toFixed(1) : Math.round(hrs)} hr`;
  const days = hrs / 24;
  return `~${days < 10 ? days.toFixed(1) : Math.round(days)} d`;
}

type MetricsSource = {
  products: Product[];
  userBusiness: UserBusiness;
  userProfile: UserProfile;
  dealReviews: DealReview[];
  responseSamples: number[];
  replyStats: {
    replied: number;
    missed: number;
    pending: Record<string, number>;
  };
};

export function computeBusinessMetrics(s: MetricsSource): BusinessMetrics {
  const sellerNames = new Set(
    [s.userBusiness.name, s.userProfile.company].filter(Boolean),
  );
  const catalogue = s.products.filter((p) => sellerNames.has(p.seller));
  const productIds = new Set(catalogue.map((p) => p.id));
  const relevant = s.dealReviews.filter((r) => productIds.has(r.productId));

  const reviewCount = relevant.length;
  const rating =
    reviewCount === 0
      ? null
      : Math.round((relevant.reduce((n, r) => n + r.rating, 0) / reviewCount) * 10) / 10;

  const samples = s.responseSamples;
  const avgMin =
    samples.length === 0
      ? null
      : samples.reduce((a, b) => a + b, 0) / samples.length;

  const replied = s.replyStats.replied;
  const missed = s.replyStats.missed;
  const total = replied + missed;
  const responseRate = total === 0 ? 100 : Math.round((replied / total) * 100);

  return {
    productCount: catalogue.length,
    reviewCount,
    rating,
    responseLabel: formatResponseLabel(avgMin),
    responseMinutes: avgMin,
    responseRate,
    repliedCount: replied,
    pendingCount: Object.keys(s.replyStats.pending || {}).length,
  };
}

export function productLiveRating(
  productId: string,
  reviews: DealReview[],
  fallback: number,
): { rating: number; count: number } {
  const list = reviews.filter((r) => r.productId === productId);
  if (list.length === 0) return { rating: fallback, count: 0 };
  const rating = Math.round((list.reduce((n, r) => n + r.rating, 0) / list.length) * 10) / 10;
  return { rating, count: list.length };
}

export type FeedPost = Post & {
  liked: boolean;
  reaction?: Reaction;
  /** Per-kind totals (like / celebrate / support / …). */
  reactionCounts?: ReactionCounts;
  /** People who reacted (for “who liked” sheet). */
  reactors?: Reactor[];
  saved: boolean;
  visibility?: Visibility;
  commentList: FeedComment[];
  poll?: Poll;
  /** Supabase profiles.id of the author — used for owner actions (delete / edit). */
  authorId?: string;
  /**
   * Set when the post was published AS a business rather than as a person.
   *
   * authorId stays the real human — that is what deletion and moderation act on —
   * while this drives the byline and the Following feed. Only a manager of the
   * business can set it, enforced by RLS rather than by the client.
   */
  businessId?: string | null;
  /** Denormalised for the byline so the card needs no second query. */
  business?: {
    id: string;
    name: string;
    slug?: string;
    logoUrl?: string;
    verified?: boolean;
  } | null;
  /**
   * ISO timestamp when the author last edited the post (Facebook / LinkedIn / X).
   * When set, UI shows an “Edited” tag next to the post time.
   */
  editedAt?: string | null;
  /**
   * ISO timestamp of publication.
   *
   * `time` above is a rendered string ("5d ago") and cannot be reasoned about,
   * so ranking had to treat array position as recency. Feed ranking needs the
   * real thing to separate the last seven days from everything older.
   */
  createdAt?: string;
};

export type Toast = { id: string; msg: string; tone: "success" | "info" | "ai" | "danger" };

export type CreateType =
  | "update"
  | "question"
  | "requirement"
  | "achievement"
  | "poll"
  | "event"
  | "product"
  | "community";

export type ConvState = {
  unread: number;
  last: string;
  time: string;
  online?: boolean;
  /** Peer's last_read_at ISO — drives blue double-ticks on my messages */
  peerLastReadAt?: string | null;
  /**
   * Set when this thread belongs to a business (conversations.business_id).
   *
   * Splits the rail into Personal and Business: a manager has two distinct inboxes
   * — their own DMs and enquiries addressed to their company — and mixing them
   * buries customer enquiries among personal chats.
   */
  businessId?: string | null;
  businessName?: string | null;
  /** True when I am on the business side of this thread — I manage it. */
  iAmBusiness?: boolean;
  /**
   * Held at the top of the rail regardless of recency.
   *
   * Used by the named agents (see @/lib/agent-chat): a mentor you can reach in
   * one tap is only useful if it is always in the same place, and recency would
   * bury it the moment two people message you.
   */
  pinned?: boolean;
  /** The other side is composing right now — drives the typing indicator. */
  typing?: boolean;
};

/** Facebook Messenger–style floating chat window. */
export type ChatWindow = {
  id: string;
  minimized: boolean;
};

export type MessengerState = {
  /** Dock conversation list open (bottom-right launcher). */
  launcherOpen: boolean;
  /** Open pop-out windows (newest first, max 3). */
  windows: ChatWindow[];
};

export const MAX_CHAT_WINDOWS = 3;

export type CreatePrefill = {
  title?: string;
  quantity?: string;
  budget?: string;
  city?: string;
  details?: string;
};

export type AppState = {
  posts: FeedPost[];
  products: Product[];
  businesses: Business[];
  events: EventItem[];
  communities: Community[];
  courses: Course[];
  rfqs: Rfq[];
  suggestions: Person[];
  conn: Record<string, ConnState>;
  joined: Record<string, boolean>;
  /** Confirmed attendance (going) */
  registered: Record<string, boolean>;
  /** Interested but not confirmed going */
  eventInterested: Record<string, boolean>;
  enrolled: Record<string, boolean>;
  lessonsDone: Record<string, string[]>;
  bookmarks: Record<string, boolean>;
  compare: string[];
  recentSearches: string[];
  conv: Record<string, ConvState>;
  convOrder: string[];
  threads: Record<string, ChatMessage[]>;
  activeConvId: string;
  /** Floating Messenger dock (global, any page). */
  messenger: MessengerState;
  notifications: (Notice & { read: boolean })[];
  /** `communityId` preselects the community when composing from a community page. */
  composer: { open: boolean; type: CreateType; communityId?: string };
  /**
   * Focused create sheets.
   *
   * Requirement, Product and Community are not "a post with extra fields" — each writes
   * to its own table and has its own rules (the first two are business-only). Shown
   * inside the generic composer, someone picking "Product" still saw a status box, an
   * audience picker and a GIF button that had nothing to do with listing a product.
   */
  /**
   * `prefill` carries values the sheet should open with — used by the
   * marketplace assistant to turn "500m cotton under 2 lakh in Hyderabad" into
   * a part-filled requirement form.
   *
   * It PRE-FILLS AND STOPS. Nothing here posts on the owner's behalf: a public
   * requirement carries their business name, and an assistant that publishes
   * one unasked is exactly the "deciding for me" the whole design is trying to
   * avoid. The human presses the button.
   */
  createSheet: {
    kind: null | "requirement" | "product" | "community" | "event";
    communityId?: string;
    prefill?: CreatePrefill;
  };
  /**
   * What the member was trying to create when the profile gate stopped them.
   *
   * `openCreateSheet` used to `return` on an incomplete profile and drop its
   * arguments on the floor. For an empty sheet that costs nothing; for one
   * carrying a prefill it silently destroys work — somebody types "cotton under
   * 2 lakh in Hyderabad", presses the button, completes their profile, and gets
   * a blank form. They have to remember and retype the sentence the product
   * already had.
   *
   * Held here and replayed once the gate clears.
   */
  pendingCreate: {
    kind: "requirement" | "product" | "community" | "event";
    communityId?: string;
    prefill?: CreatePrefill;
  } | null;
  /** Posting gate — whether the business profile is complete enough to post. */
  postGate: PostGate;
  /** The 'complete your business profile' dialog. */
  profileGateOpen: boolean;
  paletteOpen: boolean;
  createMenu: boolean;
  /** Fullscreen media lightbox. `postId` attaches feed post sidebar (FB/LinkedIn style). */
  viewer: {
    open: boolean;
    items: MediaItem[];
    index: number;
    postId: string | null;
    /** Snapshot so the post panel works even if the feed list is mid-refresh. */
    post: FeedPost | null;
  };
  courseProgress: number;
  plan: PlanId;
  billingCycle: BillingCycle;
  planPrices: PlanPrices;
  coupons: Coupon[];
  comps: CompMember[];
  /** App UI language (menus, chrome). */
  locale: LocaleId;
  /**
   * Primary / native language — target when the user taps Translate on a post.
   * Independent of app language so UI can stay English while posts translate to Telugu, etc.
   */
  nativeLang: NativeLangId;
  /** Optional auto-translate (off by default — Instagram-style manual Translate). */
  autoTranslate: boolean;
  currency: string;
  sidebarCollapsed: boolean;
  mobileConfig: MobileConfig;
  /** Home feed flip-card showcase (admin-editable). */
  feedPromo: FeedPromoConfig;
  online: boolean;
  live: boolean;
  /**
   * Which collections have actually arrived, as opposed to merely not being
   * empty.
   *
   * `live` is one flag for the whole store and it is set unconditionally the
   * first time ANY payload lands — but each collection is only merged when the
   * payload happened to include it. A hydration that carried businesses but not
   * products therefore left `live === true` and `products === []`, which the UI
   * read as "loaded, and there are none". That is how the marketplace came to
   * say "0 · products · in Hyderabad" with the real identity already on screen:
   * two things resolving at different times behind a single flag that could not
   * tell them apart.
   */
  hydrated: { products?: boolean; businesses?: boolean; rfqs?: boolean };
  authUser: { id: string; email: string; name: string } | null;
  /** Own editable profile + business (persisted in local store). */
  userProfile: UserProfile;
  userBusiness: UserBusiness;
  /** Marketplace reviews from counterparties (drives public rating). */
  dealReviews: DealReview[];
  /** Recent reply latencies in minutes (drives response time). */
  responseSamples: number[];
  /** Messaging reply behaviour counters. */
  replyStats: {
    replied: number;
    missed: number;
    /** convId → timestamp when the other party last messaged (awaiting our reply). */
    pending: Record<string, number>;
  };
  toasts: Toast[];
};

/* ---------------------------------------------------------------------------
   People lookup (static) — connections are keyed by person name.
--------------------------------------------------------------------------- */

// Filled at runtime by hydrateMessaging from real conversation rows.
export const convPerson: Record<string, Person> = {};

/* ---------------------------------------------------------------------------
   Seed
--------------------------------------------------------------------------- */

let counter = 5000;
export function uid(prefix = "id"): string {
  counter += 1;
  return `${prefix}${counter}`;
}

function clockTime(): string {
  try {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "now";
  }
}

function seedFeedPost(p: Post): FeedPost {
  return { ...p, liked: false, saved: false, commentList: [] };
}

function buildInitial(): AppState {
  // Clean slate — no local mock seeds. All content comes from Supabase (live) or
  // is created by the signed-in user and persisted; nothing is fabricated locally.
  return {
    posts: [],
    products: [],
    businesses: [],
    events: [],
    communities: [],
    courses: [],
    rfqs: [],
    suggestions: [],
    conn: {},
    joined: {},
    registered: {},
    eventInterested: {},
    enrolled: {},
    lessonsDone: {},
    bookmarks: {},
    compare: [],
    recentSearches: [],
    conv: {},
    convOrder: [],
    threads: {},
    activeConvId: "",
    messenger: { launcherOpen: false, windows: [] },
    notifications: [],
    composer: { open: false, type: "update" },
    createSheet: { kind: null },
    pendingCreate: null,
    postGate: EMPTY_GATE,
    profileGateOpen: false,
    paletteOpen: false,
    createMenu: false,
    viewer: { open: false, items: [], index: 0, postId: null, post: null },
    courseProgress: 0,
    plan: "free",
    billingCycle: "yearly",
    planPrices: seedPlanPrices(),
    coupons: [...SEED_COUPONS],
    comps: [...SEED_COMPS],
    locale: "en",
    nativeLang: "te",
    autoTranslate: false,
    currency: "INR",
    sidebarCollapsed: false,
    mobileConfig: defaultMobileConfig(),
    feedPromo: defaultFeedPromo(),
    online: true,
    live: false,
    hydrated: {},
    authUser: null,
    userProfile: defaultUserProfile(),
    userBusiness: defaultUserBusiness(),
    dealReviews: [],
    /* Reply latencies (minutes) — populated as the user actually answers chats. */
    responseSamples: [],
    replyStats: { replied: 0, missed: 0, pending: {} },
    toasts: [],
  };
}

/* ---------------------------------------------------------------------------
   Store core
--------------------------------------------------------------------------- */

const initialState = buildInitial();
let state: AppState = initialState;
const listeners = new Set<() => void>();

const PERSIST_KEY = "ub-store-v5"; // v5: UI prefs only — never content (posts/biz/etc.)

/**
 * Only these keys are written to localStorage.
 * Content (posts, businesses, products, …) is always loaded live from Supabase
 * so a hard refresh never shows stale / out-of-sync cache.
 */
const PERSIST_UI_KEYS = [
  "sidebarCollapsed",
  "locale",
  "currency",
  "nativeLang",
  "autoTranslate",
  "mobileConfig",
  "feedPromo",
  "planPrices",
  "recentSearches",
  "bookmarks",
  "compare",
] as const;

function persist() {
  if (typeof window === "undefined") return;
  try {
    const snapshot: Record<string, unknown> = {};
    for (const k of PERSIST_UI_KEYS) {
      snapshot[k] = state[k as keyof AppState];
    }
    // Explicitly never store identity or live content
    window.localStorage.setItem(PERSIST_KEY, JSON.stringify(snapshot));
    // Drop legacy full-store dumps that caused stale feed/directory flashes
    window.localStorage.removeItem("ub-store-v4");
    window.localStorage.removeItem("ub-store-v3");
    window.localStorage.removeItem("ub-store-v2");
  } catch {
    /* storage unavailable — state just won't persist */
  }
}

/** Empty all cloud-backed content so UI never keeps a previous snapshot. */
export function clearLiveContent() {
  set(
    (s) => ({
      ...s,
      posts: [],
      products: [],
      businesses: [],
      events: [],
      communities: [],
      courses: [],
      rfqs: [],
      suggestions: [],
      notifications: [],
      live: false,
      hydrated: {},
    }),
    false,
  );
}

/** Wipe signed-in identity so guests never inherit the previous account. */
export function clearSessionIdentity() {
  set((s) => ({
    ...s,
    authUser: null,
    userProfile: defaultUserProfile(),
    userBusiness: defaultUserBusiness(),
    joined: {},
    registered: {},
    eventInterested: {},
    enrolled: {},
    conn: {},
    notifications: [],
    conv: {},
    convOrder: [],
    threads: {},
    activeConvId: "",
    messenger: { launcherOpen: false, windows: [] },
    plan: "free",
    billingCycle: "yearly",
    dealReviews: [],
    responseSamples: [],
    replyStats: { replied: 0, missed: 0, pending: {} },
    // Close private UI surfaces
    composer: { open: false, type: "update" },
    createSheet: { kind: null },
    pendingCreate: null,
    postGate: EMPTY_GATE,
    profileGateOpen: false,
    paletteOpen: false,
    createMenu: false,
    viewer: { open: false, items: [], index: 0, postId: null, post: null },
    online: true,
    live: false,
    hydrated: {},
  }), true);
}

function emit(shouldPersist = true) {
  if (shouldPersist) persist();
  listeners.forEach((l) => l());
}

function set(updater: (s: AppState) => AppState, shouldPersist = true) {
  state = updater(state);
  emit(shouldPersist);
}

function updatePost(id: string, fn: (p: FeedPost) => FeedPost) {
  set((s) => {
    const idx = s.posts.findIndex((p) => p.id === id);
    if (idx >= 0) {
      const posts = s.posts.slice();
      posts[idx] = fn(posts[idx]);
      return { ...s, posts };
    }
    return s;
  });
}

/** Ensure a post exists in the live store so reactions/comments update the UI. */
export function ensurePostInStore(post: FeedPost) {
  set((s) => {
    if (s.posts.some((p) => p.id === post.id)) return s;
    return { ...s, posts: [post, ...s.posts] };
  }, false);
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getState(): AppState {
  return state;
}

/* One-time hard purge of ALL local cache (old store snapshots, session data,
   any stale keys). Runs once per browser; preserves only the Supabase auth
   session so the user stays logged in. Bump the flag to force a fresh purge. */
function purgeLocalCacheOnce() {
  try {
    // Bump flag whenever content-cache strategy changes
    const FLAG = "ub-cache-cleared-2026-07-17-live-only";
    if (window.localStorage.getItem(FLAG)) return;
    const saved: Record<string, string> = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith("sb-") || k.includes("supabase.auth") || k === "ub-theme" || k === "ub-haptics")) {
        const v = window.localStorage.getItem(k);
        if (v != null) saved[k] = v;
      }
    }
    window.localStorage.clear();
    window.sessionStorage.clear();
    for (const [k, v] of Object.entries(saved)) window.localStorage.setItem(k, v);
    window.localStorage.setItem(FLAG, "1");
    const idb = window.indexedDB as (IDBFactory & { databases?: () => Promise<{ name?: string }[]> }) | undefined;
    void idb?.databases?.().then((dbs) => dbs.forEach((d) => d.name && idb.deleteDatabase(d.name))).catch(() => {});
    // Drop old SW caches so next load gets fresh shell + data path
    void window.caches?.keys?.().then((keys) =>
      Promise.all(keys.map((k) => window.caches.delete(k))),
    ).catch(() => {});
  } catch {
    /* storage unavailable — ignore */
  }
}

export function hydrate() {
  if (typeof window === "undefined") return;
  purgeLocalCacheOnce();
  try {
    // Always start content empty — live layer is the only source of truth
    const base = buildInitial();
    const raw = window.localStorage.getItem(PERSIST_KEY);
    const data = raw ? (JSON.parse(raw) as Partial<AppState>) : {};

    state = {
      ...base,
      // UI prefs only
      sidebarCollapsed:
        typeof data.sidebarCollapsed === "boolean" ? data.sidebarCollapsed : base.sidebarCollapsed,
      locale: data.locale ?? base.locale,
      currency: data.currency ?? base.currency,
      planPrices: data.planPrices ?? base.planPrices,
      nativeLang:
        typeof data.nativeLang === "string" &&
        ["en", "te", "hi", "ta", "kn", "ml", "mr", "gu", "pa", "bn", "or", "ur"].includes(data.nativeLang)
          ? (data.nativeLang as NativeLangId)
          : base.nativeLang,
      autoTranslate: typeof data.autoTranslate === "boolean" ? data.autoTranslate : false,
      mobileConfig: mergeMobileConfig(defaultMobileConfig(), data.mobileConfig),
      feedPromo: mergeFeedPromo(defaultFeedPromo(), data.feedPromo),
      recentSearches: Array.isArray(data.recentSearches) ? data.recentSearches.slice(0, 12) : [],
      bookmarks:
        data.bookmarks && typeof data.bookmarks === "object"
          ? (data.bookmarks as AppState["bookmarks"])
          : {},
      compare: Array.isArray(data.compare) ? data.compare : [],
      // Never restore content / identity from disk
      posts: [],
      products: [],
      businesses: [],
      events: [],
      communities: [],
      courses: [],
      rfqs: [],
      suggestions: [],
      notifications: [],
      authUser: null,
      userProfile: defaultUserProfile(),
      userBusiness: defaultUserBusiness(),
      joined: {},
      registered: {},
      eventInterested: {},
      enrolled: {},
      conn: {},
      conv: {},
      convOrder: [],
      threads: {},
      activeConvId: "",
      messenger: { launcherOpen: false, windows: [] },
      live: false,
      hydrated: {},
      online: typeof navigator !== "undefined" ? navigator.onLine : true,
    };
    emit(false);
  } catch {
    state = buildInitial();
    emit(false);
  }
}

/**
 * Subscribe to the store with a selector.
 *
 * Critical for React 18/19: getSnapshot / getServerSnapshot must return a
 * stable reference when the underlying store has not changed. Selectors that
 * allocate (`.filter()`, `computeBusinessMetrics()`, etc.) would otherwise
 * infinite-loop with "getServerSnapshot should be cached".
 *
 * Cache key = current `state` object identity (we replace `state` on every set).
 */
export function useStore<T>(selector: (s: AppState) => T): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;

  const cacheRef = useRef<{
    state: AppState | null;
    selected: T;
    hasSelected: boolean;
    serverSelected: T;
    hasServer: boolean;
  }>({
    state: null,
    selected: undefined as T,
    hasSelected: false,
    serverSelected: undefined as T,
    hasServer: false,
  });

  const getSnapshot = useCallback(() => {
    const cache = cacheRef.current;
    // Same store revision → return previous selection (even if selector would allocate).
    if (cache.hasSelected && cache.state === state) {
      return cache.selected;
    }
    const selected = selectorRef.current(state);
    cache.state = state;
    cache.selected = selected;
    cache.hasSelected = true;
    return selected;
  }, []);

  const getServerSnapshot = useCallback(() => {
    const cache = cacheRef.current;
    if (!cache.hasServer) {
      cache.serverSelected = selectorRef.current(initialState);
      cache.hasServer = true;
    }
    return cache.serverSelected;
  }, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/* ---------------------------------------------------------------------------
   Toasts
--------------------------------------------------------------------------- */

/* Track auto-dismiss timers so dismissToast / unmount never leaves dangling timers. */
const toastTimers = new Map<string, number>();

/**
 * Last line of defence against an infrastructure name reaching a customer.
 *
 * Our own copy no longer names the backend vendor, but plenty of toasts show
 * `error.message` straight from the client library, and those strings are the
 * vendor's: "Supabase Auth server", "Supabase Client is configured with…". They
 * surface only on rare failure paths, which is exactly why they would never be caught
 * in review — and a failure is the worst moment to show someone the plumbing.
 *
 * Sanitising at the single point where every message becomes visible is the only
 * placement that cannot be forgotten at a call site. Word-boundary matched and
 * case-preserving, so an error that is nothing but the vendor name still reads as a
 * sentence rather than turning into an empty string.
 */
function scrubVendor(msg: string): string {
  if (!/supabase/i.test(msg)) return msg;
  return msg
    .replace(/\bSupabase\b/g, "the service")
    .replace(/\bsupabase\b/g, "the service")
    // "the service the service Auth" reads worse than the original.
    .replace(/\bthe service\s+the service\b/gi, "the service")
    .replace(/^the service\b/, "The service");
}

export function toast(msg: string, tone: Toast["tone"] = "success") {
  const id = uid("t");
  const safe = scrubVendor(msg);
  set(
    (s) => ({
      ...s,
      /* Cap queue so rapid toasts cannot grow unbounded (memory). */
      toasts: [...s.toasts, { id, msg: safe, tone }].slice(-3),
    }),
    false,
  );
  if (typeof window !== "undefined") {
    // PWA-only tick for important toast tones (no-op in browser tab)
    if (tone === "success") haptic("success");
    else if (tone === "danger") haptic("error");
    else if (tone === "ai") haptic("pull");
    // Soft premium chime — non-blocking, volume-capped
    void import("./toast-sound").then((m) => m.playToastSound(tone)).catch(() => {});
    /* Lifetime + exit choreography live on <ToastIsland /> so leave motion
       always runs. Keep a safety timer only as a backstop. */
    const prev = toastTimers.get(id);
    if (prev) window.clearTimeout(prev);
    const timer = window.setTimeout(() => {
      toastTimers.delete(id);
      set((s) => ({ ...s, toasts: s.toasts.filter((t) => t.id !== id) }), false);
    }, 5200);
    toastTimers.set(id, timer);
  }
}

export function dismissToast(id: string) {
  const timer = toastTimers.get(id);
  if (timer && typeof window !== "undefined") window.clearTimeout(timer);
  toastTimers.delete(id);
  set((s) => ({ ...s, toasts: s.toasts.filter((t) => t.id !== id) }), false);
}

/* ---------------------------------------------------------------------------
   Feed actions
--------------------------------------------------------------------------- */

async function syncReaction(postId: string, reaction: Reaction | null) {
  const sb = supabase;
  const userId = state.authUser?.id;
  if (!sb) return;
  if (!userId) {
    toast("Sign in to react to posts", "info");
    return;
  }
  // Local optimistic ids are short (uid("p…")); real rows are UUIDs.
  if (!/^[0-9a-f-]{36}$/i.test(postId)) {
    toast("This post is not saved yet — try again in a moment", "info");
    return;
  }
  try {
    if (!reaction) {
      const { error } = await sb
        .from("reactions")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", userId);
      if (error) {
        toast(error.message || "Could not remove reaction", "danger");
        return;
      }
    } else {
      const { error } = await sb.from("reactions").upsert(
        { post_id: postId, user_id: userId, reaction },
        { onConflict: "post_id,user_id" },
      );
      if (error) {
        // Some projects lack the unique constraint name Supabase expects — try delete+insert.
        await sb.from("reactions").delete().eq("post_id", postId).eq("user_id", userId);
        const ins = await sb.from("reactions").insert({
          post_id: postId,
          user_id: userId,
          reaction,
        });
        if (ins.error) {
          toast(ins.error.message || error.message || "Could not save reaction", "danger");
          return;
        }
      }
    }
  } catch {
    toast("Could not save reaction — check your connection", "danger");
  }
}

function meReactor() {
  const u = state.authUser;
  const p = state.userProfile;
  return {
    userId: u?.id || "local",
    name: p.name || u?.name || "You",
    avatarUrl: p.avatarUrl || undefined,
  };
}

export function toggleLike(id: string) {
  haptic("medium");
  if (!state.authUser?.id) {
    toast("Sign in to react to posts", "info");
    return;
  }
  let next: Reaction | null = "like";
  const me = meReactor();
  updatePost(id, (p) => {
    if (p.liked && (p.reaction ?? "like") === "like") {
      next = null;
      return applyLocalReactionChange(p, null, me);
    }
    // Switching from another reaction, or first-time like
    next = "like";
    return applyLocalReactionChange(p, "like", me);
  });
  void syncReaction(id, next);
}

/* Professional reactions — Like, Celebrate, Support, Insightful, Interested. */
export function setReaction(id: string, r: Reaction) {
  haptic("medium");
  if (!state.authUser?.id) {
    toast("Sign in to react to posts", "info");
    return;
  }
  let next: Reaction | null = r;
  const me = meReactor();
  updatePost(id, (p) => {
    if (p.reaction === r && p.liked) {
      next = null;
      return applyLocalReactionChange(p, null, me);
    }
    next = r;
    return applyLocalReactionChange(p, r, me);
  });
  void syncReaction(id, next);
}

export function addComment(id: string, text: string) {
  const t = text.trim();
  if (!t) return;
  const author = {
    name: state.userProfile.name || state.authUser?.name || "Member",
    role: state.userProfile.role || "",
    company: state.userProfile.company || "",
    city: state.userProfile.city || "",
    verified: state.userProfile.verified === true,
    trust: state.userProfile.trust,
    avatarUrl: state.userProfile.avatarUrl || undefined,
  };
  const localId = uid("c");
  updatePost(id, (p) => ({
    ...p,
    comments: p.comments + 1,
    commentList: [...p.commentList, { id: localId, author, text: t, time: "now" }],
  }));
  void persistCommentToSupabase(id, t, localId);
}

async function persistCommentToSupabase(postId: string, text: string, localId: string) {
  const sb = supabase;
  const userId = state.authUser?.id;
  if (!sb || !userId) return;
  // Only real UUID posts exist remotely
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return;
  try {
    const { data } = await sb
      .from("comments")
      .insert({ post_id: postId, author_id: userId, text })
      .select("id")
      .single();
    if (data?.id) {
      updatePost(postId, (p) => ({
        ...p,
        commentList: p.commentList.map((c) =>
          c.id === localId ? { ...c, id: String(data.id) } : c,
        ),
      }));
    }
  } catch {
    /* offline */
  }
}

export function toggleSave(id: string) {
  haptic("selection");
  let nowSaved = false;
  updatePost(id, (p) => {
    nowSaved = !p.saved;
    return { ...p, saved: !p.saved };
  });
  toast(nowSaved ? "Saved to your bookmarks" : "Removed from bookmarks", "info");
  void persistSavedEntity(id, nowSaved);
}

async function persistSavedEntity(postId: string, on: boolean) {
  const sb = supabase;
  const userId = state.authUser?.id;
  if (!sb || !userId || !/^[0-9a-f-]{36}$/i.test(postId)) return;
  try {
    if (on) {
      await sb.from("saved_entities").upsert({
        user_id: userId,
        entity_type: "post",
        entity_id: postId,
      });
    } else {
      await sb
        .from("saved_entities")
        .delete()
        .eq("user_id", userId)
        .eq("entity_type", "post")
        .eq("entity_id", postId);
    }
  } catch {
    /* offline */
  }
}

export function sharePost(id: string) {
  updatePost(id, (p) => ({ ...p, shares: p.shares + 1 }));
  toast("Post link copied to clipboard", "info");
  void persistShareToSupabase(id);
}

/** Remove a post from the feed + Supabase (author or admin via RLS) + cloud media. */
export async function deletePost(id: string): Promise<boolean> {
  const post = state.posts.find((p) => p.id === id);
  if (!post) return false;

  const meId = state.authUser?.id;
  const isOwner =
    (!!meId && !!post.authorId && post.authorId === meId) ||
    (!!state.authUser?.name && post.author.name === state.authUser.name);
  if (!isOwner && meId) {
    // Still allow attempt if RLS permits (admin); otherwise block optimistic UI for strangers.
  }

  // Local media URLs (optimistic) — remote delete also loads post_media from DB
  const localMediaUrls =
    post.attachment?.type === "media" && Array.isArray(post.attachment.items)
      ? post.attachment.items.map((i) => i.url).filter(Boolean)
      : [];

  // Optimistic remove
  set((s) => ({
    ...s,
    posts: s.posts.filter((p) => p.id !== id),
    viewer:
      s.viewer.postId === id
        ? { ...s.viewer, open: false, postId: null, post: null }
        : s.viewer,
  }));

  const { deletePostRemote } = await import("./moderation");
  const { error } = await deletePostRemote(id);
  if (error) {
    // Restore if remote delete failed
    if (post) {
      set((s) => ({
        ...s,
        posts: s.posts.some((p) => p.id === id) ? s.posts : [post, ...s.posts],
      }));
    }
    toast(`Could not delete: ${error}`, "danger");
    return false;
  }

  // Extra safety for local-only posts / if remote had no post_media rows yet
  if (localMediaUrls.length) {
    void import("./storage-cleanup").then(({ purgeMediaUrls }) => purgeMediaUrls(localMediaUrls));
  }

  toast("Post deleted", "info");
  return true;
}

export type EditPostPatch = {
  text: string;
  visibility?: Visibility;
  /** Requirement (RFQ) fields — ignored for other kinds */
  qty?: string;
  budget?: string;
  city?: string;
  category?: string;
};

/**
 * Author edit — Facebook / LinkedIn / X style.
 * Updates local feed immediately, stamps editedAt, syncs to Supabase (posts.edited_at).
 */
export async function editPost(id: string, patch: EditPostPatch): Promise<boolean> {
  const post = state.posts.find((p) => p.id === id);
  if (!post) {
    toast("Post not found", "danger");
    return false;
  }
  const meId = state.authUser?.id;
  if (!meId || !post.authorId || post.authorId !== meId) {
    toast("You can only edit your own posts", "danger");
    return false;
  }

  const text = patch.text.trim();
  if (!text && post.kind !== "poll") {
    // Media-only posts may have empty-ish text; allow single space from composer history
    if (!(post.attachment?.type === "media")) {
      toast("Write something before saving", "info");
      return false;
    }
  }

  const editedAt = new Date().toISOString();
  const visibility = patch.visibility ?? post.visibility ?? "public";

  updatePost(id, (p) => {
    let next: FeedPost = {
      ...p,
      text: text || p.text,
      visibility,
      editedAt,
    };

    if (p.kind === "requirement" && p.attachment?.type === "rfq") {
      next = {
        ...next,
        attachment: {
          ...p.attachment,
          qty: (patch.qty ?? p.attachment.qty)?.trim() || p.attachment.qty,
          budget: (patch.budget ?? p.attachment.budget)?.trim() || p.attachment.budget,
          city: (patch.city ?? p.attachment.city)?.trim() || p.attachment.city,
          category: (patch.category ?? p.attachment.category)?.trim() || p.attachment.category,
        },
      };
    }

    if (p.kind === "poll" && p.poll) {
      next = {
        ...next,
        poll: { ...p.poll, question: text || p.poll.question },
        text: text || p.text,
      };
    }

    return next;
  });

  // Keep viewer snapshot in sync if open on this post
  if (state.viewer.postId === id && state.viewer.post) {
    set((s) => {
      const live = s.posts.find((p) => p.id === id);
      return live
        ? { ...s, viewer: { ...s.viewer, post: live } }
        : s;
    }, false);
  }

  toast("Post updated", "success");

  const sb = supabase;
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) {
    // Local-only id — stay optimistic until cloud id exists
    return true;
  }

  try {
    const { error } = await sb
      .from("posts")
      .update({
        text: text || " ",
        visibility,
        edited_at: editedAt,
      })
      .eq("id", id)
      .eq("author_id", meId);

    if (error) {
      toast(error.message || "Could not save changes", "danger");
      return false;
    }

    // Sync linked RFQ when requirement fields change
    const live = state.posts.find((p) => p.id === id);
    const rfqId =
      live?.attachment?.type === "rfq" ? live.attachment.rfqId : undefined;
    if (live?.kind === "requirement" && rfqId && /^[0-9a-f-]{36}$/i.test(rfqId)) {
      const att = live.attachment!.type === "rfq" ? live.attachment : null;
      await sb
        .from("rfqs")
        .update({
          title: text || "Requirement",
          category: att?.category || "General",
          city: att?.city || null,
          budget: att?.budget && att.budget !== "—" ? att.budget : null,
          quantity: att?.qty && att.qty !== "—" ? att.qty : null,
        })
        .eq("id", rfqId)
        .eq("buyer_id", meId);

      set((s) => ({
        ...s,
        rfqs: s.rfqs.map((r) =>
          r.id === rfqId
            ? {
                ...r,
                title: text || r.title,
                category: att?.category || r.category,
                city: att?.city || r.city,
                budget: att?.budget || r.budget,
                quantity: att?.qty && att.qty !== "—" ? att.qty : r.quantity,
              }
            : r,
        ),
      }), false);
    }

    // Poll question lives on post_polls
    if (live?.kind === "poll" && text) {
      await sb.from("post_polls").update({ question: text }).eq("post_id", id);
    }
  } catch {
    toast("Could not save changes — check your connection", "danger");
  }

  return true;
}

async function persistShareToSupabase(postId: string) {
  const sb = supabase;
  const userId = state.authUser?.id;
  if (!sb || !userId || !/^[0-9a-f-]{36}$/i.test(postId)) return;
  try {
    await sb.from("shares").insert({ post_id: postId, user_id: userId, channel: "copy" });
  } catch {
    /* offline */
  }
}

/** Normalize legacy `voted` number into `myVotes` array. */
export function pollMyVotes(poll: Poll): number[] {
  if (Array.isArray(poll.myVotes)) return poll.myVotes;
  if (typeof poll.voted === "number") return [poll.voted];
  return [];
}

/**
 * Vote on a poll option.
 * - Single-select: pick an option; picking another changes the vote.
 * - Multi-select: toggle options on/off independently.
 */
export function votePoll(postId: string, optionIndex: number) {
  const post = state.posts.find((p) => p.id === postId);
  if (!post?.poll) return;
  if (!state.authUser?.id) {
    toast("Sign in to vote on polls", "info");
    return;
  }

  const poll = post.poll;
  const opts = poll.options;
  if (optionIndex < 0 || optionIndex >= opts.length) return;

  const allowMultiple = !!poll.allowMultiple;
  const prev = pollMyVotes(poll);
  const already = prev.includes(optionIndex);
  const optionId = opts[optionIndex]?.id;

  let nextVotes: number[];
  let nextOptions = opts.map((o) => ({ ...o }));

  if (allowMultiple) {
    if (already) {
      nextVotes = prev.filter((i) => i !== optionIndex);
      nextOptions[optionIndex] = {
        ...nextOptions[optionIndex],
        votes: Math.max(0, nextOptions[optionIndex].votes - 1),
      };
    } else {
      nextVotes = [...prev, optionIndex].sort((a, b) => a - b);
      nextOptions[optionIndex] = {
        ...nextOptions[optionIndex],
        votes: nextOptions[optionIndex].votes + 1,
      };
    }
  } else {
    // Single: change vote — remove previous counts, apply new
    if (already && prev.length === 1) {
      // Re-tap same option keeps selection (no unvote on single — clearer UX)
      return;
    }
    for (const i of prev) {
      if (nextOptions[i]) {
        nextOptions[i] = { ...nextOptions[i], votes: Math.max(0, nextOptions[i].votes - 1) };
      }
    }
    nextVotes = [optionIndex];
    nextOptions[optionIndex] = {
      ...nextOptions[optionIndex],
      votes: nextOptions[optionIndex].votes + 1,
    };
  }

  updatePost(postId, (p) => {
    if (!p.poll) return p;
    return {
      ...p,
      poll: {
        ...p.poll,
        allowMultiple,
        myVotes: nextVotes,
        voted: nextVotes[0],
        options: nextOptions,
      },
    };
  });

  // Persist when we have real option UUIDs (post saved to Supabase)
  if (optionId && !postId.startsWith("p_")) {
    const prevIds = prev
      .map((i) => opts[i]?.id)
      .filter((x): x is string => !!x);
    void import("./polls").then(({ persistPollVote }) =>
      persistPollVote({
        postId,
        optionId,
        allowMultiple,
        select: allowMultiple ? !already : true,
        previousOptionIds: prevIds,
      }).then((r) => {
        if (r.error) toast(r.error, "danger");
      }),
    );
  }
}

/* ---------------------------------------------------------------------------
   Composer / create
--------------------------------------------------------------------------- */

/**
 * Opens a focused create sheet and closes the generic composer.
 *
 * Mutually exclusive with the composer on purpose: two stacked modals is how you get a
 * dialog nobody can dismiss, and there is no case where both belong on screen.
 */
export function openCreateSheet(
  kind: "requirement" | "product" | "community" | "event",
  opts?: { communityId?: string; prefill?: CreatePrefill },
) {
  /* Requirements and products are published as a business too. Creating a
     community is how somebody with nothing yet gets started, so it is not
     gated — locking that would leave a new member with no way forward. */
  if (kind !== "community" && !canPostNow()) {
    /* Keep the request, gate second. Losing it here is invisible until the
       member comes back from completing their profile to an empty form. */
    set(
      (s) => ({
        ...s,
        pendingCreate: { kind, communityId: opts?.communityId, prefill: opts?.prefill },
      }),
      false,
    );
    openProfileGate();
    return;
  }
  haptic("selection");
  set(
    (s) => ({
      ...s,
      composer: { ...s.composer, open: false },
      createSheet: { kind, communityId: opts?.communityId, prefill: opts?.prefill },
      createMenu: false,
    }),
    false,
  );
}

export function closeCreateSheet() {
  set((s) => ({ ...s, createSheet: { kind: null } }), false);
}

/**
 * Types that are no longer "a post with extra fields" and have their own sheet.
 *
 * Kept as a redirect rather than removed from CreateType because openComposer has ~30
 * call sites — the marketplace, the CRM, the business workspace, the communities
 * screen, the create menu. Fixing them one by one guarantees one gets missed and
 * quietly reopens the old inline flow, so the redirect lives here where every caller
 * passes through it.
 */
const SHEET_TYPES = new Set<CreateType>(["requirement", "product", "community", "event"]);

export function openComposer(
  type: CreateType = "update",
  opts?: { communityId?: string },
) {
  /*
    One gate, checked at the door.

    Every way into the composer — sidebar Create, the topbar, the feed box, a
    rail CTA, a community page — comes through here, so the check belongs here
    rather than repeated at each button. The database enforces the rule either
    way (migration 0119); this is what turns a rejected insert into a dialog
    that says which field is missing and links to it.
  */
  if (!canPostNow()) {
    openProfileGate();
    return;
  }
  if (SHEET_TYPES.has(type)) {
    openCreateSheet(type as "requirement" | "product" | "community" | "event", opts);
    return;
  }
  haptic("selection");
  set(
    (s) => ({
      ...s,
      composer: { open: true, type, communityId: opts?.communityId },
      createMenu: false,
    }),
    false,
  );
}

export function closeComposer() {
  set((s) => ({ ...s, composer: { ...s.composer, open: false } }), false);
}

/* App Shell — command palette (⌘K) and the create quick-menu. */
/**
 * May this member post right now?
 *
 * Optimistic until the check has run: a member should never be stopped because
 * a background call has not returned yet. The database is the real gate, so
 * the cost of guessing wrong here is a dialog a moment later, not a bad post.
 */
export function canPostNow(): boolean {
  const g = state.postGate;
  return !g.checked || g.complete;
}

export function openProfileGate() {
  haptic("warning");
  set((s) => ({ ...s, profileGateOpen: true }), false);
}

export function closeProfileGate() {
  /* Deliberately does NOT clear pendingCreate — refreshPostGate calls this on
     its way to reopening the sheet, and clearing here would delete the request
     it is about to replay. Dismissal is handled by dismissProfileGate. */
  set((s) => ({ ...s, profileGateOpen: false }), false);
}

/**
 * Closed without finishing.
 *
 * Forgetting the request matters: completing a profile days later and having a
 * requirement form appear unbidden, holding a sentence you no longer remember
 * typing, is worse than having to type it again.
 */
export function dismissProfileGate() {
  set((s) => ({ ...s, profileGateOpen: false, pendingCreate: null }), false);
}

/** Re-read the gate — after saving the business, or on sign-in. */
export async function refreshPostGate(): Promise<PostGate> {
  const gate = await fetchPostGate();
  set((s) => ({ ...s, postGate: gate }), false);

  /* Profile now complete and something was interrupted — pick it back up,
     carrying whatever it was holding. */
  const pending = state.pendingCreate;
  if (gate.complete && pending) {
    set((s) => ({ ...s, pendingCreate: null }), false);
    closeProfileGate();
    openCreateSheet(pending.kind, {
      communityId: pending.communityId,
      prefill: pending.prefill,
    });
  }

  return gate;
}

export function openPalette() {
  set((s) => ({ ...s, paletteOpen: true }), false);
}

export function closePalette() {
  set((s) => ({ ...s, paletteOpen: false }), false);
}

export function addRecentSearch(q: string) {
  const t = q.trim();
  if (!t) return;
  set((s) => ({
    ...s,
    recentSearches: [t, ...s.recentSearches.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8),
  }));
}

export function clearRecentSearches() {
  set((s) => ({ ...s, recentSearches: [] }));
}

export function openCreateMenu() {
  haptic("medium");
  set((s) => ({ ...s, createMenu: true }), false);
}

export function closeCreateMenu() {
  set((s) => ({ ...s, createMenu: false }), false);
}

/* Fullscreen media viewer / lightbox (optional feed post sidebar). */
export function openViewer(
  items: MediaItem[],
  index = 0,
  opts?: { postId?: string | null; post?: FeedPost | null },
) {
  if (items.length === 0) return;
  const safe = Math.max(0, Math.min(items.length - 1, index));
  set(
    (s) => {
      const postId = opts?.postId ?? opts?.post?.id ?? null;
      const fromFeed = postId ? (s.posts.find((p) => p.id === postId) ?? null) : null;
      const post = opts?.post ?? fromFeed;
      return {
        ...s,
        viewer: {
          open: true,
          items,
          index: safe,
          postId,
          post,
        },
      };
    },
    false,
  );
}

export function closeViewer() {
  set(
    (s) => ({
      ...s,
      viewer: { ...s.viewer, open: false, postId: null, post: null },
    }),
    false,
  );
}

export function viewerGo(index: number) {
  set((s) => {
    const n = s.viewer.items.length;
    if (n === 0) return s;
    return { ...s, viewer: { ...s.viewer, index: ((index % n) + n) % n } };
  }, false);
}

export type CreatePayload = {
  type: CreateType;
  text?: string;
  /**
   * Publish as this business instead of as yourself.
   *
   * author_id stays the real person so deletion and moderation still have someone
   * accountable; this only changes the byline and puts the post into that
   * business's followers' feeds. RLS independently requires the author to manage
   * the business, so the UI switch is a convenience and not the control.
   */
  postAsBusinessId?: string | null;
  // requirement (RFQ)
  qty?: string;
  budget?: string;
  city?: string;
  category?: string;
  deadline?: string;
  /* ---- The four-form model (migration 0146). Mirrors mobile s createRfqRow. ---- */
  /** Which of the two "I need" forms produced this. */
  rfqKind?: "product" | "service";
  /** now | this_week | this_month | flexible */
  neededWhen?: string | null;
  /** Service requirements only: once | weekly | monthly | yearly */
  frequency?: string | null;
  /** onsite | remote | hybrid — shares products.delivery_mode vocabulary. */
  deliveryMode?: string | null;
  /** Product requirements only: where it ships to. */
  deliverTo?: string | null;
  // poll — 2–6 options
  pollOptions?: string[];
  /** When true, voters can select multiple options. */
  pollAllowMultiple?: boolean;
  // event (full)
  title?: string;
  date?: string;
  time?: string;
  mode?: "Online" | "In-person";
  venue?: string;
  price?: string;
  capacity?: string;
  about?: string;
  /** Post this event into a community (community-scoped event). */
  eventCommunityId?: string;
  // product
  unit?: string;
  moq?: string;
  // community create
  name?: string;
  blurb?: string;
  /** Where the community belongs — asked at creation, stored on the row. */
  state?: string;
  district?: string;
  /** Which joined communities this post goes to. Empty = network only. */
  communityIds?: string[];
  /** "all" joined communities, or only selected ids */
  communityScope?: "all" | "selected" | "none";
  // achievement
  achievementLabel?: string;
  // all post-like types
  visibility?: Visibility;
  media?: PostMediaItem[];
};

/**
 * Which plan features each create type spends.
 *
 * Feed posts charge twice on purpose: the monthly `social.posts` allowance, and
 * the on/off flag for that specific kind — which is what lets a plan say "you
 * may post, but not polls". Requirements are not in the post-kind set; RFQs are
 * their own action with their own allowance.
 */
const CREATE_FEATURE: Partial<Record<CreateType, string[]>> = {
  update: ["post.update", "social.posts"],
  question: ["post.question", "social.posts"],
  achievement: ["post.achievement", "social.posts"],
  poll: ["post.poll", "social.posts"],
  requirement: ["rfq.create"],
  event: ["events.create"],
  product: ["business.catalogue"],
  community: ["communities.create"],
};

/**
 * Which surface switch each create type needs, when it needs one.
 *
 * Kept apart from CREATE_FEATURE because the two are enforced differently. A
 * plan feature is a quota, and the platform's `warn` mode deliberately lets a
 * quota denial through rather than losing someone's work. A surface is not a
 * quota — it says the section is not available — so it is checked on its own
 * and refuses in every mode.
 */
const CREATE_SURFACE: Partial<Record<CreateType, { keys: string[]; noun: string }>> = {
  requirement: { keys: ["surface.requirements"], noun: "Requirements" },
  /* Both, because posting is a child of the section it fills — a listing made
     while Products is hidden would land where nobody can reach it. Same rule in
     `surfacesOf()` and in `product_posting_enabled()` on the server. */
  product: { keys: ["surface.products", "product.create"], noun: "Product posting" },
};

/** Attaching media is gated separately — video and documents cost real money. */
export const MEDIA_FEATURE: Record<"image" | "video" | "doc", string> = {
  image: "post.media.image",
  video: "post.media.video",
  doc: "post.media.doc",
};

/**
 * Ask the server before the optimistic update runs.
 *
 * The DB triggers are the real enforcement — this exists because every create
 * path here writes to local state and toasts success *before* the row reaches
 * Postgres. Without a pre-flight the user would see "Event created 🎉" and then
 * have it silently vanish on the next refresh. Only a hard denial stops the
 * flow; in warn mode the platform has explicitly decided not to block.
 */
async function preflightCreate(type: CreateType): Promise<boolean> {
  if (!supabase) return true;

  // Surface first, and without the mode escape hatch. Reaching this point with
  // the switch off means a stale tab or an old build — the menu hides the tile.
  const surface = CREATE_SURFACE[type];
  if (surface) {
    try {
      const { checkFeature } = await import("@/lib/entitlements");
      const results = await Promise.all(surface.keys.map((k) => checkFeature(k, 0)));
      if (results.some((r) => !r.allowed && r.reason === "not_in_plan")) {
        toast(`${surface.noun} isn't available right now`, "danger");
        return false;
      }
    } catch {
      /* A failed check must never block a legitimate write; the trigger guards. */
    }
  }

  const features = CREATE_FEATURE[type];
  if (!features?.length) return true;
  try {
    const { checkFeature, featureLabel } = await import("@/lib/entitlements");
    // Boolean kind flags are checked with amount 0 so the question is "may I?"
    // rather than "is there one left?" — only the allowance features count down.
    const results = await Promise.all(
      features.map(async (f) => ({ feature: f, res: await checkFeature(f, f.startsWith("post.") ? 0 : 1) })),
    );
    const blocked = results.find((r) => !r.res.allowed && r.res.mode === "hard");
    if (!blocked) return true;
    toast(
      blocked.res.reason === "not_in_plan"
        ? `${featureLabel(blocked.feature)} isn't included on your plan — upgrade to continue`
        : `You've used all ${blocked.res.limit ?? "your"} ${featureLabel(blocked.feature)} this month`,
      "danger",
    );
    return false;
  } catch {
    // A failed check must never block a legitimate write; the trigger still guards.
    return true;
  }
}

export async function submitCreate(payload: CreatePayload): Promise<void> {
  haptic("success");
  // Writes require a real Supabase session — RLS ties author_id to auth.uid().
  // Without one, nothing would persist, so send the user to sign in instead of
  // faking a local-only "success" that disappears on refresh.
  if (supabase && !state.authUser) {
    toast("Sign in to publish — your post won't save otherwise", "danger");
    set((s) => ({ ...s, composer: { ...s.composer, open: false } }), false);
    if (typeof window !== "undefined") window.location.assign("/login");
    return;
  }
  if (!(await preflightCreate(payload.type))) {
    set((s) => ({ ...s, composer: { ...s.composer, open: false } }), false);
    closeCreateSheet();
    return;
  }
  const { type } = payload;
  const profile = state.userProfile;
  const biz = state.userBusiness;

  if (type === "event") {
    const localId = uid("e");
    const raw = (payload.date || "").trim();
    let day = "—";
    let month = "";
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        day = String(d.getDate()).padStart(2, "0");
        month = d.toLocaleString("en-US", { month: "short" });
      }
    } else {
      const parts = raw.split(/\s+/);
      if (parts[0]) day = parts[0].padStart(2, "0");
      if (parts[1]) month = parts[1].slice(0, 3);
    }
    const mode = payload.mode || "In-person";
    const title = payload.title?.trim() || "New business event";
    let startsAt: string | undefined;
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const t = (payload.time || "10:00").trim().slice(0, 5);
      const d = new Date(`${raw.slice(0, 10)}T${/^\d{1,2}:\d{2}$/.test(t) ? t : "10:00"}:00`);
      if (!Number.isNaN(d.getTime())) {
        startsAt = d.toISOString();
        day = String(d.getDate()).padStart(2, "0");
        month = d.toLocaleString("en-US", { month: "short" });
      }
    }
    const optimistic: EventItem = {
      id: localId,
      day,
      month,
      title,
      host: biz.name || profile.company || "Host",
      hostId: state.authUser?.id,
      mode,
      city: mode === "Online" ? undefined : payload.city?.trim() || profile.city || undefined,
      attendees: "1",
      attendeeCount: 1,
      time: payload.time?.trim() || undefined,
      timezone: "IST",
      venue: mode === "Online" ? undefined : payload.venue?.trim() || undefined,
      price: payload.price?.trim() || "Free",
      capacity: payload.capacity?.trim() || undefined,
      seatsLeft: payload.capacity?.trim() || undefined,
      category: payload.category?.trim() || "Meetup",
      about: payload.about?.trim() || payload.text?.trim() || undefined,
      startsAt,
      communityId: payload.eventCommunityId || undefined,
    };
    set((s) => ({
      ...s,
      events: [optimistic, ...s.events],
      registered: { ...s.registered, [localId]: true },
    }));
    toast("Event created — you're hosting 🎉");
    void persistEventToSupabase(payload, localId);
    return;
  }

  if (type === "product") {
    const id = uid("pr");
    set((s) => {
      const metrics = computeBusinessMetrics(s);
      return {
        ...s,
        products: [
          {
            id,
            title: payload.title?.trim() || "New product",
            price: payload.price?.trim() || "₹0",
            unit: payload.unit?.trim() || "",
            moq: payload.moq?.trim() || "MOQ 1",
            seller: biz.name || profile.company || "Seller",
            city: payload.city?.trim() || biz.city || profile.city || "",
            rating: 0,
            response: metrics.responseLabel === "No data yet" ? "—" : metrics.responseLabel,
            grad: "from-sky-500/25 to-indigo-500/25",
            icon: "box",
          },
          ...s.products,
        ],
      };
    });
    toast("Product added to your catalogue");
    void persistProductToSupabase(payload);
    return;
  }

  if (type === "community" && payload.name?.trim()) {
    // Create a new community — use a stable slug for /community/[slug] links.
    const localId = uid("cm");
    const name = payload.name.trim();
    const uidSuffix = (state.authUser?.id || localId).slice(0, 6);
    const slug = `${slugify(name)}-${uidSuffix}`;
    set((s) => ({
      ...s,
      communities: [
        {
          id: localId,
          slug,
          name,
          members: "1",
          category: payload.category?.trim() || "Business",
          activity: "Just created",
          joined: true,
          grad: "from-brand/30 to-ai/30",
          blurb: payload.blurb?.trim() || payload.text?.trim() || "",
          ownerId: state.authUser?.id,
          membership: "Public",
          state: payload.state?.trim() || undefined,
          district: payload.district?.trim() || undefined,
          location: payload.district?.trim() || payload.state?.trim() || undefined,
        },
        ...s.communities,
      ],
      joined: { ...s.joined, [localId]: true },
    }));
    toast("Community created — you're the first member");
    void persistCommunityToSupabase(payload, { localId, slug });
    // If they also wrote a first post, continue as feed post into this community
    if (!payload.text?.trim() && !(payload.media?.length)) return;
  }

  // Post-like types (update / question / achievement / requirement / poll / community post)
  const localId = uid("p");
  const author: Person = {
    id: state.authUser?.id,
    name: profile.name || state.authUser?.name || "Member",
    role: profile.role || "",
    company: profile.company || biz.name || "",
    city: profile.city || "",
    verified: profile.verified === true,
    trust: profile.trust,
    avatarUrl: profile.avatarUrl || undefined,
    handle: profile.handle || undefined,
  };

  const mediaItems = payload.media ?? [];
  const mediaAttachment =
    mediaItems.length > 0
      ? {
          type: "media" as const,
          label: mediaItems.map((m) => m.label || m.kind).join(", ") || "Media",
          grad: "from-sky-500/30 via-indigo-500/25 to-purple-500/30",
          items: mediaItems,
        }
      : undefined;

  // Resolve community targets for the post
  let targetCommunityIds: string[] = [];
  if (payload.communityScope === "all") {
    targetCommunityIds = Object.entries(state.joined)
      .filter(([, j]) => j)
      .map(([id]) => id);
  } else if (payload.communityScope === "selected" && payload.communityIds?.length) {
    targetCommunityIds = payload.communityIds;
  }

  const communityNames = targetCommunityIds
    .map((id) => state.communities.find((c) => c.id === id)?.name)
    .filter(Boolean) as string[];

  let postText = payload.text?.trim() || "";
  if (type === "achievement" && payload.achievementLabel?.trim()) {
    postText = payload.achievementLabel.trim() + (postText ? `\n\n${postText}` : "");
  }
  if (communityNames.length > 0) {
    postText =
      postText +
      (postText ? "\n\n" : "") +
      `Posted in: ${communityNames.join(", ")}`;
  }

  const post: FeedPost = {
    id: localId,
    author,
    authorId: state.authUser?.id,
    time: "now",
    kind:
      type === "poll"
        ? "poll"
        : type === "question"
          ? "question"
          : type === "achievement"
            ? "achievement"
            : type === "requirement"
              ? "requirement"
              : "update",
    text: postText,
    likes: 0,
    comments: 0,
    shares: 0,
    liked: false,
    saved: false,
    visibility: payload.visibility ?? "public",
    commentList: [],
    attachment: mediaAttachment,
  };

  if (type === "requirement") {
    const rid = uid("r");
    const qty = payload.qty?.trim() || "—";
    const budget = payload.budget?.trim() || "—";
    const city = payload.city?.trim() || profile.city || "";
    const category = payload.category?.trim() || "General";
    const closes = payload.deadline?.trim() || "7 days left";
    post.attachment = {
      type: "rfq",
      qty,
      budget,
      city,
      responses: 0,
      rfqId: rid,
      category,
      closes,
    };
    set((s) => ({
      ...s,
      posts: [post, ...s.posts],
      rfqs: [
        {
          id: rid,
          title: (payload.text || "New requirement").trim() || "New requirement",
          description: "",
          category,
          city,
          budget,
          quantity: qty === "—" ? undefined : qty,
          quotes: 0,
          closes,
          closesAt: parseClosesAt(payload.deadline),
          buyer: {
            id: author.id || "",
            name: author.name,
            handle: author.handle,
            company: author.company || undefined,
            avatarUrl: author.avatarUrl,
            verified: author.verified,
          },
          postedAt: new Date().toISOString(),
          status: "open",
          postId: localId,
        },
        ...s.rfqs,
      ],
    }));
    toast("Requirement posted — suppliers will respond with quotes");
    void persistPostToSupabase(post, payload, { localRfqId: rid });
    return;
  }

  if (type === "poll") {
    const opts = (payload.pollOptions || []).map((l) => l.trim()).filter(Boolean);
    post.poll = {
      question: payload.text || "Quick poll",
      allowMultiple: !!payload.pollAllowMultiple,
      myVotes: [],
      options: (opts.length >= 2 ? opts : ["Yes", "No"]).slice(0, 6).map((label) => ({
        label,
        votes: 0,
      })),
    };
  }

  set((s) => ({ ...s, posts: [post, ...s.posts] }));
  toast(
    type === "achievement"
      ? "Achievement shared — congrats! 🎉"
      : type === "question"
        ? "Question posted to your network"
        : type === "poll"
          ? "Poll is live"
          : type === "community"
            ? communityNames.length
              ? `Posted to ${communityNames.length} communit${communityNames.length === 1 ? "y" : "ies"}`
              : "Posted"
            : mediaItems.length
              ? "Update with media posted"
              : "Update posted",
  );
  void persistPostToSupabase(post, payload);
}

async function persistEventToSupabase(payload: CreatePayload, localId: string) {
  try {
    const { createEventRemote } = await import("./events");
    const { event, error } = await createEventRemote({
      title: payload.title?.trim() || "New business event",
      date: payload.date,
      time: payload.time,
      mode: payload.mode,
      city: payload.city,
      venue: payload.venue,
      price: payload.price,
      capacity: payload.capacity,
      category: payload.category,
      about: payload.about?.trim() || payload.text?.trim(),
      communityId: payload.eventCommunityId,
    });
    if (error || !event) {
      toast(error || "Event saved locally — will sync when online", "info");
      return;
    }
    // Swap optimistic local id → real UUID so register / detail work after refresh.
    set((s) => {
      const registered = { ...s.registered };
      const was = registered[localId];
      delete registered[localId];
      registered[event.id] = true;
      return {
        ...s,
        events: s.events.map((e) => (e.id === localId ? { ...event, host: e.host || event.host } : e)),
        registered: was === false ? { ...registered, [event.id]: false } : registered,
      };
    });
  } catch {
    /* offline */
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Insert/remove a membership-style relationship row (join, register, enrol). */
async function persistMembership(table: string, col: string, entityId: string, on: boolean) {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid || !UUID_RE.test(entityId)) return; // skip local-only (non-uuid) ids
  try {
    if (on) await sb.from(table).insert({ [col]: entityId, user_id: uid });
    else await sb.from(table).delete().eq(col, entityId).eq("user_id", uid);
  } catch {
    /* offline / schema */
  }
}

/** Create a product in the signed-in user's business catalogue (+ real media). */
async function persistProductToSupabase(payload: CreatePayload) {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid) return;
  try {
    const { data: biz } = await sb
      .from("businesses")
      .select("id")
      .eq("owner_id", uid)
      .limit(1)
      .maybeSingle();
    if (!biz?.id) return; // no business yet — nothing to attach the product to
    const title = payload.title?.trim() || "New product";
    const priceNum = Number((payload.price || "").replace(/[^0-9.]/g, "")) || 0;
    const slug = `${slugify(title)}-${uid.slice(0, 6)}-${Date.now().toString(36).slice(-4)}`;
    const { data: row, error } = await sb
      .from("products")
      .insert({
        business_id: biz.id,
        title,
        slug,
        description: payload.text?.trim() || null,
        price: priceNum,
        unit: payload.unit?.trim() || null,
        moq: payload.moq?.trim() || null,
        city: payload.city?.trim() || null,
        icon: "box",
        kind: "product",
        active: true,
      })
      .select("id")
      .maybeSingle();
    if (error || !row?.id) {
      // Retry without optional columns on older schemas
      const { data: again } = await sb
        .from("products")
        .insert({
          business_id: biz.id,
          title,
          slug,
          description: payload.text?.trim() || null,
          price: priceNum,
          unit: payload.unit?.trim() || null,
          moq: payload.moq?.trim() || null,
          city: payload.city?.trim() || null,
          icon: "box",
        })
        .select("id")
        .maybeSingle();
      if (!again?.id) return;
      await persistProductMedia(again.id, payload);
      return;
    }
    await persistProductMedia(row.id as string, payload);
  } catch {
    /* offline / schema */
  }
}

async function persistProductMedia(productId: string, payload: CreatePayload) {
  const sb = supabase;
  if (!sb || !productId) return;
  const media = (payload.media ?? []).filter((m) => m.url);
  if (!media.length) return;
  const rows = media.map((m, i) => {
    const k = String(m.kind || "image");
    const kind =
      k === "video" ? "video" : k === "doc" || k === "file" ? "doc" : "image";
    return {
      product_id: productId,
      kind,
      url: m.url,
      label: m.label || null,
      position: i,
    };
  });
  try {
    await sb.from("product_media").insert(rows);
  } catch {
    /* offline / rls */
  }
}

/** Create a community (owner is auto-enrolled as a member). */
async function persistCommunityToSupabase(
  payload: CreatePayload,
  opts?: { localId: string; slug: string },
) {
  const sb = supabase;
  const userId = state.authUser?.id;
  if (!sb || !userId) return;
  const name = payload.name?.trim();
  if (!name) return;
  const slug = opts?.slug || `${slugify(name)}-${userId.slice(0, 6)}`;
  try {
    const { data: row, error } = await sb
      .from("communities")
      .insert({
        owner_id: userId,
        name,
        slug,
        category: payload.category?.trim() || "Business",
        blurb: payload.blurb?.trim() || payload.text?.trim() || null,
        membership: "public",
        member_count: 1,
        // Recorded at creation rather than inferred from the name later — the
        // member picking "Telangana · Warangal" is the most reliable source
        // this row will ever have.
        state: payload.state?.trim() || null,
        district: payload.district?.trim() || null,
        location: payload.district?.trim() || payload.state?.trim() || null,
      })
      .select("id, slug")
      .single();
    if (error || !row?.id) return;
    await sb.from("community_members").insert({ community_id: row.id, user_id: userId, role: "owner" });
    // Default group-chat channel
    await sb.from("community_channels").insert({
      community_id: row.id,
      name: "general",
      kind: "text",
      position: 0,
    });
    // Promote local seed id → real uuid so join/membership keys match Supabase.
    if (opts?.localId) {
      set((s) => {
        const joined = { ...s.joined };
        if (joined[opts.localId]) {
          delete joined[opts.localId];
          joined[row.id as string] = true;
        }
        return {
          ...s,
          joined,
          communities: s.communities.map((c) =>
            c.id === opts.localId
              ? {
                  ...c,
                  id: String(row.id),
                  slug: String(row.slug || slug),
                  ownerId: userId,
                }
              : c,
          ),
        };
      }, false);
    }
  } catch {
    /* offline / schema */
  }
}

/** Persist a feed post (+ media + poll) to Supabase when signed in. */
/** Parse "7 days left" / "14 days" / ISO date into closes_at. Default +7d. */
function parseClosesAt(deadline?: string): string {
  const raw = (deadline || "").trim();
  const m = raw.match(/(\d+)\s*day/i);
  if (m) {
    const d = new Date();
    d.setDate(d.getDate() + Math.max(1, Number(m[1]) || 7));
    return d.toISOString();
  }
  const t = Date.parse(raw);
  if (!Number.isNaN(t)) return new Date(t).toISOString();
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString();
}

async function persistPostToSupabase(
  localPost: FeedPost,
  payload: CreatePayload,
  opts?: { localRfqId?: string },
) {
  const sb = supabase;
  const userId = state.authUser?.id;
  if (!sb || !userId) return;

  try {
    // Requirement → create RFQ first so marketplace + feed attachment stay linked
    let realRfqId: string | null = null;
    if (localPost.kind === "requirement") {
      const title = (localPost.text || payload.text || "New requirement").trim() || "New requirement";
      const { data: rfqRow, error: rfqErr } = await sb
        .from("rfqs")
        .insert({
          buyer_id: userId,
          // Requirements are raised from a business workspace; buyer_id alone only says
          // which person pressed the button, which is not what a supplier needs to know.
          business_id: payload.postAsBusinessId ?? null,
          title,
          category: payload.category?.trim() || "General",
          city: payload.city?.trim() || state.userProfile.city || null,
          budget: payload.budget?.trim() || null,
          quantity: payload.qty?.trim() || null,
          closes_at: parseClosesAt(payload.deadline),
          status: "open",
          kind: payload.rfqKind || "product",
          // Nulls, not empty strings: the CHECK constraints in 0146 accept null
          // for "not asked on this form", and "" would fail them.
          needed_when: payload.neededWhen || null,
          frequency: payload.frequency || null,
          delivery_mode: payload.deliveryMode || null,
          deliver_to: payload.deliverTo?.trim() || null,
        })
        .select("id")
        .single();
      if (rfqErr || !rfqRow?.id) {
        toast(rfqErr?.message || "Could not save requirement to marketplace", "danger");
      } else {
        realRfqId = String(rfqRow.id);
      }
    }

    const { data: row, error } = await sb
      .from("posts")
      .insert({
        author_id: userId,
        kind: localPost.kind,
        text: localPost.text || (payload.media?.length ? " " : ""),
        visibility: payload.visibility ?? "public",
        rfq_id: realRfqId,
        business_id: payload.postAsBusinessId ?? null,
      })
      .select("id")
      .single();

    if (error || !row?.id) {
      /*
        The gate again, this time on the way back.

        The client checks before opening the composer, but the database is what
        actually decides — a tab left open since before the profile lapsed, or
        a post written on a stale build, lands here. Rolling the optimistic
        post back and opening the dialog turns "new row violates…" into the
        list of fields to fill in.
      */
      if (isGateError(error?.message)) {
        set((s) => ({ ...s, posts: s.posts.filter((p) => p.id !== localPost.id) }));
        void refreshPostGate().then(() => openProfileGate());
        return;
      }
      if (localPost.kind === "requirement") {
        toast(error?.message || "Requirement saved partially — try again", "danger");
      }
      return;
    }
    const realId = String(row.id);

    /*
     * Where this post was shared.
     *
     * Until now the composer collected the chosen communities and dropped them on the
     * floor — the row was written with visibility communities and no link, so RLS had
     * nothing to match a viewer against and the post reached nobody. Written after the
     * post because the rows reference its id, and best-effort because a failure here
     * should not lose a post that already saved: the audience narrows to the author,
     * which is the safe direction to fail.
     */
    // Resolved the same way the optimistic path resolves it: "all" means every
    // community the author has joined, "selected" means the ones they ticked. Reading
    // payload.communityIds alone would silently drop the "all" case.
    const targetCommunities = (
      payload.communityScope === "all"
        ? Object.entries(state.joined).filter(([, joined]) => joined).map(([id]) => id)
        : payload.communityScope === "selected"
          ? (payload.communityIds ?? [])
          : []
    ).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (targetCommunities.length) {
      const { error: linkErr } = await sb.from("post_communities").insert(
        targetCommunities.map((communityId) => ({ post_id: realId, community_id: communityId })),
      );
      if (linkErr) toast("Post saved, but not shared to those communities", "danger");
    }

    // Swap optimistic local ids → real UUIDs (post + linked RFQ)
    set((s) => ({
      ...s,
      posts: s.posts.map((p) => {
        if (p.id !== localPost.id) return p;
        const att =
          p.attachment?.type === "rfq"
            ? {
                ...p.attachment,
                rfqId: realRfqId || p.attachment.rfqId,
              }
            : p.attachment;
        return { ...p, id: realId, attachment: att };
      }),
      rfqs: s.rfqs.map((r) => {
        if (opts?.localRfqId && r.id === opts.localRfqId) {
          return {
            ...r,
            id: realRfqId || r.id,
            postId: realId,
            title: r.title,
            category: payload.category?.trim() || r.category,
            city: payload.city?.trim() || r.city,
            budget: payload.budget?.trim() || r.budget,
            quantity: payload.qty?.trim() || r.quantity,
          };
        }
        if (r.postId === localPost.id) return { ...r, postId: realId };
        return r;
      }),
    }));

    if (payload.media?.length) {
      await sb.from("post_media").insert(
        payload.media.map((m, i) => ({
          post_id: realId,
          kind: m.kind === "video" ? "video" : m.kind === "doc" ? "doc" : "image",
          url: m.url,
          label: m.label ?? null,
          position: i,
        })),
      );
    }

    if (localPost.poll) {
      const { savePostPoll, persistPollVote } = await import("./polls");
      const saved = await savePostPoll({
        postId: realId,
        question: localPost.poll.question,
        options: localPost.poll.options.map((o) => o.label),
        allowMultiple: !!localPost.poll.allowMultiple,
      });
      if (!saved.error && saved.optionIds?.length) {
        // Attach real option UUIDs so voting works immediately.
        set((s) => ({
          ...s,
          posts: s.posts.map((p) => {
            if (p.id !== realId || !p.poll) return p;
            return {
              ...p,
              poll: {
                ...p.poll,
                options: p.poll.options.map((o, i) => ({
                  ...o,
                  id: saved.optionIds![i] ?? o.id,
                })),
              },
            };
          }),
        }));
        // If the author (or anyone on this client) voted before save finished, flush votes.
        const live = state.posts.find((p) => p.id === realId);
        const votes = live?.poll ? pollMyVotes(live.poll) : [];
        for (const idx of votes) {
          const oid = saved.optionIds[idx];
          if (!oid) continue;
          await persistPollVote({
            postId: realId,
            optionId: oid,
            allowMultiple: !!localPost.poll.allowMultiple,
            select: true,
            previousOptionIds: [],
          });
        }
      }
    }
  } catch {
    /* keep optimistic local post */
  }
}

/* ---------------------------------------------------------------------------
   Network / discovery actions
--------------------------------------------------------------------------- */

/** Resolve connection status by profile UUID first, then display name. */
export function getConnStatus(
  conn: Record<string, ConnState>,
  name: string,
  profileId?: string | null,
): ConnState {
  if (profileId && conn[profileId]) return conn[profileId];
  if (name && conn[name]) return conn[name];
  return "none";
}

export function setConnection(
  name: string,
  next: ConnState,
  profileId?: string | null,
) {
  set((s) => {
    const conn = { ...s.conn };
    if (name) conn[name] = next;
    if (profileId) conn[profileId] = next;
    return { ...s, conn };
  });
}

type ConnTarget = { id: string; name: string };

/** Resolve a profile by id, exact name, handle, or loose name match. */
async function resolveConnectionTarget(
  name: string,
  profileId?: string | null,
): Promise<ConnTarget | null> {
  const sb = supabase;
  if (!sb) return null;
  const trimmed = name.trim();
  if (profileId && /^[0-9a-f-]{36}$/i.test(profileId)) {
    const { data } = await sb
      .from("profiles")
      .select("id, name")
      .eq("id", profileId)
      .maybeSingle();
    if (data?.id) return { id: String(data.id), name: String(data.name || trimmed) };
  }
  if (/^[0-9a-f-]{36}$/i.test(trimmed)) {
    const { data } = await sb.from("profiles").select("id, name").eq("id", trimmed).maybeSingle();
    if (data?.id) return { id: String(data.id), name: String(data.name || trimmed) };
  }
  // Exact name
  {
    const { data } = await sb
      .from("profiles")
      .select("id, name")
      .eq("name", trimmed)
      .limit(1)
      .maybeSingle();
    if (data?.id) return { id: String(data.id), name: String(data.name || trimmed) };
  }
  // Handle
  {
    const { data } = await sb
      .from("profiles")
      .select("id, name")
      .ilike("handle", trimmed)
      .limit(1)
      .maybeSingle();
    if (data?.id) return { id: String(data.id), name: String(data.name || trimmed) };
  }
  // Loose name match (UI may use display name while DB has slight variation)
  {
    const { data } = await sb
      .from("profiles")
      .select("id, name")
      .ilike("name", trimmed)
      .limit(1)
      .maybeSingle();
    if (data?.id) return { id: String(data.id), name: String(data.name || trimmed) };
  }
  return null;
}

/**
 * Send a connection request (or revoke if already outgoing-requested).
 * Prefer passing `profileId` when available so remote resolve never fails.
 */
export function requestConnection(name: string, opts?: { profileId?: string | null }) {
  const cur = getConnStatus(state.conn, name, opts?.profileId);
  if (cur === "connected") {
    toast(`You're already connected with ${name}`, "info");
    return;
  }
  if (cur === "incoming") {
    void acceptConnectionByName(name, opts);
    return;
  }
  if (cur === "requested") {
    void revokeConnection(name, opts);
    return;
  }
  if (!state.authUser?.id) {
    toast("Sign in to send connection requests", "info");
    return;
  }
  setConnection(name, "requested", opts?.profileId);
  toast(`Connection request sent to ${name}`, "success");
  void persistConnectionRemote(name, "requested", opts?.profileId);
}

/** Explicit revoke / withdraw of an outgoing request (or disconnect). Asks for confirmation. */
export async function revokeConnection(name: string, opts?: { profileId?: string | null }) {
  const cur = getConnStatus(state.conn, name, opts?.profileId);
  if (cur === "none") return;
  const wasConnected = cur === "connected";
  const { confirmDialog } = await import("./confirm");
  const ok = await confirmDialog({
    title: wasConnected ? `Disconnect from ${name}?` : "Cancel connection request?",
    description: wasConnected
      ? `You will no longer be connected with ${name}. You can send a new request later.`
      : `Withdraw your pending request to ${name}? They will no longer see it.`,
    confirmLabel: wasConnected ? "Disconnect" : "Cancel request",
    cancelLabel: "Keep",
    tone: wasConnected ? "warning" : "primary",
    detail: name,
  });
  if (!ok) return;
  setConnection(name, "none", opts?.profileId);
  toast(
    wasConnected ? `Disconnected from ${name}` : "Connection request withdrawn",
    "info",
  );
  void persistConnectionRemote(name, "none", opts?.profileId);
}

/** Accept an incoming request from the Connect control (by person name). */
export async function acceptConnectionByName(
  name: string,
  opts?: { profileId?: string | null },
) {
  if (!state.authUser?.id) {
    toast("Sign in to accept connections", "info");
    return;
  }
  setConnection(name, "connected", opts?.profileId);
  toast(`You're now connected with ${name}`, "success");
  await persistConnectionRemote(name, "connected", opts?.profileId);
}

/** Decline an incoming request from Connect control. Asks for confirmation. */
export async function declineConnection(name: string, opts?: { profileId?: string | null }) {
  const { confirmDialog } = await import("./confirm");
  const ok = await confirmDialog({
    title: `Decline connection from ${name}?`,
    description: "They will not be notified that you declined. You can still connect later.",
    confirmLabel: "Decline",
    cancelLabel: "Keep request",
    tone: "warning",
    detail: name,
  });
  if (!ok) return;
  setConnection(name, "none", opts?.profileId);
  toast(`Declined connection from ${name}`, "info");
  void persistConnectionRemote(name, "none", opts?.profileId);
}

async function persistConnectionRemote(
  name: string,
  next: ConnState,
  profileId?: string | null,
) {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid) {
    if (next === "requested") {
      // Keep optimistic local state for demo/offline, but warn.
      toast("Sign in so the other person can receive your request", "info");
    }
    return;
  }
  try {
    const target = await resolveConnectionTarget(name, profileId);
    if (!target?.id) {
      // Roll back optimistic UI when we cannot deliver remotely
      if (next === "requested") {
        setConnection(name, "none", profileId);
        toast(`Could not find ${name} on Unikbiz — request not delivered`, "danger");
      }
      return;
    }
    // Always index by profile UUID + display name (stable across renames / refresh)
    const key = target.name || name;
    setConnection(key, next === "none" ? "none" : next, target.id);

    if (next === "none") {
      // Two simple deletes — more reliable than nested OR on some PostgREST versions
      const [a, b] = await Promise.all([
        sb
          .from("connections")
          .delete()
          .eq("requester_id", uid)
          .eq("addressee_id", target.id),
        sb
          .from("connections")
          .delete()
          .eq("requester_id", target.id)
          .eq("addressee_id", uid),
      ]);
      if (a.error && b.error) {
        toast(a.error.message || "Could not update connection", "danger");
      }
      return;
    }

    if (next === "requested") {
      // If they already requested us, accepting is better UX than a second edge
      const { data: reverse } = await sb
        .from("connections")
        .select("id, state")
        .eq("requester_id", target.id)
        .eq("addressee_id", uid)
        .maybeSingle();
      if (reverse?.id) {
        const { error } = await sb
          .from("connections")
          .update({ state: "connected" })
          .eq("id", reverse.id);
        if (error) {
          setConnection(key, "none", target.id);
          toast(error.message || "Could not connect", "danger");
          return;
        }
        setConnection(key, "connected", target.id);
        toast(`You're now connected with ${key}`, "success");
        return;
      }
      const { error } = await sb.from("connections").upsert(
        { requester_id: uid, addressee_id: target.id, state: "requested" },
        { onConflict: "requester_id,addressee_id" },
      );
      if (error) {
        setConnection(key, "none", target.id);
        toast(error.message || "Could not send connection request", "danger");
        return;
      }
      // Recipient notification is created by DB trigger (0047)
      return;
    }

    if (next === "connected") {
      // Prefer updating the row where we are addressee (incoming accept)
      const { data: asAddressee } = await sb
        .from("connections")
        .select("id")
        .eq("addressee_id", uid)
        .eq("requester_id", target.id)
        .maybeSingle();
      if (asAddressee?.id) {
        const { error } = await sb
          .from("connections")
          .update({ state: "connected" })
          .eq("id", asAddressee.id);
        if (error) toast(error.message || "Could not accept connection", "danger");
        return;
      }
      const { data: asRequester } = await sb
        .from("connections")
        .select("id")
        .eq("requester_id", uid)
        .eq("addressee_id", target.id)
        .maybeSingle();
      if (asRequester?.id) {
        const { error } = await sb
          .from("connections")
          .update({ state: "connected" })
          .eq("id", asRequester.id);
        if (error) toast(error.message || "Could not update connection", "danger");
        return;
      }
      // No prior row — create as connected (rare)
      const { error } = await sb.from("connections").upsert(
        { requester_id: uid, addressee_id: target.id, state: "connected" },
        { onConflict: "requester_id,addressee_id" },
      );
      if (error) toast(error.message || "Could not connect", "danger");
    }
  } catch {
    toast("Could not reach the server — try again", "danger");
  }
}

export function toggleJoin(id: string) {
  const nowJoined = !state.joined[id];
  set((s) => ({
    ...s,
    joined: { ...s.joined, [id]: nowJoined },
    communities: s.communities.map((c) =>
      c.id === id ? { ...c, joined: nowJoined } : c,
    ),
  }));
  toast(nowJoined ? "Joined community" : "Left community", "info");
  void persistMembership("community_members", "community_id", id, nowJoined);
}

/** Patch a community in the store and persist avatar/cover/blurb to Supabase. */
export function updateCommunity(
  id: string,
  patch: Partial<Pick<Community, "avatarUrl" | "coverUrl" | "blurb" | "name" | "category" | "location" | "type">>,
  opts?: { silent?: boolean },
) {
  const prev = state.communities.find((c) => c.id === id);
  const prevAvatar = prev?.avatarUrl;
  const prevCover = prev?.coverUrl;

  set((s) => ({
    ...s,
    communities: s.communities.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  }));
  if (!opts?.silent) toast("Community updated", "success");
  void persistCommunityPatch(id, patch);

  if (patch.avatarUrl !== undefined || patch.coverUrl !== undefined) {
    void import("./storage-cleanup").then(({ purgeReplacedMedia }) => {
      const jobs: Promise<void>[] = [];
      if (patch.avatarUrl !== undefined) jobs.push(purgeReplacedMedia(prevAvatar, patch.avatarUrl || ""));
      if (patch.coverUrl !== undefined) jobs.push(purgeReplacedMedia(prevCover, patch.coverUrl || ""));
      return Promise.all(jobs);
    });
  }
}

async function persistCommunityPatch(
  id: string,
  patch: Partial<Pick<Community, "avatarUrl" | "coverUrl" | "blurb" | "name" | "category" | "location" | "type">>,
) {
  const sb = supabase;
  if (!sb || !id || /^cm\d+$/i.test(id)) return;
  const fields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.avatarUrl !== undefined) fields.avatar_url = patch.avatarUrl || null;
  if (patch.coverUrl !== undefined) fields.cover_url = patch.coverUrl || null;
  if (patch.blurb !== undefined) fields.blurb = patch.blurb || null;
  if (patch.name !== undefined) fields.name = patch.name.trim();
  if (patch.category !== undefined) fields.category = patch.category || null;
  if (patch.location !== undefined) fields.location = patch.location || null;
  if (patch.type !== undefined) fields.type = patch.type || null;
  try {
    await sb.from("communities").update(fields).eq("id", id);
  } catch {
    /* offline */
  }
}

/** Soft-delete (preferred) or hard-delete a community. Owner-only via RLS. */
export async function deleteCommunity(id: string): Promise<boolean> {
  const { deleteCommunityRemote } = await import("./community-ops");
  // Local-only row
  if (!id || /^cm\d+$/i.test(id)) {
    set((s) => {
      const joined = { ...s.joined };
      delete joined[id];
      return {
        ...s,
        joined,
        communities: s.communities.filter((c) => c.id !== id),
      };
    });
    toast("Community deleted", "info");
    return true;
  }
  const { error } = await deleteCommunityRemote(id);
  if (error) {
    toast(`Could not delete: ${error}`, "danger");
    return false;
  }
  set((s) => {
    const joined = { ...s.joined };
    delete joined[id];
    return {
      ...s,
      joined,
      communities: s.communities.filter((c) => c.id !== id),
    };
  });
  toast("Community deleted", "info");
  return true;
}

/** Soft-delete event (host or platform admin). Removes from local list immediately. */
export async function deleteEvent(id: string): Promise<boolean> {
  if (!id) return false;
  const { deleteEventRemote } = await import("./events");
  const { error } = await deleteEventRemote(id);
  if (error) {
    toast(error, "danger");
    return false;
  }
  set((s) => {
    const registered = { ...s.registered };
    delete registered[id];
    return {
      ...s,
      events: s.events.filter((e) => e.id !== id),
      registered,
    };
  });
  toast("Event deleted", "info");
  return true;
}

/** Patch a live event in the store after host/admin edit. */
export function applyEventUpdate(event: import("./mock").EventItem) {
  set((s) => ({
    ...s,
    events: s.events.some((e) => e.id === event.id)
      ? s.events.map((e) => (e.id === event.id ? { ...e, ...event } : e))
      : [event, ...s.events],
  }), false);
}

export async function updateEvent(
  id: string,
  patch: import("./events").UpdateEventInput,
): Promise<boolean> {
  if (!id) return false;
  const { updateEventRemote } = await import("./events");
  const { event, error } = await updateEventRemote(id, patch);
  if (error || !event) {
    toast(error || "Could not update event", "danger");
    return false;
  }
  applyEventUpdate(event);
  toast("Event updated", "success");
  return true;
}

export function toggleRegister(id: string) {
  // Toggle going ↔ none (legacy)
  const next = state.registered[id] ? null : "going";
  void setEventRsvp(id, next);
}

/** RSVP: interested | going | null (clear). */
export async function setEventRsvp(
  id: string,
  status: "interested" | "going" | null,
): Promise<void> {
  if (!state.authUser?.id) {
    toast("Sign in to RSVP for events", "info");
    return;
  }
  if (!id) {
    toast("Event is still loading — try again", "info");
    return;
  }
  const wasGoing = !!state.registered[id];
  const wasInterested = !!state.eventInterested[id];
  const nowGoing = status === "going";

  set((s) => ({
    ...s,
    registered: { ...s.registered, [id]: nowGoing },
    eventInterested: {
      ...s.eventInterested,
      [id]: status === "interested",
    },
    events: s.events.map((e) => {
      if (e.id !== id) return e;
      if (wasGoing === nowGoing) return e;
      const prev =
        e.attendeeCount ??
        (Number(String(e.attendees).replace(/,/g, "")) || 0);
      const n = Math.max(0, prev + (nowGoing ? 1 : -1));
      return {
        ...e,
        attendeeCount: n,
        attendees: n.toLocaleString("en-IN"),
      };
    }),
  }));

  if (status === "going") toast("You're going — see you there!", "success");
  else if (status === "interested") toast("Marked as interested", "info");
  else toast("RSVP cleared", "info");

  // Local/optimistic ids (non-uuid) stay client-only until create sync finishes.
  if (!UUID_RE.test(id)) return;

  try {
    const { setEventRsvpRemote } = await import("./events");
    const { error } = await setEventRsvpRemote(id, status);
    if (error) {
      // Roll back optimistic RSVP + count so UI matches server.
      set((s) => ({
        ...s,
        registered: { ...s.registered, [id]: wasGoing },
        eventInterested: { ...s.eventInterested, [id]: wasInterested },
        events: s.events.map((e) => {
          if (e.id !== id || wasGoing === nowGoing) return e;
          const prev =
            e.attendeeCount ??
            (Number(String(e.attendees).replace(/,/g, "")) || 0);
          const n = Math.max(0, prev + (wasGoing ? 1 : -1));
          return {
            ...e,
            attendeeCount: n,
            attendees: n.toLocaleString("en-IN"),
          };
        }),
      }));
      toast(error, "danger");
    }
  } catch {
    /* offline — keep optimistic state */
  }
}

export function toggleEnroll(id: string) {
  const nowEnrolled = !state.enrolled[id];
  set((s) => ({ ...s, enrolled: { ...s.enrolled, [id]: nowEnrolled } }));
  toast(nowEnrolled ? "Enrolled — added to your learning" : "Unenrolled", "info");
  void persistMembership("enrollments", "course_id", id, nowEnrolled);
}

/* Per-course lesson completion — courseId → completed lesson ids.
   Progress % is derived in the UI from the known lesson count. */
export function toggleLesson(courseId: string, lessonId: string) {
  set((s) => {
    const done = s.lessonsDone[courseId] ?? [];
    const next = done.includes(lessonId) ? done.filter((x) => x !== lessonId) : [...done, lessonId];
    return { ...s, lessonsDone: { ...s.lessonsDone, [courseId]: next }, enrolled: { ...s.enrolled, [courseId]: true } };
  });
}

export function completeCourse(courseId: string, lessonIds: string[]) {
  set((s) => ({ ...s, lessonsDone: { ...s.lessonsDone, [courseId]: lessonIds }, enrolled: { ...s.enrolled, [courseId]: true } }));
  toast("Course complete — certificate unlocked 🎓", "success");
}

/* Universal entity bookmark — key is `${type}:${id}`. */
export function toggleEntityBookmark(key: string) {
  const now = !state.bookmarks[key];
  set((s) => ({ ...s, bookmarks: { ...s.bookmarks, [key]: now } }));
  toast(now ? "Bookmarked" : "Removed from bookmarks", "info");
}

/* Marketplace product comparison — up to 5. */
export function toggleCompare(id: string) {
  const inList = state.compare.includes(id);
  if (!inList && state.compare.length >= 5) {
    toast("You can compare up to 5 products", "info");
    return;
  }
  set((s) => ({
    ...s,
    compare: inList ? s.compare.filter((x) => x !== id) : [...s.compare, id],
  }));
}

export function clearCompare() {
  set((s) => ({ ...s, compare: [] }));
}

export function bumpProgress() {
  set((s) => ({ ...s, courseProgress: Math.min(100, s.courseProgress + 6) }));
  toast(state.courseProgress >= 100 ? "Course complete — certificate unlocked 🎓" : "Progress saved");
}

/* ---------------------------------------------------------------------------
   Subscription & billing
--------------------------------------------------------------------------- */

export function setBillingCycle(cycle: BillingCycle) {
  set((s) => ({ ...s, billingCycle: cycle }));
}

/** Apply plan in UI. Pass `{ quiet: true }` when hydrating from DB (no toast). */
export function setPlan(plan: PlanId, cycle?: BillingCycle, opts?: { quiet?: boolean }) {
  const prev = state.plan;
  const prevCycle = state.billingCycle;
  const nextCycle = cycle ?? prevCycle;
  set((s) => ({ ...s, plan, billingCycle: nextCycle }));
  if (opts?.quiet) return;
  if (plan === prev && nextCycle === prevCycle) return;
  const name = getPlan(plan).name;
  if (plan === "free") toast(`Switched to the ${name} plan`, "info");
  else toast(`You're on ${name} — plan activated 🎉`, "success");
}

/* --- admin: plan pricing (flows through to the consumer /pricing) --- */
export function updatePlanPrice(
  id: PlanId,
  monthly: number | null,
  yearly: number | null,
  opts?: { quiet?: boolean },
) {
  set((s) => ({ ...s, planPrices: { ...s.planPrices, [id]: { monthly, yearly } } }));
  if (!opts?.quiet) toast(`${getPlan(id).name} pricing updated`, "success");
}

/* --- admin: coupons --- */
export function addCoupon(c: Coupon) {
  if (state.coupons.some((x) => x.code.toUpperCase() === c.code.toUpperCase())) {
    toast("A coupon with that code already exists", "danger");
    return;
  }
  set((s) => ({ ...s, coupons: [c, ...s.coupons] }));
  toast(`Coupon ${c.code} created`, "success");
}
export function toggleCoupon(code: string) {
  set((s) => ({ ...s, coupons: s.coupons.map((c) => (c.code === code ? { ...c, active: !c.active } : c)) }));
}
export function deleteCoupon(code: string) {
  set((s) => ({ ...s, coupons: s.coupons.filter((c) => c.code !== code) }));
  toast(`Coupon ${code} removed`, "info");
}
/* Redeemable lookup — active, matching code, and applicable to the plan. */
export function findCoupon(code: string, plan: PlanId): Coupon | undefined {
  const c = state.coupons.find((x) => x.active && x.code.toUpperCase() === code.trim().toUpperCase());
  if (!c) return undefined;
  return c.appliesTo === "all" || c.appliesTo === plan ? c : undefined;
}

/* --- admin: complimentary memberships --- */
export function grantComp(m: CompMember) {
  set((s) => ({ ...s, comps: [m, ...s.comps.filter((c) => c.email !== m.email)] }));
  toast(`Complimentary ${getPlan(m.plan).name} granted to ${m.name}`, "success");
}

/* ---------------------------------------------------------------------------
   Localization
--------------------------------------------------------------------------- */

export function setLocale(locale: LocaleId) {
  if (state.locale === locale) return;
  set((s) => ({ ...s, locale }));
  toast(`App language set to ${langName(locale)}`, "success");
}

export function setNativeLang(nativeLang: NativeLangId) {
  if (state.nativeLang === nativeLang) return;
  set((s) => ({ ...s, nativeLang }));
  toast(`Primary language set to ${nativeLangName(nativeLang)}`, "success");
}

export function setAutoTranslate(on: boolean) {
  if (state.autoTranslate === on) return;
  set((s) => ({ ...s, autoTranslate: on }));
  toast(on ? "Auto-translate on" : "Auto-translate off", "info");
}

export function setCurrency(currency: string) {
  set((s) => ({ ...s, currency }));
}

/* Collapse/expand the desktop sidebar to an icon rail (persisted). */
export function toggleSidebar() {
  set((s) => ({ ...s, sidebarCollapsed: !s.sidebarCollapsed }));
}

/* ---------------------------------------------------------------------------
   Connectivity (transient — never persisted)
--------------------------------------------------------------------------- */

export function setOnline(v: boolean) {
  if (state.online === v) return;
  set((s) => ({ ...s, online: v }), false);
}

/* ---------------------------------------------------------------------------
   Live data (Supabase) — merge fetched content slices into the store.
   Persisting them doubles as the offline cache of the last live snapshot.
--------------------------------------------------------------------------- */

export function applyRemote(
  data: Partial<
    Pick<
      AppState,
      | "products"
      | "businesses"
      | "events"
      | "communities"
      | "courses"
      | "rfqs"
      | "posts"
      | "notifications"
      | "suggestions"
      | "conn"
      | "joined"
      | "registered"
      | "eventInterested"
      | "enrolled"
    >
  >,
) {
  // Remote snapshot is the only source. The old withDemo() merged mock content
  // underneath it behind an admin toggle that was hardcoded off and force-reset
  // by the admin panel; both the toggle and the mock slices are gone.
  const merged = data;
  set((s) => ({
    ...s,
    // Content slices: remote snapshot replaces local (no stale leftovers)
    ...(merged.posts !== undefined ? { posts: merged.posts } : {}),
    ...(merged.products !== undefined ? { products: merged.products } : {}),
    ...(merged.businesses !== undefined ? { businesses: merged.businesses } : {}),
    ...(merged.events !== undefined ? { events: merged.events } : {}),
    ...(merged.communities !== undefined ? { communities: merged.communities } : {}),
    ...(merged.courses !== undefined ? { courses: merged.courses } : {}),
    ...(merged.rfqs !== undefined ? { rfqs: merged.rfqs } : {}),
    ...(merged.suggestions !== undefined ? { suggestions: merged.suggestions } : {}),
    ...(merged.notifications !== undefined ? { notifications: merged.notifications } : {}),
    // Membership maps: remote is source of truth when provided
    conn: merged.conn !== undefined ? { ...merged.conn } : s.conn,
    joined: merged.joined !== undefined ? { ...merged.joined } : s.joined,
    registered: merged.registered !== undefined ? { ...merged.registered } : s.registered,
    eventInterested:
      merged.eventInterested !== undefined
        ? { ...merged.eventInterested }
        : s.eventInterested,
    enrolled: merged.enrolled !== undefined ? { ...merged.enrolled } : s.enrolled,
    live: true,
    /* Sticky: once a collection has arrived it stays marked, so a later partial
       payload cannot make a loaded list look unloaded again. */
    hydrated: {
      products: s.hydrated.products || merged.products !== undefined,
      businesses: s.hydrated.businesses || merged.businesses !== undefined,
      rfqs: s.hydrated.rfqs || merged.rfqs !== undefined,
    },
  }));
}

/** Clear active business from local store after delete (business only — not user). */
export function clearSessionBusiness(businessId?: string | null) {
  set((s) => {
    const matchId = businessId && s.userBusiness.id === businessId;
    const matchAny = !businessId && !!s.userBusiness.id;
    const clearActive = matchId || matchAny || (!!businessId && s.userBusiness.id === businessId);
    const nextBiz = businessId
      ? s.businesses.filter((b) => b.id !== businessId && b.slug !== businessId)
      : s.businesses.filter((b) => !b.isOwn);
    return {
      ...s,
      userBusiness: clearActive ? defaultUserBusiness() : s.userBusiness,
      businesses: nextBiz,
    };
  }, false);
  if (typeof window !== "undefined" && businessId) {
    try {
      const active = window.localStorage.getItem("ub-active-business");
      if (active === businessId) window.localStorage.removeItem("ub-active-business");
    } catch {
      /* ignore */
    }
  }
}

/** Load own business row into the editable business card (after auth). */
export function applySessionBusiness(b: Record<string, unknown>) {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
  const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  const coord = (v: unknown) => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  set((s) => {
    // dynamic import of hours parser would be async — inline light parse
    const hours =
      b.hours && typeof b.hours === "object"
        ? parseBusinessHours(b.hours)
        : s.userBusiness.hours;
    const next: UserBusiness = {
      ...s.userBusiness,
      id: str(b.id) ?? s.userBusiness.id,
      slug: str(b.slug) ?? s.userBusiness.slug,
      name: str(b.name) ?? s.userBusiness.name,
      category: str(b.category) ?? s.userBusiness.category,
      city: str(b.city) ?? s.userBusiness.city,
      blurb: str(b.blurb) ?? s.userBusiness.blurb,
      years: num(b.years) || s.userBusiness.years,
      website: str(b.website) ?? s.userBusiness.website,
      phone: str(b.phone) ?? s.userBusiness.phone,
      email: str(b.email) ?? s.userBusiness.email,
      gst: typeof b.gst === "boolean" ? b.gst : s.userBusiness.gst,
      exporter: typeof b.exporter === "boolean" ? b.exporter : s.userBusiness.exporter,
      logoUrl: str(b.logo_url) ?? str(b.logoUrl) ?? s.userBusiness.logoUrl,
      coverUrl: str(b.cover_url) ?? str(b.coverUrl) ?? s.userBusiness.coverUrl,
      lat: coord(b.lat) ?? s.userBusiness.lat ?? null,
      lng: coord(b.lng) ?? s.userBusiness.lng ?? null,
      address: str(b.address) ?? s.userBusiness.address ?? "",
      hours,
    };
    return {
      ...s,
      userBusiness: next,
      businesses: upsertOwnBusinessInDirectory(s.businesses, next, s.authUser?.id),
    };
  }, false);
}

/** Map own editable business into a directory Business card. */
export function userBusinessAsDirectoryCard(
  b: UserBusiness,
  ownerId?: string | null,
): Business | null {
  if (!b.name?.trim()) return null;
  const lat = typeof b.lat === "number" && Number.isFinite(b.lat) ? b.lat : 0;
  const lng = typeof b.lng === "number" && Number.isFinite(b.lng) ? b.lng : 0;
  return {
    id: b.id || b.slug || `own-${ownerId || "me"}`,
    slug: b.slug || slugify(b.name),
    ownerId: ownerId || undefined,
    name: b.name.trim(),
    category: b.category || "Business",
    city: b.city || b.address || "—",
    rating: 0,
    reviews: 0,
    response: "—",
    years: b.years || 0,
    gst: !!b.gst,
    exporter: !!b.exporter,
    blurb: b.blurb || "",
    lat,
    lng,
    logoUrl: b.logoUrl || undefined,
    isOwn: true,
    hours: b.hours,
    address: b.address,
  };
}

function upsertOwnBusinessInDirectory(
  list: Business[],
  own: UserBusiness,
  ownerId?: string | null,
): Business[] {
  const card = userBusinessAsDirectoryCard(own, ownerId);
  if (!card) {
    return list.filter((b) => !b.isOwn && b.ownerId !== ownerId);
  }
  const rest = list.filter(
    (b) =>
      !b.isOwn &&
      b.ownerId !== ownerId &&
      b.id !== card.id &&
      !(card.slug && b.slug === card.slug) &&
      b.name !== card.name,
  );
  return [card, ...rest];
}

/* Real auth session (transient — supabase-js persists the session itself). */
export function setAuthUser(u: AppState["authUser"]) {
  set((s) => ({ ...s, authUser: u }), false);
}

/* On login, populate the editable profile from the user's real `profiles` row
   (only non-empty fields, so we never blank out something the row lacks). */
export function applySessionProfile(p: Record<string, unknown>) {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
  const num = (v: unknown) => {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  set((s) => {
    const up = { ...s.userProfile };
    const prevAvatar = up.avatarUrl;
    up.name = str(p.name) ?? up.name;
    // Always prefer cloud handle when present (username renames must win)
    if (str(p.handle)) up.handle = str(p.handle)!;
    up.role = str(p.role) ?? up.role;
    up.company = str(p.company) ?? up.company;
    up.city = str(p.city) ?? up.city;
    up.about = str(p.bio) ?? str(p.about) ?? up.about;
    up.headline = str(p.headline) ?? up.headline;
    up.email = str(p.email) ?? up.email;
    up.phone = str(p.phone) ?? up.phone;
    up.website = str(p.website) ?? up.website;
    up.avatarUrl = str(p.avatar_url) ?? str(p.avatarUrl) ?? up.avatarUrl;
    up.coverUrl = str(p.cover_url) ?? str(p.coverUrl) ?? up.coverUrl;
    if (typeof p.available === "boolean") up.available = p.available;
    if (typeof p.available_for_work === "boolean") up.available = p.available_for_work;
    if (typeof p.verified === "boolean") up.verified = p.verified;
    const trust = num(p.trust_score) ?? num(p.trust);
    if (trust != null && trust > 0) up.trust = trust;
    if (p.uniklife_journey !== undefined) up.uniklifeJourney = parseJourney(p.uniklife_journey);
    if (typeof p.uniklife_enrolled === "boolean") up.uniklifeEnrolled = p.uniklife_enrolled;
    // A recorded stage is proof of enrolment, whatever the flag says.
    if (up.uniklifeJourney) up.uniklifeEnrolled = true;
    const ub = { ...s.userBusiness };
    // Don't invent a business from profile company — only fill city if empty
    if (!ub.city) ub.city = str(p.city) ?? ub.city;

    // Stamp own DP onto already-loaded feed posts so it shows everywhere immediately
    const uid = s.authUser?.id;
    let posts = s.posts;
    if (uid && up.avatarUrl && up.avatarUrl !== prevAvatar) {
      posts = s.posts.map((post) =>
        post.authorId === uid
          ? { ...post, author: { ...post.author, avatarUrl: up.avatarUrl || undefined } }
          : post,
      );
    }
    return { ...s, userProfile: up, userBusiness: ub, posts };
  }, false);
}

/* ---------------------------------------------------------------------------
   Profile & business (own page — editable like LinkedIn)
--------------------------------------------------------------------------- */

/** Push current identity onto feed authors, comments, suggestions (by auth id). */
function stampMyIdentity(patch: {
  handle?: string;
  name?: string;
  avatarUrl?: string;
  role?: string;
  company?: string;
  city?: string;
}) {
  const uid = state.authUser?.id;
  if (!uid) return;
  set((s) => {
    const posts = s.posts.map((p) => {
      const isMine = p.authorId === uid || p.author.id === uid;
      const comments = p.commentList.map((c) => {
        const mine =
          c.author.id === uid ||
          c.author.name === s.userProfile.name ||
          (patch.name && c.author.name === patch.name);
        if (!mine) return c;
        return {
          ...c,
          author: {
            ...c.author,
            id: uid,
            ...(patch.name ? { name: patch.name } : {}),
            ...(patch.handle ? { handle: patch.handle } : {}),
            ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl || undefined } : {}),
            ...(patch.role !== undefined ? { role: patch.role || "" } : {}),
            ...(patch.company !== undefined ? { company: patch.company || "" } : {}),
            ...(patch.city !== undefined ? { city: patch.city || "" } : {}),
          },
        };
      });
      if (!isMine) return comments !== p.commentList ? { ...p, commentList: comments } : p;
      return {
        ...p,
        commentList: comments,
        author: {
          ...p.author,
          id: uid,
          ...(patch.name ? { name: patch.name } : {}),
          ...(patch.handle ? { handle: patch.handle } : {}),
          ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl || undefined } : {}),
          ...(patch.role !== undefined ? { role: patch.role || "" } : {}),
          ...(patch.company !== undefined ? { company: patch.company || "" } : {}),
          ...(patch.city !== undefined ? { city: patch.city || "" } : {}),
        },
      };
    });
    const suggestions = s.suggestions.map((person) => {
      const mine =
        person.id === uid ||
        person.name === s.userProfile.name ||
        (patch.name && person.name === patch.name);
      if (!mine) return person;
      return {
        ...person,
        id: uid,
        ...(patch.name ? { name: patch.name } : {}),
        ...(patch.handle ? { handle: patch.handle } : {}),
        ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl || undefined } : {}),
        ...(patch.role !== undefined ? { role: patch.role || "" } : {}),
        ...(patch.company !== undefined ? { company: patch.company || "" } : {}),
        ...(patch.city !== undefined ? { city: patch.city || "" } : {}),
      };
    });
    return {
      ...s,
      posts,
      suggestions,
      userProfile: {
        ...s.userProfile,
        ...(patch.handle ? { handle: patch.handle } : {}),
        ...(patch.name ? { name: patch.name } : {}),
      },
    };
  }, false);
}

export function updateUserProfile(
  patch: Partial<UserProfile>,
  opts?: { silent?: boolean },
): Promise<{ ok: boolean; handle?: string; error?: string }> {
  const prevAvatar = state.userProfile.avatarUrl;
  const prevCover = state.userProfile.coverUrl;

  set((s) => {
    const next = { ...s.userProfile, ...patch };
    // Keep auth display name in sync when the real name changes.
    const authUser =
      s.authUser && patch.name
        ? { ...s.authUser, name: patch.name.trim() || s.authUser.name }
        : s.authUser;

    // When identity fields change, stamp them onto every "me" surface
    // (feed posts, comments, suggestions) so old @handles never stick.
    const uid = s.authUser?.id;
    let posts = s.posts;
    let suggestions = s.suggestions;
    const identityTouched =
      patch.avatarUrl !== undefined ||
      patch.name !== undefined ||
      patch.handle !== undefined ||
      patch.role !== undefined ||
      patch.company !== undefined ||
      patch.city !== undefined;

    if (uid && identityTouched) {
      const av = next.avatarUrl || undefined;
      const nm = next.name || authUser?.name;
      const handle = next.handle || undefined;
      const role = next.role || undefined;
      const company = next.company || undefined;
      const city = next.city || undefined;

      const stampAuthor = (author: Person, force = false): Person => {
        const isMe =
          force ||
          author.id === uid ||
          author.name === s.userProfile.name ||
          author.name === next.name ||
          author.name === (authUser?.name ?? "");
        if (!isMe) return author;
        return {
          ...author,
          id: uid,
          ...(nm ? { name: nm } : {}),
          ...(handle ? { handle } : { handle: author.handle }),
          ...(patch.avatarUrl !== undefined ? { avatarUrl: av } : {}),
          ...(patch.role !== undefined ? { role: role || "" } : {}),
          ...(patch.company !== undefined ? { company: company || "" } : {}),
          ...(patch.city !== undefined ? { city: city || "" } : {}),
        };
      };

      posts = s.posts.map((p) => {
        const isMine = p.authorId === uid || p.author.id === uid;
        const comments = p.commentList.map((c) => ({
          ...c,
          author: stampAuthor(c.author),
        }));
        if (!isMine && comments === p.commentList) return p;
        return {
          ...p,
          commentList: comments,
          author: isMine ? stampAuthor(p.author, true) : p.author,
        };
      });

      suggestions = s.suggestions.map((person) => stampAuthor(person));
    }

    return { ...s, userProfile: next, authUser, posts, suggestions };
  });
  if (!opts?.silent) toast("Profile updated", "success");

  // Cost saving: purge old DP / cover from cloud storage when removed or replaced
  if (patch.avatarUrl !== undefined || patch.coverUrl !== undefined) {
    void import("./storage-cleanup").then(({ purgeReplacedMedia }) => {
      const jobs: Promise<void>[] = [];
      if (patch.avatarUrl !== undefined) {
        jobs.push(purgeReplacedMedia(prevAvatar, patch.avatarUrl || ""));
      }
      if (patch.coverUrl !== undefined) {
        jobs.push(purgeReplacedMedia(prevCover, patch.coverUrl || ""));
      }
      return Promise.all(jobs);
    });
  }

  return persistUserProfileRemote();
}

/** Persist the signed-in user's profile edits to Supabase (including username). */
export async function persistUserProfileRemote(): Promise<{
  ok: boolean;
  handle?: string;
  error?: string;
}> {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid) return { ok: false, error: "Not signed in" };
  const p = state.userProfile;
  try {
    const {
      normalizeUsername,
      validateUsername,
      checkUsernameAvailable,
    } = await import("./usernames");
    const handleRaw = normalizeUsername(p.handle || "");
    const handleOk = handleRaw ? validateUsername(handleRaw) : null;

    if (handleRaw && !handleOk?.ok) {
      toast(handleOk && !handleOk.ok ? handleOk.error : "Invalid username", "danger");
      return { ok: false, error: "Invalid username" };
    }

    if (handleOk?.ok) {
      const avail = await checkUsernameAvailable(handleOk.value, {
        kind: "profile",
        excludeProfileId: uid,
      });
      if (!avail.available) {
        toast(avail.error || "That username is already taken", "danger");
        // Re-sync handle from server so UI doesn't keep a rejected value
        const { data: row } = await sb
          .from("profiles")
          .select("handle")
          .eq("id", uid)
          .maybeSingle();
        if (row && typeof (row as { handle?: string }).handle === "string") {
          const h = String((row as { handle: string }).handle);
          set((s) => ({
            ...s,
            userProfile: { ...s.userProfile, handle: h },
          }), false);
        }
        return { ok: false, error: avail.error || "Username taken" };
      }
    }

    const payload: Record<string, unknown> = {
      name: p.name || null,
      role: p.role || null,
      company: p.company || null,
      city: p.city || null,
      bio: p.about || null,
      phone: p.phone || null,
      email: p.email || null,
      website: p.website || null,
      available_for_work: !!p.available,
      avatar_url: p.avatarUrl || null,
      cover_url: p.coverUrl || null,
    };
    // Written only once the profile has actually loaded them. Before hydration
    // both are undefined, and sending false/null then would un-enrol someone
    // whose avatar upload happened to fire first.
    if (p.uniklifeEnrolled !== undefined) payload.uniklife_enrolled = !!p.uniklifeEnrolled;
    if (p.uniklifeJourney !== undefined) payload.uniklife_journey = p.uniklifeJourney ?? null;
    // Always write handle when valid so renames stick (old slug must stop working)
    if (handleOk?.ok) payload.handle = handleOk.value;

    const { data: updated, error } = await sb
      .from("profiles")
      .update(payload)
      .eq("id", uid)
      .select("handle, name, role, company, city, bio, phone, email, website, avatar_url, cover_url, available_for_work, uniklife_enrolled, uniklife_journey")
      .maybeSingle();

    if (error) {
      if (/handle|unique|duplicate/i.test(error.message)) {
        toast("That username is already taken", "danger");
      } else {
        toast(error.message, "danger");
      }
      return { ok: false, error: error.message };
    }

    // Authoritative handle from DB — stamp onto feed / suggestions immediately
    const h =
      (updated && typeof (updated as { handle?: string }).handle === "string"
        ? String((updated as { handle: string }).handle)
        : null) ||
      (handleOk?.ok ? handleOk.value : null) ||
      p.handle;

    if (h) {
      stampMyIdentity({ handle: h, name: p.name });
      void import("./supabase/live").then((m) => m.refetchNow()).catch(() => {});
      return { ok: true, handle: h };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed" };
  }
}

export function updateUserBusiness(patch: Partial<UserBusiness>, opts?: { silent?: boolean }) {
  // Strip any legacy metric fields if callers still pass them.
  const {
    response: _r,
    productCount: _p,
    rating: _rt,
    ...safe
  } = patch as Partial<UserBusiness> & {
    response?: string;
    productCount?: number;
    rating?: number;
  };
  void _r;
  void _p;
  void _rt;

  const prevLogo = state.userBusiness.logoUrl;
  const prevCover = state.userBusiness.coverUrl;

  set((s) => {
    const prevName = s.userBusiness.name;
    const next = { ...s.userBusiness, ...safe };
    const products =
      safe.name && safe.name !== prevName
        ? s.products.map((p) => (p.seller === prevName ? { ...p, seller: safe.name! } : p))
        : s.products;
    const userProfile =
      safe.name && safe.name !== s.userProfile.company
        ? { ...s.userProfile, company: safe.name }
        : s.userProfile;
    return {
      ...s,
      userBusiness: next,
      products,
      userProfile,
      businesses: upsertOwnBusinessInDirectory(s.businesses, next, s.authUser?.id),
    };
  });
  if (!opts?.silent) toast("Business details updated", "success");

  if (safe.logoUrl !== undefined || safe.coverUrl !== undefined) {
    void import("./storage-cleanup").then(({ purgeReplacedMedia }) => {
      const jobs: Promise<void>[] = [];
      if (safe.logoUrl !== undefined) jobs.push(purgeReplacedMedia(prevLogo, safe.logoUrl || ""));
      if (safe.coverUrl !== undefined) jobs.push(purgeReplacedMedia(prevCover, safe.coverUrl || ""));
      return Promise.all(jobs);
    });
  }

  return persistUserBusinessRemote();
}

/** Create or update the signed-in user's business row in Supabase. */
async function persistUserBusinessRemote(): Promise<{ ok: boolean; slug?: string; error?: string }> {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid) return { ok: false, error: "Not signed in" };
  const b = state.userBusiness;
  if (!b.name?.trim()) return { ok: false, error: "Name required" };
  const {
    normalizeUsername,
    validateUsername,
    generateBusinessSlug,
    checkUsernameAvailable,
  } = await import("./usernames");
  let desiredSlug = b.slug ? normalizeUsername(b.slug) : "";
  if (desiredSlug) {
    const v = validateUsername(desiredSlug);
    if (!v.ok) desiredSlug = "";
    else desiredSlug = v.value;
  }

  const fields: Record<string, unknown> = {
    owner_id: uid,
    name: b.name.trim(),
    category: b.category || null,
    city: b.city || null,
    blurb: b.blurb || null,
    years: b.years || 0,
    gst: !!b.gst,
    exporter: !!b.exporter,
    phone: b.phone || null,
    email: b.email || null,
    website: b.website || null,
    logo_url: b.logoUrl || null,
    cover_url: b.coverUrl || null,
    lat: typeof b.lat === "number" && Number.isFinite(b.lat) ? b.lat : null,
    lng: typeof b.lng === "number" && Number.isFinite(b.lng) ? b.lng : null,
    address: b.address?.trim() || null,
    hours: b.hours ?? {},
  };
  try {
    // Prefer updating the currently active business id (multi-business).
    // Fall back to first owned row for legacy single-business accounts.
    let existingId = b.id && /^[0-9a-f-]{36}$/i.test(b.id) ? b.id : null;
    let existingSlug = b.slug || null;
    if (existingId) {
      const { data: byId } = await sb
        .from("businesses")
        .select("id, slug")
        .eq("id", existingId)
        .maybeSingle();
      if (byId?.id) {
        existingId = String(byId.id);
        existingSlug = String(byId.slug || existingSlug || "");
      } else {
        existingId = null;
      }
    }
    if (!existingId) {
      const { data: existing } = await sb
        .from("businesses")
        .select("id, slug")
        .eq("owner_id", uid)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        existingId = String(existing.id);
        existingSlug = String(existing.slug || "");
      }
    }

    if (existingId) {
      // Always persist public slug when set so renames replace the old URL
      if (desiredSlug) {
        const avail = await checkUsernameAvailable(desiredSlug, {
          kind: "business",
          excludeBusinessId: existingId,
        });
        if (!avail.available) {
          toast(avail.error || "That business username is already taken", "danger");
          set((s) => ({
            ...s,
            userBusiness: { ...s.userBusiness, slug: existingSlug || s.userBusiness.slug },
          }), false);
          return { ok: false, error: avail.error };
        }
        fields.slug = desiredSlug;
      }
      const { data: updated, error: upErr } = await sb
        .from("businesses")
        .update(fields)
        .eq("id", existingId)
        .select("id, slug")
        .maybeSingle();
      if (upErr) {
        if (/slug|unique|duplicate/i.test(upErr.message)) {
          toast("That business username is already taken", "danger");
        } else {
          toast(upErr.message, "danger");
        }
        return { ok: false, error: upErr.message };
      }
      const savedSlug =
        (updated && typeof (updated as { slug?: string }).slug === "string"
          ? String((updated as { slug: string }).slug)
          : null) ||
        (fields.slug as string | undefined) ||
        existingSlug ||
        "";
      // Keep membership in sync with main structure
      try {
        await sb.from("business_members").upsert(
          {
            business_id: existingId,
            user_id: uid,
            role: "owner",
            status: "active",
          },
          { onConflict: "business_id,user_id" },
        );
      } catch {
        /* optional table */
      }
      set((s) => ({
        ...s,
        userBusiness: {
          ...s.userBusiness,
          id: existingId!,
          slug: savedSlug || s.userBusiness.slug || "",
        },
        businesses: upsertOwnBusinessInDirectory(
          s.businesses,
          {
            ...s.userBusiness,
            id: existingId!,
            slug: savedSlug || s.userBusiness.slug || "",
          },
          uid,
        ),
      }), false);
      return { ok: true, slug: savedSlug || undefined };
    } else {
      const slug =
        desiredSlug ||
        (await generateBusinessSlug(b.name)) ||
        `${slugify(b.name)}-${uid.slice(0, 6)}`;
      const { data: created, error: insErr } = await sb
        .from("businesses")
        .insert({
          ...fields,
          slug,
          status: "active",
          published: true,
          plan_key: "free",
        })
        .select("id, slug")
        .single();
      if (insErr) {
        toast(insErr.message, "danger");
        return { ok: false, error: insErr.message };
      }
      if (created?.id) {
        try {
          await sb.from("business_members").upsert(
            {
              business_id: String(created.id),
              user_id: uid,
              role: "owner",
              status: "active",
            },
            { onConflict: "business_id,user_id" },
          );
        } catch {
          /* optional */
        }
        const createdSlug = String(created.slug || slug);
        set((s) => ({
          ...s,
          userBusiness: {
            ...s.userBusiness,
            id: String(created.id),
            slug: createdSlug,
          },
          businesses: upsertOwnBusinessInDirectory(
            s.businesses,
            {
              ...s.userBusiness,
              id: String(created.id),
              slug: createdSlug,
            },
            uid,
          ),
        }), false);
        return { ok: true, slug: createdSlug };
      }
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed" };
  }
}

/** Live public metrics for the signed-in user's business (behaviour-based). */
export function getMyBusinessMetrics(): BusinessMetrics {
  return computeBusinessMetrics(state);
}

export function updateProduct(id: string, patch: Partial<Product>) {
  set((s) => ({
    ...s,
    products: s.products.map((p) =>
      p.id === id || p.dbId === id ? { ...p, ...patch } : p,
    ),
  }));
  toast("Product updated", "success");
  void persistProductUpdateRemote(id, patch);
}

async function persistProductUpdateRemote(id: string, patch: Partial<Product>) {
  const sb = supabase;
  const uid = state.authUser?.id;
  // Resolve slug-style store id → real uuid when possible
  const realId =
    (/^[0-9a-f-]{36}$/i.test(id) && id) ||
    state.products.find((p) => p.id === id)?.dbId ||
    "";
  if (!sb || !uid || !realId || !/^[0-9a-f-]{36}$/i.test(realId)) return;
  const fields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.title != null) fields.title = patch.title;
  if (patch.description != null) fields.description = patch.description || null;
  if (patch.unit != null) fields.unit = patch.unit || null;
  if (patch.moq != null) fields.moq = patch.moq || null;
  if (patch.city != null) fields.city = patch.city || null;
  if (patch.price != null) {
    fields.price = Number(String(patch.price).replace(/[^0-9.]/g, "")) || 0;
  }
  if (Object.keys(fields).length <= 1) return; // only updated_at
  try {
    await sb.from("products").update(fields).eq("id", realId);
  } catch {
    /* offline */
  }
}

export function removeProduct(id: string) {
  const prod = state.products.find((p) => p.id === id || p.dbId === id);
  set((s) => ({
    ...s,
    products: s.products.filter((p) => p.id !== id && p.dbId !== id),
    compare: s.compare.filter((x) => x !== id && x !== prod?.dbId),
  }));
  toast("Product removed from catalogue", "info");
  void persistProductDeleteRemote(id, prod);
}

async function persistProductDeleteRemote(
  id: string,
  prod?: Product,
) {
  const sb = supabase;
  const uid = state.authUser?.id;
  const realId =
    (/^[0-9a-f-]{36}$/i.test(id) && id) ||
    prod?.dbId ||
    state.products.find((p) => p.id === id)?.dbId ||
    "";
  if (!sb || !uid || !realId || !/^[0-9a-f-]{36}$/i.test(realId)) return;
  try {
    // Prefer catalogue helper (purges product_media storage objects)
    const { deleteListing } = await import("@/lib/catalogue");
    const res = await deleteListing(realId);
    if (res.error) {
      // Fallback soft-delete
      const { error } = await sb
        .from("products")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", realId);
      if (error) await sb.from("products").delete().eq("id", realId);
      // Best-effort purge of known URLs from store
      const urls = [
        ...(prod?.imageUrls ?? []),
        ...(prod?.media?.map((m) => m.url) ?? []),
      ];
      if (urls.length) {
        const { purgeMediaUrls } = await import("@/lib/storage-cleanup");
        void purgeMediaUrls(urls);
      }
    }
  } catch {
    /* offline */
  }
}

/* ---------------------------------------------------------------------------
   Admin · Mobile app remote config (hybrid CMS)
--------------------------------------------------------------------------- */

export function updateMobileConfig(patch: Partial<MobileConfig>) {
  set((s) => {
    const mobileConfig = mergeMobileConfig(s.mobileConfig, patch);
    void import("./haptics").then((m) =>
      m.setHapticsConfigEnabled(mobileConfig.features.haptics !== false),
    );
    return { ...s, mobileConfig };
  });
}

export function setMobileConfig(next: MobileConfig) {
  void import("./haptics").then((m) =>
    m.setHapticsConfigEnabled(next.features.haptics !== false),
  );
  set((s) => ({ ...s, mobileConfig: next }));
}

export function resetMobileConfig() {
  const next = defaultMobileConfig();
  void import("./haptics").then((m) =>
    m.setHapticsConfigEnabled(next.features.haptics !== false),
  );
  set((s) => ({ ...s, mobileConfig: next }));
  toast("Mobile config reset to defaults", "info");
}

/* ---------------------------------------------------------------------------
   Admin · Feed flip-card showcase (web home rail)
--------------------------------------------------------------------------- */

export function updateFeedPromo(patch: Partial<FeedPromoConfig>) {
  set((s) => ({ ...s, feedPromo: mergeFeedPromo(s.feedPromo, patch) }));
}

export function setFeedPromo(next: FeedPromoConfig) {
  set((s) => ({ ...s, feedPromo: next }));
}

export function resetFeedPromo() {
  set((s) => ({ ...s, feedPromo: defaultFeedPromo() }));
  toast("Feed showcase reset to defaults", "info");
}

const FEED_PROMO_KEY = "feed_promo";

/** Persist feed flip cards to Supabase system_settings (admin). */
export async function publishFeedPromo(): Promise<boolean> {
  const next = state.feedPromo;
  if (!supabase) {
    toast("Saved locally — cloud not connected", "info");
    return true;
  }
  const { error } = await supabase.from("system_settings").upsert(
    {
      key: FEED_PROMO_KEY,
      value: next,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (error) {
    toast(`Feed showcase cloud save failed: ${error.message}`, "danger");
    return false;
  }
  toast("Feed showcase published", "success");
  return true;
}

/** Load feed promo from Supabase (called from live layer). */
export function applyRemoteFeedPromo(value: unknown) {
  if (!value || typeof value !== "object") return;
  set((s) => ({
    ...s,
    feedPromo: mergeFeedPromo(s.feedPromo, value as Partial<FeedPromoConfig>),
  }));
}

/** Load the published mobile-app config from Supabase (called from live layer)
 *  so the admin panel edits the live state instead of a blank draft. */
export function applyRemoteMobileConfig(value: unknown) {
  if (!value || typeof value !== "object") return;
  set((s) => ({
    ...s,
    mobileConfig: mergeMobileConfig(s.mobileConfig, value as Partial<MobileConfig>),
  }));
}

/** Persist draft locally and upsert to Supabase so the Expo app can pull it. */
export async function publishMobileConfig(): Promise<boolean> {
  const next: MobileConfig = {
    ...state.mobileConfig,
    version: state.mobileConfig.version + 1,
    publishedAt: new Date().toISOString(),
  };
  set((s) => ({ ...s, mobileConfig: next }));

  if (!supabase) {
    toast("Published locally — cloud not connected", "info");
    return true;
  }

  const { error } = await supabase.from("system_settings").upsert(
    {
      key: MOBILE_SETTINGS_KEY,
      // Mirrors the clubs tab flag onto the legacy `explore` key so app builds
      // before 1.1.98 honour the same toggles. See toStoredMobileConfig.
      value: toStoredMobileConfig(next),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );

  if (error) {
    toast(`Saved locally · cloud publish failed: ${error.message}`, "danger");
    return false;
  }
  toast(`Mobile config v${next.version} published to devices`, "success");
  return true;
}

export function revokeComp(email: string) {
  set((s) => ({ ...s, comps: s.comps.filter((c) => c.email !== email) }));
  toast("Complimentary access revoked", "info");
}

/* ---------------------------------------------------------------------------
   Marketplace actions
--------------------------------------------------------------------------- */

export function respondToRfq(rfqId: string, message: string) {
  if (!rfqId) {
    toast("Could not submit quote", "danger");
    return;
  }
  set((s) => ({
    ...s,
    rfqs: s.rfqs.map((r) => (r.id === rfqId ? { ...r, quotes: r.quotes + 1 } : r)),
    posts: s.posts.map((p) => {
      if (p.attachment?.type !== "rfq") return p;
      const match =
        p.attachment.rfqId === rfqId ||
        p.id === rfqId ||
        (!p.attachment.rfqId && p.kind === "requirement" && p.id === rfqId);
      if (!match) return p;
      return {
        ...p,
        attachment: {
          ...p.attachment,
          responses: (p.attachment.responses || 0) + 1,
        },
      };
    }),
  }));
  void message;
  toast("Quote submitted — buyer notified");
  // Best-effort cloud quote + count (buyer notified via their RFQ list)
  void (async () => {
    const sb = supabase;
    const uid = state.authUser?.id;
    if (!sb || !uid || !/^[0-9a-f-]{36}$/i.test(rfqId)) return;
    try {
      const { data: rfq } = await sb.from("rfqs").select("buyer_id, quote_count").eq("id", rfqId).maybeSingle();
      await sb.from("quotes").insert({
        rfq_id: rfqId,
        from_user_id: uid,
        to_user_id: (rfq as { buyer_id?: string } | null)?.buyer_id || uid,
        item: message.slice(0, 200) || "Quote",
        terms: message,
        status: "sent",
      });
      const prev =
        typeof (rfq as { quote_count?: number } | null)?.quote_count === "number"
          ? (rfq as { quote_count: number }).quote_count
          : 0;
      await sb.from("rfqs").update({ quote_count: prev + 1 }).eq("id", rfqId);
    } catch {
      /* offline / RLS */
    }
  })();
}

export function sendEnquiry(to: string) {
  toast(`Enquiry sent to ${to}`);
}

/* ---------------------------------------------------------------------------
   Messaging actions
--------------------------------------------------------------------------- */

const AUTO_REPLIES = [
  "Got it — let me check and revert shortly. 🙏",
  "Sounds good. Sharing the details now.",
  "Perfect. I'll confirm availability and get back to you.",
  "Thanks! Sending across the catalogue in a moment.",
  "Noted. Can we hop on a quick call tomorrow?",
];

function isUuid(id: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(id);
}

/** Persist any optimistic / local-only bubbles for a real conversation. */
/**
 * Ids whose insert is already in flight.
 *
 * selectConversation() kicks off flushUnsyncedMessages(), which awaits a dynamic
 * import before reading state. In that gap an optimistic bubble can be added and
 * sent by pushToActive — the flush would then resume, see it as "sending" and
 * send it a SECOND time (duplicate attachment cards / double DB rows).
 */
const inFlightSends = new Set<string>();

async function flushUnsyncedMessages(conversationId: string) {
  if (!isUuid(conversationId) || !state.authUser?.id) return;
  const chat = await import("./chat");
  const list = state.threads[conversationId] || [];
  const pending = list.filter(
    (m) =>
      m.from === "me" &&
      !inFlightSends.has(m.id) &&
      (m.status === "sending" ||
        m.status === "failed" ||
        !isUuid(m.id)),
  );
  for (const msg of pending) {
    if (inFlightSends.has(msg.id)) continue;
    inFlightSends.add(msg.id);
    const res = await chat
      .insertMessageRemote({ conversationId, message: msg })
      .finally(() => inFlightSends.delete(msg.id));
    set((s) => {
      const cur = s.threads[conversationId] || [];
      if (res.error || !res.id) {
        return {
          ...s,
          threads: {
            ...s.threads,
            [conversationId]: cur.map((m) =>
              m.id === msg.id ? { ...m, status: "failed" as const } : m,
            ),
          },
        };
      }
      return {
        ...s,
        threads: {
          ...s.threads,
          [conversationId]: cur
            .filter((m) => m.id !== msg.id && m.id !== res.id)
            .concat([
              {
                ...msg,
                id: res.id!,
                status: "sent" as const,
                createdAt: res.createdAt || msg.createdAt,
              },
            ]),
        },
      };
    });
    if (res.error) toast(res.error, "danger");
  }
}

/**
 * Remove a conversation from the local store.
 *
 * Called after the server RPC succeeds. Drops the thread, its cached messages and
 * its order entry, and clears the active selection if this was the open thread —
 * otherwise the right-hand pane keeps rendering a conversation that no longer
 * exists.
 */
export function removeConversationLocal(id: string) {
  if (!id) return;
  set((s) => {
    const conv = { ...s.conv };
    const threads = { ...s.threads };
    delete conv[id];
    delete threads[id];
    return {
      ...s,
      conv,
      threads,
      convOrder: s.convOrder.filter((x) => x !== id),
      activeConvId: s.activeConvId === id ? "" : s.activeConvId,
    };
  });
}
export function selectConversation(id: string) {
  if (!id) return;
  set((s) => ({
    ...s,
    activeConvId: id,
    conv: { ...s.conv, [id]: { ...s.conv[id], unread: 0 } },
  }));

  /* Agent threads live in ai_threads, not conversations — different store,
     same screen. Everything below this point talks to the messaging tables. */
  if (isAgentConv(id)) {
    void loadAgentConversation(id);
    return;
  }

  // Load history + mark read + peer read receipts
  void import("./chat").then(async ({
    loadMessages,
    markConversationRead,
    getPeerLastReadAt,
    subscribePeerReadReceipts,
  }) => {
    const uid = state.authUser?.id;
    if (!uid || !isUuid(id)) return;
    const [{ messages, error }, peerRead] = await Promise.all([
      loadMessages(id, uid),
      getPeerLastReadAt(id),
    ]);
    if (error) {
      toast(error, "danger");
      return;
    }
    const readMs = peerRead ? new Date(peerRead).getTime() : 0;
    const withReceipts = messages.map((m) => {
      if (m.from !== "me" || !m.createdAt || !readMs) return m;
      const t = new Date(m.createdAt).getTime();
      if (t <= readMs) return { ...m, status: "read" as const };
      return { ...m, status: m.status === "sending" ? m.status : ("sent" as const) };
    });
    set((s) => {
      const existing = s.threads[id] || [];
      // Keep optimistic bubbles not yet on the server
      const pending = existing.filter(
        (m) =>
          m.status === "sending" ||
          m.status === "failed" ||
          (m.from === "me" && !isUuid(m.id)),
      );
      const byId = new Map(withReceipts.map((m) => [m.id, m]));
      for (const p of pending) {
        if (!byId.has(p.id)) byId.set(p.id, p);
      }
      const merged = [...byId.values()].sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (ta && tb) return ta - tb;
        return 0;
      });
      return {
        ...s,
        threads: { ...s.threads, [id]: merged },
        conv: {
          ...s.conv,
          [id]: {
            ...s.conv[id],
            unread: 0,
            peerLastReadAt: peerRead,
          },
        },
      };
    });
    void markConversationRead(id);
    void flushUnsyncedMessages(id);
    // Live read receipts while this chat is open
    try {
      const prev = (globalThis as unknown as { __ubReadUnsub?: Record<string, () => void> })
        .__ubReadUnsub;
      const map = prev || {};
      map[id]?.();
      map[id] = subscribePeerReadReceipts(id, (at) => applyPeerLastRead(id, at));
      (globalThis as unknown as { __ubReadUnsub: Record<string, () => void> }).__ubReadUnsub =
        map;
    } catch {
      /* optional */
    }
  });
}

/** Open a floating Messenger-style chat window (max 3 on desktop, 1 expanded on mobile). */
export function openChatWindow(id: string) {
  if (!id) return;
  haptic("selection");
  set((s) => {
    const mobile = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
    let windows: ChatWindow[];
    if (mobile) {
      // One full-screen sheet at a time on phones.
      windows = [{ id, minimized: false }];
    } else {
      const rest = s.messenger.windows.filter((w) => w.id !== id);
      windows = [{ id, minimized: false }, ...rest].slice(0, MAX_CHAT_WINDOWS);
    }
    return {
      ...s,
      messenger: { launcherOpen: false, windows },
    };
  });
  // Same history load + read path as the full Messages page
  selectConversation(id);
}

export function closeChatWindow(id: string) {
  set((s) => ({
    ...s,
    messenger: {
      ...s.messenger,
      windows: s.messenger.windows.filter((w) => w.id !== id),
    },
  }), false);
}

export function minimizeChatWindow(id: string) {
  set((s) => ({
    ...s,
    messenger: {
      ...s.messenger,
      windows: s.messenger.windows.map((w) => (w.id === id ? { ...w, minimized: true } : w)),
    },
  }), false);
}

export function expandChatWindow(id: string) {
  set((s) => {
    const mobile = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
    const windows = mobile
      ? s.messenger.windows.map((w) =>
          w.id === id ? { ...w, minimized: false } : { ...w, minimized: true },
        )
      : s.messenger.windows.map((w) => (w.id === id ? { ...w, minimized: false } : w));
    return {
      ...s,
      messenger: {
        launcherOpen: false,
        windows,
      },
    };
  }, false);
  // Reload / mark read so the popout matches Messages
  selectConversation(id);
}

export function toggleMessengerLauncher() {
  set((s) => ({
    ...s,
    messenger: { ...s.messenger, launcherOpen: !s.messenger.launcherOpen },
  }), false);
}

export function setMessengerLauncher(open: boolean) {
  set((s) => ({
    ...s,
    messenger: { ...s.messenger, launcherOpen: open },
  }), false);
}

export function closeAllChatWindows() {
  set((s) => ({
    ...s,
    messenger: { launcherOpen: false, windows: [] },
  }), false);
}

export function sendMessage(
  text: string,
  convId?: string,
  opts?: { audioUrl?: string; durationSec?: number },
) {
  const t = text.trim();
  if (!t && !opts?.audioUrl) return;
  if (!state.authUser?.id) {
    toast("Sign in to send messages", "info");
    return;
  }
  haptic("success");
  const id = convId || state.activeConvId;
  if (!id) return;

  const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const msg: ChatMessage = {
    id: tempId,
    from: "me",
    kind: "text",
    text: t || (opts?.audioUrl ? "Voice message" : ""),
    time: clockTime(),
    status: "sending",
    senderId: state.authUser.id,
    createdAt: new Date().toISOString(),
    audioUrl: opts?.audioUrl,
    durationSec: opts?.durationSec,
  };

  set((s) => {
    const pendingAt = s.replyStats.pending[id];
    let responseSamples = s.responseSamples;
    let replied = s.replyStats.replied;
    const pending = { ...s.replyStats.pending };
    if (pendingAt) {
      const waitMin = Math.max(0.5, (Date.now() - pendingAt) / 60000);
      responseSamples = [...responseSamples, waitMin].slice(-40);
      replied += 1;
      delete pending[id];
    }
    const preview = opts?.audioUrl ? "🎤 Voice message" : t;
    return {
      ...s,
      activeConvId: id,
      threads: { ...s.threads, [id]: [...(s.threads[id] || []), msg] },
      conv: { ...s.conv, [id]: { ...s.conv[id], last: preview, time: "now", unread: 0 } },
      convOrder: [id, ...s.convOrder.filter((x) => x !== id)],
      responseSamples,
      replyStats: { ...s.replyStats, replied, pending },
    };
  });

  // An agent answers here rather than a member — the reply comes back from the
  // gateway, with the typing indicator running while it does.
  if (isAgentConv(id)) {
    void sendToAgent(id, t, tempId);
    return;
  }

  // Chat shell not yet linked to a real Supabase conversation — keep "sending"
  // and flush when startChatWith / ensureDm finishes (never fake success).
  if (!isUuid(id)) {
    toast("Opening secure chat… message will send when ready", "info");
    return;
  }

  void import("./chat").then(async ({ insertMessageRemote }) => {
    const res = await insertMessageRemote({ conversationId: id, message: msg });
    set((s) => {
      const list = s.threads[id] || [];
      if (res.error || !res.id) {
        return {
          ...s,
          threads: {
            ...s.threads,
            [id]: list.map((m) =>
              m.id === tempId ? { ...m, status: "failed" as const } : m,
            ),
          },
        };
      }
      // Swap temp id → server id; drop realtime twin if it already arrived
      const withoutDup = list.filter(
        (m) =>
          m.id !== res.id &&
          m.id !== tempId &&
          !(
            m.from === "me" &&
            m.kind === "text" &&
            m.id !== tempId &&
            m.text === msg.text &&
            (m.audioUrl || "") === (msg.audioUrl || "") &&
            m.status === "sent" &&
            Math.abs(
              new Date(m.createdAt || 0).getTime() -
                new Date(msg.createdAt || 0).getTime(),
            ) < 15_000
          ),
      );
      const peerRead = s.conv[id]?.peerLastReadAt;
      const createdAt = res.createdAt || msg.createdAt;
      const isRead =
        peerRead &&
        createdAt &&
        new Date(peerRead).getTime() >= new Date(createdAt).getTime();
      const confirmed: ChatMessage = {
        ...msg,
        id: res.id,
        status: isRead ? "read" : "sent",
        createdAt,
      };
      return {
        ...s,
        threads: { ...s.threads, [id]: [...withoutDup, confirmed] },
      };
    });
    if (res.error) toast(res.error, "danger");
  });
}

/** Retry a failed message (re-inserts to Supabase). */
export function retryMessage(conversationId: string, messageId: string) {
  if (!isUuid(conversationId)) {
    toast("Chat is still opening — try again in a moment", "info");
    return;
  }
  const list = state.threads[conversationId] || [];
  const msg = list.find((m) => m.id === messageId);
  if (!msg || msg.from !== "me") return;
  set((s) => ({
    ...s,
    threads: {
      ...s.threads,
      [conversationId]: (s.threads[conversationId] || []).map((m) =>
        m.id === messageId ? { ...m, status: "sending" as const } : m,
      ),
    },
  }));
  void import("./chat").then(async ({ insertMessageRemote }) => {
    const res = await insertMessageRemote({ conversationId, message: msg });
    set((s) => {
      const cur = s.threads[conversationId] || [];
      if (res.error || !res.id) {
        return {
          ...s,
          threads: {
            ...s.threads,
            [conversationId]: cur.map((m) =>
              m.id === messageId ? { ...m, status: "failed" as const } : m,
            ),
          },
        };
      }
      return {
        ...s,
        threads: {
          ...s.threads,
          [conversationId]: cur
            .filter((m) => m.id !== messageId && m.id !== res.id)
            .concat([
              {
                ...msg,
                id: res.id!,
                status: "sent" as const,
                createdAt: res.createdAt || msg.createdAt,
              },
            ]),
        },
      };
    });
    if (res.error) toast(res.error, "danger");
  });
}

/** True when an optimistic "sending" bubble is the same payload as a remote echo. */
function optimisticMatches(local: ChatMessage, remote: ChatMessage): boolean {
  if (local.from !== "me" || remote.from !== "me") return false;
  if (local.status !== "sending" && local.status !== "sent") return false;
  if (local.kind !== remote.kind) return false;
  if (local.kind === "text" && remote.kind === "text") {
    if (local.audioUrl || remote.audioUrl) {
      return !!(
        local.audioUrl &&
        remote.audioUrl &&
        local.audioUrl === remote.audioUrl
      );
    }
    return local.text === remote.text;
  }
  if (local.kind === "product" && remote.kind === "product") {
    return local.title === remote.title && local.price === remote.price;
  }
  if (
    (local.kind === "quote" && remote.kind === "quote") ||
    (local.kind === "invoice" && remote.kind === "invoice")
  ) {
    return local.ref === remote.ref;
  }
  if (local.kind === "meeting" && remote.kind === "meeting") {
    return local.title === remote.title && local.when === remote.when;
  }
  if (local.kind === "card" && remote.kind === "card") {
    return local.name === remote.name;
  }
  if (local.kind === "location" && remote.kind === "location") {
    return local.place === remote.place;
  }
  if (local.kind === "ai" && remote.kind === "ai") {
    return local.text === remote.text;
  }
  return false;
}

/** Apply a remote message (Realtime INSERT). Dedupes optimistic/own echoes. */
/** Hard-remove a message from a thread (legacy hard-delete path). */
export function removeChatMessageLocal(conversationId: string, messageId: string) {
  set((s) => {
    const list = s.threads[conversationId];
    if (!list?.some((m) => m.id === messageId)) return s;
    const next = list.filter((m) => m.id !== messageId);
    const last = next[next.length - 1];
    const preview = previewFromMessage(last);
    return {
      ...s,
      threads: { ...s.threads, [conversationId]: next },
      conv: { ...s.conv, [conversationId]: { ...s.conv[conversationId], last: preview } },
    };
  });
}

function previewFromMessage(last?: ChatMessage): string {
  if (!last) return "No messages yet";
  if (last.deleted) return "This message was deleted";
  if (last.kind === "text") {
    if (last.audioUrl) return "🎤 Voice message";
    return last.text || "Message";
  }
  return "New message";
}

/** Soft-delete: keep the row, show WhatsApp-style tombstone. */
export function tombstoneChatMessageLocal(conversationId: string, messageId: string) {
  set((s) => {
    const list = s.threads[conversationId];
    if (!list?.some((m) => m.id === messageId)) return s;
    const next = list.map((m) => {
      if (m.id !== messageId) return m;
      return {
        id: m.id,
        from: m.from,
        kind: "text" as const,
        text: "",
        time: m.time,
        deleted: true,
        status: m.status,
        senderId: m.senderId,
        createdAt: m.createdAt,
      };
    });
    const last = next[next.length - 1];
    return {
      ...s,
      threads: { ...s.threads, [conversationId]: next },
      conv: {
        ...s.conv,
        [conversationId]: {
          ...s.conv[conversationId],
          last: previewFromMessage(last),
        },
      },
    };
  });
}

/** Delete my message for everyone. Optimistic tombstone; restores on failure. */
export async function deleteChatMessage(conversationId: string, messageId: string) {
  const list = state.threads[conversationId] || [];
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return;
  const snapshot = list[idx];
  if (snapshot.deleted) return;
  tombstoneChatMessageLocal(conversationId, messageId);
  const { deleteMessageRemote, refreshConversationPreview } = await import("./chat");
  const res = await deleteMessageRemote(messageId);
  if (res.ok) {
    void refreshConversationPreview(conversationId);
  }
  if (!res.ok) {
    set((s) => {
      const cur = s.threads[conversationId] || [];
      const restored = cur.map((m) => (m.id === messageId ? snapshot : m));
      if (!restored.some((m) => m.id === messageId)) {
        restored.splice(Math.min(idx, restored.length), 0, snapshot);
      }
      return {
        ...s,
        threads: { ...s.threads, [conversationId]: restored },
      };
    });
    toast(res.error || "Could not delete message", "danger");
    return;
  }
  toast("Message deleted", "success");
}

export function applyRemoteChatMessage(
  conversationId: string,
  msg: ChatMessage,
  opts?: { bumpUnread?: boolean },
) {
  set((s) => {
    const list = s.threads[conversationId] || [];
    if (list.some((m) => m.id === msg.id)) return s;
    // Drop matching optimistic bubbles (text AND attachments) so they never double
    const cleaned = list.filter((m) => !optimisticMatches(m, msg));

    const peerRead = s.conv[conversationId]?.peerLastReadAt;
    const withReceipt: ChatMessage =
      msg.from === "me" && peerRead && msg.createdAt
        ? {
            ...msg,
            status:
              new Date(peerRead).getTime() >= new Date(msg.createdAt).getTime()
                ? "read"
                : msg.status || "sent",
          }
        : msg;

    const focused =
      s.activeConvId === conversationId ||
      s.messenger.windows.some((w) => w.id === conversationId && !w.minimized);
    const prevUnread = s.conv[conversationId]?.unread ?? 0;
    const preview =
      withReceipt.kind === "text" && withReceipt.audioUrl
        ? "🎤 Voice message"
        : withReceipt.kind === "text" || withReceipt.kind === "ai"
          ? withReceipt.text
          : "New message";

    return {
      ...s,
      threads: { ...s.threads, [conversationId]: [...cleaned, withReceipt] },
      conv: {
        ...s.conv,
        [conversationId]: {
          // Spread first: this used to rebuild the entry from scratch, which
          // silently dropped businessId / businessName / iAmBusiness on every
          // incoming message. A business thread then looked like a plain DM
          // with the customer until the next full list refresh — and with the
          // flag gone, the Personal / Business tabs disappeared with it.
          ...s.conv[conversationId],
          unread: focused || withReceipt.from === "me" || !opts?.bumpUnread ? 0 : prevUnread + 1,
          last: preview,
          time: "now",
        },
      },
      convOrder: [
        conversationId,
        ...s.convOrder.filter((x) => x !== conversationId),
      ],
      replyStats:
        withReceipt.from === "them"
          ? {
              ...s.replyStats,
              pending: { ...s.replyStats.pending, [conversationId]: Date.now() },
            }
          : s.replyStats,
    };
  });
}

/** Mark my outbound messages as read when peer's last_read_at advances. */
export function applyPeerLastRead(conversationId: string, lastReadAt: string | null) {
  if (!lastReadAt) return;
  const readMs = new Date(lastReadAt).getTime();
  if (!Number.isFinite(readMs)) return;
  set((s) => {
    const list = s.threads[conversationId] || [];
    let changed = false;
    const next = list.map((m) => {
      if (m.from !== "me" || m.status === "failed" || m.status === "sending") return m;
      if (!m.createdAt) return m;
      const t = new Date(m.createdAt).getTime();
      if (t <= readMs && m.status !== "read") {
        changed = true;
        return { ...m, status: "read" as const };
      }
      return m;
    });
    if (!changed) {
      return {
        ...s,
        conv: {
          ...s.conv,
          [conversationId]: {
            ...s.conv[conversationId],
            peerLastReadAt: lastReadAt,
          },
        },
      };
    }
    return {
      ...s,
      threads: { ...s.threads, [conversationId]: next },
      conv: {
        ...s.conv,
        [conversationId]: {
          ...s.conv[conversationId],
          peerLastReadAt: lastReadAt,
        },
      },
    };
  });
}

/** Reload conversation list into the store (no new Realtime subscriptions). */
async function refreshConversationListOnly() {
  const chat = await import("./chat");
  // Keep the open thread listed even before its first message is sent.
  const { convs, error } = await chat.loadMyConversations({
    keepId: state.activeConvId || undefined,
  });
  if (error) {
    console.warn("[messages] load conversations failed:", error);
    return;
  }
  if (!convs.length) return;
  const conv: Record<string, ConvState> = {};
  const order: string[] = [];
  for (const c of convs) {
    order.push(c.id);
    conv[c.id] = {
      unread: c.unread,
      last: c.last,
      time: c.time || "now",
      online: false,
      businessId: c.businessId ?? null,
      businessName: c.business?.name ?? null,
      iAmBusiness: !!c.iAmBusiness,
    };
    convPerson[c.id] = {
      name: c.peer.name,
      role: c.peer.role,
      company: c.peer.company,
      city: c.peer.city,
      verified: c.peer.verified,
      trust: c.peer.trust,
      avatarUrl: c.peer.avatarUrl,
    };
  }
  set((s) => {
    // Drop stale local-only shells when we have real conversations
    const nextConv: Record<string, ConvState> = { ...conv };
    for (const [cid, st] of Object.entries(s.conv)) {
      if (!isUuid(cid) && !nextConv[cid]) {
        // keep temporary shells that are still opening
        nextConv[cid] = st;
      } else if (isUuid(cid) && !nextConv[cid]) {
        // keep uuid convs not in this page (shouldn't happen)
        nextConv[cid] = st;
      }
    }
    return {
      ...s,
      conv: nextConv,
      convOrder: [
        ...order,
        ...s.convOrder.filter((id) => !order.includes(id) && !isUuid(id)),
      ],
      activeConvId:
        s.activeConvId && (nextConv[s.activeConvId] || s.conv[s.activeConvId])
          ? s.activeConvId
          : order[0] || s.activeConvId || "",
    };
  });
}

/* ── Named agents as pinned conversations ────────────────────────────────────
   Venu Kalyan and anyone added after him appear at the top of the rail as an
   ordinary thread. The rows are synthetic (id `agent:<key>`) — see
   @/lib/agent-chat for why they are not rows in `conversations` — but from
   here down they move through the same conv / convPerson / threads maps as
   every real chat, so the list, the header, the composer and the bubbles all
   work without knowing an agent exists. */

/** Which `ai_threads` row each agent conversation is currently appending to. */
const agentThreadId: Record<string, string | null> = {};
/** Personas by conversation id, so the header and bubbles can name them. */
export const agentPersona: Record<string, AiPersona> = {};

let agentChatsReady: Promise<void> | null = null;

/**
 * Register the agent rows and give each one its last line.
 *
 * Runs once per session alongside the conversation hydrate. Only the preview
 * is fetched here — the full history waits until the thread is opened, exactly
 * like a real conversation.
 */
export function ensureAgentChats(): Promise<void> {
  if (agentChatsReady) return agentChatsReady;
  agentChatsReady = (async () => {
    const personas = await listAiPersonas();
    if (!personas.length) return;

    const ids: string[] = [];
    for (const p of personas) {
      const id = agentConvId(p.key);
      ids.push(id);
      agentPersona[id] = p;
      convPerson[id] = {
        name: p.name,
        role: p.tagline,
        company: p.tagline,
        city: "",
        verified: true,
      };
    }

    set((s) => {
      const conv = { ...s.conv };
      for (const p of personas) {
        const id = agentConvId(p.key);
        /* Re-registering must not wipe a row that already carries a real last
           line — the greeting is only a stand-in until the first exchange. */
        const prev = conv[id];
        conv[id] = prev
          ? { ...prev, online: true, pinned: true }
          : {
              unread: 0,
              last: previewOf(p.greeting) || "Tap to start",
              time: "",
              /* Always reachable — there is no "last seen" to be honest about. */
              online: true,
              pinned: true,
            };
      }
      return {
        ...s,
        conv,
        convOrder: [...ids, ...s.convOrder.filter((x) => !ids.includes(x))],
      };
    });

    /* Refine each row's preview from the conversation already under way, so
       the rail shows where you left off rather than the greeting forever. */
    await Promise.all(
      personas.map(async (p) => {
        const id = agentConvId(p.key);
        const threadId = await latestAgentThreadId(p.key);
        agentThreadId[id] = threadId;
        if (!threadId) return;
        const rows = await loadAiThread(threadId);
        const last = rows.at(-1);
        if (!last) return;
        set((s) => ({
          ...s,
          conv: {
            ...s.conv,
            [id]: {
              ...s.conv[id],
              last:
                (last.role === "user" ? "You: " : "") + previewOf(last.content),
              time: last.createdAt ? shortTime(last.createdAt) : "",
            },
          },
        }));
      }),
    );
  })();
  return agentChatsReady;
}

/** "14:05" for today, "12 Jul" before that — the rail's own clock format. */
function shortTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

/**
 * Open an agent thread: pull its history from `ai_threads` into the normal
 * message map. The greeting stands in as the opening message when there is no
 * history yet, so the chat is never a blank screen with a stranger's name on
 * it.
 */
async function loadAgentConversation(id: string) {
  await ensureAgentChats();
  const persona = agentPersona[id];
  if (!persona) return;

  let threadId = agentThreadId[id];
  if (threadId === undefined) {
    threadId = await latestAgentThreadId(persona.key);
    agentThreadId[id] = threadId;
  }

  const history: ChatMessage[] = [];
  if (threadId) {
    const rows = await loadAiThread(threadId);
    for (const r of rows) {
      history.push({
        id: r.id,
        from: r.role === "user" ? "me" : "them",
        kind: "text",
        text: r.content,
        time: r.createdAt ? shortTime(r.createdAt) : "",
        createdAt: r.createdAt,
        status: r.role === "user" ? "read" : undefined,
        /* Personas answer in Markdown — bold lines, numbered steps. Rendered
           as plain text it arrives full of asterisks and hashes. */
        markdown: r.role !== "user",
      });
    }
  }

  if (!history.length && persona.greeting) {
    history.push({
      id: `${id}_greeting`,
      from: "them",
      kind: "text",
      text: persona.greeting,
      time: "",
      markdown: true,
    });
  }

  set((s) => {
    /* Anything still in flight stays — a question asked a second ago must not
       vanish because the history finished loading after it. */
    const pending = (s.threads[id] || []).filter(
      (m) => m.status === "sending" || m.status === "failed",
    );
    return { ...s, threads: { ...s.threads, [id]: [...history, ...pending] } };
  });
}

/**
 * Send to an agent and let them reply.
 *
 * The typing indicator is the whole point of this path: the answer is fetched
 * whole rather than streamed, and the dots run for as long as it takes, so the
 * exchange has the rhythm of a person composing a reply instead of a console
 * printing one.
 */
async function sendToAgent(id: string, text: string, tempId: string) {
  const persona = agentPersona[id];
  if (!persona) return;

  const startedAt = Date.now();
  set((s) => ({
    ...s,
    threads: {
      ...s.threads,
      [id]: (s.threads[id] || []).map((m) =>
        m.id === tempId ? { ...m, status: "read" as const } : m,
      ),
    },
    conv: { ...s.conv, [id]: { ...s.conv[id], typing: true } },
  }));

  let threadId = agentThreadId[id];
  if (threadId === undefined) {
    threadId = await latestAgentThreadId(persona.key);
  }

  const res = await askAgent({
    personaKey: persona.key,
    threadId: threadId ?? null,
    prompt: text,
  });

  /* Never blink: if the reply beat the indicator, hold the dots long enough to
     be seen. This is a floor, not an added wait on a slow answer. */
  const elapsed = Date.now() - startedAt;
  if (elapsed < MIN_TYPING_MS) {
    await new Promise((r) => setTimeout(r, MIN_TYPING_MS - elapsed));
  }

  agentThreadId[id] = res.threadId ?? threadId ?? null;

  if (!res.text) {
    set((s) => ({
      ...s,
      conv: { ...s.conv, [id]: { ...s.conv[id], typing: false } },
    }));
    toast(res.error || "Could not reach the agent — try again", "danger");
    return;
  }

  const reply: ChatMessage = {
    id: `${id}_${Date.now()}`,
    from: "them",
    kind: "text",
    text: res.text,
    time: clockTime(),
    createdAt: new Date().toISOString(),
    markdown: true,
  };

  set((s) => ({
    ...s,
    threads: { ...s.threads, [id]: [...(s.threads[id] || []), reply] },
    conv: {
      ...s.conv,
      [id]: {
        ...s.conv[id],
        typing: false,
        last: previewOf(res.text),
        time: "now",
        unread: s.activeConvId === id ? 0 : (s.conv[id]?.unread || 0) + 1,
      },
    },
  }));
}

/** Single messaging realtime bus — avoid stacking subscribe() on msgs-all. */
let messagingLiveTeardown: (() => void) | null = null;
let messagingHydrateInFlight: Promise<() => void> | null = null;

/** Hydrate conversation list + global realtime message bus. */
export async function hydrateMessaging(): Promise<() => void> {
  const uid = state.authUser?.id;
  if (!uid || !supabase) return () => {};

  // Coalesce concurrent hydrates (auth + live layer both call this)
  if (messagingHydrateInFlight) return messagingHydrateInFlight;

  messagingHydrateInFlight = (async () => {
  // Tear down previous bus before opening a new one
  messagingLiveTeardown?.();
  messagingLiveTeardown = null;

  const chat = await import("./chat");
  // Drop any leftover Realtime channels from prior sessions / HMR
  chat.resetMessageSubscriptions();
  await refreshConversationListOnly();
  /* After the real list, so the agent rows are not overwritten by the refresh
     that follows them. They do not block it — the rail renders either way. */
  void ensureAgentChats();

  // Global realtime: every new message for conversations I'm in
  const unsubMsg = chat.subscribeToMessages((row) => {
    const myId = state.authUser?.id;
    if (!myId) return;
    const mapped = chat.mapDbMessage(
      {
        id: row.id,
        sender_id: row.sender_id,
        kind: row.kind,
        body: row.body,
        created_at: row.created_at,
      },
      myId,
    );
    applyRemoteChatMessage(row.conversation_id, mapped, {
      bumpUnread: mapped.from === "them",
    });
    // New thread — refresh list only (do NOT re-subscribe Realtime)
    if (!state.conv[row.conversation_id]) {
      void refreshConversationListOnly();
    }
  });

  // Peer deleted a message — soft-delete tombstone or hard-remove.
  const unsubDel = chat.subscribeToMessageDeletes(({ id, conversation_id, mode }) => {
    const apply = (cid: string) => {
      if (mode === "tombstone") tombstoneChatMessageLocal(cid, id);
      else removeChatMessageLocal(cid, id);
    };
    if (conversation_id) {
      apply(conversation_id);
      return;
    }
    for (const cid of Object.keys(state.threads)) apply(cid);
  });

  let listTimer: number | undefined;
  const unsubList = chat.subscribeToConversationList(() => {
    if (typeof window === "undefined") return;
    window.clearTimeout(listTimer);
    listTimer = window.setTimeout(() => {
      void chat
        .loadMyConversations({ keepId: state.activeConvId || undefined })
        .then(({ convs: next }) => {
        if (!next.length) return;
        set((s) => {
          const conv = { ...s.conv };
          const order = [...s.convOrder];
          for (const c of next) {
            conv[c.id] = {
              unread: c.unread,
              last: c.last,
              time: c.time || conv[c.id]?.time || "now",
              online: conv[c.id]?.online,
            };
            if (!order.includes(c.id)) order.unshift(c.id);
            convPerson[c.id] = {
              name: c.peer.name,
              role: c.peer.role,
              company: c.peer.company,
              city: c.peer.city,
              verified: c.peer.verified,
              trust: c.peer.trust,
              avatarUrl: c.peer.avatarUrl,
            };
          }
          // Sort by last activity from server order
          const serverOrder = next.map((c) => c.id);
          const rest = order.filter((id) => !serverOrder.includes(id));
          return { ...s, conv, convOrder: [...serverOrder, ...rest] };
        });
      });
    }, 200);
  });

  const teardown = () => {
    unsubMsg();
    unsubDel();
    unsubList();
    void import("./chat").then((c) => c.resetMessageSubscriptions());
    if (typeof window !== "undefined") window.clearTimeout(listTimer);
    if (messagingLiveTeardown === teardown) messagingLiveTeardown = null;
  };
  messagingLiveTeardown = teardown;
  return teardown;
  })().finally(() => {
    messagingHydrateInFlight = null;
  });

  return messagingHydrateInFlight;
}

/** Counterparty rates a deal / product after marketplace activity. */
export function submitDealReview(input: {
  productId: string;
  productTitle: string;
  from: string;
  rating: number;
  text: string;
}) {
  const rating = Math.min(5, Math.max(1, Math.round(input.rating)));
  const review: DealReview = {
    id: uid("dr"),
    productId: input.productId,
    productTitle: input.productTitle,
    from: input.from.trim() || "Buyer",
    rating,
    text: input.text.trim(),
    createdAt: Date.now(),
  };
  set((s) => {
    const dealReviews = [review, ...s.dealReviews];
    // Keep product.rating in sync for catalogue cards.
    const live = productLiveRating(input.productId, dealReviews, 0);
    return {
      ...s,
      dealReviews,
      products: s.products.map((p) =>
        p.id === input.productId
          ? { ...p, rating: live.count ? live.rating : p.rating }
          : p,
      ),
    };
  });
  toast("Review published — rating updated", "success");
}

/* Business-action messages — quotes, invoices, meetings, cards, location, AI. */
function pushToActive(build: (id: string, time: string) => ChatMessage, preview: string, convId?: string) {
  const id = convId || state.activeConvId;
  if (!id) return;
  const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const msg = {
    ...build(tempId, clockTime()),
    status: "sending" as const,
    senderId: state.authUser?.id,
    createdAt: new Date().toISOString(),
  };
  set((s) => ({
    ...s,
    activeConvId: id,
    threads: { ...s.threads, [id]: [...(s.threads[id] || []), msg] },
    conv: { ...s.conv, [id]: { ...s.conv[id], last: preview, time: "now" } },
    convOrder: [id, ...s.convOrder.filter((x) => x !== id)],
  }));
  if (!isUuid(id) || !state.authUser?.id) {
    // Stay "sending" until a real conversation id is ready (flushed later)
    if (!state.authUser?.id) toast("Sign in to send messages", "info");
    return;
  }
  // Claim this bubble before yielding so a concurrent flush can't re-send it.
  inFlightSends.add(tempId);
  void import("./chat").then(async ({ insertMessageRemote }) => {
    const res = await insertMessageRemote({ conversationId: id, message: msg }).finally(
      () => inFlightSends.delete(tempId),
    );
    set((s) => {
      const list = s.threads[id] || [];
      if (res.error || !res.id) {
        return {
          ...s,
          threads: {
            ...s.threads,
            [id]: list.map((m) =>
              m.id === tempId ? { ...m, status: "failed" as const } : m,
            ),
          },
        };
      }
      return {
        ...s,
        threads: {
          ...s.threads,
          [id]: list
            .filter((m) => m.id !== tempId && m.id !== res.id)
            .concat([{ ...msg, id: res.id, status: "sent", createdAt: res.createdAt }]),
        },
      };
    });
    if (res.error) toast(res.error, "danger");
  });
}

export function sendProductCard(
  p: { title: string; price: string; seller: string },
  convId?: string,
) {
  pushToActive(
    (id, time) => ({ id, from: "me", kind: "product", ...p, time }),
    `Shared product · ${p.title}`,
    convId,
  );
  toast("Product shared", "info");
}

export function sendQuotation(
  q: { ref: string; item: string; terms: string; total: string; lead: string },
  convId?: string,
) {
  pushToActive(
    (id, time) => ({ id, from: "me", kind: "quote", ...q, time }),
    `Quotation ${q.ref}`,
    convId,
  );
  toast("Quotation sent", "success");
}

export function sendInvoice(
  inv: { ref: string; item: string; total: string; due: string },
  convId?: string,
) {
  pushToActive(
    (id, time) => ({ id, from: "me", kind: "invoice", ...inv, time }),
    `Invoice ${inv.ref}`,
    convId,
  );
  toast("Invoice sent", "success");
}

export function sendMeeting(
  m: { title: string; when: string; mode: string },
  convId?: string,
) {
  pushToActive(
    (id, time) => ({ id, from: "me", kind: "meeting", ...m, time }),
    `Meeting · ${m.title}`,
    convId,
  );
  toast("Meeting invite sent", "success");
}

export function sendBusinessCard(convId?: string) {
  const p = state.userProfile;
  const name = p.name || state.authUser?.name || "Member";
  const company = p.company || state.userBusiness.name || "";
  const role = p.role || "";
  pushToActive(
    (id, time) => ({ id, from: "me", kind: "card", name, company, role, time }),
    "Shared business card",
    convId,
  );
  toast("Business card shared", "info");
}

export function sendLocation(loc: { place: string; city: string }, convId?: string) {
  pushToActive(
    (id, time) => ({ id, from: "me", kind: "location", ...loc, time }),
    `Shared location · ${loc.place}`,
    convId,
  );
  toast("Location shared", "info");
}

export function sendAiNote(text: string, convId?: string) {
  pushToActive((id, time) => ({ id, from: "me", kind: "ai", text, time }), "AI note", convId);
}

export function acceptQuote(ref: string) {
  const id = state.activeConvId;
  const msg: ChatMessage = {
    id: uid("m"),
    from: "me",
    kind: "text",
    text: `✅ Quotation ${ref} accepted. Please share the proforma invoice.`,
    time: clockTime(),
  };
  set((s) => ({
    ...s,
    threads: { ...s.threads, [id]: [...(s.threads[id] || []), msg] },
    conv: { ...s.conv, [id]: { ...s.conv[id], last: msg.text, time: "now" } },
  }));
  toast("Quote accepted — order created");
}

export function counterQuote() {
  toast("Counter-offer sent", "info");
}

export function startChatWith(
  name: string,
  opts?: {
    popout?: boolean;
    role?: string;
    company?: string;
    city?: string;
    /** Prefer this user id for a real DM */
    userId?: string;
  },
) {
  const displayName = (name || "").trim() || "Member";

  // Existing conversation by display name (prefer real UUID)
  let entry = Object.entries(convPerson).find(([, p]) => p.name === displayName);
  let id = entry?.[0];

  if (id && !isUuid(id)) {
    const real = Object.entries(convPerson).find(
      ([cid, p]) => p.name === displayName && isUuid(cid),
    );
    if (real) {
      id = real[0];
      entry = real;
    }
  }

  if (id && isUuid(id)) {
    selectConversation(id);
    if (opts?.popout) openChatWindow(id);
    return id;
  }

  // Optimistic local shell while we resolve/create remote DM
  const localId = id || uid("c");
  const person: Person = {
    name: displayName,
    role: opts?.role?.trim() || entry?.[1]?.role || "Business contact",
    company: opts?.company?.trim() || entry?.[1]?.company || "",
    city: opts?.city?.trim() || entry?.[1]?.city || state.userProfile.city || "",
  };
  convPerson[localId] = person;
  set((s) => ({
    ...s,
    conv: {
      ...s.conv,
      [localId]: s.conv[localId] || {
        unread: 0,
        last: "Start the conversation",
        time: "now",
        online: false,
      },
    },
    convOrder: [localId, ...s.convOrder.filter((x) => x !== localId)],
    threads: { ...s.threads, [localId]: s.threads[localId] || [] },
    activeConvId: localId,
  }));

  if (opts?.popout) openChatWindow(localId);

  // Resolve Unikbiz profile + open real conversation
  void import("./chat").then(async (chat) => {
    if (!state.authUser?.id) {
      toast("Sign in to message on Unikbiz", "info");
      return;
    }
    let peerId = opts?.userId;
    if (!peerId) {
      const found = await chat.findProfileByName(displayName);
      if (found.error || !found.profile) {
        toast(found.error || "User not found — they need a Unikbiz account", "danger");
        return;
      }
      peerId = found.profile.id;
      convPerson[localId] = {
        name: found.profile.name,
        role: found.profile.role || opts?.role || "",
        company: found.profile.company || opts?.company || "",
        city: found.profile.city || opts?.city || "",
        avatarUrl: found.profile.avatarUrl,
      };
    } else {
      // Prefer live profile details when we only have an id
      const found = await chat.findProfileById(peerId);
      if (found.profile) {
        convPerson[localId] = {
          name: found.profile.name || displayName,
          role: found.profile.role || opts?.role || "",
          company: found.profile.company || opts?.company || "",
          city: found.profile.city || opts?.city || "",
          avatarUrl: found.profile.avatarUrl,
        };
      }
    }

    const { conversationId, error } = await chat.ensureDmConversation(peerId);
    if (error || !conversationId) {
      toast(error || "Could not open chat", "danger");
      return;
    }

    // Migrate local shell → real id
    const migratedPerson = convPerson[localId] || person;
    convPerson[conversationId] = migratedPerson;
    if (localId !== conversationId) delete convPerson[localId];

    set((s) => {
      const conv = { ...s.conv };
      const threads = { ...s.threads };
      const shell = conv[localId] || {
        unread: 0,
        last: "Start the conversation",
        time: "now",
        online: false,
      };
      delete conv[localId];
      conv[conversationId] = { ...shell, ...conv[conversationId] };
      if (threads[localId]) {
        const moved = threads[localId].map((m) =>
          m.from === "me" && !isUuid(m.id)
            ? { ...m, status: "sending" as const }
            : m,
        );
        threads[conversationId] = [
          ...(threads[conversationId] || []),
          ...moved,
        ];
        delete threads[localId];
      }
      return {
        ...s,
        conv,
        threads,
        convOrder: [
          conversationId,
          ...s.convOrder.filter((x) => x !== localId && x !== conversationId),
        ],
        // Always focus the chat we just opened (even if user switched tabs)
        activeConvId: conversationId,
        messenger: {
          ...s.messenger,
          windows: s.messenger.windows.map((w) =>
            w.id === localId ? { ...w, id: conversationId } : w,
          ),
        },
      };
    });
    selectConversation(conversationId);
    if (opts?.popout) openChatWindow(conversationId);
    void flushUnsyncedMessages(conversationId);
  });

  return localId;
}

/* ---------------------------------------------------------------------------
   Notifications — cloud is source of truth (Supabase `notifications` + Realtime).
   Tap to open → DELETE row (auto-remove). Explicit dismiss → DELETE.
   Rows older than 15 days are purged (client + DB job).
--------------------------------------------------------------------------- */

/** Inbox retention — keep in sync with migration 0063_notifications_ttl. */
export const NOTICE_TTL_DAYS = 15;

export function noticeCutoffIso(days = NOTICE_TTL_DAYS): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function markNoticeRead(id: string) {
  if (!id) return;
  set((s) => ({
    ...s,
    notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
  }), false);
  void persistNoticeReadRemote(id);
}

export function markAllNoticesRead() {
  const unread = state.notifications.filter((n) => !n.read).length;
  set((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }), false);
  if (unread > 0) toast("All notifications marked as read", "info");
  void persistAllNoticesReadRemote();
}

/** Remove from UI and delete permanently from the database. */
export function dismissNotice(id: string) {
  if (!id) return;
  set((s) => ({ ...s, notifications: s.notifications.filter((n) => n.id !== id) }), false);
  void deleteNoticeRemote(id);
}

/**
 * Open a notification: remove it from the inbox (+ DB) then let the caller
 * navigate. Prefer this over mark-read when the user taps the row.
 */
export function openAndDismissNotice(id: string) {
  dismissNotice(id);
}

/** Mark read for now (same as read in DB — no separate snooze column). */
export function snoozeNotice(id: string) {
  if (!id) return;
  set((s) => ({
    ...s,
    notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
  }), false);
  toast("Marked as read", "info");
  void persistNoticeReadRemote(id);
}

/** Accept from the notifications inbox (actor = requester display name). */
export function acceptConnectionRequest(id: string, actor: string) {
  set((s) => ({
    ...s,
    conn: { ...s.conn, [actor]: "connected" },
    // Accepting consumes the request notice — remove from inbox + DB
    notifications: s.notifications.filter((n) => n.id !== id),
  }));
  toast(`You're now connected with ${actor}`, "success");
  void persistConnectionRemote(actor, "connected");
  void deleteNoticeRemote(id);
}

/** Decline from the notifications inbox. */
export function declineConnectionRequest(id: string, actor: string) {
  set((s) => ({
    ...s,
    conn: { ...s.conn, [actor]: "none" },
    // Remove declined request notice from inbox + DB
    notifications: s.notifications.filter((n) => n.id !== id),
  }));
  toast(`Declined connection from ${actor}`, "info");
  void persistConnectionRemote(actor, "none");
  void deleteNoticeRemote(id);
}

/**
 * Delete this signed-in user's notifications older than 15 days (RLS-scoped).
 * Global purge runs via pg_cron + purge_old_notifications() (service_role).
 */
export async function purgeExpiredNoticesRemote() {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid) return;
  const cutoff = noticeCutoffIso();
  try {
    await sb
      .from("notifications")
      .delete()
      .eq("user_id", uid)
      .lt("created_at", cutoff);
  } catch {
    /* offline */
  }
}

async function persistNoticeReadRemote(id: string) {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid || !id) return;
  // Only UUID rows live in Supabase — skip any leftover local ids
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  try {
    const { error } = await sb
      .from("notifications")
      .update({ read: true })
      .eq("id", id)
      .eq("user_id", uid);
    if (error) toast(error.message || "Could not update notification", "danger");
  } catch {
    /* offline */
  }
}

async function persistAllNoticesReadRemote() {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid) return;
  try {
    const { error } = await sb
      .from("notifications")
      .update({ read: true })
      .eq("user_id", uid)
      .eq("read", false);
    if (error) toast(error.message || "Could not mark all as read", "danger");
  } catch {
    /* offline */
  }
}

async function deleteNoticeRemote(id: string) {
  const sb = supabase;
  const uid = state.authUser?.id;
  if (!sb || !uid || !id) return;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  try {
    const { error } = await sb
      .from("notifications")
      .delete()
      .eq("id", id)
      .eq("user_id", uid);
    if (error) {
      toast(error.message || "Could not remove notification", "danger");
      // Re-fetch so UI matches DB if delete failed
      void import("./supabase/live").then((m) => m.refetchNow());
    }
  } catch {
    /* offline */
  }
}
