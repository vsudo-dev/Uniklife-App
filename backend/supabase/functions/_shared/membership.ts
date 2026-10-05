/* Batches, membership tiers and LMS validity — the parts every staff entry point shares
   (import, Add member, bulk update, the per-member panel). The rules live in SQL
   (migrations 0276–0278); this file resolves what a human typed into ids and dates, and
   applies the result through admin_set_memberships so there is one write path.

   Dates: staff type dates the Indian way. DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, "31 Mar 2027",
   "31 March 2027" and ISO YYYY-MM-DD are all accepted. A bare date means "valid through the
   end of that day, India time" — never midnight at the start of it. */

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const clean = (v: unknown) => String(v ?? "").trim();
/** "Batch 12", "batch  12" and " BATCH 12" are one batch. */
export const normCode = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export type Tier = {
  key: string;
  name: string;
  rank: number;
  validity_months: number | null;
  color: string | null;
  active: boolean;
};
export type Batch = {
  id: string;
  code: string;
  name: string | null;
  starts_on: string | null;
  validity_months: number | null;
  ends_on: string | null;
  active: boolean;
};

export async function loadTiers(sb: SupabaseClient): Promise<Tier[]> {
  const { data } = await sb
    .from("membership_tiers")
    .select("key, name, rank, validity_months, color, active")
    .order("rank");
  return (data ?? []) as Tier[];
}
export async function loadBatches(sb: SupabaseClient): Promise<Batch[]> {
  const { data } = await sb
    .from("member_batches")
    .select("id, code, name, starts_on, validity_months, ends_on, active")
    .order("created_at");
  return (data ?? []) as Batch[];
}

/** A tier by key or by name, case-insensitive. Null when there is none. */
export function tierOf(v: unknown, tiers: Tier[]): string | null {
  const k = normCode(clean(v));
  if (!k) return null;
  const slug = tierKeyOf(k);
  return (
    tiers.find((t) => t.key === k || normCode(t.name) === k)?.key ??
    // "Platinum  Plus", "platinum-plus" and "Platinum Plus!" are one membership.
    (slug ? tiers.find((t) => t.key === slug || tierKeyOf(t.name) === slug)?.key : undefined) ??
    null
  );
}

/** The key a membership gets from its name — the same rule as the admin "Add membership" form. */
export function tierKeyOf(name: string): string {
  return clean(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
}

/** A name that is plausibly a membership and not a stray cell (a sentence, a URL, a number
    column mapped by mistake). Letters/digits first, short, ordinary punctuation only. */
export function tierNameOk(name: string): boolean {
  const n = clean(name).replace(/\s+/g, " ");
  if (n.length < 2 || n.length > 40) return false;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} &+\-_.()/']*$/u.test(n)) return false;
  return /^[a-z0-9][a-z0-9_-]{1,31}$/.test(tierKeyOf(n));
}

/** An import can introduce memberships, but not without limit: a mis-mapped column would otherwise
    mint one per distinct cell. */
export const MAX_TIERS = 25;

/** Find the membership a name refers to, or create it (no time limit until staff set one). Returns
    the key and whether it was just created; null when the name is unusable or the limit is reached. */
export async function ensureTier(
  sb: SupabaseClient,
  name: string,
  actor: string | null,
): Promise<{ key: string; created: boolean } | null> {
  const display = clean(name).replace(/\s+/g, " ");
  if (!tierNameOk(display)) return null;
  const found = async () => tierOf(display, await loadTiers(sb));
  const existing = await found();
  if (existing) return { key: existing, created: false };

  const { count } = await sb.from("membership_tiers").select("key", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_TIERS) return null;
  const { data: top } = await sb.from("membership_tiers").select("rank").order("rank", { ascending: false }).limit(1);
  const rank = Number((top as { rank: number }[] | null)?.[0]?.rank ?? 0) + 10;
  const key = tierKeyOf(display);
  const { error } = await sb.from("membership_tiers").insert({ key, name: display.slice(0, 60), rank, active: true });
  if (error) {
    const raced = await found(); // another chunk created it first
    return raced ? { key: raced, created: false } : null;
  }
  await sb.from("audit_logs").insert({
    actor_id: actor, action: "Membership created (import)", subject_type: "membership_tier", subject_id: key,
    meta: { name: display },
  });
  return { key, created: true };
}

/** A batch by id or by code (or exact name). Null when there is none. */
export function batchOf(v: unknown, batches: Batch[]): Batch | null {
  const raw = clean(v);
  if (!raw) return null;
  const k = normCode(raw);
  return (
    batches.find((b) => b.id === raw) ??
    batches.find((b) => normCode(b.code) === k) ??
    batches.find((b) => b.name && normCode(b.name) === k) ??
    null
  );
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function realDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}
const pad = (n: number) => String(n).padStart(2, "0");

