/* ---------------------------------------------------------------------------
   Platform AI services — admin catalog + default provider + usage helpers.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type AiServiceKind =
  | "chat"
  | "completion"
  | "embedding"
  | "image"
  | "audio"
  | "video"
  | "other";
export type AiServiceCategory = "commercial" | "open_source" | "custom";

export type AiTestStatus = "passed" | "failed" | null;

export type AiService = {
  id: string;
  key: string;
  name: string;
  vendor: string;
  kind: AiServiceKind;
  category: AiServiceCategory;
  base_url: string | null;
  docs_url: string | null;
  model: string;
  /** Masked when loaded from server (•••• or empty). */
  api_key: string;
  /** True when a real key is stored server-side. */
  has_key: boolean;
  extra_headers: Record<string, string>;
  enabled: boolean;
  is_default: boolean;
  sort_order: number;
  notes: string;
  meta: Record<string, unknown>;
  last_test_status: AiTestStatus;
  last_test_at: string | null;
  last_test_error: string | null;
  last_test_latency_ms: number | null;
  last_test_step: string | null;
  created_at: string;
  updated_at: string;
};

export type AiConnectionTestResult = {
  ok: boolean;
  status: "passed" | "failed";
  step: string;
  latency_ms: number;
  error?: string;
  detail?: string;
  endpoint?: string;
  vendor?: string;
  model?: string;
  provider?: string;
  provider_name?: string;
  sample?: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
};

export type AiUsageEvent = {
  id: string;
  user_id: string | null;
  service_id: string | null;
  provider_key: string | null;
  model: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost_usd: number;
  latency_ms: number | null;
  status: "ok" | "error";
  error: string | null;
  source: string;
  created_at: string;
};

export type AiUserUsage = {
  user_id: string | null;
  requests: number;
  ok_requests: number;
  error_requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost_usd: number;
  last_used_at: string | null;
};

const MASK = "••••••••";

function isMasked(v: string) {
  return v === MASK || /^•+$/.test(v);
}

function mapService(raw: Record<string, unknown>): AiService {
  const keyRaw = raw.api_key == null ? "" : String(raw.api_key);
  const has_key = keyRaw.length > 0;
  const ts = raw.last_test_status;
  return {
    id: String(raw.id ?? ""),
    key: String(raw.key ?? ""),
    name: String(raw.name ?? ""),
    vendor: String(raw.vendor ?? "custom"),
    kind: (raw.kind as AiServiceKind) || "chat",
    category: (raw.category as AiServiceCategory) || "custom",
    base_url: raw.base_url == null ? null : String(raw.base_url),
    docs_url: raw.docs_url == null ? null : String(raw.docs_url),
    model: String(raw.model ?? ""),
    api_key: has_key ? MASK : "",
    has_key,
    extra_headers:
      raw.extra_headers && typeof raw.extra_headers === "object"
        ? (raw.extra_headers as Record<string, string>)
        : {},
    enabled: !!raw.enabled,
    is_default: !!raw.is_default,
    sort_order: Number(raw.sort_order ?? 0),
    notes: String(raw.notes ?? ""),
    meta: (raw.meta && typeof raw.meta === "object" ? raw.meta : {}) as Record<string, unknown>,
    last_test_status: ts === "passed" || ts === "failed" ? ts : null,
    last_test_at: raw.last_test_at == null ? null : String(raw.last_test_at),
    last_test_error: raw.last_test_error == null ? null : String(raw.last_test_error),
    last_test_latency_ms: raw.last_test_latency_ms == null ? null : Number(raw.last_test_latency_ms),
    last_test_step: raw.last_test_step == null ? null : String(raw.last_test_step),
    created_at: String(raw.created_at ?? ""),
    updated_at: String(raw.updated_at ?? ""),
  };
}

