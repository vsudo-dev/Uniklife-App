"use client";

/**
 * Admin data layer for the level × feature matrix.
 *
 * Everything here writes to the same three tables the enforcement triggers read
 * — `platform_features` (the registry and its global kill-switch),
 * `level_entitlements` (what each member level gets) and
 * `system_settings.entitlements`
 * (the platform enforcement mode). There is no separate admin copy of the
 * config, which is the whole point: the old Feature Flags screen toggled a
 * hardcoded array in React state, so nothing an admin did there ever reached a
 * user.
 *
 * Writes are staff-gated by RLS (`is_platform_staff()`), and a DB trigger
 * records every change into `subscription_audit_logs`.
 */

import { supabase } from "@/lib/supabase/client";
import { JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";

export type LimitUnit = "month" | "count" | "bytes" | "level" | null;

export type PlatformFeature = {
  feature_key: string;
  name: string;
  description: string;
  category: string;
  global_enabled: boolean;
  is_metered: boolean;
  limit_unit: LimitUnit;
  staff_editable: boolean;
  rollout_percent: number;
  sort_order: number;
};

export type LevelEntitlement = {
  id: string;
  level_key: JourneyKey;
  feature_key: string;
  enabled: boolean;
  limit_value: number | null;
  limit_unit: LimitUnit;
};

export type EnforcementMode = "off" | "warn" | "hard";

export type DenialSummaryRow = {
  feature_key: string;
  /** The column is still named plan_key; since 0202 it holds a member level. */
  plan_key: string;
  denials: number;
  users: number;
  enforced: number;
};

/** Matrix column order — journey order, not alphabetical. */
export const LEVEL_ORDER = JOURNEY_STAGES.map((st) => st.key);

/* --------------------------------- reads ---------------------------------- */

export async function listFeatures(): Promise<{ data: PlatformFeature[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("platform_features")
    .select("feature_key, name, description, category, global_enabled, is_metered, limit_unit, staff_editable, rollout_percent, sort_order")
    .order("sort_order", { ascending: true });
  return { data: (data ?? []) as PlatformFeature[], error: error?.message ?? null };
}

export async function listEntitlements(): Promise<{ data: LevelEntitlement[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("level_entitlements")
    .select("id, level_key, feature_key, enabled, limit_value, limit_unit");
  return { data: (data ?? []) as LevelEntitlement[], error: error?.message ?? null };
}

export async function getEnforcementMode(): Promise<EnforcementMode> {
  if (!supabase) return "warn";
  const { data } = await supabase.from("system_settings").select("value").eq("key", "entitlements").maybeSingle();
  const mode = (data as { value?: { mode?: string } } | null)?.value?.mode;
  return mode === "off" || mode === "hard" ? mode : "warn";
}

export async function denialSummary(days = 7): Promise<{ data: DenialSummaryRow[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase.rpc("entitlement_denial_summary", { p_days: days });
  return { data: (data ?? []) as DenialSummaryRow[], error: error?.message ?? null };
}

/* --------------------------------- writes --------------------------------- */

export async function setEnforcementMode(mode: EnforcementMode): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase
    .from("system_settings")
    .upsert({ key: "entitlements", value: { mode, updatedAt: new Date().toISOString() } }, { onConflict: "key" })
    .select("key");
  if (error) return { error: error.message };
  // Same silent-no-op as saveFeature — see the note there.
  if (!data?.length) return { error: NOT_STAFF };
  return { error: null };
}

/**
 * A blocked write used to look exactly like a successful one.
 *
 * `p_features_write` is `using (is_platform_staff())`, and PostgREST applies
 * that as a filter rather than a rejection: an UPDATE the policy excludes
 * matches zero rows and comes back 200 with no error. This function returned
 * `{ error: null }`, the screen toasted "killed across every plan", reloaded,
 * and showed the old value — so switching a section off silently did nothing
 * and said it had worked.
 *
 * Asking for the row back is what makes the difference visible: no row means
 * the policy did not let this session through, which is a real failure and has
 * to be reported as one.
 */
const NOT_STAFF =
  "That didn't save — this account isn't platform staff, so the flag tables are read-only for it.";

export async function saveFeature(
  key: string,
  patch: Partial<Pick<PlatformFeature, "global_enabled" | "rollout_percent" | "name" | "description" | "category">>,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase
    .from("platform_features")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("feature_key", key)
    .select("feature_key");
  if (error) return { error: error.message };
  if (!data?.length) return { error: NOT_STAFF };
  return { error: null };
}

/**
 * Upsert one cell of the level matrix. `limit_value`: null = boolean feature,
 * -1 = unlimited, 0 = allowed but nothing left, n = the cap.
 */
export async function saveEntitlement(input: {
  level_key: JourneyKey;
  feature_key: string;
  enabled: boolean;
  limit_value: number | null;
  limit_unit: LimitUnit;
}): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase
    .from("level_entitlements")
    .upsert(
      { ...input, updated_at: new Date().toISOString() },
      { onConflict: "level_key,feature_key" },
    )
    .select("id");
  if (error) return { error: error.message };
  // Same silent-no-op as saveFeature — see the note there.
  if (!data?.length) return { error: NOT_STAFF };
  return { error: null };
}

/* -------------------------------- formatting ------------------------------ */

const GB = 1024 ** 3;
const MB = 1024 ** 2;

/** Bytes read as bytes nowhere except a debugger — show GB/MB in the matrix. */
export function formatLimit(value: number | null, unit: LimitUnit): string {
  if (value === null || value === undefined) return "—";
  if (value < 0) return "Unlimited";
  if (unit === "bytes") {
    if (value >= GB) return `${+(value / GB).toFixed(value % GB === 0 ? 0 : 1)} GB`;
    if (value >= MB) return `${+(value / MB).toFixed(value % MB === 0 ? 0 : 1)} MB`;
    return `${value} B`;
  }
  if (value === 0) return "None";
  return unit === "month" ? `${value} / mo` : String(value);
}

/** Accepts "5 GB", "100", "unlimited", "none" — the way an admin actually types. */
export function parseLimit(text: string, unit: LimitUnit): number | null {
  const t = text.trim().toLowerCase();
  if (!t || t === "—" || t === "-") return null;
  if (t.startsWith("unlim") || t === "∞") return -1;
  if (t === "none") return 0;
  const num = Number(t.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(num)) return null;
  if (unit === "bytes") {
    if (t.includes("gb")) return Math.round(num * GB);
    if (t.includes("mb")) return Math.round(num * MB);
    if (t.includes("kb")) return Math.round(num * 1024);
  }
  return Math.round(num);
}

export const MODE_COPY: Record<EnforcementMode, { label: string; desc: string; tone: "muted" | "warning" | "success" }> = {
  off: { label: "Off", desc: "No limits applied. Usage is not even counted.", tone: "muted" },
  warn: {
    label: "Warn only",
    desc: "Every denial is recorded and shown to the user, but the write still succeeds. Use this to see who would be blocked before blocking them.",
    tone: "warning",
  },
  hard: { label: "Enforced", desc: "Limits block the write. Users over the cap must move up a level or wait for the period to roll.", tone: "success" },
};
