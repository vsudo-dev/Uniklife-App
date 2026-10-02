"use client";

/* Batches, membership tiers and LMS validity — the admin side.

   Reads go straight to the tables (staff-only row-level rules, migration 0276); every
   WRITE goes through the admin-ops edge function, which validates, applies it through one
   SQL function and writes an audit entry per member. See docs/lms-batches-and-validity.md. */

import { invokeAdminOps } from "@/lib/admin-ops";
import { supabase } from "@/lib/supabase/client";

export type MembershipTier = {
  key: string;
  name: string;
  rank: number;
  validityMonths: number | null;
  color: string | null;
  active: boolean;
};

export type MemberBatch = {
  id: string;
  code: string;
  name: string | null;
  startsOn: string | null;
  validityMonths: number | null;
  endsOn: string | null;
  active: boolean;
  notes: string | null;
};

export type BatchStat = { id: string; members: number; expired: number; expiring30d: number };
export type MembershipStats = {
  batches: BatchStat[];
  tiers: { key: string; members: number }[];
  /** Members with no row at all count as General. */
  generalImplicit: number;
  expired: number;
  expiring30d: number;
};

export async function fetchTiers(): Promise<MembershipTier[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("membership_tiers")
    .select("key, name, rank, validity_months, color, active")
    .order("rank");
  return (data ?? []).map((t) => ({
    key: String(t.key),
    name: String(t.name),
    rank: Number(t.rank ?? 0),
    validityMonths: t.validity_months == null ? null : Number(t.validity_months),
    color: (t.color as string | null) ?? null,
    active: t.active !== false,
  }));
}

export async function fetchBatches(): Promise<MemberBatch[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("member_batches")
    .select("id, code, name, starts_on, validity_months, ends_on, active, notes")
    .order("created_at", { ascending: false });
  return (data ?? []).map((b) => ({
    id: String(b.id),
    code: String(b.code),
    name: (b.name as string | null) ?? null,
    startsOn: (b.starts_on as string | null) ?? null,
    validityMonths: b.validity_months == null ? null : Number(b.validity_months),
    endsOn: (b.ends_on as string | null) ?? null,
    active: b.active !== false,
    notes: (b.notes as string | null) ?? null,
  }));
}

export async function fetchMembershipStats(): Promise<MembershipStats | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("admin_membership_stats");
  if (error || !data) return null;
  const d = data as {
    batches?: { id: string; members: number; expired: number; expiring_30d: number }[];
    tiers?: { key: string; members: number }[];
    general_implicit?: number;
    expired?: number;
    expiring_30d?: number;
  };
  return {
    batches: (d.batches ?? []).map((b) => ({ id: b.id, members: b.members, expired: b.expired, expiring30d: b.expiring_30d })),
    tiers: d.tiers ?? [],
    generalImplicit: d.general_implicit ?? 0,
    expired: d.expired ?? 0,
    expiring30d: d.expiring_30d ?? 0,
  };
}

export type BatchInput = {
  code?: string;
  name?: string;
  startsOn?: string;
  endsOn?: string;
  validityMonths?: string | number | null;
  active?: boolean;
  notes?: string;
};

export async function saveBatch(id: string | null, f: BatchInput): Promise<{ id?: string; error?: string }> {
  const fields: Record<string, unknown> = {};
  if (f.code !== undefined) fields.code = f.code;
  if (f.name !== undefined) fields.name = f.name;
  if (f.notes !== undefined) fields.notes = f.notes;
  if (f.active !== undefined) fields.active = f.active;
  if (f.startsOn !== undefined) fields.starts_on = f.startsOn;
  if (f.endsOn !== undefined) fields.ends_on = f.endsOn;
  if (f.validityMonths !== undefined) fields.validity_months = f.validityMonths === null ? "" : String(f.validityMonths);
  const { data, error } = await invokeAdminOps<{ id?: string }>({ action: "batch_save", batch_id: id, fields });
  return { id: data?.id, error };
}

export async function deleteBatch(id: string): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({ action: "batch_delete", batch_id: id });
  return { error };
}

/** Work every member's end date out again from this batch's rules (manual dates kept unless asked). */
export async function recomputeBatch(
  id: string,
  includeManual = false,
): Promise<{ members?: number; updated?: number; skippedPast?: number; keptManual?: number; error?: string }> {
  const { data, error } = await invokeAdminOps<{ members: number; updated: number; skipped_past: number; kept_manual: number }>({
    action: "batch_recompute",
    batch_id: id,
    patch: { include_manual: includeManual },
  });
  if (error || !data) return { error: error ?? "Could not recalculate" };
  return { members: data.members, updated: data.updated, skippedPast: data.skipped_past, keptManual: data.kept_manual };
}

export type TierInput = {
  name?: string;
  rank?: number;
  validityMonths?: string | number | null;
  color?: string;
  active?: boolean;
};

