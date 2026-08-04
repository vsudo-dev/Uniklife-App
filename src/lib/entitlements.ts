"use client";

/**
 * Client entitlement engine — the single source of truth for what a user can
 * do. NOTHING in the UI should hardcode plan permissions (`if plan === "max"`);
 * call `hasFeature("messages.direct")` / `getLimit("posts.create")` instead.
 *
 * All values come from the server RPC `resolve_user_access`, which folds
 * together: plan entitlements ∩ global feature flags + per-user overrides +
 * current-period usage. Staff can change any of those live and the next fetch
 * (or realtime refresh) reflects it — no deploy, no logout.
 */

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";

export type EntitlementValue = {
  enabled: boolean;
  /** limit_value: undefined = boolean feature, -1 = unlimited, else the cap. */
  limit?: number;
  unit?: "month" | "count" | "bytes" | "level";
  used?: number;
  remaining?: number | null;
};

export type EnforcementMode = "off" | "warn" | "hard";

export type UserAccess = {
  planCode: "free" | "pro" | "max";
  /** `promo` = a platform-wide free-access campaign, not anything this user bought. */
  source: "free" | "subscription" | "comp" | "promo" | "override" | "grandfathered" | "system";
  subscriptionStatus: string;
  billingCycle: "monthly" | "yearly";
  autoPayEnabled: boolean;
  currentPeriodEnd: string | null;
  nextChargeAt: string | null;
  /** Platform-wide switch: `warn` records denials without blocking the write. */
  enforcementMode: EnforcementMode;
  entitlements: Record<string, EntitlementValue>;
};

export const FREE_ACCESS: UserAccess = {
  planCode: "free",
  source: "free",
  subscriptionStatus: "active",
  billingCycle: "monthly",
  autoPayEnabled: false,
  currentPeriodEnd: null,
  nextChargeAt: null,
  enforcementMode: "warn",
  entitlements: {},
};

/**
 * Feature keys, named once. Every gate in the app refers to these rather than a
 * string literal, so a key renamed in the registry breaks the build instead of
 * silently opening a paywall.
 */
export const FEATURE = {
  posts: "social.posts",
  imagesPerPost: "social.images_per_post",
  connections: "network.connections",
  directMessages: "messages.direct",
  businessDirectory: "business.directory",
  businessEnquiries: "business.enquiries",
  quotations: "business.quotations",
  catalogue: "business.catalogue",
  businessProfiles: "business.profiles",
  analytics: "business.analytics",
  analyticsAdvanced: "business.analytics.advanced",
  collaborations: "collaborations",
  cityClubs: "city_clubs",
  rfqCreate: "rfq.create",
  // Post kinds — each is an on/off flag checked alongside the monthly count.
  postUpdate: "post.update",
  postQuestion: "post.question",
  postAchievement: "post.achievement",
  postPoll: "post.poll",
  mediaImage: "post.media.image",
  mediaVideo: "post.media.video",
  mediaDoc: "post.media.doc",
  comments: "comments.create",
  reviews: "reviews.create",
  communitiesCreate: "communities.create",
  eventsCreate: "events.create",
  eventsRegister: "events.register",
  eventsPremium: "events.premium",
  lmsPremium: "lms.premium",
  ai: "ai_assistant",
  aiAdvanced: "ai_assistant.advanced",
  storage: "storage.bytes",
  uploadMax: "upload.max_bytes",
  verification: "verification.eligible",
  prioritySupport: "support.priority",
  searchBoost: "search.boost",
  /**
   * Surface flags — whole sections, not plan perks.
   *
   * Everything above answers "does this plan include it". These four answer
   * "does this exist on the platform at all", which used to be a deploy. They
   * are seeded on for every plan, so the only control that matters is the
   * kill-switch on Plans & feature flags. `productCreate` ships off: product
   * posting is not ready to be offered, so nothing may show it until staff
   * turn it on.
   */
  surfaceProducts: "surface.products",
  surfaceRequirements: "surface.requirements",
  surfaceLearning: "surface.learning",
  productCreate: "product.create",
} as const;

export type FeatureKey = (typeof FEATURE)[keyof typeof FEATURE];

