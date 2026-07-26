/**
 * Data layer for the admin Platform overview.
 *
 * Everything here comes from four staff-gated SECURITY DEFINER RPCs added in
 * migration 0083. They exist because the console runs on the browser publishable
 * key: a platform-wide `select count(*) from payments` from the client is filtered
 * by RLS to the staff member's own rows, so it returns a number that is wrong
 * rather than an error. Aggregating server-side is the only way to get a true
 * platform total, and it collapses ~20 round trips into four.
 *
 * The four are fetched independently and each carries its own error, so a failure
 * in one panel cannot blank the dashboard.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/* --------------------------------- types ---------------------------------- */

/** Every numeric KPI. Nulls are meaningful: "not measurable", never zero. */
export type OverviewKpis = {
  range_days: number;
  generated_at: string;

  dau: number;
  wau: number;
  mau: number;
  active_period: number;
  active_prev: number;

  users_total: number;
  users_new: number;
  users_new_prev: number;
  users_verified: number;
  users_onboarded: number;
  /** Null when nobody joined in the comparison window — no cohort to retain. */
  retention_pct: number | null;

  posts_total: number;
  posts_period: number;
  posts_prev: number;
  reactions_period: number;
  comments_period: number;
  views_period: number;
  views_prev: number;
  shares_period: number;
  /** Interactions ÷ views. Null when nothing was viewed. */
  engagement_pct: number | null;

  follows_period: number;
  biz_followers: number;
  conversations: number;
  messages_period: number;

  reports_open: number;
  reports_period: number;
  /** Age of the oldest still-open report. Null when the queue is empty. */
  reports_oldest_hours: number | null;
  posts_flagged: number;

  revenue_period: number;
  revenue_prev: number;
  revenue_total: number;
  payments_pending: number;
  payments_pending_value: number;
  plans_active: number;

  biz_total: number;
  biz_verified: number;
  biz_new: number;
  products_total: number;
  rfqs_open: number;
  rfqs_period: number;
  quotes_period: number;

  ai_requests: number;
  ai_cost_usd: number;
  ai_tokens: number;
  ai_error_pct: number | null;
  ai_p95_ms: number | null;

  api_requests: number;
  api_error_pct: number | null;
  api_p95_ms: number | null;

  communities: number;
  events: number;
  courses: number;
  enrollments: number;
  devices: number;
  notifications_period: number;
};

export type OverviewDay = {
  day: string;
  signups: number;
  active: number;
  posts: number;
  views: number;
  messages: number;
  revenue: number;
};

export type OverviewReport = {
  id: string;
  subject_type: string | null;
  subject_id: string | null;
  subject_label: string | null;
  reason: string | null;
  detail: string | null;
  status: string;
  created_at: string;
  reporter: string | null;
};

export type OverviewAudit = {
  id: string;
  action: string;
  subject_type: string | null;
  subject_id: string | null;
  created_at: string;
  reason: string | null;
  rolled_back: boolean | null;
  actor: string | null;
};

export type OverviewTopPost = {
  id: string;
  text: string;
  kind: string | null;
  author: string | null;
  created_at: string;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  views: number;
  score: number;
};

export type OverviewEvent = {
  id: string;
  topic: string;
  aggregate_type: string | null;
  aggregate_id: string | null;
  created_at: string;
  processed: boolean;
};

export type OverviewNewUser = {
  id: string;
  name: string | null;
  handle: string | null;
  city: string | null;
  avatar_url: string | null;
  verified: boolean | null;
  created_at: string;
  onboarded: boolean;
};

export type OverviewClient = {
  platform: string;
  app_version: string;
  n: number;
  active_24h: number;
};

export type OverviewLists = {
  reports: OverviewReport[];
  audit: OverviewAudit[];
  top_posts: OverviewTopPost[];
  events: OverviewEvent[];
  new_users: OverviewNewUser[];
  views_by_kind: { kind: string; n: number }[];
  clients: OverviewClient[];
  funnel: { step: string; n: number }[];
};

export type OverviewHealth = {
  db_latency_ms: number;
  db_size_bytes: number;
  connections: number;
  connection_limit: number;
  cache_hit_pct: number | null;
  ai_error_pct_24h: number | null;
  api_error_pct_24h: number | null;
  webhook_fail_24h: number;
  events_unprocessed: number;
  payments_pending: number;
  storage_configured: boolean;
  checked_at: string;
};

/* ------------------------------- fetching --------------------------------- */

