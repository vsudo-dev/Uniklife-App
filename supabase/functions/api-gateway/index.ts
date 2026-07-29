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
     /v1/users                → ?limit=&q=&city=&plan=&status=&verified=&since=
     /v1/users/:id|:handle    → one member, every variable
     /v1/plans                → plan catalogue (price, cycle, AI credits, storage)
     /v1/platform             → platform settings (name, support email/mobile, branding, gates)
     /v1/stats                → platform totals + AI token consumption

   Member contact details (email / mobile) are masked unless the key also
   carries the `users:pii` scope.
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
    } else if (path === "/v1/users") {
      const guard = need("users:read");
      if (guard) { res = guard; }
      else {
        const out = await listMembers(sb, url, hasScope("users:pii"));
        res = out.error ? reply({ error: out.error }, 400) : reply(out.body);
      }
    } else if (path.startsWith("/v1/users/")) {
      const guard = need("users:read");
      if (guard) { res = guard; }
      else {
        const ref = decodeURIComponent(path.split("/v1/users/")[1]).replace(/^@/, "");
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref);
        const { data, error } = await sb
          .from("profiles")
          .select(PROFILE_COLUMNS)
          .or(isUuid ? `id.eq.${ref},handle.eq.${ref}` : `handle.eq.${ref}`)
          .maybeSingle();
        if (error) { res = reply({ error: error.message }, 400); }
        else if (!data) { res = reply({ error: "Not found" }, 404); }
        else {
          const [user] = await decorateUsers(sb, [data as ProfileRow], hasScope("users:pii"));
          res = reply({ data: user, pii: hasScope("users:pii") });
        }
      }
    } else if (path === "/v1/plans") {
      const guard = need("plans:read");
      if (guard) { res = guard; }
      else {
        let q = sb.from("subscription_plans").select(PLAN_COLUMNS).order("sort_order", { ascending: true });
        if (url.searchParams.get("all") !== "true") q = q.eq("active", true);
        const { data, error } = await q;
        const rows = (data ?? []) as PlanRow[];
        res = error
          ? reply({ error: error.message }, 400)
          : reply({ data: rows.map(shapePlan), count: rows.length, currency: "INR" });
      }
    } else if (path === "/v1/platform") {
      const guard = need("settings:read");
      if (guard) { res = guard; }
      else {
        const { data, error } = await sb.from("system_settings").select("key, value").in("key", ["mobile_app", "billing"]);
        if (error) { res = reply({ error: error.message }, 400); }
        else {
          const bag = Object.fromEntries((data ?? []).map((r) => [(r as SettingRow).key, (r as SettingRow).value ?? {}]));
          res = reply({ data: shapePlatform(bag) });
        }
      }
    } else if (path === "/v1/stats") {
      const guard = need("analytics:read");
      if (guard) { res = guard; }
      else {
        res = reply({ data: await platformStats(sb) });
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

/* ========================= members: profile + plan + AI ====================
   One member row answers every question an integration asks about a person:
   who they are, how to reach them, what they pay for, until when, and how much
   AI they have burned. Contact fields are masked unless the key holds
   `users:pii`, so a CRM sync key can be issued without handing over the
   address book.
========================================================================== */

const PROFILE_COLUMNS =
  "id, handle, name, role, company, city, bio, avatar_url, verified, trust_score, trust_level, " +
  "available_for_work, response_time, phone, email, website, languages, created_at, updated_at";

const PLAN_COLUMNS =
  "key, code, name, tagline, monthly, yearly, popular, is_public, active, ai_credits, storage, " +
  "badge_text, tier_tag, trial_days, grace_period_days, gst_percentage, highlights, sort_order";

type ProfileRow = Record<string, unknown> & { id: string; email?: string | null; phone?: string | null };
type SettingRow = { key: string; value: Record<string, unknown> | null };
type PlanRow = Record<string, unknown>;

/** How wide to scan when a filter can only be judged after resolving the plan. */
const MEMBER_SCAN_CAP = 500;
/** Ceiling on the id set fed back into `.in(...)` — keeps the PostgREST URL sane. */
const MEMBER_ID_CAP = 1000;

/** Members a plan filter should consider, resolved before the profile query so
    `?plan=pro&limit=20` means "20 Pro members", not "the Pro ones among the
    newest 20". Free is the absence of a paid row, so it can't be resolved this
    way and falls back to the wider scan below. */
async function idsOnPlan(sb: ReturnType<typeof svc>, plan: string): Promise<string[]> {
  const nowIso = new Date().toISOString();
  const aliases = plan === "pro" ? ["pro", "starter", "professional"] : ["max", "business", "enterprise"];
  const [subs, comps] = await Promise.all([
    sb.from("user_subscriptions").select("user_id, current_period_end").in("plan_key", aliases).in("status", ["active", "trialing", "comp"]),
    sb.from("complimentary_memberships").select("user_id, expires_at").in("plan_key", aliases).eq("active", true),
  ]);
  const live = (rows: unknown, field: string) =>
    ((rows ?? []) as Record<string, unknown>[])
      .filter((r) => !r[field] || String(r[field]) > nowIso)
      .map((r) => String(r.user_id ?? ""))
      .filter(Boolean);
  return [...new Set([...live(subs.data, "current_period_end"), ...live(comps.data, "expires_at")])].slice(0, MEMBER_ID_CAP);
}

async function listMembers(
  sb: ReturnType<typeof svc>,
  url: URL,
  pii: boolean,
): Promise<{ body?: Record<string, unknown>; error?: string }> {
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 20));
  const planParam = url.searchParams.get("plan");
  const statusFilter = url.searchParams.get("status");
  const wantPlan = planParam ? normalizePlanKey(planParam) : null;

  let ids: string[] | null = null;
  if (wantPlan && wantPlan !== "free") {
    ids = await idsOnPlan(sb, wantPlan);
    if (ids.length === 0) return { body: { data: [], count: 0, pii } };
  }
  const postFilter = statusFilter != null || wantPlan === "free";

  let q = sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(postFilter ? MEMBER_SCAN_CAP : limit);

  const search = url.searchParams.get("q");
  const city = url.searchParams.get("city");
  const verified = url.searchParams.get("verified");
  const since = url.searchParams.get("since");
  if (ids) q = q.in("id", ids);
  if (search) q = q.or(`name.ilike.%${search}%,handle.ilike.%${search}%,email.ilike.%${search}%`);
  if (city) q = q.ilike("city", `%${city}%`);
  if (verified === "true" || verified === "false") q = q.eq("verified", verified === "true");
  if (since) q = q.gte("created_at", since);

  const { data, error } = await q;
  if (error) return { error: error.message };

  const scanned = (data ?? []).length;
  let users = await decorateUsers(sb, (data ?? []) as ProfileRow[], pii);
  if (wantPlan) users = users.filter((u) => u.plan.key === wantPlan);
  if (statusFilter) users = users.filter((u) => u.plan.status === statusFilter);
  const truncated = postFilter && scanned >= MEMBER_SCAN_CAP;
  users = users.slice(0, limit);

  return {
    body: {
      data: users,
      count: users.length,
      pii,
      ...(truncated
        ? { truncated: true, note: `plan/status filters are applied within the newest ${MEMBER_SCAN_CAP} members` }
        : {}),
    },
  };
}