export function emptyCustomService(): Omit<AiService, "id" | "created_at" | "updated_at" | "has_key"> {
  return {
    key: `custom_${Math.random().toString(36).slice(2, 8)}`,
    name: "Custom provider",
    vendor: "custom",
    kind: "chat",
    category: "custom",
    base_url: "https://api.example.com/v1",
    docs_url: "",
    model: "my-model",
    api_key: "",
    extra_headers: {},
    enabled: false,
    is_default: false,
    sort_order: 1000,
    notes: "",
    meta: {},
    last_test_status: null,
    last_test_at: null,
    last_test_error: null,
    last_test_latency_ms: null,
    last_test_step: null,
  };
}

/** Live probe via ai-gateway. Prefer saving first so the stored key is used. */
export async function testAiConnection(input: {
  serviceId?: string;
  config?: Partial<AiService> & { key?: string; name?: string; vendor?: string; model?: string };
}): Promise<{ data: AiConnectionTestResult | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Service unavailable" };

  const body: Record<string, unknown> = { action: "test-connection" };
  if (input.serviceId) body.service_id = input.serviceId;
  if (input.config) {
    body.config = {
      key: input.config.key,
      name: input.config.name,
      vendor: input.config.vendor,
      base_url: input.config.base_url,
      model: input.config.model,
      api_key: input.config.api_key,
      extra_headers: input.config.extra_headers,
    };
  }

  const { data, error } = await supabase.functions.invoke("ai-gateway", { body });
  if (error) {
    // Functions client may put JSON body on context
    const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
    try {
      if (ctx && typeof ctx.json === "function") {
        const j = (await ctx.json()) as AiConnectionTestResult;
        if (j && (j.status === "passed" || j.status === "failed")) {
          return { data: j, error: null };
        }
      }
    } catch {
      /* ignore */
    }
    return { data: null, error: error.message || "Test request failed" };
  }
  if (data && typeof data === "object" && ("status" in (data as object) || "ok" in (data as object))) {
    return { data: data as AiConnectionTestResult, error: null };
  }
  return { data: null, error: "Unexpected test response" };
}

export function testStepLabel(step: string | null | undefined): string {
  switch (step) {
    case "config":
      return "Configuration";
    case "credentials":
      return "API key / credentials";
    case "network":
      return "Network / reachability";
    case "endpoint":
      return "Base URL / endpoint";
    case "model":
      return "Model id";
    case "upstream":
      return "Provider API";
    case "response":
      return "Response";
    default:
      return step || "Unknown step";
  }
}

export async function listAiServices(): Promise<{ data: AiService[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("ai_services")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => mapService(r as Record<string, unknown>)), error: null };
}

export async function getDefaultAiService(): Promise<{ data: AiService | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Service unavailable" };
  const { data, error } = await supabase
    .from("ai_services")
    .select("id, key, name, vendor, kind, category, base_url, docs_url, model, enabled, is_default, sort_order, notes, meta, created_at, updated_at")
    .eq("is_default", true)
    .eq("enabled", true)
    .maybeSingle();
  if (error) return { data: null, error: error.message };
  if (!data) return { data: null, error: null };
  return { data: mapService({ ...data, api_key: null }), error: null };
}

export async function saveAiService(
  input: Partial<AiService> & { key: string; name: string },
): Promise<{ data: AiService | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Service unavailable" };

  const payload: Record<string, unknown> = {
    key: input.key.trim(),
    name: input.name.trim(),
    vendor: input.vendor || "custom",
    kind: input.kind || "chat",
    category: input.category || "custom",
    base_url: input.base_url?.trim() || null,
    docs_url: input.docs_url?.trim() || null,
    model: input.model?.trim() || "",
    extra_headers: input.extra_headers ?? {},
    enabled: !!input.enabled,
    is_default: !!input.is_default,
    sort_order: input.sort_order ?? 0,
    notes: input.notes ?? "",
    meta: input.meta ?? {},
    updated_at: new Date().toISOString(),
  };

  // Keep existing secret when masked or blank.
  if (input.api_key != null && input.api_key !== "" && !isMasked(input.api_key)) {
    payload.api_key = input.api_key;
  }

  if (input.id) {
    // If not sending a new key, don't overwrite with undefined
    if (input.api_key == null || input.api_key === "" || isMasked(input.api_key)) {
      delete payload.api_key;
    }
    const { data, error } = await supabase
      .from("ai_services")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .single();
    if (error) return { data: null, error: error.message };
    return { data: mapService(data as Record<string, unknown>), error: null };
  }

  const { data, error } = await supabase.from("ai_services").insert(payload).select("*").single();
  if (error) return { data: null, error: error.message };
  return { data: mapService(data as Record<string, unknown>), error: null };
}

