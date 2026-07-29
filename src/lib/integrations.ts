"use client";

/* ---------------------------------------------------------------------------
   API & Integrations — client wrappers over the `integrations` /
   `integrations-dispatch` edge functions (service-role, staff-gated).
   Secrets are never returned except once on create (api key, webhook secret).
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type IntegrationsCatalog = { events: string[]; scopes: string[] };

export type ApiKeyRow = {
  id: string;
  name: string;
  env: "live" | "test";
  key_prefix: string;
  last4: string;
  scopes: string[];
  last_used_at: string | null;
  request_count: number;
  revoked_at: string | null;
  created_at: string;
};

export type WebhookRow = {
  id: string;
  url: string;
  description: string;
  events: string[];
  active: boolean;
  last_delivery_at: string | null;
  failure_count: number;
  created_at: string;
  secret: string; // masked
};

export type WebhookDelivery = {
  id: string;
  endpoint_id: string;
  topic: string;
  status: "pending" | "success" | "failed";
  attempts: number;
  response_status: number | null;
  response_ms: number | null;
  error: string | null;
  created_at: string;
  delivered_at: string | null;
};

export type ConnectorRow = {
  id: string;
  kind: string;
  vendor: string;
  name: string;
  enabled: boolean;
  events: string[];
  config: Record<string, unknown>;
  webhook_url: string | null;
  api_key: string; // masked
  api_secret: string; // masked
  secret: string; // masked
  last_run_at: string | null;
  last_ok: boolean | null;
  last_error: string | null;
  created_at: string;
};

export type IntegrationsOverview = {
  activeKeys: number;
  activeWebhooks: number;
  activeConnectors: number;
  pendingDeliveries: number;
  apiCalls24h: number;
  unprocessedEvents: number;
};

/** Public base URL of the REST gateway (for docs / copy). */
export const API_GATEWAY_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/functions/v1/api-gateway`;

/* =========================== catalogs for the UI ===========================
   The edge function returns the authoritative scope/event lists, but the admin
   page also ships its own copy so the picker stays complete and readable the
   moment this deploys — before the functions are redeployed. `mergeCatalog`
   unions the two: anything the server knows about that we don't still shows up.
========================================================================== */

export type ScopeMeta = { label: string; desc: string; group: string; sensitive?: boolean };

export const SCOPE_META: Record<string, ScopeMeta> = {
  "users:read": { label: "Read members", desc: "Name, handle, city, plan, validity, AI tokens", group: "Members" },
  "users:pii": { label: "Unmask email & mobile", desc: "Without this, contact details arrive masked", group: "Members", sensitive: true },
  "plans:read": { label: "Read plans", desc: "Price, cycle, validity, AI credits, storage", group: "Billing" },
  "settings:read": { label: "Read platform settings", desc: "Platform name, support email & mobile, branding", group: "Platform" },
  "analytics:read": { label: "Read analytics", desc: "Platform totals and AI token consumption", group: "Platform" },
  "businesses:read": { label: "Read businesses", desc: "Directory, categories, trust score, ratings", group: "Content" },
  "products:read": { label: "Read catalogue", desc: "Products & services with pricing", group: "Content" },
  "posts:read": { label: "Read feed", desc: "Public posts and engagement counts", group: "Content" },
  "rfqs:read": { label: "Read requirements", desc: "RFQs, budgets, quote counts", group: "Content" },
  "events:write": { label: "Push events", desc: "Ingest external events into the bus", group: "Automation" },
  "businesses:write": { label: "Write businesses", desc: "Reserved for v2 — not yet callable", group: "Reserved" },
  "products:write": { label: "Write catalogue", desc: "Reserved for v2 — not yet callable", group: "Reserved" },
  "posts:write": { label: "Write feed", desc: "Reserved for v2 — not yet callable", group: "Reserved" },
  "rfqs:write": { label: "Write requirements", desc: "Reserved for v2 — not yet callable", group: "Reserved" },
};

export const ALL_SCOPES = Object.keys(SCOPE_META);

export const ALL_EVENTS = [
  "user.created",
  "business.verified",
  "post.created",
  "post.published",
  "rfq.created",
  "quote.created",
  "quote.accepted",
  "payment.succeeded",
  "subscription.updated",
];

/** Union of the server catalog and the local one, server order first. */
export function mergeCatalog(catalog: IntegrationsCatalog): IntegrationsCatalog {
  const union = (a: string[], b: string[]) => [...a, ...b.filter((x) => !a.includes(x))];
  return {
    events: union(catalog.events ?? [], ALL_EVENTS),
    scopes: union(catalog.scopes ?? [], ALL_SCOPES),
  };
}

/** Ready-made scope bundles so an admin never has to reason about scopes. */
export const SCOPE_PRESETS: { id: string; label: string; desc: string; scopes: string[] }[] = [
  { id: "crm", label: "CRM / email sync", desc: "Members with plan, validity and contact details", scopes: ["users:read", "users:pii", "plans:read"] },
  { id: "billing", label: "Billing & usage", desc: "Plans, subscriptions, AI token consumption", scopes: ["users:read", "plans:read", "analytics:read"] },
  { id: "directory", label: "Public directory", desc: "Businesses, catalogue and feed — no personal data", scopes: ["businesses:read", "products:read", "posts:read"] },
  { id: "automation", label: "Automation (n8n / Zapier)", desc: "Read the pipeline and push events back in", scopes: ["rfqs:read", "businesses:read", "events:write"] },
  { id: "readonly", label: "Everything, read only", desc: "Every read scope, contact details masked", scopes: ["users:read", "plans:read", "settings:read", "analytics:read", "businesses:read", "products:read", "posts:read", "rfqs:read"] },
];

/* ------------------------------ REST catalog ------------------------------ */

export type ApiVariable = { name: string; type: string; desc: string; sensitive?: boolean };
export type ApiParam = { name: string; desc: string };
export type ApiRoute = {
  method: "GET" | "POST";
  path: string;
  group: string;
  title: string;
  scope: string;
  desc: string;
  params?: ApiParam[];
  variables: ApiVariable[];
};

/** Every field the gateway returns, grouped by endpoint — the page's reference. */
export const API_ROUTES: ApiRoute[] = [
  {
    method: "GET",
    path: "/v1/ping",
    group: "Getting started",
    title: "Ping",
    scope: "—",
    desc: "Confirms the key works and echoes back what it is allowed to do.",
    variables: [
      { name: "key.name", type: "string", desc: "The key's label in this admin" },
      { name: "key.env", type: "live | test", desc: "Which environment the key belongs to" },
      { name: "key.scopes", type: "string[]", desc: "Scopes granted to this key" },
    ],
  },
  {
    method: "GET",
    path: "/v1/users",
    group: "Members",
    title: "List members",
    scope: "users:read",
    desc:
      "Every member with their identity, contact details, current plan, validity and AI token usage. " +
      "The envelope also carries `pii` (whether contact details are unmasked) and `truncated` " +
      "(set when a status filter had to be applied within a wider scan).",
    params: [
      { name: "limit", desc: "1–100, default 20" },
      { name: "q", desc: "Search name, handle or email" },
      { name: "city", desc: "Partial city match" },
      { name: "plan", desc: "free | pro | max (legacy keys are normalised)" },
      { name: "status", desc: "active | trialing | comp | past_due | canceled | free" },
      { name: "verified", desc: "true | false" },
      { name: "since", desc: "ISO date — joined on or after" },
    ],
    variables: USER_VARIABLES(),
  },
  {
    method: "GET",
    path: "/v1/users/:id",
    group: "Members",
    title: "One member",
    scope: "users:read",
    desc: "Same shape as the list, for a single member. Accepts a user id or an @handle.",
    variables: USER_VARIABLES(),
  },
  {
    method: "GET",
    path: "/v1/plans",
    group: "Billing",
    title: "Plan catalogue",
    scope: "plans:read",
    desc: "What each plan costs, how long it lasts, and what it includes.",
    params: [{ name: "all", desc: "true to include retired plans" }],
    variables: [
      { name: "key", type: "string", desc: "free | pro | max" },
      { name: "code", type: "string", desc: "Billing code (mirrors key)" },
      { name: "name", type: "string", desc: "Display name, e.g. Pro" },
      { name: "tagline", type: "string", desc: "One-line pitch shown on pricing" },
      { name: "currency", type: "string", desc: "Always INR today" },
      { name: "price_monthly", type: "number | null", desc: "Monthly price; null means contact sales" },
      { name: "price_yearly", type: "number | null", desc: "Yearly price" },
      { name: "yearly_saving", type: "number | null", desc: "12 × monthly − yearly" },
      { name: "gst_percentage", type: "number", desc: "GST applied at checkout" },
      { name: "validity.monthly_days", type: "number", desc: "Days a monthly cycle runs (30)" },
      { name: "validity.yearly_days", type: "number", desc: "Days a yearly cycle runs (365)" },
      { name: "validity.trial_days", type: "number", desc: "Free trial length, 0 if none" },
      { name: "validity.grace_period_days", type: "number", desc: "Days of access after a failed renewal" },
      { name: "ai_credits", type: "string", desc: "AI allowance, e.g. \"500 / mo\"" },
      { name: "storage", type: "string", desc: "Storage allowance, e.g. \"20 GB\"" },
      { name: "highlights", type: "string[]", desc: "Feature bullets shown on pricing" },
      { name: "badge_text", type: "string | null", desc: "e.g. MOST POPULAR" },
      { name: "tier_tag", type: "string | null", desc: "Badge beside the wordmark, e.g. PRO" },
      { name: "popular", type: "boolean", desc: "Highlighted on the pricing page" },
      { name: "public", type: "boolean", desc: "Visible to customers" },
      { name: "active", type: "boolean", desc: "Sellable right now" },
      { name: "sort_order", type: "number", desc: "Display order" },
    ],
  },
  {
    method: "GET",
    path: "/v1/platform",
    group: "Platform",
    title: "Platform settings",
    scope: "settings:read",
    desc: "The platform's own identity and support contacts — no secrets, safe to render in your tools.",
    variables: [
      { name: "name", type: "string", desc: "Platform name" },
      { name: "tagline", type: "string", desc: "Platform tagline" },
      { name: "logo_url", type: "string", desc: "App icon / logo" },
      { name: "primary_color", type: "string", desc: "Brand colour (hex)" },
      { name: "secondary_color", type: "string", desc: "Secondary brand colour (hex)" },
      { name: "support_email", type: "string | null", desc: "Public support email" },
      { name: "support_mobile", type: "string | null", desc: "Public support mobile number" },
      { name: "website", type: "string", desc: "Canonical site URL" },
      { name: "mobile_app.config_version", type: "number", desc: "Remote-config version the apps are on" },
      { name: "mobile_app.min_version", type: "string", desc: "Minimum supported app version" },
      { name: "mobile_app.force_update", type: "boolean", desc: "Whether older apps are blocked" },
      { name: "mobile_app.maintenance_mode", type: "boolean", desc: "Apps showing the maintenance gate" },
      { name: "mobile_app.maintenance_message", type: "string", desc: "Message shown during maintenance" },
      { name: "mobile_app.store_url_ios", type: "string", desc: "App Store listing" },
      { name: "mobile_app.store_url_android", type: "string", desc: "Play Store listing" },
      { name: "billing.currency", type: "string", desc: "Billing currency" },
      { name: "billing.monthly_billing_visible", type: "boolean | null", desc: "Whether monthly pricing is offered" },
    ],
  },
  {
    method: "GET",
    path: "/v1/stats",
    group: "Platform",
    title: "Platform totals",
    scope: "analytics:read",
    desc: "Counts across the platform plus AI token consumption — the numbers behind the admin overview.",
    variables: [
      { name: "users", type: "number", desc: "Total members" },
      { name: "new_users_24h", type: "number", desc: "Signups in the last 24 hours" },
      { name: "businesses", type: "number", desc: "Total business profiles" },
      { name: "verified_businesses", type: "number", desc: "Verified business profiles" },
      { name: "products", type: "number", desc: "Live catalogue items" },
      { name: "posts", type: "number", desc: "Live feed posts" },
      { name: "rfqs", type: "number", desc: "Live requirements" },
      { name: "paying_subscribers", type: "number", desc: "Active paid subscriptions" },
      { name: "ai_tokens.last_24h", type: "number", desc: "Tokens consumed in 24 hours" },
      { name: "ai_tokens.last_30d", type: "number", desc: "Tokens consumed in 30 days" },
      { name: "ai_tokens.requests_30d", type: "number", desc: "AI requests in 30 days" },
      { name: "ai_tokens.cost_usd_30d", type: "number", desc: "AI spend in USD, 30 days" },
      { name: "generated_at", type: "ISO date", desc: "When the snapshot was taken" },
    ],
  },
  {
    method: "GET",
    path: "/v1/businesses",
    group: "Content",
    title: "List businesses",
    scope: "businesses:read",
    desc: "The public business directory.",
    params: [
      { name: "limit", desc: "1–100, default 20" },
      { name: "city", desc: "Partial city match" },
      { name: "category", desc: "Partial category match" },
    ],
    variables: [
      { name: "id", type: "uuid", desc: "Business id" },
      { name: "slug", type: "string", desc: "URL slug" },
      { name: "name", type: "string", desc: "Business name" },
      { name: "category", type: "string", desc: "Primary category" },
      { name: "city", type: "string", desc: "City" },
      { name: "verified", type: "boolean", desc: "Verification status" },
      { name: "trust_score", type: "number", desc: "Trust score 0–100" },
      { name: "rating", type: "number", desc: "Average review rating" },
      { name: "review_count", type: "number", desc: "Number of reviews" },
      { name: "created_at", type: "ISO date", desc: "Listed on" },
    ],
  },
  {
    method: "GET",
    path: "/v1/businesses/:slug",
    group: "Content",
    title: "One business",
    scope: "businesses:read",
    desc: "Full business record including contact details and GST.",
    variables: [
      { name: "blurb", type: "string", desc: "Short description" },
      { name: "gst / gstin", type: "string", desc: "GST registration" },
      { name: "phone", type: "string", desc: "Business phone" },
      { name: "email", type: "string", desc: "Business email" },
      { name: "website", type: "string", desc: "Business website" },
      { name: "…", type: "—", desc: "Plus every field from the list endpoint" },
    ],
  },
  {
    method: "GET",
    path: "/v1/products",
    group: "Content",
    title: "Catalogue",
    scope: "products:read",
    desc: "Products and services listed by businesses.",
    params: [
      { name: "limit", desc: "1–100, default 20" },
      { name: "business_id", desc: "Filter to one business" },
    ],
    variables: [
      { name: "id", type: "uuid", desc: "Product id" },
      { name: "slug", type: "string", desc: "URL slug" },
      { name: "title", type: "string", desc: "Product title" },
      { name: "price", type: "number", desc: "Price" },
      { name: "currency", type: "string", desc: "Currency code" },
      { name: "city", type: "string", desc: "City" },
      { name: "business_id", type: "uuid", desc: "Owning business" },
      { name: "active", type: "boolean", desc: "Listed or hidden" },
      { name: "created_at", type: "ISO date", desc: "Listed on" },
    ],
  },
  {
    method: "GET",
    path: "/v1/posts",
    group: "Content",
    title: "Public feed",
    scope: "posts:read",
    desc: "Public feed posts with engagement counts.",
    params: [{ name: "limit", desc: "1–100, default 20" }],
    variables: [
      { name: "id", type: "uuid", desc: "Post id" },
      { name: "kind", type: "string", desc: "Post type" },
      { name: "text", type: "string", desc: "Post body" },
      { name: "like_count", type: "number", desc: "Likes" },
      { name: "comment_count", type: "number", desc: "Comments" },
      { name: "share_count", type: "number", desc: "Shares" },
      { name: "created_at", type: "ISO date", desc: "Posted at" },
    ],
  },
  {
    method: "GET",
    path: "/v1/rfqs",
    group: "Content",
    title: "Requirements",
    scope: "rfqs:read",
    desc: "Buyer requirements (RFQs) and how many quotes each has drawn.",
    params: [
      { name: "limit", desc: "1–100, default 20" },
      { name: "status", desc: "Exact status match" },
    ],
    variables: [
      { name: "id", type: "uuid", desc: "RFQ id" },
      { name: "title", type: "string", desc: "What the buyer needs" },
      { name: "category", type: "string", desc: "Category" },
      { name: "city", type: "string", desc: "City" },
      { name: "budget", type: "number", desc: "Stated budget" },
      { name: "status", type: "string", desc: "Lifecycle status" },
      { name: "quote_count", type: "number", desc: "Quotes received" },
      { name: "closes_at", type: "ISO date", desc: "Closing time" },
      { name: "created_at", type: "ISO date", desc: "Raised at" },
    ],
  },
  {
    method: "POST",
    path: "/v1/events",
    group: "Automation",
    title: "Push an event",
    scope: "events:write",
    desc: "Send { type, data } and it lands on the bus as external.<type>, fanning out to your webhooks and connectors.",
    variables: [
      { name: "ok", type: "boolean", desc: "Accepted" },
      { name: "id", type: "uuid", desc: "Event id on the bus" },
      { name: "topic", type: "string", desc: "Namespaced topic, e.g. external.lead.won" },
    ],
  },
];

/** The member payload — declared once, shared by the list and single endpoints. */
function USER_VARIABLES(): ApiVariable[] {
  return [
    { name: "id", type: "uuid", desc: "Member id" },
    { name: "handle", type: "string", desc: "@username" },
    { name: "name", type: "string", desc: "Full name" },
    { name: "role", type: "string", desc: "Job title on their profile — not an access role" },
    { name: "company", type: "string", desc: "Company they list" },
    { name: "email", type: "string", desc: "Email — masked without users:pii", sensitive: true },
    { name: "mobile", type: "string", desc: "Mobile number — masked without users:pii", sensitive: true },
    { name: "website", type: "string", desc: "Personal or company site" },
    { name: "city", type: "string", desc: "City" },
    { name: "bio", type: "string", desc: "Profile bio" },
    { name: "avatar_url", type: "string", desc: "Profile photo" },
    { name: "languages", type: "string[]", desc: "Languages they speak" },
    { name: "verified", type: "boolean", desc: "Verified member" },
    { name: "trust_score", type: "number", desc: "Trust score 0–100" },
    { name: "trust_level", type: "number", desc: "Trust level 0–6" },
    { name: "available_for_work", type: "boolean", desc: "Open to work" },
    { name: "response_time", type: "string", desc: "Typical reply speed" },
    { name: "created_at", type: "ISO date", desc: "Joined on" },
    { name: "updated_at", type: "ISO date", desc: "Profile last edited" },
    { name: "plan.key", type: "free | pro | max", desc: "Effective plan — comp beats subscription beats free" },
    { name: "plan.name", type: "string", desc: "Plan display name" },
    { name: "plan.tier_tag", type: "string | null", desc: "Badge shown beside the wordmark" },
    { name: "plan.status", type: "string", desc: "active | trialing | comp | past_due | canceled | free" },
    { name: "plan.cycle", type: "string | null", desc: "monthly | yearly | comp" },
    { name: "plan.source", type: "string", desc: "checkout | comp | admin | free" },
    { name: "plan.paid", type: "boolean", desc: "On a paid tier" },
    { name: "plan.started_at", type: "ISO date | null", desc: "When the current plan began" },
    { name: "plan.expires_at", type: "ISO date | null", desc: "Validity end — null means free tier or a lifetime grant" },
    { name: "plan.days_left", type: "number | null", desc: "Days of validity remaining" },
    { name: "plan.valid", type: "boolean", desc: "Currently entitled to paid features" },
    { name: "plan.auto_renew", type: "boolean", desc: "Autopay mandate active" },
    { name: "plan.coupon_code", type: "string | null", desc: "Coupon used at checkout" },
    { name: "plan.gateway", type: "string | null", desc: "Payment gateway that took the money" },
    { name: "plan.price_monthly", type: "number | null", desc: "List price per month" },
    { name: "plan.price_yearly", type: "number | null", desc: "List price per year" },
    { name: "plan.ai_credits", type: "string | null", desc: "AI allowance on this plan" },
    { name: "plan.storage", type: "string | null", desc: "Storage allowance on this plan" },
    { name: "ai_tokens.total", type: "number", desc: "Lifetime tokens consumed" },
    { name: "ai_tokens.prompt", type: "number", desc: "Prompt tokens" },
    { name: "ai_tokens.completion", type: "number", desc: "Completion tokens" },
    { name: "ai_tokens.requests", type: "number", desc: "AI requests made" },
    { name: "ai_tokens.ok_requests", type: "number", desc: "Successful requests" },
    { name: "ai_tokens.error_requests", type: "number", desc: "Failed requests" },
    { name: "ai_tokens.cost_usd", type: "number", desc: "AI spend attributable to them" },
    { name: "ai_tokens.last_used_at", type: "ISO date | null", desc: "Last AI call" },
  ];
}

async function fnError(err: unknown): Promise<string | null> {
  try {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      const b = await ctx.json();
      if (b && typeof b.error === "string") return b.error;
    }
  } catch {
    /* ignore */
  }
  return (err as { message?: string })?.message ?? null;
}

async function call<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("integrations", { body });
  if (error) return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Request failed" };
  const res = (data ?? {}) as { error?: string } & T;
  if (res.error) return { error: res.error };
  return { data: res as T };
}

/* ---------------------------------- reads --------------------------------- */

export function fetchOverview() {
  return call<{ catalog: IntegrationsCatalog; counts: IntegrationsOverview }>({ action: "overview" });
}
export function listKeys() {
  return call<{ catalog: IntegrationsCatalog; keys: ApiKeyRow[] }>({ action: "list_keys" });
}
export function listWebhooks() {
  return call<{ catalog: IntegrationsCatalog; webhooks: WebhookRow[]; deliveries: WebhookDelivery[] }>({ action: "list_webhooks" });
}
export function listConnectors() {
  return call<{ catalog: IntegrationsCatalog; connectors: ConnectorRow[] }>({ action: "list_connectors" });
}

/* --------------------------------- writes --------------------------------- */

export function createKey(input: { name: string; env: "live" | "test"; scopes: string[] }) {
  return call<{ key: string; record: Partial<ApiKeyRow> }>({ action: "create_key", ...input });
}
export function revokeKey(id: string) {
  return call({ action: "revoke_key", id });
}

export function saveWebhook(input: { id?: string; url: string; description?: string; events: string[]; active?: boolean }) {
  return call<{ id: string; secret?: string }>({ action: "save_webhook", ...input });
}
export function deleteWebhook(id: string) {
  return call({ action: "delete_webhook", id });
}
export function testWebhook(id: string) {
  return call<{ ok: boolean; status?: number; ms?: number; detail: string }>({ action: "test_webhook", id });
}

export function saveConnector(input: {
  id?: string;
  kind: string;
  vendor?: string;
  name: string;
  enabled?: boolean;
  events: string[];
  config?: Record<string, unknown>;
  webhook_url?: string;
  api_key?: string;
  api_secret?: string;
  secret?: string;
}) {
  return call<{ id: string }>({ action: "save_connector", ...input });
}
export function deleteConnector(id: string) {
  return call({ action: "delete_connector", id });
}
export function testConnector(id: string) {
  return call<{ ok: boolean; status?: number; detail: string }>({ action: "test_connector", id });
}

export function emitTestEvent(topic = "test.ping") {
  return call<{ topic: string }>({ action: "emit_test_event", topic });
}

/* ============================== AI Generate ===============================
   An admin describes the integration in plain English; Unik AI turns that into
   a concrete, *valid* plan — key name, scopes, webhook events, the endpoints to
   call and a copy-paste snippet — which the page can then actually create.

   Two rules keep this honest:
     · every scope and event the model returns is filtered against the real
       catalogs, so it can never invent a permission that does not exist;
     · if the gateway is unreachable the local heuristic still returns a usable
       plan, flagged `offline` so the UI can say so rather than pretend.
========================================================================== */

export type IntegrationPlan = {
  summary: string;
  keyName: string;
  env: "live" | "test";
  scopes: string[];
  webhookUrl: string;
  events: string[];
  endpoints: string[];
  snippet: string;
  notes: string[];
};

const AI_SYSTEM =
  "You design API integrations for Unikbiz, an Indian business platform. " +
  "Reply with ONE JSON object and nothing else — no prose, no markdown fences. " +
  "Grant the fewest scopes that satisfy the goal; only include users:pii when the goal genuinely needs " +
  "real email addresses or mobile numbers (CRM sync, transactional email, billing).";

function planPrompt(goal: string): string {
  const routes = API_ROUTES.map((r) => `${r.method} ${r.path} (scope ${r.scope}) — ${r.desc}`).join("\n");
  const scopes = ALL_SCOPES.map((s) => `${s} — ${SCOPE_META[s]?.desc ?? ""}`).join("\n");
  return [
    `Goal: ${goal}`,
    "",
    "Available scopes:",
    scopes,
    "",
    "Available webhook events:",
    ALL_EVENTS.join(", "),
    "",
    "Available endpoints:",
    routes,
    "",
    "Return exactly this JSON shape:",
    '{"summary":"one sentence on what this key will do","keyName":"short label","env":"live","scopes":["..."],' +
      '"webhookUrl":"","events":["..."],"endpoints":["/v1/users?plan=pro&limit=50"],' +
      '"snippet":"a single curl command using $UNIKBIZ_KEY","notes":["short practical note"]}',
  ].join("\n");
}

/** Best-effort JSON extraction — models like to wrap objects in prose or fences. */
function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Keyword fallback: never leaves the admin staring at an error. */
function heuristicPlan(goal: string): IntegrationPlan {
  const g = goal.toLowerCase();
  const want = (...words: string[]) => words.some((w) => g.includes(w));
  const scopes = new Set<string>();
  const events = new Set<string>();

  if (want("user", "member", "customer", "crm", "contact", "subscriber", "audience")) scopes.add("users:read");
  if (want("email", "mobile", "phone", "whatsapp", "sms", "crm", "mailchimp", "brevo")) {
    scopes.add("users:read");
    scopes.add("users:pii");
  }
  if (want("plan", "pricing", "subscription", "billing", "renewal", "expiry", "validity", "upgrade")) {
    scopes.add("plans:read");
    scopes.add("users:read");
    events.add("subscription.updated");
    events.add("payment.succeeded");
  }
  if (want("ai", "token", "usage", "credit", "consumption")) {
    scopes.add("analytics:read");
    scopes.add("users:read");
  }
  if (want("business", "directory", "listing", "verify", "verified")) {
    scopes.add("businesses:read");
    events.add("business.verified");
  }
  if (want("product", "catalogue", "catalog", "price list")) scopes.add("products:read");
  if (want("post", "feed", "content", "social")) scopes.add("posts:read");
  if (want("rfq", "requirement", "lead", "quote", "enquiry", "enquiries")) {
    scopes.add("rfqs:read");
    events.add("rfq.created");
    events.add("quote.accepted");
  }
  if (want("setting", "branding", "support", "platform name", "logo")) scopes.add("settings:read");
  if (want("n8n", "zapier", "make", "automation", "workflow", "webhook", "push", "trigger")) scopes.add("events:write");
  if (want("signup", "sign up", "new user", "onboard", "welcome")) events.add("user.created");
  if (scopes.size === 0) {
    scopes.add("users:read");
    scopes.add("plans:read");
  }

  const scopeList = [...scopes];
  const endpoints = [
    scopes.has("users:read") ? "/v1/users?limit=50" : null,
    scopes.has("plans:read") ? "/v1/plans" : null,
    scopes.has("analytics:read") ? "/v1/stats" : null,
    scopes.has("settings:read") ? "/v1/platform" : null,
    scopes.has("businesses:read") ? "/v1/businesses?limit=50" : null,
    scopes.has("rfqs:read") ? "/v1/rfqs?status=open" : null,
  ].filter(Boolean) as string[];

  return {
    summary: `Read-only key covering ${scopeList.length} scope${scopeList.length === 1 ? "" : "s"} for: ${goal.trim()}`,
    keyName: goal.trim().split(/\s+/).slice(0, 4).join(" ") || "New integration",
    env: "live",
    scopes: scopeList,
    webhookUrl: "",
    events: [...events],
    endpoints,
    snippet: `curl "${API_GATEWAY_URL}${endpoints[0] ?? "/v1/ping"}" \\\n  -H "Authorization: Bearer $UNIKBIZ_KEY"`,
    notes: scopes.has("users:pii")
      ? ["This plan unmasks email and mobile numbers — only ship the key to a system you control."]
      : ["Contact details stay masked. Add users:pii if your tool needs real email addresses."],
  };
}

function coercePlan(raw: Record<string, unknown>, goal: string): IntegrationPlan {
  const fallback = heuristicPlan(goal);
  const strArr = (v: unknown, allowed?: string[]) => {
    const list = Array.isArray(v) ? v.map(String).map((x) => x.trim()).filter(Boolean) : [];
    return allowed ? list.filter((x) => allowed.includes(x)) : list;
  };
  const scopes = strArr(raw.scopes, ALL_SCOPES);
  return {
    summary: typeof raw.summary === "string" && raw.summary.trim() ? raw.summary.trim() : fallback.summary,
    keyName: typeof raw.keyName === "string" && raw.keyName.trim() ? raw.keyName.trim().slice(0, 60) : fallback.keyName,
    env: raw.env === "test" ? "test" : "live",
    scopes: scopes.length ? scopes : fallback.scopes,
    webhookUrl: typeof raw.webhookUrl === "string" && /^https?:\/\//i.test(raw.webhookUrl) ? raw.webhookUrl.trim() : "",
    events: strArr(raw.events, [...ALL_EVENTS, "*"]),
    endpoints: strArr(raw.endpoints).slice(0, 8),
    snippet: typeof raw.snippet === "string" && raw.snippet.trim() ? raw.snippet.trim() : fallback.snippet,
    notes: strArr(raw.notes).slice(0, 5),
  };
}

/** Ask Unik AI for an integration plan; falls back to the local heuristic. */
export async function generateIntegrationPlan(
  goal: string,
): Promise<{ plan: IntegrationPlan; providerLabel?: string; offline: boolean }> {
  if (!supabase) return { plan: heuristicPlan(goal), offline: true };
  try {
    const { data, error } = await supabase.functions.invoke("ai-gateway", {
      body: { prompt: planPrompt(goal), system: AI_SYSTEM, source: "admin-integrations" },
    });
    const row = (data ?? {}) as Record<string, unknown>;
    const text = typeof row.text === "string" ? row.text : "";
    const parsed = error || !text.trim() ? null : parseJsonObject(text);
    if (!parsed) return { plan: heuristicPlan(goal), offline: true };
    const provider = typeof row.provider_name === "string" ? row.provider_name : null;
    const model = typeof row.model === "string" ? row.model : null;
    return {
      plan: coercePlan(parsed, goal),
      providerLabel: provider ? `${provider}${model ? ` · ${model}` : ""}` : undefined,
      offline: false,
    };
  } catch {
    return { plan: heuristicPlan(goal), offline: true };
  }
}

/** Create what the plan describes: the API key, and a webhook endpoint if one was given. */
export async function applyIntegrationPlan(
  plan: IntegrationPlan,
): Promise<{ key?: string; webhookSecret?: string; error?: string }> {
  const created = await createKey({ name: plan.keyName, env: plan.env, scopes: plan.scopes });
  if (created.error) return { error: created.error };

  let webhookSecret: string | undefined;
  if (plan.webhookUrl && plan.events.length) {
    const hook = await saveWebhook({ url: plan.webhookUrl, events: plan.events, description: plan.summary });
    // The key exists either way — report the webhook problem without losing it.
    if (hook.error) return { key: created.data?.key, error: `Key created, but the webhook failed: ${hook.error}` };
    webhookSecret = hook.data?.secret;
  }
  return { key: created.data?.key, webhookSecret };
}

/* ------------------------------- dispatcher ------------------------------- */

export type DispatchResult = {
  processedEvents: number;
  fannedOut: number;
  connectorsRun: number;
  delivered: number;
  succeeded: number;
  failed: number;
};

/** Run the outbox → webhook/connector delivery worker now (staff-triggered). */
export async function runDispatch(mode: "drain" | "deliver" = "drain"): Promise<{ data?: DispatchResult; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("integrations-dispatch", { body: { mode } });
  if (error) return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Dispatch failed" };
  const res = (data ?? {}) as { error?: string } & DispatchResult;
  if (res.error) return { error: res.error };
  return { data: res };
}