/** Legacy tiers still exist on old subscriptions — collapse them to free/pro/max. */
function normalizePlanKey(key: string | null | undefined): string {
  const k = String(key ?? "free").toLowerCase();
  if (k === "starter" || k === "professional" || k === "pro") return "pro";
  if (k === "business" || k === "enterprise" || k === "max") return "max";
  return "free";
}

/** a•••@mail.com — enough to dedupe against, useless for spamming. */
function maskEmail(v: string | null | undefined): string | null {
  if (!v) return null;
  const [local, domain] = String(v).split("@");
  if (!domain) return "•••";
  return `${local.slice(0, 1)}•••@${domain}`;
}

/** +91•••••4321 — keeps country code and last four. */
function maskPhone(v: string | null | undefined): string | null {
  if (!v) return null;
  const raw = String(v).trim();
  const last4 = raw.replace(/\D/g, "").slice(-4);
  const cc = raw.startsWith("+") ? raw.slice(0, 3) : "";
  return `${cc}•••••${last4}`;
}

function daysLeft(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000));
}

/** Attach effective plan (comp beats subscription beats free) + AI usage to each profile. */
async function decorateUsers(sb: ReturnType<typeof svc>, rows: ProfileRow[], pii: boolean) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const nowIso = new Date().toISOString();

  const [subsRes, compsRes, aiRes, plansRes] = await Promise.all([
    sb.from("user_subscriptions").select("user_id, plan_key, cycle, status, source, current_period_end, coupon_code, gateway_vendor, meta, created_at, updated_at").in("user_id", ids),
    sb.from("complimentary_memberships").select("user_id, plan_key, active, starts_at, expires_at, months, reason").in("user_id", ids).eq("active", true),
    sb.from("ai_usage_by_user").select("user_id, requests, ok_requests, error_requests, prompt_tokens, completion_tokens, total_tokens, cost_usd, last_used_at").in("user_id", ids),
    sb.from("subscription_plans").select("key, name, ai_credits, storage, monthly, yearly, tier_tag"),
  ]);

  const byUser = <T extends { user_id: string }>(res: { data: unknown }) =>
    new Map((((res.data ?? []) as T[])).map((r) => [r.user_id, r]));
  const subs = byUser<{ user_id: string } & Record<string, unknown>>(subsRes);
  const comps = byUser<{ user_id: string } & Record<string, unknown>>(compsRes);
  const ai = byUser<{ user_id: string } & Record<string, unknown>>(aiRes);
  const plans = new Map(((plansRes.data ?? []) as PlanRow[]).map((p) => [String(p.key), p]));

  return rows.map((p) => {
    const sub = subs.get(p.id);
    const comp = comps.get(p.id);
    const compLive = comp && (!comp.expires_at || String(comp.expires_at) > nowIso);
    const subLive = sub && ["active", "trialing", "comp"].includes(String(sub.status)) &&
      (!sub.current_period_end || String(sub.current_period_end) > nowIso);

    const key = normalizePlanKey(compLive ? String(comp!.plan_key) : subLive ? String(sub!.plan_key) : "free");
    const expiresAt = (compLive ? (comp!.expires_at as string | null) : subLive ? (sub!.current_period_end as string | null) : null) ?? null;
    const catalog = (plans.get(key) ?? {}) as PlanRow;
    const usage = ai.get(p.id);

    return {
      id: p.id,
      handle: p.handle,
      name: p.name,
      /** Job title the member set on their profile — not an access role. */
      role: p.role,
      company: p.company,
      email: pii ? p.email ?? null : maskEmail(p.email),
      mobile: pii ? p.phone ?? null : maskPhone(p.phone),
      website: p.website,
      city: p.city,
      bio: p.bio,
      avatar_url: p.avatar_url,
      languages: p.languages ?? [],
      verified: p.verified,
      trust_score: p.trust_score,
      trust_level: p.trust_level,
      available_for_work: p.available_for_work,
      response_time: p.response_time,
      created_at: p.created_at,
      updated_at: p.updated_at,
      plan: {
        key,
        name: catalog.name ?? (key === "free" ? "Free" : key.toUpperCase()),
        tier_tag: catalog.tier_tag ?? null,
        status: compLive ? "comp" : subLive ? String(sub!.status) : "free",
        cycle: compLive ? "comp" : subLive ? String(sub!.cycle) : null,
        source: compLive ? "comp" : subLive ? String(sub!.source) : "free",
        paid: key !== "free",
        started_at: (compLive ? comp!.starts_at : subLive ? sub!.created_at : null) ?? null,
        /** null on the free tier and on comp grants with no end date — that means lifetime, not expired. */
        expires_at: expiresAt,
        days_left: daysLeft(expiresAt),
        valid: key !== "free",
        auto_renew: Boolean((sub?.meta as Record<string, unknown> | undefined)?.autopay),
        coupon_code: subLive ? sub!.coupon_code ?? null : null,
        gateway: subLive ? sub!.gateway_vendor ?? null : null,
        price_monthly: catalog.monthly ?? null,
        price_yearly: catalog.yearly ?? null,
        ai_credits: catalog.ai_credits ?? null,
        storage: catalog.storage ?? null,
      },
      ai_tokens: {
        total: Number(usage?.total_tokens ?? 0),
        prompt: Number(usage?.prompt_tokens ?? 0),
        completion: Number(usage?.completion_tokens ?? 0),
        requests: Number(usage?.requests ?? 0),
        ok_requests: Number(usage?.ok_requests ?? 0),
        error_requests: Number(usage?.error_requests ?? 0),
        cost_usd: Number(usage?.cost_usd ?? 0),
        last_used_at: usage?.last_used_at ?? null,
      },
    };
  });
}

