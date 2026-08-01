/**
 * The platform-wide free-access campaign — the Expo mirror of the web's
 * `src/lib/free-access.ts`. Same `system_settings.free_access` row, same shape,
 * same coercion, because the two apps disagreeing about whether a giveaway is
 * running is worse than neither showing it.
 *
 * The database grants the plan (migration 0124 folds this row into
 * effective_entitlement / resolve_user_access / my_plan / entitled_plan_key), so
 * nothing here decides anything. It exists so the banner can say what is running
 * and until when — never gate a feature on it, ask `useEntitlements()`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { supabase } from "@/lib/supabase";

export const FREE_ACCESS_KEY = "free_access";

export type FreeAccessPlan = "pro" | "max";

export type FreeAccessConfig = {
  enabled: boolean;
  planKey: FreeAccessPlan;
  /** ISO timestamp. Null = runs until an admin switches it off. */
  expiresAt: string | null;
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

/** Running right now — `enabled` alone would keep the banner up past the end. */
export function isFreeAccessLive(c: FreeAccessConfig | null): boolean {
  if (!c || !c.enabled) return false;
  if (!c.expiresAt) return true;
  return Date.parse(c.expiresAt) > Date.now();
}

export function freeAccessPlanLabel(plan: FreeAccessPlan): string {
  return plan === "pro" ? "Pro" : "Max";
}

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

/* --------------------------------- reading -------------------------------- */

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
      // A failed read must never invent a campaign.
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

export function resetFreeAccessCache(): void {
  cache = null;
  inflight = null;
}

/**
 * The campaign, re-read on foreground and retired on time.
 *
 * A phone app can sit backgrounded for days, so without the foreground re-read
 * the banner would still be promising free Max a week after the campaign closed
 * — and with no timer it would sit there until the screen next remounted.
 */
export function useFreeAccess(): { config: FreeAccessConfig; live: boolean } {
  const [config, setConfig] = useState<FreeAccessConfig>(cache?.value ?? defaultFreeAccess());
  const [, setTick] = useState(0);
  const alive = useRef(true);

  const load = useCallback(async (force = false) => {
    const c = await fetchFreeAccess(force);
    if (alive.current) setConfig(c);
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      alive.current = false;
      sub.remove();
    };
  }, [load]);

  useEffect(() => {
    if (!config.enabled || !config.expiresAt) return;
    const ms = Date.parse(config.expiresAt) - Date.now();
    if (ms <= 0) return;
    // setTimeout tops out around 24.8 days — a longer campaign just re-checks
    // at the ceiling instead of firing instantly on an overflowed delay.
    const id = setTimeout(() => setTick((n) => n + 1), Math.min(ms + 1000, 2_000_000_000));
    return () => clearTimeout(id);
  }, [config.enabled, config.expiresAt]);

  return { config, live: isFreeAccessLive(config) };
}