export async function setDefaultAiService(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  // Trigger clears other defaults; also force enabled.
  const { error } = await supabase
    .from("ai_services")
    .update({ is_default: true, enabled: true, updated_at: new Date().toISOString() })
    .eq("id", id);
  return { error: error?.message ?? null };
}

export async function deleteAiService(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("ai_services").delete().eq("id", id);
  return { error: error?.message ?? null };
}

export async function listAiUsage(opts?: {
  userId?: string;
  limit?: number;
}): Promise<{ data: AiUsageEvent[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  let q = supabase
    .from("ai_usage_events")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(opts?.limit ?? 100);
  if (opts?.userId) q = q.eq("user_id", opts.userId);
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        user_id: row.user_id == null ? null : String(row.user_id),
        service_id: row.service_id == null ? null : String(row.service_id),
        provider_key: row.provider_key == null ? null : String(row.provider_key),
        model: row.model == null ? null : String(row.model),
        prompt_tokens: Number(row.prompt_tokens ?? 0),
        completion_tokens: Number(row.completion_tokens ?? 0),
        total_tokens: Number(row.total_tokens ?? 0),
        cost_usd: Number(row.cost_usd ?? 0),
        latency_ms: row.latency_ms == null ? null : Number(row.latency_ms),
        status: row.status === "error" ? "error" : "ok",
        error: row.error == null ? null : String(row.error),
        source: String(row.source ?? "ai-gateway"),
        created_at: String(row.created_at ?? ""),
      } satisfies AiUsageEvent;
    }),
    error: null,
  };
}

export async function getUserAiUsage(userId: string): Promise<{ data: AiUserUsage | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Service unavailable" };
  const { data, error } = await supabase
    .from("ai_usage_by_user")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    // View may not exist yet — aggregate manually.
    const events = await listAiUsage({ userId, limit: 5000 });
    if (events.error) return { data: null, error: events.error };
    const rows = events.data;
    if (!rows.length) {
      return {
        data: {
          user_id: userId,
          requests: 0,
          ok_requests: 0,
          error_requests: 0,
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
          cost_usd: 0,
          last_used_at: null,
        },
        error: null,
      };
    }
    return {
      data: {
        user_id: userId,
        requests: rows.length,
        ok_requests: rows.filter((r) => r.status === "ok").length,
        error_requests: rows.filter((r) => r.status === "error").length,
        prompt_tokens: rows.reduce((n, r) => n + r.prompt_tokens, 0),
        completion_tokens: rows.reduce((n, r) => n + r.completion_tokens, 0),
        total_tokens: rows.reduce((n, r) => n + r.total_tokens, 0),
        cost_usd: rows.reduce((n, r) => n + r.cost_usd, 0),
        last_used_at: rows[0]?.created_at ?? null,
      },
      error: null,
    };
  }
  if (!data) {
    return {
      data: {
        user_id: userId,
        requests: 0,
        ok_requests: 0,
        error_requests: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        cost_usd: 0,
        last_used_at: null,
      },
      error: null,
    };
  }
  const row = data as Record<string, unknown>;
  return {
    data: {
      user_id: row.user_id == null ? null : String(row.user_id),
      requests: Number(row.requests ?? 0),
      ok_requests: Number(row.ok_requests ?? 0),
      error_requests: Number(row.error_requests ?? 0),
      prompt_tokens: Number(row.prompt_tokens ?? 0),
      completion_tokens: Number(row.completion_tokens ?? 0),
      total_tokens: Number(row.total_tokens ?? 0),
      cost_usd: Number(row.cost_usd ?? 0),
      last_used_at: row.last_used_at == null ? null : String(row.last_used_at),
    },
    error: null,
  };
}