async function client(): Promise<SupabaseClient> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/**
 * Turn a Postgres error into something an admin can act on.
 *
 * 42501 is the staff gate in the RPCs, and "permission denied" reads as a bug
 * unless we say whose permission is missing.
 */
function describe(error: { message: string; code?: string }): Error {
  if (error.code === "42501" || /platform staff only/i.test(error.message)) {
    return new Error("Your account is not platform staff, so these metrics are hidden.");
  }
  if (error.code === "42883" || /does not exist/i.test(error.message)) {
    return new Error("Overview metrics are not installed yet — apply migration 0083.");
  }
  return new Error(error.message);
}

async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const sb = await client();
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw describe(error);
  return data as T;
}

export const fetchOverviewKpis = (days: number) =>
  callRpc<OverviewKpis>("admin_overview_kpis", { p_days: days });

export const fetchOverviewSeries = (days: number) =>
  callRpc<OverviewDay[]>("admin_overview_series", { p_days: days });

export const fetchOverviewLists = (limit = 6) =>
  callRpc<OverviewLists>("admin_overview_lists", { p_limit: limit });

export const fetchOverviewHealth = () =>
  callRpc<OverviewHealth>("admin_overview_health", {});

export type AuditRowLive = OverviewAudit & {
  ip: string | null;
  device: string | null;
  path: string | null;
};

export type AuditPage = { total: number; rows: AuditRowLive[] };

export const fetchAuditLogs = (limit: number, offset: number, search?: string) =>
  callRpc<AuditPage>("admin_audit_logs", {
    p_limit: limit,
    p_offset: offset,
    p_search: search?.trim() || null,
  });

/** Audit rows as CSV. The old Export button toasted success and wrote no file. */
export function auditCsv(rows: AuditRowLive[]): string {
  const head = "time,actor,action,subject_type,subject_id,path,device,ip,reason,rolled_back";
  return [
    head,
    ...rows.map((r) =>
      [r.created_at, r.actor, r.action, r.subject_type, r.subject_id, r.path, r.device, r.ip,
       r.reason, r.rolled_back].map(csvCell).join(","),
    ),
  ].join("\n");
}

/* ------------------------------ formatting -------------------------------- */

/** 1234 → "1.2K". Keeps KPI tiles a fixed width at any scale. */
export function compact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 1000) return String(Math.round(n));
  return new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function inr(paise: number | null | undefined): string {
  if (paise == null || !Number.isFinite(paise)) return "—";
  return `₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(paise)}`;
}

export function pct(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? "—" : `${n}%`;
}

export function bytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

/**
 * Period-over-period change.
 *
 * Returns null rather than "+100%" or "∞" when the previous window was zero:
 * every metric on a young platform has a zero baseline, and a wall of "+100%"
 * badges is noise that hides the numbers that genuinely moved.
 */
export function delta(now: number, prev: number): { label: string; up: boolean } | null {
  if (!Number.isFinite(now) || !Number.isFinite(prev) || prev <= 0) return null;
  const change = ((now - prev) / prev) * 100;
  if (Math.abs(change) < 0.05) return null;
  return {
    label: `${Math.abs(change) >= 10 ? Math.round(Math.abs(change)) : Math.abs(change).toFixed(1)}%`,
    up: change > 0,
  };
}

/** "4h ago" / "3d ago" — relative time for feeds. */
export function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

/* -------------------------------- export ---------------------------------- */

/** RFC 4180 escaping — a report reason containing a comma must not shift columns. */
function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Flatten the overview into a CSV an admin can open in a spreadsheet.
 *
 * The old Export button was `onClick={() => toast("Nothing to export yet")}` — a
 * control that existed but never did anything, on a page whose data was empty
 * anyway. This exports the KPIs as key/value rows plus the daily series.
 */
export function overviewCsv(kpis: OverviewKpis | null, series: OverviewDay[]): string {
  const lines: string[] = [];
  if (kpis) {
    lines.push("section,metric,value");
    for (const [k, v] of Object.entries(kpis)) {
      lines.push(["kpi", k, v == null ? "" : v].map(csvCell).join(","));
    }
    lines.push("");
  }
  if (series.length) {
    lines.push("day,signups,active,posts,views,messages,revenue_inr");
    for (const d of series) {
      lines.push(
        [d.day, d.signups, d.active, d.posts, d.views, d.messages, d.revenue].map(csvCell).join(","),
      );
    }
  }
  return lines.join("\n");
}

export function downloadCsv(filename: string, csv: string): void {
  // ﻿ so Excel reads the ₹ and any non-ASCII names as UTF-8 instead of ANSI.
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