/** Customer-facing names, so a paywall never says "rfq.create". */
export const FEATURE_LABELS: Record<string, string> = {
  "social.posts": "posts",
  "social.images_per_post": "images per post",
  "network.connections": "connections",
  "messages.direct": "direct messaging",
  "business.enquiries": "business enquiries",
  "business.quotations": "quotations",
  "business.catalogue": "catalogue items",
  "business.profiles": "business profiles",
  "business.analytics": "business analytics",
  "business.analytics.advanced": "advanced analytics",
  collaborations: "collaborations",
  city_clubs: "city clubs",
  "rfq.create": "requirements",
  "post.update": "posts",
  "post.question": "questions",
  "post.achievement": "achievement posts",
  "post.poll": "polls",
  "post.media.image": "photos in posts",
  "post.media.video": "video in posts",
  "post.media.doc": "documents in posts",
  "comments.create": "comments",
  "reviews.create": "reviews",
  "communities.create": "communities",
  "events.create": "events",
  "events.register": "event registration",
  "events.premium": "premium events",
  "lms.premium": "premium courses",
  ai_assistant: "AI credits",
  "ai_assistant.advanced": "advanced AI",
  "storage.bytes": "storage",
  "upload.max_bytes": "upload size",
  "verification.eligible": "verification",
  "support.priority": "priority support",
  "search.boost": "search visibility",
  "surface.products": "products",
  "surface.requirements": "requirements",
  "surface.learning": "learning",
  "product.create": "product posting",
};

export function featureLabel(key: string): string {
  return FEATURE_LABELS[key] ?? key;
}

/** Unlimited when limit is negative (-1); a real cap otherwise. */
export function isUnlimited(v?: EntitlementValue): boolean {
  return !!v && typeof v.limit === "number" && v.limit < 0;
}

/** Pure helpers over a resolved access object (for use outside React too). */
export function featureEnabled(access: UserAccess | null, key: string): boolean {
  return !!access?.entitlements[key]?.enabled;
}
export function limitOf(access: UserAccess | null, key: string): number | null {
  const v = access?.entitlements[key];
  if (!v || v.limit === undefined || v.limit === null) return null; // boolean/n-a
  return v.limit;
}
export function remainingOf(access: UserAccess | null, key: string): number | null {
  const v = access?.entitlements[key];
  if (!v) return 0;
  if (isUnlimited(v)) return null; // unlimited
  return v.remaining ?? (v.limit ?? 0);
}
/** True when a metered feature has run out (0 remaining and not unlimited). */
export function atLimit(access: UserAccess | null, key: string): boolean {
  const v = access?.entitlements[key];
  if (!v || !v.enabled) return true;
  if (isUnlimited(v)) return false;
  if (v.remaining === undefined || v.remaining === null) return false;
  return v.remaining <= 0;
}

/** How a limit reads to a person: "3 of 10 left this month", "Unlimited". */
export function describeLimit(access: UserAccess | null, key: string): string {
  const v = access?.entitlements[key];
  if (!v || !v.enabled) return "Not on your plan";
  if (isUnlimited(v)) return "Unlimited";
  if (v.limit === undefined || v.limit === null) return "Included";
  const used = v.used ?? 0;
  const period = v.unit === "month" ? " this month" : "";
  return `${Math.max(0, v.limit - used)} of ${v.limit} left${period}`;
}

/* --------------------------- denial from the server ------------------------
   `consume_entitlement` raises 42501 in hard mode, which PostgREST returns as a
   403 carrying the resolved entitlement in `details`. Parsing it here means a
   caller gets a structured paywall reason instead of a raw Postgres string.
-------------------------------------------------------------------------- */

export type EntitlementDenial = {
  feature: string;
  plan: string;
  reason: "not_in_plan" | "limit_reached" | "unknown";
  limit: number | null;
  used: number | null;
  message: string;
};

export function entitlementDenial(err: unknown): EntitlementDenial | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  if (e.code !== "42501" && e.hint !== "upgrade_required") return null;

  let parsed: Record<string, unknown> = {};
  try {
    if (e.details) parsed = JSON.parse(e.details) as Record<string, unknown>;
  } catch {
    /* the message alone is still useful */
  }
  const feature = String(parsed.feature ?? "");
  const reason = parsed.reason === "not_in_plan" || parsed.reason === "limit_reached" ? parsed.reason : "unknown";
  const limit = parsed.limit == null ? null : Number(parsed.limit);
  return {
    feature,
    plan: String(parsed.plan ?? "free"),
    reason,
    limit,
    used: parsed.used == null ? null : Number(parsed.used),
    message:
      reason === "not_in_plan"
        ? `${featureLabel(feature) || "This"} isn't included on your plan.`
        : `You've used all ${limit ?? "your"} ${featureLabel(feature)} for this month.`,
  };
}