/** The calendar day (YYYY-MM-DD), or null if it is not a real date in a recognised shape. */
export function parseDay(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return realDate(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null;
  m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(s); // day first
  if (m) return realDate(+m[3], +m[2], +m[1]) ? `${m[3]}-${pad(+m[2])}-${pad(+m[1])}` : null;
  m = /^(\d{1,2})[ \-]([A-Za-z]{3,9})[ \-,]*(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    return mo && realDate(+m[3], mo, +m[1]) ? `${m[3]}-${pad(mo)}-${pad(+m[1])}` : null;
  }
  return null;
}

/** "valid through that day" as an instant: 23:59:59 India time. */
export const endOfDayIst = (day: string) => `${day}T23:59:59+05:30`;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** A valid-until cell. Blank = not given (ok, null). */
export function parseValidUntil(v: unknown): Parsed<string | null> {
  const s = clean(v);
  if (!s) return { ok: true, value: null };
  const day = parseDay(s);
  if (!day) {
    return { ok: false, error: `"${s}" is not a date (use DD/MM/YYYY, 31 Mar 2027 or 2027-03-31)` };
  }
  return { ok: true, value: endOfDayIst(day) };
}

/** A validity-in-months cell: 1–120, "6" or "6 months". Blank = not given. */
export function parseMonths(v: unknown): Parsed<number | null> {
  const s = clean(v);
  if (!s) return { ok: true, value: null };
  const m = /^(\d{1,3})\s*(?:m|mo|mos|month|months)?$/i.exec(s);
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 120) {
    return { ok: false, error: `"${s}" is not a number of months between 1 and 120` };
  }
  return { ok: true, value: n };
}

/** The batch with this code, creating it when there is none. Safe if two callers race. */
export async function ensureBatch(sb: SupabaseClient, code: string, actor: string | null): Promise<string | null> {
  const c = code.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!c) return null;
  const find = async () => batchOf(c, await loadBatches(sb))?.id ?? null;
  const existing = await find();
  if (existing) return existing;
  const { data, error } = await sb.from("member_batches").insert({ code: c, created_by: actor }).select("id").single();
  if (!error && data) return String((data as { id: string }).id);
  return await find(); // lost a race: the other caller created it
}

export type MembershipRow = {
  id: string;
  batch_id?: string | null;
  tier?: string;
  valid_until?: string;
  months?: number;
  clear_validity?: boolean;
  recompute?: boolean;
  from?: string;
  source?: string;
};
export type ApplyResult = {
  rows: number;
  changed: number;
  validity_set: number;
  validity_skipped_past: number;
  missing: number;
  changed_ids: string[];
  skipped_past_ids: string[];
};

export async function applyMemberships(
  sb: SupabaseClient,
  rows: MembershipRow[],
  actor: string | null,
  opts: { recompute_on_change?: boolean } = {},
): Promise<{ data?: ApplyResult; error?: string }> {
  if (rows.length === 0) {
    return { data: { rows: 0, changed: 0, validity_set: 0, validity_skipped_past: 0, missing: 0, changed_ids: [], skipped_past_ids: [] } };
  }
  const { data, error } = await sb.rpc("admin_set_memberships", { p_rows: rows, p_actor: actor, p_opts: opts });
  if (error) return { error: error.message };
  return { data: data as ApplyResult };
}

type Snap = { batch: string | null; tier: string; valid_until: string | null };

/** What each member has now (members with no row are General / no batch / unlimited). */
export async function snapshot(sb: SupabaseClient, ids: string[]): Promise<Map<string, Snap>> {
  const out = new Map<string, Snap>();
  for (const id of ids) out.set(id, { batch: null, tier: "general", valid_until: null });
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await sb
      .from("member_memberships")
      .select("user_id, batch_id, membership_tier, lms_valid_until, member_batches(code)")
      .in("user_id", ids.slice(i, i + 500));
    for (const r of (data ?? []) as unknown as {
      user_id: string; batch_id: string | null; membership_tier: string; lms_valid_until: string | null;
      member_batches: { code: string } | { code: string }[] | null;
    }[]) {
      const b = Array.isArray(r.member_batches) ? r.member_batches[0] : r.member_batches;
      out.set(r.user_id, { batch: b?.code ?? null, tier: r.membership_tier, valid_until: r.lms_valid_until });
    }
  }
  return out;
}

/** One audit entry per member whose batch / tier / end date changed, with before → after. */
export async function auditMembershipChanges(
  sb: SupabaseClient,
  actor: string,
  before: Map<string, Snap>,
  after: Map<string, Snap>,
  action: string,
  reason: string | null,
  extra: Record<string, unknown> = {},
) {
  const rows: Record<string, unknown>[] = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a) continue;
    if (a.batch === b.batch && a.tier === b.tier && a.valid_until === b.valid_until) continue;
    rows.push({
      actor_id: actor,
      action,
      subject_type: "user",
      subject_id: id,
      reason,
      meta: { ...extra },
      old_value: b,
      new_value: a,
    });
  }
  for (let i = 0; i < rows.length; i += 500) {
    await sb.from("audit_logs").insert(rows.slice(i, i + 500));
  }
  return rows.length;
}

/* ---- special programmes (migration 0280) -------------------------------------------- */

/** Phone match key: digits only, 00 / a leading 0 dropped, +91 / 91 dropped from a 12-digit
    Indian number. Mirrors public.phone_match_key() in SQL. Null when too short to be a number. */
export function phoneKey(v: unknown): string | null {
  let d = clean(v).replace(/\D+/g, "").replace(/^00+/, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  return d.length >= 8 ? d : null;
}

export const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** "Mentor Circle", "mentor  circle" are one group. */
export const normGroup = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** End of the day N months from today, India time. */
export function monthsFromToday(months: number): string {
  const ist = new Date(Date.now() + 5.5 * 3600e3);
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth(), d = ist.getUTCDate();
  const target = new Date(Date.UTC(y, m + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(d, last);
  return endOfDayIst(`${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(day)}`);
}
