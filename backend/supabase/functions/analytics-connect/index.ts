/* analytics-connect — "Test connection" for Admin → Platform & Settings → Analytics.
   POST { provider: "ga4" | "meta" | "posthog" }  (caller must hold settings.view)
     • ga4     → format check of the saved measurement id (GA has no public
                 lookup for a measurement id).
     • meta    → reads the Graph API token from Vault server-side (0257, via the
                 service_role-only sync_read_secret from 0225) and calls the Graph
                 API: /{pixelId}?fields=name when a pixel id is saved, else /me.
                 The token is never echoed back, and never logged.
     • posthog → POST {host}/decide/?v=3 with the project key.
   Returns { ok: boolean, name?: string, error?: string }. Settings are read
   from system_settings.analytics — the admin saves before testing. */

import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";

const GA4_RE = /^G-[A-Z0-9]{6,12}$/;
const PIXEL_RE = /^\d{6,20}$/;
const PHC_RE = /^phc_[A-Za-z0-9]{20,}$/;

type Analytics = {
  ga4?: { enabled?: boolean; measurementId?: string };
  meta?: { enabled?: boolean; pixelId?: string };
  posthog?: { enabled?: boolean; projectKey?: string; host?: string };
};

function scrub(msg: string, token: string | null): string {
  return token ? msg.split(token).join("••••") : msg;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ ok: false, error: "Sign in required" }, 401);
  if (!(await hasStaffPermission(user, "settings.view"))) {
    return json({ ok: false, error: "You need the settings.view permission" }, 403);
  }

  let provider = "";
  try {
    provider = String((await req.json())?.provider ?? "");
  } catch {
    return json({ ok: false, error: "Invalid body" }, 400);
  }

  const sb = serviceClient();
  const { data: row } = await sb.from("system_settings").select("value").eq("key", "analytics").maybeSingle();
  const cfg = (row?.value ?? {}) as Analytics;

  if (provider === "ga4") {
    let id = (cfg.ga4?.measurementId ?? "").trim().toUpperCase();
    if (!id) {
      const { data: seo } = await sb.from("system_settings").select("value").eq("key", "seo").maybeSingle();
      id = String((seo?.value as { ga4Id?: string } | null)?.ga4Id ?? "").trim().toUpperCase();
    }
    if (!id) return json({ ok: false, error: "No measurement id saved" });
    if (!GA4_RE.test(id)) return json({ ok: false, error: `"${id}" is not a GA4 measurement id (G-XXXXXXXXXX)` });
    return json({
      ok: true,
      name: `${id} is well-formed. Google offers no public check — confirm hits in GA4 → Reports → Realtime.`,
    });
  }

  if (provider === "meta") {
    let token: string | null = null;
    try {
      const { data, error } = await sb.rpc("sync_read_secret", { p_name: "meta_graph_token" });
      if (error) return json({ ok: false, error: "Could not read the stored token" });
      token = (data as string | null) || null;
    } catch {
      return json({ ok: false, error: "Could not read the stored token" });
    }
    if (!token) return json({ ok: false, error: "No Graph API access token saved" });

    const pixel = (cfg.meta?.pixelId ?? "").trim();
    if (pixel && !PIXEL_RE.test(pixel)) return json({ ok: false, error: "Pixel id must be digits only" });
    const url = pixel
      ? `https://graph.facebook.com/v19.0/${pixel}?fields=name`
      : "https://graph.facebook.com/v19.0/me";
    try {
      // Token in the Authorization header rather than the query string, so it
      // never lands in an access log.
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.error) {
        const msg = String(body?.error?.message ?? `Graph API returned ${res.status}`);
        return json({ ok: false, error: scrub(msg, token) });
      }
      return json({ ok: true, name: String(body?.name ?? body?.id ?? "Connected") });
    } catch (e) {
      return json({ ok: false, error: scrub(`Could not reach the Graph API: ${(e as Error).message}`, token) });
    }
  }

  if (provider === "posthog") {
    const key = (cfg.posthog?.projectKey ?? "").trim();
    const host = (cfg.posthog?.host ?? "").trim().replace(/\/+$/, "");
    if (!PHC_RE.test(key)) return json({ ok: false, error: "Project key must start with phc_" });
    let u: URL;
    try {
      u = new URL(host);
    } catch {
      return json({ ok: false, error: "Host is not a valid URL" });
    }
    if (u.protocol !== "https:") return json({ ok: false, error: "Host must be https" });
    try {
      const res = await fetch(`${u.origin}/decide/?v=3`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ api_key: key, distinct_id: "unikbiz-admin-connection-test" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(body?.detail ?? body?.error ?? `PostHog returned ${res.status}`);
        return json({ ok: false, error: msg });
      }
      return json({ ok: true, name: `Project key accepted by ${u.host}` });
    } catch (e) {
      return json({ ok: false, error: `Could not reach ${u.host}: ${(e as Error).message}` });
    }
  }

  return json({ ok: false, error: "Unknown provider" }, 400);
});
