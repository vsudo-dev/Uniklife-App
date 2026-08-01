"use client";

/**
 * The platform-wide free-access campaign — "everyone gets Max until the 14th".
 *
 * One row (`system_settings.free_access`) rather than a comp per member. The
 * database is what actually grants it: migration 0124 folds the same row into
 * effective_entitlement / resolve_user_access / my_plan / entitled_plan_key, so
 * limits, badges and quotas all move together and nothing here has to grant
 * anything. This module exists for two much smaller jobs — letting admin edit
 * the row, and letting the banner say what is running and until when.
 *
 * Which means: never gate a feature on `useFreeAccess()`. Ask
 * `useEntitlements()` like everywhere else; it already has the answer.
 *
 * Mirrored by mobile/lib/free-access.ts — same key, same shape, same coercion,
 * because two clients disagreeing about whether a giveaway is on is worse than
 * neither showing it.
 */

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { invalidateEntitlements } from "@/lib/entitlements";
import { refreshTier, resetTierCache } from "@/lib/tier-tag";

export const FREE_ACCESS_KEY = "free_access";

/** Only tiers the entitlement registry has rows for can be given away. */
export type FreeAccessPlan = "pro" | "max";

export type FreeAccessConfig = {
  enabled: boolean;
  planKey: FreeAccessPlan;
  /** ISO timestamp. Null = runs until switched off. */
  expiresAt: string | null;
  /** Optional line shown in the banner, e.g. "Our third birthday". */
  note: string | null;
  updatedAt: string | null;
};

export function defaultFreeAccess(): FreeAccessConfig {
  return { enabled: false, planKey: "max", expiresAt: null, note: null, updatedAt: null };
}

function asPlan(v: unknown): FreeAccessPlan {
  return v === "pro" ? "pro" : "max";
}

function asIso(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function coerceFreeAccess(value: unknown): FreeAccessConfig {
  const base = defaultFreeAccess();
  if (!value || typeof value !== "object") return base;
  const o = value as Record<string, unknown>;
  return {
    enabled: o.enabled === true,
    planKey: asPlan(o.plan_key ?? o.planKey),
    expiresAt: asIso(o.expires_at ?? o.expiresAt),
    note: typeof o.note === "string" && o.note.trim() ? o.note.trim() : null,
    updatedAt: asIso(o.updated_at ?? o.updatedAt),
  };
}

/**
 * Is it running *right now*. The DB re-checks this on every read, so a client
 * that only looked at `enabled` would keep showing the banner for hours after
 * the campaign had actually ended.
 */
export function isFreeAccessLive(c: FreeAccessConfig | null): boolean {
  if (!c || !c.enabled) return false;
  if (!c.expiresAt) return true;
  return Date.parse(c.expiresAt) > Date.now();
}

export function freeAccessPlanLabel(plan: FreeAccessPlan): string {
  return plan === "pro" ? "Pro" : "Max";
}

/** "until 14 Aug" / "until 14 Aug 2027" when it crosses a year boundary. */
export function freeAccessEndsLabel(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/* ------------------------------ read / write ------------------------------ */

let cache: { at: number; value: FreeAccessConfig } | null = null;
let inflight: Promise<FreeAccessConfig> | null = null;
const TTL_MS = 60_000;

export async function fetchFreeAccess(force = false): Promise<FreeAccessConfig> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  if (!force && inflight) return inflight;

  inflight = (async () => {
    try {
      if (!supabase) return defaultFreeAccess();
      const { data, error } = await supabase
        .from("system_settings")
        .select("value")
        .eq("key", FREE_ACCESS_KEY)
        .maybeSingle();
      // A read failure must never invent a campaign — default is "not running".
      if (error || !data) return defaultFreeAccess();
      const value = coerceFreeAccess((data as { value: unknown }).value);
      cache = { at: Date.now(), value };
      return value;
    } catch {
      return defaultFreeAccess();
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function saveFreeAccess(
  next: Pick<FreeAccessConfig, "enabled" | "planKey" | "expiresAt" | "note">,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const updatedAt = new Date().toISOString();
  const { error } = await supabase.from("system_settings").upsert(
    {
      key: FREE_ACCESS_KEY,
      value: {
        enabled: next.enabled,
        plan_key: next.planKey,
        expires_at: next.expiresAt,
        note: next.note,
        updated_at: updatedAt,
      },
      updated_at: updatedAt,
    },
    { onConflict: "key" },
  );
  if (error) return { error: error.message };

  cache = { at: Date.now(), value: { ...next, updatedAt } };
  // Everything downstream caches the old answer for a minute or five. Turning a
  // giveaway on and watching nothing change is how an admin concludes it did
  // not work and switches it on again.
  invalidateEntitlements();
  resetTierCache();
  void refreshTier();
  publish(cache.value);
  return { error: null };
}

/* --------------------------------- the hook -------------------------------- */

const listeners = new Set<(c: FreeAccessConfig) => void>();

function publish(c: FreeAccessConfig): void {
  for (const fn of listeners) {
    try {
      fn(c);
    } catch {
      /* one bad subscriber must not stop the rest updating */
    }
  }
}

/**
 * The campaign, kept honest about its own expiry.
 *
 * Re-reads when the tab comes back to the foreground (an admin switching it on
 * reaches other people's open tabs within a tab switch) and schedules one timer
 * for the exact end, so a banner promising access "until 14 Aug" is gone the
 * moment it stops being true rather than at the next navigation.
 */
export function useFreeAccess(): {
  config: FreeAccessConfig;
  live: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const [config, setConfig] = useState<FreeAccessConfig>(cache?.value ?? defaultFreeAccess());
  const [loading, setLoading] = useState(!cache);
  const [, setTick] = useState(0);

  const refresh = useCallback(async () => {
    const c = await fetchFreeAccess(true);
    setConfig(c);
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;
    const onChange = (c: FreeAccessConfig) => {
      if (alive) setConfig(c);
    };
    listeners.add(onChange);

    void fetchFreeAccess().then((c) => {
      if (!alive) return;
      setConfig(c);
      setLoading(false);
    });

    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);

    return () => {
      alive = false;
      listeners.delete(onChange);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  // Self-retirement. setTimeout caps out around 24.8 days, so a longer campaign
  // gets a re-check at the ceiling instead of a timer that fires immediately.
  useEffect(() => {
    if (!config.enabled || !config.expiresAt) return;
    const ms = Date.parse(config.expiresAt) - Date.now();
    if (ms <= 0) return;
    const id = window.setTimeout(() => setTick((n) => n + 1), Math.min(ms + 1000, 2_000_000_000));
    return () => window.clearTimeout(id);
  }, [config.enabled, config.expiresAt]);

  return { config, live: isFreeAccessLive(config), loading, refresh };
}
