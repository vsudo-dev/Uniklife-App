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

export type UserAccess = {
  planCode: "free" | "pro" | "max";
  source: "free" | "subscription" | "comp" | "override" | "grandfathered" | "system";
  subscriptionStatus: string;
  billingCycle: "monthly" | "yearly";
  autoPayEnabled: boolean;
  currentPeriodEnd: string | null;
  nextChargeAt: string | null;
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
  entitlements: {},
};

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

let cache: { access: UserAccess; at: number; uid: string | null } | null = null;
const TTL_MS = 60_000;

async function fetchAccess(uid: string | null): Promise<UserAccess> {
  if (!supabase) return FREE_ACCESS;
  const { data, error } = await supabase.rpc("resolve_user_access", uid ? { p_user_id: uid } : {});
  if (error || !data) return FREE_ACCESS;
  return data as UserAccess;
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
    hasFeature,
    getLimit,
    getRemaining,
    isAtLimit,
    refresh: () => load(true),
  };
}

/** Invalidate the module cache (call after checkout / plan change). */
export function invalidateEntitlements() {
  cache = null;
}
