/**
 * The signed-in user's plan, and the badge that goes beside the wordmark.
 *
 * One source of truth: my_plan() (migration 0086) decides which subscription
 * entitles the caller and what it is badged as. Deliberately NOT derived on the
 * client from a plan key, because "is this subscription live" is a real rule —
 * entitled statuses are active / comp / trialing / past_due, canceled is not, and a
 * null period end means open-ended rather than expired. Any client re-deriving that
 * would eventually show PRO to someone whose plan had lapsed.
 *
 * The label and its gradient are columns too, so renaming a tier or recolouring a
 * badge is an admin edit rather than a deploy in two codebases.
 */
import { useEffect, useState } from "react";

export type TierTag = {
  planKey: string;
  planName: string;
  cycle: string | null;
  currentPeriodEnd: string | null;
  /** "PRO" | "MAX" | null. Null for free — the absence of a badge is correct. */
  tag: string | null;
  from: string | null;
  to: string | null;
};

const FREE: TierTag = {
  planKey: "free",
  planName: "Free",
  cycle: null,
  currentPeriodEnd: null,
  tag: null,
  from: null,
  to: null,
};

/**
 * Shared in-flight promise.
 *
 * The badge renders in the sidebar, the mobile header and anywhere else the brand
 * appears, so several components mount asking the same question at once. Without
 * this they would each issue their own RPC on every navigation.
 */
let cache: { at: number; value: TierTag } | null = null;
let inflight: Promise<TierTag> | null = null;
const TTL_MS = 5 * 60_000;

export async function fetchMyTier(force = false): Promise<TierTag> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  if (!force && inflight) return inflight;

  inflight = (async () => {
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return FREE;

      /* my_plan() is `security definer` on auth.uid(), so an anonymous caller
         gets a 401 rather than an empty row. The wordmark renders on the public
         landing page, the login screen and shared post pages, so every visitor
         who was not signed in put two red 401s in the console before the badge
         resolved to "no badge" anyway — a Best Practices failure, and noise that
         made real auth errors harder to spot. Reading the session first costs
         nothing (it is local) and the answer for a signed-out visitor is Free by
         definition. */
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        cache = { at: Date.now(), value: FREE };
        return FREE;
      }

      const { data, error } = await supabase.rpc("my_plan");
      if (error || !data) return FREE;
      const r = data as Record<string, unknown>;
      const value: TierTag = {
        planKey: String(r.plan_key ?? "free"),
        planName: String(r.plan_name ?? "Free"),
        cycle: r.cycle ? String(r.cycle) : null,
        currentPeriodEnd: r.current_period_end ? String(r.current_period_end) : null,
        tag: r.tier_tag ? String(r.tier_tag) : null,
        from: r.tier_tag_from ? String(r.tier_tag_from) : null,
        to: r.tier_tag_to ? String(r.tier_tag_to) : null,
      };
      cache = { at: Date.now(), value };
      return value;
    } catch {
      // A failed lookup must never block the brand from rendering — fall back to
      // no badge rather than throwing inside a layout component.
      return FREE;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Drop the cache after a plan change so the badge appears without a reload. */
export function resetTierCache(): void {
  cache = null;
  inflight = null;
}

/**
 * Returns null until the lookup resolves, so nothing renders a "Free" state that
 * then flips to PRO — a badge appearing is fine, a badge changing looks like a bug.
 */
export function useMyTier(): TierTag | null {
  const [tier, setTier] = useState<TierTag | null>(cache?.value ?? null);
  useEffect(() => {
    bindAuth();
    let alive = true;
    const onChange = (t: TierTag) => {
      if (alive) setTier(t);
    };
    listeners.add(onChange);
    void fetchMyTier().then(onChange);
    return () => {
      alive = false;
      listeners.delete(onChange);
    };
  }, []);
  return tier;
}

/* -------------------------- auth invalidation ----------------------------- */

/**
 * Components currently showing a badge.
 *
 * The cache is module-level, so switching accounts in the same session left every
 * mounted badge showing the PREVIOUS account's tier — a free user was shown MAX,
 * and because the sidebar hides its upsell at the top tier, the "Upgrade to Pro"
 * card vanished for them too. Both symptoms, one stale value. A reload masked it,
 * which is why it survived: only an in-session account switch reproduces it.
 */
const listeners = new Set<(t: TierTag) => void>();

function publish(t: TierTag): void {
  for (const fn of listeners) {
    try {
      fn(t);
    } catch {
      /* one bad subscriber must not stop the rest updating */
    }
  }
}

/**
 * Re-read the plan and tell every mounted badge.
 *
 * Called on any auth transition rather than only on sign-out: signing IN as a
 * different user is the case that actually broke, and it is not a sign-out from the
 * client's point of view.
 */
export async function refreshTier(): Promise<TierTag> {
  const t = await fetchMyTier(true);
  publish(t);
  return t;
}

let authBound = false;

/** Bind once, lazily — importing this module must not itself touch auth. */
function bindAuth(): void {
  if (authBound) return;
  authBound = true;
  void (async () => {
    try {
      const { supabase: client } = await import("@/lib/supabase/client");
      if (!client) return;
      client.auth.onAuthStateChange((event) => {
        // TOKEN_REFRESHED fires on a timer and carries no identity change, so
        // refetching on it would poll the RPC forever for no reason.
        if (event === "TOKEN_REFRESHED") return;
        resetTierCache();
        if (event === "SIGNED_OUT") {
          publish(FREE);
          return;
        }
        void refreshTier();
      });
    } catch {
      /* auth unavailable — the badge simply stays on its last value */
    }
  })();
}

/**
 * The account's plan, formatted the way `planLabel()` formats one: "Max Plan".
 * Null until the lookup resolves, so nothing shows "Free Plan" and then corrects
 * itself — a label appearing is fine, a label changing reads as a bug.
 *
 * USE THIS, NOT `planLabel(business.planKey)`.
 *
 * A plan belongs to the ACCOUNT, not to a business. `businesses.plan_key` is a
 * leftover from migration 0032: it defaults to 'free', 0033 backfilled every row
 * to 'free', and nothing has written it since — so every business, for every
 * user, reads "Free Plan" no matter what the owner actually pays for. Even
 * user_business_quota() ignores it and reads user_subscriptions instead. Billing
 * is per user (my_plan / resolve_user_access); the business inherits it.
 */
export function useMyPlanLabel(): string | null {
  const tier = useMyTier();
  return tier ? `${tier.planName} Plan` : null;
}
