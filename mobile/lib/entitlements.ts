/**
 * Mobile entitlement engine — the Expo counterpart of the web's
 * `src/lib/entitlements.ts`, reading the same `resolve_user_access` /
 * `check_entitlement` RPCs.
 *
 * The contract is deliberately identical so the two clients can never disagree
 * about what a plan allows: same feature keys, same "-1 means unlimited"
 * convention, same enforcement mode. The database triggers remain the actual
 * enforcement — everything here exists so a user sees the limit before they
 * have typed a post, rather than after.
 */

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type EnforcementMode = "off" | "warn" | "hard";

export type EntitlementValue = {
  enabled: boolean;
  /** undefined = boolean feature, -1 = unlimited, else the cap. */
  limit?: number;
  unit?: "month" | "count" | "bytes" | "level";
  used?: number;
  remaining?: number | null;
};

export type UserAccess = {
  planCode: "free" | "pro" | "max";
  source: string;
  subscriptionStatus: string;
  billingCycle: "monthly" | "yearly";
  currentPeriodEnd: string | null;
  enforcementMode: EnforcementMode;
  entitlements: Record<string, EntitlementValue>;
};

export const FREE_ACCESS: UserAccess = {
  planCode: "free",
  source: "free",
  subscriptionStatus: "active",
  billingCycle: "monthly",
  currentPeriodEnd: null,
  enforcementMode: "warn",
  entitlements: {},
};

export const FEATURE = {
  posts: "social.posts",
  imagesPerPost: "social.images_per_post",
  connections: "network.connections",
  directMessages: "messages.direct",
  quotations: "business.quotations",
  catalogue: "business.catalogue",
  businessProfiles: "business.profiles",
  rfqCreate: "rfq.create",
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
  ai: "ai_assistant",
  storage: "storage.bytes",
  uploadMax: "upload.max_bytes",
  /**
   * Surface flags — whole sections, not plan perks. Seeded on for every plan,
   * so the kill-switch on Plans & feature flags is the only control that
   * matters. `productCreate` ships off; nothing may offer product posting
   * until staff turn it on. Mirrors web `src/lib/entitlements.ts`.
   */
  surfaceProducts: "surface.products",
  surfaceRequirements: "surface.requirements",
  surfaceLearning: "surface.learning",
  productCreate: "product.create",
} as const;

const LABELS: Record<string, string> = {
  "social.posts": "posts",
  "social.images_per_post": "images per post",
  "network.connections": "connections",
  "messages.direct": "direct messaging",
  "business.quotations": "quotations",
  "business.catalogue": "catalogue items",
  "business.profiles": "business profiles",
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
  ai_assistant: "AI credits",
  "storage.bytes": "storage",
  "upload.max_bytes": "upload size",
  "surface.products": "products",
  "surface.requirements": "requirements",
  "surface.learning": "learning",
  "product.create": "product posting",
};

export function featureLabel(key: string): string {
  return LABELS[key] ?? key;
}

export function isUnlimited(v?: EntitlementValue): boolean {
  return !!v && typeof v.limit === "number" && v.limit < 0;
}

export function featureEnabled(access: UserAccess | null, key: string): boolean {
  return !!access?.entitlements[key]?.enabled;
}

export function atLimit(access: UserAccess | null, key: string): boolean {
  const v = access?.entitlements[key];
  if (!v || !v.enabled) return true;
  if (isUnlimited(v)) return false;
  if (v.remaining === undefined || v.remaining === null) return false;
  return v.remaining <= 0;
}

/** "7 of 10 left this month" / "Unlimited" / "Not on your plan". */
export function describeLimit(access: UserAccess | null, key: string): string {
  const v = access?.entitlements[key];
  if (!v || !v.enabled) return "Not on your plan";
  if (isUnlimited(v)) return "Unlimited";
  if (v.limit === undefined || v.limit === null) return "Included";
  const period = v.unit === "month" ? " this month" : "";
  return `${Math.max(0, v.limit - (v.used ?? 0))} of ${v.limit} left${period}`;
}

/* ------------------------------- server calls ------------------------------ */

let cache: { access: UserAccess; at: number; uid: string | null } | null = null;
const TTL_MS = 60_000;

export async function fetchAccess(uid: string | null): Promise<UserAccess> {
  if (!supabase) return FREE_ACCESS;
  const { data, error } = await supabase.rpc("resolve_user_access", uid ? { p_user_id: uid } : {});
  if (error || !data) return FREE_ACCESS;
  return { ...FREE_ACCESS, ...(data as UserAccess) };
}

export type FeatureCheck = {
  allowed: boolean;
  reason: string | null;
  limit: number | null;
  used: number;
  mode: EnforcementMode;
  message: string;
};

/**
 * Ask the server whether an action is allowed, and phrase the answer.
 *
 * A failed check resolves to `allowed`, never to a block: the trigger is the
 * real gate, and letting a flaky network stop a paying user from posting would
 * be a worse bug than an unmetered write.
 */
export async function checkFeature(key: string, amount = 1): Promise<FeatureCheck> {
  const open: FeatureCheck = { allowed: true, reason: null, limit: null, used: 0, mode: "off", message: "" };
  if (!supabase) return open;
  try {
    const { data, error } = await supabase.rpc("check_entitlement", { p_feature: key, p_amount: amount });
    if (error || !data) return open;
    const row = data as Record<string, unknown>;
    const limit = row.limit == null ? null : Number(row.limit);
    const allowed = Boolean(row.allowed);
    return {
      allowed,
      reason: (row.reason as string) ?? null,
      limit,
      used: Number(row.used ?? 0),
      mode: (row.mode as EnforcementMode) ?? "warn",
      message: allowed
        ? ""
        : row.reason === "not_in_plan"
          ? `${featureLabel(key)} isn't included on your ${row.plan ?? "current"} plan.`
          : `You've used all ${limit ?? "your"} ${featureLabel(key)} this month.`,
    };
  } catch {
    return open;
  }
}

/**
 * The gate a create screen calls before it starts writing. Returns null when the
 * action may proceed, or the message to show when it may not.
 */
export async function blockedReason(key: string, amount = 1): Promise<string | null> {
  const res = await checkFeature(key, amount);
  if (res.allowed || res.mode !== "hard") return null;
  return res.message || "Your plan doesn't allow this yet.";
}

/**
 * Several features at once, short-circuiting on the first denial.
 *
 * Post kinds are boolean flags asked with amount 0 ("may I?"); allowance
 * features are asked with 1 ("is there one left?"). Getting that wrong would
 * make a plan flag look like an exhausted quota.
 */
export async function blockedReasonAll(keys: string[]): Promise<string | null> {
  for (const key of keys) {
    const reason = await blockedReason(key, key.startsWith("post.") ? 0 : 1);
    if (reason) return reason;
  }
  return null;
}

/** Parse the 403 raised by consume_entitlement when a write slips past the pre-flight. */
export function entitlementMessage(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  if (e.code !== "42501" && e.hint !== "upgrade_required") return null;
  return e.message || "Your plan doesn't allow this yet.";
}

/* ---------------------------------- hook ---------------------------------- */

export function useEntitlements(uid: string | null) {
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
    void load();
  }, [load]);

  return {
    access,
    loading,
    plan: access.planCode,
    mode: access.enforcementMode,
    hasFeature: useCallback((k: string) => featureEnabled(access, k), [access]),
    isAtLimit: useCallback((k: string) => atLimit(access, k), [access]),
    describe: useCallback((k: string) => describeLimit(access, k), [access]),
    refresh: () => load(true),
  };
}

export function invalidateEntitlements() {
  cache = null;
}