export async function saveTier(key: string | null, f: TierInput): Promise<{ key?: string; error?: string }> {
  const fields: Record<string, unknown> = {};
  if (f.name !== undefined) fields.name = f.name;
  if (f.rank !== undefined) fields.rank = f.rank;
  if (f.color !== undefined) fields.color = f.color;
  if (f.active !== undefined) fields.active = f.active;
  if (f.validityMonths !== undefined) fields.validity_months = f.validityMonths === null ? "" : String(f.validityMonths);
  const { data, error } = await invokeAdminOps<{ key?: string }>({ action: "tier_save", tier_key: key, fields });
  return { key: data?.key, error };
}

export async function deleteTier(key: string): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({ action: "tier_delete", tier_key: key });
  return { error };
}

/** What to change for a set of members. Only the keys present are applied. */
export type MemberPatch = {
  level?: string;
  /** A batch code or id; null = take them out of their batch. */
  batch?: string | null;
  membershipTier?: string;
  /** DD/MM/YYYY, 31 Mar 2027 or 2027-03-31 — valid through the end of that day (India). */
  validUntil?: string;
  validityMonths?: number | string;
  clearValidity?: boolean;
  /** Work the end date out from the batch + membership now. */
  recompute?: boolean;
};

export type BulkOptions = {
  createBatch?: boolean;
  recomputeValidity?: boolean;
  reason?: string;
  onProgress?: (done: number, total: number) => void;
};

export type BulkResult = {
  selected: number;
  levelChanged: number;
  membershipChanged: number;
  validitySet: number;
  validitySkippedPast: number;
  error?: string;
};

/** Up to any number of members, sent 1000 at a time. Stops at the first error and says how far it got. */
export async function bulkUpdateMembers(ids: string[], patch: MemberPatch, opts: BulkOptions = {}): Promise<BulkResult> {
  const out: BulkResult = { selected: 0, levelChanged: 0, membershipChanged: 0, validitySet: 0, validitySkippedPast: 0 };
  const p: Record<string, unknown> = {};
  if (patch.level) p.level = patch.level;
  if ("batch" in patch) p.batch = patch.batch;
  if (patch.membershipTier) p.membership_tier = patch.membershipTier;
  if (patch.validUntil) p.valid_until = patch.validUntil;
  if (patch.validityMonths) p.validity_months = patch.validityMonths;
  if (patch.clearValidity) p.clear_validity = true;
  if (patch.recompute) p.recompute = true;

  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 1000) {
    const slice = unique.slice(i, i + 1000);
    const { data, error } = await invokeAdminOps<{
      selected: number; level_changed?: number; membership_changed?: number; validity_set?: number; validity_skipped_past?: number;
    }>({
      action: "bulk_update_members",
      user_ids: slice,
      patch: p,
      create_batch: opts.createBatch === true,
      recompute_validity: opts.recomputeValidity !== false,
      reason: opts.reason ?? null,
    });
    if (error || !data) {
      out.error = i > 0 ? `${error ?? "Failed"} — ${i.toLocaleString("en-IN")} of ${unique.length.toLocaleString("en-IN")} were updated before it stopped. It is safe to run it again.` : (error ?? "Failed");
      return out;
    }
    out.selected += data.selected;
    out.levelChanged += data.level_changed ?? 0;
    out.membershipChanged += data.membership_changed ?? 0;
    out.validitySet += data.validity_set ?? 0;
    out.validitySkippedPast += data.validity_skipped_past ?? 0;
    opts.onProgress?.(Math.min(i + 1000, unique.length), unique.length);
  }
  return out;
}

/* ------------------------------------------------------------------------- display */

/** "6 months", "1 year", "18 months" … */
export function monthsLabel(m: number | null | undefined): string {
  if (!m) return "No limit";
  if (m % 12 === 0) return m === 12 ? "1 year" : `${m / 12} years`;
  return `${m} month${m === 1 ? "" : "s"}`;
}

/** The date an LMS end instant falls on in India, e.g. "31 Mar 2027". */
export function istDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export type ValidityState = "none" | "active" | "soon" | "expired";
/** none = no limit; soon = within 30 days. */
export function validityState(iso: string | null | undefined, now = Date.now()): ValidityState {
  if (!iso) return "none";
  const t = new Date(iso).getTime();
  if (t < now) return "expired";
  return t - now < 30 * 864e5 ? "soon" : "active";
}

/** What a batch's rules mean, in one line. */
export function describeBatchRules(b: Pick<MemberBatch, "startsOn" | "validityMonths" | "endsOn">): string {
  if (b.endsOn) return `Access ends ${istDay(`${b.endsOn}T12:00:00+05:30`)}`;
  if (b.validityMonths) {
    return b.startsOn
      ? `${monthsLabel(b.validityMonths)} from ${istDay(`${b.startsOn}T12:00:00+05:30`)}`
      : `${monthsLabel(b.validityMonths)} from when a member is added`;
  }
  return "No time limit";
}