/* ============================ plans & platform ============================ */

function shapePlan(p: PlanRow) {
  const monthly = p.monthly == null ? null : Number(p.monthly);
  const yearly = p.yearly == null ? null : Number(p.yearly);
  return {
    key: p.key,
    code: p.code ?? p.key,
    name: p.name,
    tagline: p.tagline,
    currency: "INR",
    price_monthly: monthly,
    price_yearly: yearly,
    /** What a year on this plan costs versus paying month by month. */
    yearly_saving: monthly != null && yearly != null ? Math.max(0, monthly * 12 - yearly) : null,
    gst_percentage: p.gst_percentage == null ? null : Number(p.gst_percentage),
    validity: { monthly_days: 30, yearly_days: 365, trial_days: Number(p.trial_days ?? 0), grace_period_days: Number(p.grace_period_days ?? 0) },
    ai_credits: p.ai_credits ?? "",
    storage: p.storage ?? "",
    highlights: p.highlights ?? [],
    badge_text: p.badge_text ?? null,
    tier_tag: p.tier_tag ?? null,
    popular: Boolean(p.popular),
    public: Boolean(p.is_public),
    active: Boolean(p.active),
    sort_order: Number(p.sort_order ?? 0),
  };
}

/** Curated, secret-free view of the platform's own settings. */
function shapePlatform(bag: Record<string, Record<string, unknown>>) {
  const app = (bag.mobile_app ?? {}) as Record<string, unknown>;
  const branding = (app.branding ?? {}) as Record<string, unknown>;
  const billing = (bag.billing ?? {}) as Record<string, unknown>;
  return {
    name: branding.appName ?? "Unikbiz",
    tagline: branding.tagline ?? "",
    logo_url: branding.iconUrl ?? "",
    primary_color: branding.primaryColor ?? null,
    secondary_color: branding.secondaryColor ?? null,
    support_email: app.supportEmail ?? null,
    support_mobile: app.supportPhone ?? app.supportMobile ?? null,
    website: "https://unikbiz.com",
    mobile_app: {
      config_version: app.version ?? null,
      min_version: app.minAppVersion ?? null,
      force_update: Boolean(app.forceUpdate),
      maintenance_mode: Boolean(app.maintenanceMode),
      maintenance_message: app.maintenanceMessage ?? "",
      store_url_ios: app.storeUrlIos ?? "",
      store_url_android: app.storeUrlAndroid ?? "",
    },
    billing: {
      currency: "INR",
      monthly_billing_visible: billing.monthlyVisible ?? null,
    },
  };
}

