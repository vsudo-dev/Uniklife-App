/* api-gateway — public REST API for Unikbiz, authenticated by an API key.

   Auth:   Authorization: Bearer ub_live_xxx   (hashed + matched against api_keys)
   Scopes: each route needs a scope (e.g. businesses:read) present on the key.
   Limits: soft per-key rate limit (window count on api_request_logs).
   Logs:   every call → api_request_logs; key last_used_at / request_count bumped.

   Routes (GET, read-only in v1):
     /v1/ping                 → key identity + scopes
     /v1/businesses           → ?limit=&city=&category=
     /v1/businesses/:slug
     /v1/products             → ?limit=&business_id=
     /v1/posts                → ?limit=
     /v1/rfqs                 → ?limit=&status=
*/

import { createClient } from "npm:@supabase/supabase-js@2";
import { sha256Hex } from "../_shared/integrations.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RATE_LIMIT_PER_MIN = 120;
const MAX_LIMIT = 100;

const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function reply(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors, ...extra },
  });
}

const svc = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const t0 = Date.now();
  const url = new URL(req.url);
  // Everything after ".../api-gateway"
  const rest = url.pathname.split("/api-gateway")[1] || "/";
  const path = rest.replace(/\/+$/, "") || "/";
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";

  // --- Authenticate the API key ---
  const authz = req.headers.get("Authorization") || "";
  const token = authz.replace(/^Bearer\s+/i, "").trim();
  if (!token || !token.startsWith("ub_")) {
    return reply({ error: "Missing API key. Send 'Authorization: Bearer ub_live_...'." }, 401);
  }
  const sb = svc();
  const hash = await sha256Hex(token);
  const { data: keyRow } = await sb
    .from("api_keys")
    .select("id, name, env, scopes, revoked_at")
    .eq("key_hash", hash)
    .maybeSingle();
  if (!keyRow || (keyRow as Record<string, unknown>).revoked_at) {
    return reply({ error: "Invalid or revoked API key." }, 401);
  }
  const key = keyRow as { id: string; name: string; env: string; scopes: string[] };

  // --- Rate limit (soft window) ---
  const windowStart = new Date(Date.now() - 60_000).toISOString();
  const { count: recent } = await sb
    .from("api_request_logs")
    .select("id", { count: "exact", head: true })
    .eq("api_key_id", key.id)
    .gte("created_at", windowStart);
  if ((recent ?? 0) >= RATE_LIMIT_PER_MIN) {
    await logReq(sb, key.id, req.method, path, 429, Date.now() - t0, ip);
    return reply({ error: "Rate limit exceeded (120/min)." }, 429, { "Retry-After": "60" });
  }

  const hasScope = (scope: string) => Array.isArray(key.scopes) && (key.scopes.includes(scope) || key.scopes.includes("*"));
  const need = (scope: string) => {
    if (!hasScope(scope)) return reply({ error: `Missing scope: ${scope}` }, 403);
    return null;
  };
  const num = (v: string | null, d: number) => Math.min(MAX_LIMIT, Math.max(1, Number(v) || d));

  let res: Response;
  try {
    if (path === "/v1/events" && req.method === "POST") {
      // Inbound event ingestion — external systems (n8n/Zapier) push events into
      // the bus, which then fans out to webhooks/connectors. Namespaced under
      // `external.` so callers can never impersonate an internal topic.
      const guard = need("events:write");
      if (guard) { res = guard; }
      else {
        const payload = (await req.json().catch(() => ({}))) as { type?: string; data?: unknown };
        const rawType = String(payload.type || "").trim();
        if (!rawType) { res = reply({ error: "type required" }, 400); }
        else {
          const topic = rawType.startsWith("external.") ? rawType : `external.${rawType}`;
          const { data, error } = await sb
            .from("domain_events")
            .insert({ topic, aggregate_type: "api", aggregate_id: key.id, payload: payload.data ?? {} })
            .select("id")
            .single();
          res = error ? reply({ error: error.message }, 400) : reply({ ok: true, id: (data as { id: string }).id, topic }, 201);
        }
      }
    } else if (path === "/" || path === "/v1/ping") {
      res = reply({ ok: true, key: { name: key.name, env: key.env, scopes: key.scopes }, message: "Unikbiz API v1" });
    } else if (path === "/v1/businesses") {
      const guard = need("businesses:read");
      if (guard) { res = guard; }
      else {
        let q = sb.from("businesses").select("id, slug, name, category, city, verified, trust_score, rating, review_count, created_at").order("created_at", { ascending: false }).limit(num(url.searchParams.get("limit"), 20));
        const city = url.searchParams.get("city");
        const category = url.searchParams.get("category");
        if (city) q = q.ilike("city", `%${city}%`);
        if (category) q = q.ilike("category", `%${category}%`);
        const { data, error } = await q;
        res = error ? reply({ error: error.message }, 400) : reply({ data: data ?? [], count: (data ?? []).length });
      }
    } else if (path.startsWith("/v1/businesses/")) {
      const guard = need("businesses:read");
      if (guard) { res = guard; }
      else {
        const slug = decodeURIComponent(path.split("/v1/businesses/")[1]);
        const { data, error } = await sb.from("businesses").select("id, slug, name, category, city, blurb, verified, gst, gstin, trust_score, rating, review_count, phone, email, website, created_at").or(`slug.eq.${slug},id.eq.${slug}`).maybeSingle();
        res = error ? reply({ error: error.message }, 400) : data ? reply({ data }) : reply({ error: "Not found" }, 404);
      }
    } else if (path === "/v1/products") {
      const guard = need("products:read");
      if (guard) { res = guard; }
      else {
        let q = sb.from("products").select("id, slug, title, price, currency, city, business_id, active, created_at").is("deleted_at", null).order("created_at", { ascending: false }).limit(num(url.searchParams.get("limit"), 20));
        const biz = url.searchParams.get("business_id");
        if (biz) q = q.eq("business_id", biz);
        const { data, error } = await q;
        res = error ? reply({ error: error.message }, 400) : reply({ data: data ?? [], count: (data ?? []).length });
      }
    } else if (path === "/v1/posts") {
      const guard = need("posts:read");
      if (guard) { res = guard; }
      else {
        const { data, error } = await sb.from("posts").select("id, kind, text, like_count, comment_count, share_count, created_at").is("deleted_at", null).eq("visibility", "public").order("created_at", { ascending: false }).limit(num(url.searchParams.get("limit"), 20));
        res = error ? reply({ error: error.message }, 400) : reply({ data: data ?? [], count: (data ?? []).length });
      }
    } else if (path === "/v1/rfqs") {
      const guard = need("rfqs:read");
      if (guard) { res = guard; }
      else {
        let q = sb.from("rfqs").select("id, title, category, city, budget, status, quote_count, closes_at, created_at").is("deleted_at", null).order("created_at", { ascending: false }).limit(num(url.searchParams.get("limit"), 20));
        const st = url.searchParams.get("status");
        if (st) q = q.eq("status", st);
        const { data, error } = await q;
        res = error ? reply({ error: error.message }, 400) : reply({ data: data ?? [], count: (data ?? []).length });
      }
    } else {
      res = reply({ error: `Unknown route: ${path}` }, 404);
    }
  } catch (e) {
    res = reply({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }

  // Log + bump usage (best-effort, non-blocking semantics).
  await logReq(sb, key.id, req.method, path, res.status, Date.now() - t0, ip);
  await sb.from("api_keys").update({ last_used_at: new Date().toISOString(), request_count: await incr(sb, key.id) }).eq("id", key.id).then(() => {}, () => {});

  return res;
});

async function logReq(sb: ReturnType<typeof svc>, keyId: string, method: string, path: string, status: number, ms: number, ip: string) {
  try {
    await sb.from("api_request_logs").insert({ api_key_id: keyId, method, path, status, latency_ms: ms, ip: ip || null });
  } catch {
    /* ignore */
  }
}

async function incr(sb: ReturnType<typeof svc>, keyId: string): Promise<number> {
  const { data } = await sb.from("api_keys").select("request_count").eq("id", keyId).maybeSingle();
  return Number((data as Record<string, unknown> | null)?.request_count ?? 0) + 1;
}