export async function getPlatformAiUsageSummary(): Promise<{
  data: {
    requests: number;
    tokens: number;
    cost_usd: number;
    errors: number;
    by_provider: { key: string; requests: number }[];
  };
  error: string | null;
}> {
  const empty = { requests: 0, tokens: 0, cost_usd: 0, errors: 0, by_provider: [] as { key: string; requests: number }[] };
  if (!supabase) return { data: empty, error: "Service unavailable" };
  const { data, error } = await supabase
    .from("ai_usage_events")
    .select("provider_key, total_tokens, cost_usd, status")
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) return { data: empty, error: error.message };
  const rows = (data ?? []) as Record<string, unknown>[];
  const by: Record<string, number> = {};
  let tokens = 0;
  let cost = 0;
  let errors = 0;
  for (const r of rows) {
    const k = String(r.provider_key || "unknown");
    by[k] = (by[k] || 0) + 1;
    tokens += Number(r.total_tokens ?? 0);
    cost += Number(r.cost_usd ?? 0);
    if (r.status === "error") errors += 1;
  }
  return {
    data: {
      requests: rows.length,
      tokens,
      cost_usd: cost,
      errors,
      by_provider: Object.entries(by)
        .map(([key, requests]) => ({ key, requests }))
        .sort((a, b) => b.requests - a.requests),
    },
    error: null,
  };
}

export const VENDOR_LABELS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  azure_openai: "Azure OpenAI",
  google: "Google",
  xai: "xAI",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq",
  together: "Together",
  fireworks: "Fireworks",
  openrouter: "OpenRouter",
  perplexity: "Perplexity",
  cohere: "Cohere",
  ollama: "Ollama",
  vllm: "vLLM",
  localai: "LocalAI",
  lmstudio: "LM Studio",
  huggingface: "Hugging Face",
  kie: "kie.ai",
  custom: "Custom",
};

/**
 * Vendors whose API is a *job queue* rather than a chat completion: the request
 * submits a task and the result is polled for. kie.ai works this way, and its
 * catalogue is image/video generation rather than text, so a service on one of
 * these vendors must never become the platform chat default — the gateway would
 * have nothing to stream back. `ai_services` allows exactly one default row, so
 * this is what keeps an image route from taking it.
 */
export const MEDIA_JOB_VENDORS = new Set(["kie"]);

export function isMediaJobVendor(vendor: string): boolean {
  return MEDIA_JOB_VENDORS.has(vendor);
}

/** Major cloud vendors that only need an API key (+ optional model). */
const SIMPLE_VENDORS = new Set([
  "anthropic",
  "openai",
  "google",
  "xai",
  "mistral",
  "deepseek",
  "groq",
  "together",
  "fireworks",
  "openrouter",
  "perplexity",
  "cohere",
  // kie.ai is key-only too: one Bearer token, then pick a model from the list.
  "kie",
]);

/**
 * setupMode:
 * - simple → major providers: API key + enable + default (+ model pick)
 * - advanced → custom / self-hosted / Azure: base URL, model, key, docs, etc.
 */
export function setupModeFor(service: Pick<AiService, "vendor" | "category" | "key">): "simple" | "advanced" {
  if (service.category === "custom" || service.category === "open_source") return "advanced";
  if (service.vendor === "azure_openai" || service.vendor === "custom") return "advanced";
  if (service.key === "custom" || service.key.startsWith("custom_")) return "advanced";
  if (SIMPLE_VENDORS.has(service.vendor)) return "simple";
  return "advanced";
}