/** Head-only counts — cheap enough to run per request at this cardinality. */
async function platformStats(sb: ReturnType<typeof svc>) {
  const since24h = new Date(Date.now() - 86_400_000).toISOString();
  const since30d = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const head = (table: string, apply?: (q: ReturnType<typeof countQuery>) => ReturnType<typeof countQuery>) => {
    const q = countQuery(sb, table);
    return (apply ? apply(q) : q).then((r) => r.count ?? 0, () => 0);
  };

  const [users, newUsers24h, businesses, verifiedBusinesses, products, posts, rfqs, paying, aiRows] = await Promise.all([
    head("profiles"),
    head("profiles", (q) => q.gte("created_at", since24h)),
    head("businesses"),
    head("businesses", (q) => q.eq("verified", true)),
    head("products", (q) => q.is("deleted_at", null)),
    head("posts", (q) => q.is("deleted_at", null)),
    head("rfqs", (q) => q.is("deleted_at", null)),
    head("user_subscriptions", (q) => q.neq("plan_key", "free").eq("status", "active")),
    sb.from("ai_usage_events").select("total_tokens, cost_usd, created_at").gte("created_at", since30d).then((r) => r.data ?? [], () => []),
  ]);

  const rows = aiRows as { total_tokens: number; cost_usd: number; created_at: string }[];
  const sum = (list: typeof rows, field: "total_tokens" | "cost_usd") =>
    list.reduce((a, r) => a + Number(r[field] ?? 0), 0);
  const last24h = rows.filter((r) => r.created_at >= since24h);

  return {
    users,
    new_users_24h: newUsers24h,
    businesses,
    verified_businesses: verifiedBusinesses,
    products,
    posts,
    rfqs,
    paying_subscribers: paying,
    ai_tokens: {
      last_24h: sum(last24h, "total_tokens"),
      last_30d: sum(rows, "total_tokens"),
      requests_30d: rows.length,
      cost_usd_30d: Number(sum(rows, "cost_usd").toFixed(4)),
    },
    generated_at: new Date().toISOString(),
  };
}

/** `*` rather than `id` — user_subscriptions is keyed by user_id and has no id column. */
function countQuery(sb: ReturnType<typeof svc>, table: string) {
  return sb.from(table).select("*", { count: "exact", head: true });
}
