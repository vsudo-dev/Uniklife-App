/**
 * The signed-in user's plan and its badge — mobile side of src/lib/tier-tag.ts.
 *
 * Both apps call the same my_plan() RPC (migration 0086) so the entitlement rule
 * lives in exactly one place. That rule is not trivial — entitled statuses are
 * active / comp / trialing / past_due, canceled is not, and a null period end means
 * open-ended rather than expired — and re-deriving it per client is how one platform
 * ends up badging someone whose plan lapsed.
 *
 * The label and gradient come from the plan row too, so a renamed tier or a
 * recoloured badge needs no app release.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type TierTag = {
  planKey: string;
  planName: string;
  cycle: string | null;
  currentPeriodEnd: string | null;
  /** "PRO" | "MAX" | null. Null for free — no badge is the correct rendering. */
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
 * Module-level cache shared across screens.
 *
 * The badge sits in the top bar, which remounts on every tab change, so without
 * this it would re-query on each switch. Not routed through query-cache because it
 * must survive that cache being invalidated on sign-out — resetTierCache() is called
 * explicitly there instead.
 */
let cache: { at: number; value: TierTag } | null = null;
let inflight: Promise<TierTag> | null = null;
const TTL_MS = 5 * 60_000;

export async function fetchMyTier(force = false): Promise<TierTag> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  if (!force && inflight) return inflight;

  inflight = (async () => {
    try {
      if (!supabase) return FREE;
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
      // Never let a plan lookup stop the top bar from rendering.
      return FREE;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Clear after sign-out or a plan change, so the badge never outlives its account. */
export function resetTierCache(): void {
  cache = null;
  inflight = null;
}

/**
 * Null until resolved, so nothing renders an un-badged state that then pops a badge
 * in — appearing is fine, flickering between the two is not.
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
      const client = supabase;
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