/** Server-side pre-flight — the same answer the trigger will give, before the user types. */
export async function checkFeature(
  key: string,
  amount = 1,
): Promise<{ allowed: boolean; reason: string | null; limit: number | null; used: number; mode: EnforcementMode }> {
  if (!supabase) return { allowed: true, reason: null, limit: null, used: 0, mode: "off" };
  const { data, error } = await supabase.rpc("check_entitlement", { p_feature: key, p_amount: amount });
  const row = (data ?? {}) as Record<string, unknown>;
  if (error || !data) return { allowed: true, reason: null, limit: null, used: 0, mode: "warn" };
  return {
    allowed: Boolean(row.allowed),
    reason: (row.reason as string) ?? null,
    limit: row.limit == null ? null : Number(row.limit),
    used: Number(row.used ?? 0),
    mode: (row.mode as EnforcementMode) ?? "warn",
  };
}

let cache: { access: UserAccess; at: number; uid: string | null } | null = null;
const TTL_MS = 60_000;
/**
 * In-flight dedupe. The TTL cache only helps the SECOND wave of callers —
 * on a cold page load the topbar, sidebar, rail, banner, create menu, palette,
 * compare bar and the screen itself all mount together, each sees an empty
 * cache, and each fired its own identical `resolve_user_access` RPC: eight
 * copies of the same answer racing the feed hydration for the connection.
 * One promise, shared by everyone who asks while it is unresolved — the same
 * pattern tier-tag.ts already documents for the same reason.
 */
let inflight: { p: Promise<UserAccess>; uid: string | null } | null = null;

async function fetchAccess(uid: string | null): Promise<UserAccess> {
  if (!supabase) return FREE_ACCESS;
  if (inflight && inflight.uid === uid) return inflight.p;
  // Promise.resolve() upgrades the builder's PromiseLike so .finally exists.
  const p = Promise.resolve(
    supabase.rpc("resolve_user_access", uid ? { p_user_id: uid } : {}),
  )
    .then(({ data, error }) =>
      error || !data ? FREE_ACCESS : { ...FREE_ACCESS, ...(data as UserAccess) },
    )
    .finally(() => {
      if (inflight?.p === p) inflight = null;
    });
  inflight = { p, uid };
  return p;
}

/**
 * React hook: resolved entitlements for the current user, with a short client
 * cache and a `refresh()` to invalidate after an upgrade / staff change.
 */
export function useEntitlements() {
  const uid = useStore((s) => s.authUser?.id ?? null);
  const [access, setAccess] = useState<UserAccess>(FREE_ACCESS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (force = false) => {
      if (!force && cache && cache.uid === uid && Date.now() - cache.at < TTL_MS) {
        setAccess(cache.access);
        setLoading(false);
        return;
      }
      setLoading(true);
      const a = await fetchAccess(uid);
      cache = { access: a, at: Date.now(), uid };
      setAccess(a);
      setLoading(false);
    },
    [uid],
  );

  useEffect(() => {
    let active = true;
    void load().then(() => {
      if (!active) return;
    });
    return () => {
      active = false;
    };
  }, [load]);

  const hasFeature = useCallback((key: string) => featureEnabled(access, key), [access]);
  const getLimit = useCallback((key: string) => limitOf(access, key), [access]);
  const getRemaining = useCallback((key: string) => remainingOf(access, key), [access]);
  const isAtLimit = useCallback((key: string) => atLimit(access, key), [access]);

  return {
    access,
    loading,
    plan: access.planCode,
    mode: access.enforcementMode,
    hasFeature,
    getLimit,
    getRemaining,
    isAtLimit,
    describe: useCallback((key: string) => describeLimit(access, key), [access]),
    /** True when the user is over the cap but the platform is still in warn mode. */
    isOverSoftLimit: useCallback(
      (key: string) => access.enforcementMode === "warn" && atLimit(access, key),
      [access],
    ),
    refresh: () => load(true),
  };
}

/** Invalidate the module cache (call after checkout / plan change). */
export function invalidateEntitlements() {
  cache = null;
}
