/**
 * Data layer for the admin Analytics page.
 *
 * Backed by the five staff-gated RPCs in migration 0084. Same reasoning as
 * admin-overview: the console holds only the browser publishable key, so a
 * platform-wide aggregate issued from the client is narrowed by RLS to the caller's
 * own rows and returns a plausible wrong number instead of an error.
 *
 * Formatters are imported from admin-overview rather than duplicated — two
 * dashboards rounding percentages differently is a bug users report as
 * "the numbers don't match".
 */
import { compact, pct } from "@/lib/admin-overview";

export { compact, pct };

/* --------------------------------- types ---------------------------------- */

export type AnalyticsKpis = {
  range_days: number;
  generated_at: string;

  /** Distinct people who saw something. */
  reach: number;
  reach_prev: number;
  /** Total views — one person seeing five things is 5 impressions, reach 1. */
  impressions: number;
  impressions_prev: number;

  engagements: number;
  engagements_prev: number;
  engagement_pct: number | null;
  views_per_viewer: number | null;

  follows: number;
  follows_prev: number;
  biz_follows: number;

  signups: number;
  signups_prev: number;

  creators: number;
  creator_pct: number | null;

  posts: number;
  posts_prev: number;
  per_post: number | null;

  dau: number;
  wau: number;
  mau: number;

  lesson_views: number;
  enrollments: number;
  community_joins: number;
  messages: number;
  rfqs: number;
};

export type AnalyticsDay = {
  day: string;
  reach: number;
  impressions: number;
  engagements: number;
  follows: number;
  signups: number;
  total_users: number;
};

export type CohortRow = {
  week: string;
  size: number;
  cells: { offset: number; n: number; pct: number }[];
};

export type HeatCell = { dow: number; hour: number; n: number };

export type Labelled = { label: string; n: number };

export type AnalyticsBreakdowns = {
  reactions: { key: string; n: number }[];
  by_kind: { kind: string; posts: number; interactions: number; avg_interactions: number }[];
  creators: {
    id: string;
    name: string | null;
    handle: string | null;
    avatar_url: string | null;
    posts: number;
    interactions: number;
  }[];
  total_users: number;
  cities: Labelled[];
  cities_known: number;
  industries: Labelled[];
  industries_known: number;
  roles: Labelled[];
  roles_known: number;
  reach_funnel: { step: string; n: number }[];
};

/* ------------------------------- fetching --------------------------------- */

async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.code === "42501" || /platform staff only/i.test(error.message)) {
      throw new Error("Your account is not platform staff, so these metrics are hidden.");
    }
    if (error.code === "42883" || /does not exist/i.test(error.message)) {
      throw new Error("Analytics metrics are not installed yet — apply migration 0084.");
    }
    throw new Error(error.message);
  }
  return data as T;
}

export const fetchAnalyticsKpis = (days: number) =>
  callRpc<AnalyticsKpis>("admin_analytics_kpis", { p_days: days });

export const fetchAnalyticsSeries = (days: number) =>
  callRpc<AnalyticsDay[]>("admin_analytics_series", { p_days: days });

export const fetchAnalyticsCohorts = (weeks: number) =>
  callRpc<CohortRow[]>("admin_analytics_cohorts", { p_weeks: weeks });

export const fetchAnalyticsHeatmap = (days: number) =>
  callRpc<HeatCell[]>("admin_analytics_heatmap", { p_days: days });

export const fetchAnalyticsBreakdowns = (days: number, limit = 8) =>
  callRpc<AnalyticsBreakdowns>("admin_analytics_breakdowns", { p_days: days, p_limit: limit });

/* -------------------------------- helpers --------------------------------- */

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Expand sparse heatmap rows into a full 7x24 grid.
 *
 * The RPC only returns hours that had activity, so the UI has to fill the gaps —
 * otherwise a quiet Tuesday 3am would shift every later cell one column left.
 */
export function heatGrid(cells: HeatCell[]): number[][] {
  const grid: number[][] = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const c of cells) {
    if (c.dow >= 0 && c.dow < 7 && c.hour >= 0 && c.hour < 24) grid[c.dow][c.hour] = c.n;
  }
  return grid;
}

/** Busiest (dow, hour) in the grid, or null when there was no activity at all. */
export function peakSlot(cells: HeatCell[]): { dow: number; hour: number; n: number } | null {
  let best: HeatCell | null = null;
  for (const c of cells) if (c.n > 0 && (!best || c.n > best.n)) best = c;
  return best;
}

/** "9am", "2pm" — reads faster than 24h in a heatmap axis. */
export function hourLabel(h: number): string {
  if (h === 0) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

export function weekLabel(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
    : iso;
}

/**
 * Retention colour ramp: transparent at 0, solid brand at 100.
 *
 * Opacity rather than distinct hues so the grid reads as one gradient — a
 * multi-hue scale makes 40% and 60% look like different categories.
 */
export function cohortShade(p: number): string {
  const a = Math.max(0.06, Math.min(1, p / 100));
  return `rgb(37 99 235 / ${a})`;
}
