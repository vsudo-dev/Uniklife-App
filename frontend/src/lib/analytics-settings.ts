/* ============================================================================
   Web analytics connections — system_settings.key = 'analytics' (migration 0257).

   Public identifiers only (GA4 measurement id, Meta pixel id, PostHog project
   key + host): all of them end up in every page's HTML anyway. The Meta Graph
   API token is a secret and lives in Vault — see analytics_set_meta_token /
   analytics_meta_token_status; it is never read here.

   GA4 used to be set on the SEO screen (seo.ga4Id). That value is still honoured
   as a fallback when this row has no measurement id, so moving the field did
   not switch GA off anywhere.
   ============================================================================ */

import { supabase } from "@/lib/supabase/client";

export const ANALYTICS_SETTINGS_KEY = "analytics";

export type AnalyticsSettings = {
  ga4: { enabled: boolean; measurementId: string };
  meta: { enabled: boolean; pixelId: string };
  posthog: { enabled: boolean; projectKey: string; host: string };
};

export const POSTHOG_DEFAULT_HOST = "https://us.i.posthog.com";

export function defaultAnalyticsSettings(): AnalyticsSettings {
  return {
    ga4: { enabled: false, measurementId: "" },
    meta: { enabled: false, pixelId: "" },
    posthog: { enabled: false, projectKey: "", host: POSTHOG_DEFAULT_HOST },
  };
}

export const GA4_RE = /^G-[A-Z0-9]{6,12}$/;
export const PIXEL_RE = /^\d{6,20}$/;
export const PHC_RE = /^phc_[A-Za-z0-9]{20,}$/;

export function isValidGa4(id: string): boolean {
  return GA4_RE.test(id.trim());
}
export function isValidPixel(id: string): boolean {
  return PIXEL_RE.test(id.trim());
}
export function isValidPosthogKey(k: string): boolean {
  return PHC_RE.test(k.trim());
}
/** An https origin with no path/query — the only thing we inject into a script. */
export function isValidPosthogHost(h: string): boolean {
  try {
    const u = new URL(h.trim());
    return u.protocol === "https:" && (u.pathname === "/" || u.pathname === "") && !u.search && !u.hash;
  } catch {
    return false;
  }
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const b = (v: unknown) => v === true;

export function mergeAnalyticsSettings(raw: unknown): AnalyticsSettings {
  const d = defaultAnalyticsSettings();
  const r = obj(raw);
  const ga4 = obj(r.ga4);
  const meta = obj(r.meta);
  const ph = obj(r.posthog);
  return {
    ga4: { enabled: b(ga4.enabled), measurementId: s(ga4.measurementId).trim() },
    meta: { enabled: b(meta.enabled), pixelId: s(meta.pixelId).trim() },
    posthog: {
      enabled: b(ph.enabled),
      projectKey: s(ph.projectKey).trim(),
      host: s(ph.host, d.posthog.host).trim().replace(/\/+$/, "") || d.posthog.host,
    },
  };
}

/** What the root layout actually injects — only enabled AND well-formed ids. */
export type ActiveAnalytics = {
  ga4Id: string | null;
  metaPixelId: string | null;
  posthog: { key: string; host: string } | null;
};

/**
 * `legacyGa4Id` is seo.ga4Id. It applies only when the analytics row has never
 * been given a measurement id — once someone saves one (or saves GA disabled
 * with an id), the Analytics tab is authoritative.
 */
export function activeAnalytics(a: AnalyticsSettings, legacyGa4Id?: string | null): ActiveAnalytics {
  let ga4: string | null = null;
  if (a.ga4.measurementId) {
    const id = a.ga4.measurementId.toUpperCase();
    if (a.ga4.enabled && isValidGa4(id)) ga4 = id;
  } else if (legacyGa4Id) {
    const id = legacyGa4Id.trim().toUpperCase();
    if (isValidGa4(id)) ga4 = id;
  }
  const pixel = a.meta.enabled && isValidPixel(a.meta.pixelId) ? a.meta.pixelId : null;
  const ph =
    a.posthog.enabled && isValidPosthogKey(a.posthog.projectKey) && isValidPosthogHost(a.posthog.host)
      ? { key: a.posthog.projectKey, host: new URL(a.posthog.host).origin }
      : null;
  return { ga4Id: ga4, metaPixelId: pixel, posthog: ph };
}

/* Same 60 s memo as fetchSeoSettings — the root layout calls this per request. */
let memo: { value: AnalyticsSettings; at: number } | null = null;
const TTL_MS = 60_000;

export async function fetchAnalyticsSettings(): Promise<AnalyticsSettings | null> {
  if (!supabase) return null;
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", ANALYTICS_SETTINGS_KEY)
      .maybeSingle();
    if (error) return null;
    const merged = mergeAnalyticsSettings(data?.value);
    memo = { value: merged, at: Date.now() };
    return merged;
  } catch {
    return null;
  }
}

export async function saveAnalyticsSettings(a: AnalyticsSettings): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("system_settings").upsert(
    { key: ANALYTICS_SETTINGS_KEY, value: a, updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  if (error) return { error: error.message };
  memo = null;
  return {};
}

export type MetaTokenStatus = { set: boolean; last4: string | null; updated_at: string | null };

export async function fetchMetaTokenStatus(): Promise<{ data?: MetaTokenStatus; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.rpc("analytics_meta_token_status");
  if (error) return { error: error.message };
  return { data: data as MetaTokenStatus };
}

export async function setMetaToken(token: string | null): Promise<{ data?: MetaTokenStatus; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.rpc("analytics_set_meta_token", { p_token: token ?? "" });
  if (error) return { error: error.message };
  return { data: data as MetaTokenStatus };
}

export type ConnectionResult = { ok: boolean; name?: string; error?: string };

export async function testAnalyticsConnection(provider: "ga4" | "meta" | "posthog"): Promise<ConnectionResult> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("analytics-connect", { body: { provider } });
  if (error) {
    // functions.invoke hides the JSON body on non-2xx; surface it when present.
    try {
      const ctx = (error as { context?: Response }).context;
      const body = ctx ? await ctx.json() : null;
      if (body?.error) return { ok: false, error: String(body.error) };
    } catch {
      /* fall through */
    }
    return { ok: false, error: error.message };
  }
  return (data ?? { ok: false, error: "No response" }) as ConnectionResult;
}