export function categoryLabel(cat: AiServiceCategory): string {
  if (cat === "commercial") return "Major provider";
  if (cat === "open_source") return "Self-hosted / open source";
  return "Custom / 3rd party";
}

/** Suggested models for simple major providers. */
export const MODEL_PRESETS: Record<string, string[]> = {
  anthropic: ["claude-sonnet-4-20250514", "claude-opus-4-20250514", "claude-3-5-haiku-latest"],
  openai: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "o4-mini"],
  google: ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-pro", "gemini-1.5-flash"],
  xai: ["grok-3", "grok-3-mini", "grok-2"],
  mistral: ["mistral-large-latest", "mistral-small-latest", "codestral-latest"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  groq: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"],
  together: ["meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo", "meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo"],
  fireworks: ["accounts/fireworks/models/llama-v3p1-70b-instruct", "accounts/fireworks/models/llama-v3p1-8b-instruct"],
  openrouter: ["openai/gpt-4.1-mini", "anthropic/claude-sonnet-4", "google/gemini-2.0-flash-001"],
  perplexity: ["sonar", "sonar-pro"],
  cohere: ["command-r-plus", "command-r", "command-light"],
  /*
    kie.ai publishes no model-list endpoint, so these are the ids its job API
    actually accepted when probed — not a copy of a marketing page. `nano-banana`
    and its edit variant generate images; `sora-2-text-to-video` is recognised but
    upstream reports it paused. Text models are absent on purpose: every chat id
    tried (gpt-4o, gpt-5, claude, and the gpt-5.6-luna from the pricing table)
    came back "model name not supported". Add new ids here as kie.ai enables them
    — the adapter is model-agnostic, so nothing else has to change.
  */
  kie: ["google/nano-banana", "google/nano-banana-edit", "sora-2-text-to-video"],
};

export function formatUsd(n: number) {
  if (!n) return "$0.00";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function formatTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/** Bulk usage map for admin user list. */
export async function listAllUserAiUsage(): Promise<{
  data: Record<string, AiUserUsage>;
  error: string | null;
}> {
  if (!supabase) return { data: {}, error: "Service unavailable" };
  const { data, error } = await supabase.from("ai_usage_by_user").select("*");
  if (error) {
    // Fallback: aggregate from events
    const events = await listAiUsage({ limit: 5000 });
    if (events.error) return { data: {}, error: events.error };
    const map: Record<string, AiUserUsage> = {};
    for (const e of events.data) {
      if (!e.user_id) continue;
      const cur = map[e.user_id] ?? {
        user_id: e.user_id,
        requests: 0,
        ok_requests: 0,
        error_requests: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        cost_usd: 0,
        last_used_at: null,
      };
      cur.requests += 1;
      if (e.status === "ok") cur.ok_requests += 1;
      else cur.error_requests += 1;
      cur.prompt_tokens += e.prompt_tokens;
      cur.completion_tokens += e.completion_tokens;
      cur.total_tokens += e.total_tokens;
      cur.cost_usd += e.cost_usd;
      if (!cur.last_used_at || e.created_at > cur.last_used_at) cur.last_used_at = e.created_at;
      map[e.user_id] = cur;
    }
    return { data: map, error: null };
  }
  const map: Record<string, AiUserUsage> = {};
  for (const raw of data ?? []) {
    const row = raw as Record<string, unknown>;
    const uid = row.user_id == null ? null : String(row.user_id);
    if (!uid) continue;
    map[uid] = {
      user_id: uid,
      requests: Number(row.requests ?? 0),
      ok_requests: Number(row.ok_requests ?? 0),
      error_requests: Number(row.error_requests ?? 0),
      prompt_tokens: Number(row.prompt_tokens ?? 0),
      completion_tokens: Number(row.completion_tokens ?? 0),
      total_tokens: Number(row.total_tokens ?? 0),
      cost_usd: Number(row.cost_usd ?? 0),
      last_used_at: row.last_used_at == null ? null : String(row.last_used_at),
    };
  }
  return { data: map, error: null };
}
