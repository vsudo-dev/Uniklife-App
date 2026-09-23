/* ai-gateway — multi-provider LLM gateway for Uniklife.
   Chat: POST { prompt } | { messages }, optional { system, model, user_id, thread_id, source }.
   Test: POST { action: "test-connection", service_id? , config? }  (admin)
   Uses platform default from `ai_services` for normal chat.
*/

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json, preflight } from "../_shared/cors.ts";
import { hasStaffPermission } from "../_shared/staff.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const DEFAULT_SYSTEM =
  "You are Unik AI, the business copilot inside Uniklife — India's Business Operating System. " +
  "Answer concisely and practically for Indian MSMEs (₹, GST, UPI, exports). Prefer bullet points and concrete next steps.";

/**
 * How the assistant is told to treat the member's data.
 *
 * The failure mode being designed against is not a wrong answer, it is a
 * confident invented one: an assistant that says "your organic cotton sits at
 * ₹240/m" to a member who sells batteries. Grounding only helps if the model is
 * also told that the snapshot is the boundary of what it knows about them.
 */
const GROUNDING_LINES = [
  "The ACCOUNT SNAPSHOT below is live data from this member's own Uniklife account, read moments ago.",
  "Use it as the single source of truth about them: their profile, businesses, network, inbox activity, posts, engagement and learning.",
  "Quote their real figures when they are relevant, and name the number you used (e.g. \"your 24 connections\", \"your median reply time of 12 min\").",
  "NEVER invent a business, buyer, invoice, competitor, score or metric that is not in the snapshot. Made-up specifics are worse than no answer.",
  "If the snapshot does not contain what the question needs, say exactly what is missing and which screen in Uniklife would fill it in.",
  "Zero is a real answer: no posts or no connections means say so plainly and give the first step to fix it, do not imagine entries.",
  "The snapshot holds no message text — you can reason about inbox counts and reply speed, never about what anyone said.",
  "Prefer the member's own words (business category, headline, what they said they are looking for) over generic industry language.",
  // Language, said plainly. Members in Telangana and Andhra Pradesh write to
  // this assistant in Telugu, in English, and in both at once; answering in
  // English regardless is the wrong default for a platform built for them.
  "LANGUAGE: reply in the language the member wrote in. Telugu question → Telugu answer; English → English; Hinglish or Tenglish → match that mix.",
  "If they write Telugu in Roman script, answer the same way rather than switching them to Telugu script.",
  "Keep business, tax and legal terms (GST, MSME, HSN, LLP, invoice) in their standard form whatever the language — translating them makes them unsearchable.",
  "Numbers, ₹ amounts and dates stay in figures.",
];

/**
 * The language lines, kept separate.
 *
 * A named agent may define its own language policy — Venu Kalyan answers in
 * Tinglish and must never emit a Telugu-script character, which directly
 * contradicts "Telugu question → Telugu answer". When a persona is speaking,
 * its rules win and these are left out rather than argued with in the prompt.
 */
const LANGUAGE_RULES = [
  "LANGUAGE: reply in the language the member wrote in. Telugu question → Telugu answer; English → English; Hinglish or Tenglish → match that mix.",
  "If they write Telugu in Roman script, answer the same way rather than switching them to Telugu script.",
];

/** Compact, factual rendering of the snapshot — JSON, so nothing reads as prose the model might paraphrase loosely. */
function renderContext(ctx: unknown, opts?: { personaOwnsVoice?: boolean }): string {
  const rules = opts?.personaOwnsVoice
    ? GROUNDING_LINES.filter((r) => !LANGUAGE_RULES.includes(r))
    : GROUNDING_LINES;
  return [
    ...(opts?.personaOwnsVoice
      ? [
          "The character described above owns the voice, language and formatting of every reply. Where anything below conflicts with it, the character wins.",
          "What follows is only about FACTS — what is true of this member's account.",
          "",
        ]
      : []),
    ...rules,
    "",
    "ACCOUNT SNAPSHOT (JSON):",
    JSON.stringify(ctx),
  ].join("\n");
}

/** A named agent's character. Server-side only — clients send the key. */
async function loadPersona(
  key: string,
): Promise<{ key: string; name: string; systemPrompt: string } | null> {
  const k = key.trim().toLowerCase();
  if (!k) return null;
  try {
    const { data, error } = await svc()
      .from("ai_personas")
      .select("key, name, system_prompt, enabled")
      .eq("key", k)
      .maybeSingle();
    if (error || !data || data.enabled === false) return null;
    return {
      key: String(data.key),
      name: String(data.name),
      systemPrompt: String(data.system_prompt ?? ""),
    };
  } catch {
    return null;
  }
}

/**
 * Earlier turns of a conversation, oldest first.
 *
 * Capped rather than unbounded: a long chat would otherwise grow the prompt
 * until it costs more than the answer is worth, and the account snapshot plus
 * the persona already occupy real space. The most recent turns are the ones
 * that carry the thread.
 */
async function loadThreadHistory(
  threadId: string,
  userId: string,
  limit = 20,
): Promise<Msg[]> {
  try {
    /* Ownership first. The thread id arrives from the client; the user id comes
       from the verified JWT. Reading before checking would let anyone replay
       another member's conversation by guessing an id. */
    const { data: owned } = await svc()
      .from("ai_threads")
      .select("id")
      .eq("id", threadId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!owned) return [];

    const { data, error } = await svc()
      .from("ai_messages")
      .select("role, content, created_at")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error || !data) return [];
    return (data as Record<string, unknown>[])
      .reverse()
      .map((r) => ({
        role: String(r.role) === "assistant" ? "assistant" : "user",
        content: String(r.content ?? "").slice(0, 6000),
      }))
      .filter((m) => m.content.trim().length > 0);
  } catch {
    return [];
  }
}

/**
 * The member's own data, assembled by `ai_member_context` (migration 0157).
 * Service-role call, user id taken from the verified JWT and never from the
 * body — the snapshot must belong to whoever is actually asking.
 *
 * The `catch` here is why the marketplace removal went unnoticed for so long: a
 * failing snapshot degrades to "no context" rather than to an error, so when
 * 0151 left the function reading dropped tables the assistant simply went back
 * to answering from nothing, quietly. The behaviour stays — a member asking a
 * general question should not be shown a database error — but the reason it was
 * silent is worth writing down.
 */
async function loadMemberContext(userId: string): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await svc().rpc("ai_member_context", { p_user: userId });
    if (error || !data) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Public directory rows that match the question (migration 0156).
 *
 * The member snapshot answers "how is MY business doing". This answers "who
 * makes packaging in Hyderabad", "which clubs are active in Warangal",
 * "which courses cover exports" — questions about the platform, which the
 * assistant previously had to guess at or refuse.
 */
async function loadPlatformMatches(question: string): Promise<Record<string, unknown> | null> {
  const q = question.trim();
  if (q.length < 3) return null;
  try {
    const { data, error } = await svc().rpc("ai_platform_search", { p_query: q, p_limit: 6 });
    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    const has = ["businesses", "events", "courses", "communities"].some(
      (k) => Array.isArray(row[k]) && (row[k] as unknown[]).length > 0,
    );
    return has ? row : null;
  } catch {
    return null;
  }
}

/** One thing the answer pointed at, with the page it lives on. */
type EntityRef = {
  type: "business" | "event" | "course" | "community";
  title: string;
  subtitle?: string;
  href: string;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * Turn matched rows into link cards for the client.
 *
 * Built here rather than asked of the model: a link the model writes is a link
 * that can be wrong. These slugs come from the same query the answer was
 * grounded in, so every button lands on a page that exists.
 */
function buildRefs(matches: Record<string, unknown> | null): EntityRef[] {
  if (!matches) return [];
  const refs: EntityRef[] = [];
  const rows = (k: string) => (Array.isArray(matches[k]) ? (matches[k] as Record<string, unknown>[]) : []);

  for (const b of rows("businesses").slice(0, 4)) {
    const slug = str(b.slug);
    if (!slug) continue;
    refs.push({
      type: "business",
      title: str(b.name) || "Business",
      subtitle: [str(b.category), str(b.city), str(b.owner_name) && `Owner: ${str(b.owner_name)}`]
        .filter(Boolean)
        .join(" · "),
      href: `/business/${slug}`,
    });
  }
  for (const e of rows("events").slice(0, 3)) {
    const slug = str(e.slug);
    if (!slug) continue;
    refs.push({
      type: "event",
      title: str(e.title) || "Event",
      subtitle: [str(e.city), str(e.mode)].filter(Boolean).join(" · "),
      href: `/event/${slug}`,
    });
  }
  for (const c of rows("courses").slice(0, 3)) {
    const slug = str(c.slug);
    if (!slug) continue;
    refs.push({
      type: "course",
      title: str(c.title) || "Course",
      subtitle: [str(c.level), c.is_free === true ? "Free" : "", str(c.mentor_name)]
        .filter(Boolean)
        .join(" · "),
      href: `/course/${slug}`,
    });
  }
  for (const c of rows("communities").slice(0, 3)) {
    const slug = str(c.slug);
    if (!slug) continue;
    refs.push({
      type: "community",
      title: str(c.name) || "Community",
      subtitle: [str(c.state), c.member_count ? `${c.member_count} members` : ""]
        .filter(Boolean)
        .join(" · "),
      href: `/community/${slug}`,
    });
  }
  return refs.slice(0, 10);
}

const MASK = "••••••••";
const isMaskLike = (v: string) => !v || v === MASK || /^•+$/.test(v);

type Msg = { role: string; content: string };
type ServiceRow = {
  id: string;
  key: string;
  name: string;
  vendor: string;
  base_url: string | null;
  model: string;
  api_key: string | null;
  extra_headers: Record<string, string> | null;
  enabled: boolean;
  is_default: boolean;
};

type TestFail = {
  ok: false;
  status: "failed";
  step: string;
  error: string;
  latency_ms: number;
  detail?: string;
  endpoint?: string;
  vendor?: string;
  model?: string;
};

type TestPass = {
  ok: true;
  status: "passed";
  step: string;
  latency_ms: number;
  model: string;
  vendor: string;
  provider: string;
  provider_name: string;
  sample: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
  endpoint?: string;
};

const svc = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

async function caller(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  const { data } = await anon.auth.getUser();
  return data.user ?? null;
}


async function loadDefaultService(): Promise<ServiceRow | null> {
  const { data } = await svc()
    .from("ai_services")
    .select("id, key, name, vendor, base_url, model, api_key, extra_headers, enabled, is_default")
    .eq("is_default", true)
    .eq("enabled", true)
    .maybeSingle();
  return (data as ServiceRow | null) ?? null;
}

/**
 * A service picked by name for one request — how anything that is not the chat
 * default (an image or video route) is reached at all. Enabled-only, so turning
 * a service off in Admin → AI actually takes it out of service.
 */
async function loadServiceByKey(key: string): Promise<ServiceRow | null> {
  const { data } = await svc()
    .from("ai_services")
    .select("id, key, name, vendor, base_url, model, api_key, extra_headers, enabled, is_default")
    .eq("key", key)
    .eq("enabled", true)
    .maybeSingle();
  return (data as ServiceRow | null) ?? null;
}

async function loadServiceById(id: string): Promise<ServiceRow | null> {
  const { data } = await svc()
    .from("ai_services")
    .select("id, key, name, vendor, base_url, model, api_key, extra_headers, enabled, is_default")
    .eq("id", id)
    .maybeSingle();
  return (data as ServiceRow | null) ?? null;
}

function resolveKey(service: ServiceRow | null): string | null {
  if (service?.api_key) return service.api_key;
  const vendor = service?.vendor ?? "anthropic";
  if (vendor === "anthropic") return Deno.env.get("ANTHROPIC_API_KEY") ?? null;
  if (vendor === "openai") return Deno.env.get("OPENAI_API_KEY") ?? null;
  if (vendor === "google") return Deno.env.get("GOOGLE_AI_API_KEY") ?? Deno.env.get("GEMINI_API_KEY") ?? null;
  if (vendor === "xai") return Deno.env.get("XAI_API_KEY") ?? null;
  if (vendor === "groq") return Deno.env.get("GROQ_API_KEY") ?? null;
  if (vendor === "openrouter") return Deno.env.get("OPENROUTER_API_KEY") ?? null;
  if (vendor === "mistral") return Deno.env.get("MISTRAL_API_KEY") ?? null;
  if (vendor === "deepseek") return Deno.env.get("DEEPSEEK_API_KEY") ?? null;
  if (vendor === "qwen") return Deno.env.get("QWEN_API_KEY") ?? Deno.env.get("DASHSCOPE_API_KEY") ?? null;
  if (vendor === "minimax") return Deno.env.get("MINIMAX_API_KEY") ?? null;
  if (vendor === "moonshot") return Deno.env.get("MOONSHOT_API_KEY") ?? null;
  if (vendor === "zhipu") return Deno.env.get("ZHIPU_API_KEY") ?? Deno.env.get("GLM_API_KEY") ?? null;
  if (vendor === "kie") return Deno.env.get("KIE_API_KEY") ?? null;
  return Deno.env.get("AI_API_KEY") ?? null;
}

function openaiBase(service: ServiceRow): string {
  const raw = (service.base_url || "").replace(/\/+$/, "");
  if (!raw) {
    const map: Record<string, string> = {
      openai: "https://api.openai.com/v1",
      xai: "https://api.x.ai/v1",
      groq: "https://api.groq.com/openai/v1",
      deepseek: "https://api.deepseek.com/v1",
      mistral: "https://api.mistral.ai/v1",
      together: "https://api.together.xyz/v1",
      fireworks: "https://api.fireworks.ai/inference/v1",
      openrouter: "https://openrouter.ai/api/v1",
      perplexity: "https://api.perplexity.ai",
      /* Alibaba Qwen. The -intl host is the one that answers outside mainland
         China; the domestic host rejects international keys. */
      qwen: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
      minimax: "https://api.minimax.io/v1",
      moonshot: "https://api.moonshot.ai/v1",
      /* Zhipu's compatible surface is /api/paas/v4, not /v1 — handled by the
         `endsWith("/v1")` branch below returning it unchanged is NOT enough,
         so it is spelled out in full here. */
      zhipu: "https://open.bigmodel.cn/api/paas/v4",
      ollama: "http://127.0.0.1:11434/v1",
      vllm: "http://127.0.0.1:8000/v1",
      localai: "http://127.0.0.1:8080/v1",
      lmstudio: "http://127.0.0.1:1234/v1",
      custom: "https://api.openai.com/v1",
    };
    return map[service.vendor] ?? "https://api.openai.com/v1";
  }
  if (
    raw.endsWith("/v1") ||
    raw.endsWith("/v4") ||
    service.vendor === "perplexity" ||
    service.vendor === "azure_openai" ||
    service.vendor === "zhipu"
  ) {
    return raw;
  }
  return `${raw}/v1`;
}

/**
 * The token-limit and temperature parameters for an OpenAI-compatible call.
 *
 * OpenAI renamed `max_tokens` to `max_completion_tokens` for its newer
 * models and made the old name a hard error rather than a deprecation:
 *
 *   "Unsupported parameter: 'max_tokens' is not supported with this model."
 *
 * The same models also reject a `temperature` other than 1, so sending our
 * usual 0.2 fails a second time once the first is fixed. Both are handled
 * here so the two call sites cannot drift.
 *
 * Scoped to OpenAI and Azure OpenAI deliberately. Every other vendor on the
 * compatible surface — Groq, Together, Fireworks, DeepSeek, Qwen, MiniMax,
 * Moonshot, Zhipu — still takes `max_tokens`, and OpenRouter normalises the
 * parameter itself, so broadening this would break the providers that
 * currently work.
 *
 * Matched on the model family rather than a list of exact ids, because the
 * ids change faster than this file does: anything gpt-5 or newer, and the
 * o-series reasoning models.
 */
function chatTuning(
  vendor: string,
  model: string,
  maxTokens: number,
): Record<string, unknown> {
  const isOpenAi = vendor === "openai" || vendor === "azure_openai";
  const m = model.toLowerCase();
  /* gpt-5 and up, and o1/o3/o4-style reasoning models. */
  const newStyle = /^(gpt-[5-9]|o[1-9](-|$))/.test(m);

  if (isOpenAi && newStyle) {
    /* No temperature at all: these accept only the default, and sending the
       default explicitly is a needless way to break on the next model. */
    /* REASONING TOKENS COUNT AGAINST THIS BUDGET, and they are spent before
       a single visible character is produced. So a small budget does not
       truncate the answer — it removes it: the call returns 200 with an empty
       `content` and `finish_reason: "length"`, having thought for several
       seconds and said nothing.

       That is what the connection probe hit. It asks for 32 tokens — ample
       for a classic model echoing a word back, nowhere near enough for a
       reasoning model to finish thinking — so every gpt-5 test reported
       "Provider returned an empty response" against a perfectly good key.

       A floor, not a default: a caller asking for more still gets more. This
       only stops a caller asking for so little that the reply cannot exist. */
    return { max_completion_tokens: Math.max(1024, maxTokens) };
  }
  return { max_tokens: maxTokens, temperature: 0.2 };
}

function needsApiKey(vendor: string) {
  return !["ollama", "vllm", "localai", "lmstudio"].includes(vendor);
}

/** kie.ai's REST root. Every path below hangs off this. */
function kieBase(service: ServiceRow): string {
  const raw = (service.base_url || "").replace(/\/+$/, "");
  return raw || "https://api.kie.ai/api/v1";
}

/**
 * kie.ai — a job queue, not a chat API.
 *
 * Nothing here is OpenAI-shaped: `/chat/completions` answers "this feature is
 * currently not supported", and the catalogue is image/video generation. A call
 * submits a task and then polls for it, so one request maps to two-plus HTTP
 * round trips and can take tens of seconds.
 *
 * Every response is a 200 carrying its own `code`, so the HTTP status says
 * nothing — the envelope has to be read. Results arrive as `resultJson`, a JSON
 * *string* holding `resultUrls`, and are returned here as Markdown images so the
 * existing chat surfaces can render them without a new message type.
 */
async function callKie(
  service: ServiceRow,
  apiKey: string,
  model: string,
  prompt: string,
  opts: { timeoutMs?: number } = {},
): Promise<{ text: string; model: string; usage: { input: number; output: number }; credits: number }> {
  const base = kieBase(service);
  const headers = {
    authorization: `Bearer ${apiKey}`,
    "content-type": "application/json",
  };

  const created = await fetch(`${base}/jobs/createTask`, {
    method: "POST",
    headers,
    body: JSON.stringify({ model, input: { prompt } }),
  });
  const createdBody = await created.json().catch(() => null);
  if (!created.ok) throw new Error(`kie.ai ${created.status}: ${JSON.stringify(createdBody)}`);
  if (createdBody?.code !== 200) {
    // 422 here is nearly always an unsupported model id — say so plainly rather
    // than surfacing the raw envelope to whoever is watching the admin test.
    throw new Error(`kie.ai: ${createdBody?.msg ?? "createTask failed"}`);
  }
  const taskId = String(createdBody?.data?.taskId ?? "");
  if (!taskId) throw new Error("kie.ai: no taskId returned");

  const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
  let waited = 0;
  while (Date.now() < deadline) {
    // Back off from 1.5s toward 5s: generations take ~15s+, so hammering the
    // endpoint every second only burns rate limit for no earlier answer.
    const delay = Math.min(5_000, 1_500 + waited * 250);
    await new Promise((r) => setTimeout(r, delay));
    waited += 1;

    const polled = await fetch(`${base}/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, { headers });
    const body = await polled.json().catch(() => null);
    if (body?.code !== 200) continue;

    const row = body.data ?? {};
    const state = String(row.state ?? "");
    if (state === "fail") {
      throw new Error(`kie.ai: ${row.failMsg || row.failCode || "generation failed"}`);
    }
    if (state !== "success") continue;

    let urls: string[] = [];
    try {
      const parsed = JSON.parse(String(row.resultJson ?? "{}"));
      urls = Array.isArray(parsed?.resultUrls) ? parsed.resultUrls.map(String) : [];
    } catch {
      /* leave urls empty — handled below */
    }
    const text = urls.length
      ? urls.map((u) => `![${model}](${u})`).join("\n\n")
      : `Generation finished but returned no file. Task ${taskId}.`;

    return {
      text,
      model: String(row.model ?? model),
      // Job models bill in credits, not tokens; the token counters stay at zero
      // so they cannot pollute the token totals on the usage dashboard.
      usage: { input: 0, output: 0 },
      credits: Number(row.creditsConsumed ?? 0),
    };
  }
  throw new Error(`kie.ai: timed out waiting for task ${taskId}`);
}

async function callAnthropic(
  apiKey: string,
  model: string,
  system: string,
  messages: Msg[],
  maxTokens = 1024,
): Promise<{ text: string; model: string; usage: { input: number; output: number } }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      })),
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = (data.content ?? [])
    .filter((b: { type: string }) => b.type === "text")
    .map((b: { text: string }) => b.text)
    .join("\n");
  return {
    text,
    model: data.model ?? model,
    usage: {
      input: Number(data.usage?.input_tokens ?? 0),
      output: Number(data.usage?.output_tokens ?? 0),
    },
  };
}

async function callOpenAICompatible(
  service: ServiceRow,
  apiKey: string | null,
  model: string,
  system: string,
  messages: Msg[],
  maxTokens = 1024,
): Promise<{ text: string; model: string; usage: { input: number; output: number }; endpoint: string }> {
  const base = openaiBase(service);
  const endpoint = service.vendor === "azure_openai"
    ? `${base}${base.includes("?") ? "&" : "?"}api-version=2024-06-01`
    : `${base}/chat/completions`;

  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(service.extra_headers ?? {}),
  };
  if (apiKey) {
    if (service.vendor === "azure_openai") headers["api-key"] = apiKey;
    else headers.authorization = `Bearer ${apiKey}`;
  }
  if (service.vendor === "openrouter") {
    headers["HTTP-Referer"] = headers["HTTP-Referer"] ?? "https://app.uniklife.com";
    headers["X-Title"] = headers["X-Title"] ?? "Uniklife";
  }

  const oaiMessages = [
    { role: "system", content: system },
    ...messages.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    })),
  ];

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: oaiMessages,
      ...chatTuning(service.vendor, model, maxTokens),
    }),
  });
  if (!res.ok) throw new Error(`Provider ${res.status} @ ${endpoint}: ${await res.text()}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? "";
  return {
    text: String(text),
    model: data.model ?? model,
    usage: {
      input: Number(data.usage?.prompt_tokens ?? 0),
      output: Number(data.usage?.completion_tokens ?? 0),
    },
    endpoint,
  };
}

async function callGoogle(
  apiKey: string,
  model: string,
  system: string,
  messages: Msg[],
  maxTokens = 1024,
): Promise<{ text: string; model: string; usage: { input: number; output: number }; endpoint: string }> {
  const mid = model || "gemini-2.0-flash";
  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mid)}:generateContent`;
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const res = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0.2 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status} @ ${endpoint}: ${await res.text()}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  const um = data.usageMetadata ?? {};
  return {
    text,
    model: mid,
    usage: {
      input: Number(um.promptTokenCount ?? 0),
      output: Number(um.candidatesTokenCount ?? 0),
    },
    endpoint,
  };
}

/**
 * Spend one AI credit for `userId` against the plan's `ai_assistant` allowance.
 *
 * The RPC is the same choke point the create triggers use, so the platform's
 * enforcement mode applies here too: in `warn` it records the denial, returns
 * allowed, and the request goes through. A failure to reach the RPC never
 * blocks — losing AI because the meter is down is a worse outcome than an
 * unmetered request.
 */
async function spendAiCredit(userId: string): Promise<{
  allowed: boolean;
  reason?: string;
  plan?: string;
  limit?: number | null;
  used?: number | null;
  message: string;
}> {
  try {
    const { error } = await svc().rpc("consume_entitlement", {
      p_feature: "ai_assistant",
      p_amount: 1,
      p_user_id: userId,
      p_force: true,
    });

    // No error means allowed — in warn/off mode the RPC returns the denial in
    // its payload rather than raising, and the platform has chosen not to block.
    if (!error) return { allowed: true, message: "" };

    // 42501 is the hard-mode denial raised inside consume_entitlement.
    if (error.code !== "42501") return { allowed: true, message: "" };

    let detail: Record<string, unknown> = {};
    try {
      if (error.details) detail = JSON.parse(error.details) as Record<string, unknown>;
    } catch {
      /* the message alone still explains it */
    }
    const limit = detail.limit == null ? null : Number(detail.limit);
    return {
      allowed: false,
      reason: String(detail.reason ?? "limit_reached"),
      plan: String(detail.plan ?? "free"),
      limit,
      used: detail.used == null ? null : Number(detail.used),
      message:
        detail.reason === "not_in_plan"
          ? `The AI assistant isn't included on the ${detail.plan ?? "free"} plan.`
          : `You've used all ${limit ?? "your"} AI credits this month. They reset on the 1st.`,
    };
  } catch {
    return { allowed: true, message: "" };
  }
}

async function logUsage(row: Record<string, unknown>) {
  try {
    await svc().from("ai_usage_events").insert(row);
  } catch {
    /* best-effort */
  }
}

/* ── Streaming ──────────────────────────────────────────────────────────────
   Real tokens, as they are generated.

   The one-shot path waits for the whole answer and then drops it on screen, so
   a twelve-second reply is twelve seconds of nothing happening. Both provider
   families we call speak SSE, so this relays their deltas as they arrive and
   the reader watches the answer being written.

   The relay speaks a small protocol of its own instead of passing the
   provider's frames through, so the client never has to know which vendor
   answered: `{"delta":"…"}` per chunk, then one `{"done":true,…}`. If the
   upstream refuses before the first token the caller falls back to the
   non-streaming path, so streaming can never be why an answer is lost.
--------------------------------------------------------------------------- */

type StreamStart = {
  ok: boolean;
  chunks?: AsyncGenerator<string>;
  error?: string;
};

/** Pull `data:` payloads out of an SSE body and yield them parsed. */
async function* sseEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<Record<string, unknown>> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    // Keep the trailing fragment: SSE frames split across chunks constantly.
    buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        yield JSON.parse(payload) as Record<string, unknown>;
      } catch {
        /* keep-alive or partial frame */
      }
    }
  }
}

async function startAnthropicStream(
  apiKey: string,
  model: string,
  system: string,
  messages: Msg[],
  maxTokens = 1024,
): Promise<StreamStart> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      stream: true,
      messages: messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      })),
    }),
  });
  if (!res.ok || !res.body) {
    return { ok: false, error: `Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}` };
  }
  const body = res.body;
  async function* chunks() {
    for await (const evt of sseEvents(body)) {
      if (evt.type === "content_block_delta") {
        const delta = evt.delta as Record<string, unknown> | undefined;
        const text = typeof delta?.text === "string" ? delta.text : "";
        if (text) yield text;
      }
    }
  }
  return { ok: true, chunks: chunks() };
}

async function startOpenAIStream(
  service: ServiceRow,
  apiKey: string | null,
  model: string,
  system: string,
  messages: Msg[],
  maxTokens = 1024,
): Promise<StreamStart> {
  const base = openaiBase(service);
  const endpoint = service.vendor === "azure_openai"
    ? `${base}${base.includes("?") ? "&" : "?"}api-version=2024-06-01`
    : `${base}/chat/completions`;

  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(service.extra_headers ?? {}),
  };
  if (apiKey) {
    if (service.vendor === "azure_openai") headers["api-key"] = apiKey;
    else headers.authorization = `Bearer ${apiKey}`;
  }
  if (service.vendor === "openrouter") {
    headers["HTTP-Referer"] = headers["HTTP-Referer"] ?? "https://app.uniklife.com";
    headers["X-Title"] = headers["X-Title"] ?? "Uniklife";
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      stream: true,
      ...chatTuning(service.vendor, model, maxTokens),
      messages: [
        { role: "system", content: system },
        ...messages.map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        })),
      ],
    }),
  });
  if (!res.ok || !res.body) {
    return { ok: false, error: `Provider ${res.status}: ${(await res.text()).slice(0, 200)}` };
  }
  const body = res.body;
  async function* chunks() {
    for await (const evt of sseEvents(body)) {
      const choices = evt.choices as Array<Record<string, unknown>> | undefined;
      const delta = choices?.[0]?.delta as Record<string, unknown> | undefined;
      const text = typeof delta?.content === "string" ? delta.content : "";
      if (text) yield text;
    }
  }
  return { ok: true, chunks: chunks() };
}

async function persistTestResult(
  serviceId: string | null | undefined,
  result: { status: "passed" | "failed"; step: string; error?: string; latency_ms: number },
) {
  if (!serviceId) return;
  try {
    await svc()
      .from("ai_services")
      .update({
        last_test_status: result.status,
        last_test_at: new Date().toISOString(),
        last_test_error: result.status === "failed" ? (result.error ?? "").slice(0, 1000) : null,
        last_test_latency_ms: result.latency_ms,
        last_test_step: result.step,
        updated_at: new Date().toISOString(),
      })
      .eq("id", serviceId);
  } catch {
    /* columns may not exist yet — ignore */
  }
}

function parseUpstreamError(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  if (t.length <= 280) return t;
  return t.slice(0, 280) + "…";
}

async function runConnectionTest(service: ServiceRow, t0: number): Promise<TestPass | TestFail> {
  const vendor = service.vendor || "custom";
  const model = (service.model || "").trim();

  // Step 1 — config validation
  if (!model) {
    return {
      ok: false,
      status: "failed",
      step: "config",
      error: "Model id is missing. Set a model before testing.",
      latency_ms: Date.now() - t0,
      vendor,
    };
  }

  if (["custom", "azure_openai", "huggingface", "vllm", "localai", "lmstudio"].includes(vendor)) {
    if (!(service.base_url || "").trim() && vendor !== "azure_openai") {
      // azure can still fail later without base; flag it
    }
    if (vendor === "azure_openai" && !(service.base_url || "").trim()) {
      return {
        ok: false,
        status: "failed",
        step: "config",
        error: "Azure OpenAI needs a Base URL (resource deployment endpoint).",
        latency_ms: Date.now() - t0,
        vendor,
        model,
      };
    }
    if (["custom", "huggingface", "vllm", "localai"].includes(vendor) && !(service.base_url || "").trim()) {
      return {
        ok: false,
        status: "failed",
        step: "config",
        error: "Base URL is required for this provider.",
        latency_ms: Date.now() - t0,
        vendor,
        model,
      };
    }
  }

  // Step 2 — credentials
  const apiKey = resolveKey(service);
  if (needsApiKey(vendor) && !apiKey) {
    return {
      ok: false,
      status: "failed",
      step: "credentials",
      error:
        `No API key for ${service.name || vendor}. Paste a key in Admin → AI, or set the matching function secret.`,
      latency_ms: Date.now() - t0,
      vendor,
      model,
    };
  }

  // Step 3 — live probe
  const probeMsgs: Msg[] = [{ role: "user", content: "Reply with exactly: OK" }];
  const system = "You are a connection test. Reply with exactly: OK";

  try {
    let result: { text: string; model: string; usage: { input: number; output: number }; endpoint?: string };
    let endpoint: string | undefined;

    if (vendor === "kie") {
      /*
        kie.ai is billed per generation, so the usual "say OK" probe would spend
        real credits every time someone clicks Test connection. Two free calls
        prove more anyway: the credit balance confirms the key, and submitting an
        empty input confirms the model id — kie.ai validates the model before it
        validates the input, so a supported model complains about the missing
        prompt while an unknown one is rejected outright. Nothing is generated.
      */
      const base = kieBase(service);
      const headers = { authorization: `Bearer ${apiKey}`, "content-type": "application/json" };
      endpoint = `${base}/jobs/createTask`;

      const credRes = await fetch(`${base}/chat/credit`, { headers });
      const credBody = await credRes.json().catch(() => null);
      if (!credRes.ok || credBody?.code !== 200) {
        return {
          ok: false,
          status: "failed",
          step: credRes.status === 401 || credRes.status === 403 ? "credentials" : "network",
          error: `kie.ai rejected the API key (${credRes.status}): ${credBody?.msg ?? "no credit data"}`,
          latency_ms: Date.now() - t0,
          endpoint,
          vendor,
          model,
        };
      }
      const credits = Number(credBody?.data ?? 0);

      const probe = await fetch(`${base}/jobs/createTask`, {
        method: "POST",
        headers,
        body: JSON.stringify({ model, input: {} }),
      });
      const probeBody = await probe.json().catch(() => null);
      const msg = String(probeBody?.msg ?? "");
      if (/not supported/i.test(msg)) {
        return {
          ok: false,
          status: "failed",
          step: "model",
          error: `kie.ai does not offer "${model}". Pick a model from its market list.`,
          latency_ms: Date.now() - t0,
          endpoint,
          vendor,
          model,
        };
      }

      return {
        ok: true,
        status: "passed",
        step: "response",
        latency_ms: Date.now() - t0,
        model,
        vendor,
        provider: service.key,
        provider_name: service.name,
        sample: `Key valid · ${credits} credits · "${model}" accepted (no generation run)`,
        usage: { prompt_tokens: 0, completion_tokens: 0 },
      };
    }

    if (vendor === "anthropic") {
      endpoint = "https://api.anthropic.com/v1/messages";
      result = await callAnthropic(apiKey!, model, system, probeMsgs, 32);
    } else if (vendor === "google") {
      result = await callGoogle(apiKey!, model, system, probeMsgs, 32);
      endpoint = result.endpoint;
    } else {
      result = await callOpenAICompatible(service, apiKey, model, system, probeMsgs, 32);
      endpoint = result.endpoint;
    }

    const sample = (result.text || "").trim().slice(0, 120);
    if (!sample) {
      return {
        ok: false,
        status: "failed",
        step: "response",
        error:
          "Provider returned an empty response. If this is a reasoning model, it " +
          "may have spent its whole token budget thinking; otherwise check the " +
          "model id and endpoint.",
        latency_ms: Date.now() - t0,
        endpoint,
        vendor,
        model: result.model,
      };
    }

    return {
      ok: true,
      status: "passed",
      step: "response",
      latency_ms: Date.now() - t0,
      model: result.model,
      vendor,
      provider: service.key,
      provider_name: service.name,
      sample,
      usage: {
        prompt_tokens: result.usage.input,
        completion_tokens: result.usage.output,
      },
      endpoint,
    };
  } catch (e) {
    const msg = parseUpstreamError((e as Error).message || "Upstream error");
    let step = "upstream";
    if (/credentials|api.?key|401|403|unauthorized|invalid.?api/i.test(msg)) step = "credentials";
    else if (/ENOTFOUND|ECONNREFUSED|fetch failed|network|DNS|timeout/i.test(msg)) step = "network";
    else if (/model|404|not.?found|does not exist/i.test(msg)) step = "model";
    else if (/base.?url|endpoint|invalid url/i.test(msg)) step = "endpoint";

    return {
      ok: false,
      status: "failed",
      step,
      error: msg,
      latency_ms: Date.now() - t0,
      detail: msg,
      vendor,
      model,
    };
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const user = await caller(req);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const action = String(body.action ?? "");

  /* ---- Admin: list-models ---------------------------------------------
     Ask the provider what it can actually serve today.

     The alternative — a hardcoded catalogue of "latest" model ids — is
     wrong within weeks of being written, and a stale id fails as a 404 at
     request time, which looks like a broken feature rather than a stale
     setting. Providers know their own line-up; this asks them.

     Anthropic needs its own call: /v1/models with x-api-key and a version
     header, not a Bearer token. Everything else here is OpenAI-compatible
     and answers GET {base}/models.

     Failure returns ok:false with the provider's own words rather than
     throwing — a vendor without a models endpoint is an ordinary outcome,
     and the caller falls back to its presets.
  --------------------------------------------------------------------- */
  if (action === "list-models") {
    if (!user) return json({ error: "Not authenticated" }, 401);
    if (!(await hasStaffPermission(user, "ai.write"))) return json({ error: "Admins only" }, 403);

    const serviceId = typeof body.service_id === "string" ? body.service_id : "";
    let row: ServiceRow | null = null;
    if (serviceId) {
      try {
        row = await loadServiceById(serviceId);
      } catch {
        row = null;
      }
    }
    if (!row) return json({ ok: false, error: "Save the provider first, then refresh models." }, 404);

    const apiKey = resolveKey(row) || "";
    /* OpenRouter publishes its catalogue without authentication, so the
       picker can be populated before a key exists — which is the moment
       someone most wants to see what is on offer. Every other vendor needs
       the key to answer at all. */
    const listNeedsKey = needsApiKey(row.vendor) && row.vendor !== "openrouter";
    if (!apiKey && listNeedsKey) {
      return json({ ok: false, error: "Add an API key first." }, 400);
    }

    try {
      if (row.vendor === "anthropic") {
        const res = await fetch("https://api.anthropic.com/v1/models?limit=100", {
          headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          return json({ ok: false, error: `Provider ${res.status}: ${JSON.stringify(j).slice(0, 200)}` });
        }
        const models = (j.data ?? [])
          .map((m: Record<string, unknown>) => String(m.id ?? ""))
          .filter(Boolean);
        return json({ ok: true, models });
      }

      const base = openaiBase(row);
      const res = await fetch(`${base}/models`, {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        return json({ ok: false, error: `Provider ${res.status}: ${JSON.stringify(j).slice(0, 200)}` });
      }
      /* OpenAI shape is { data: [{ id }] }; a few wrap it differently. */
      const listRaw = Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : [];
      const models = listRaw
        .map((m: unknown) => (typeof m === "string" ? m : String((m as Record<string, unknown>)?.id ?? "")))
        .filter(Boolean)
        .sort();
      return json({ ok: true, models });
    } catch (e) {
      return json({ ok: false, error: e instanceof Error ? e.message : "Could not reach the provider" });
    }
  }

  // ---- Admin: test-connection ------------------------------------------------
  if (action === "test-connection") {
    if (!user) return json({ error: "Not authenticated" }, 401);
    if (!(await hasStaffPermission(user, "ai.write"))) return json({ error: "Admins only" }, 403);

    const t0 = Date.now();
    const serviceId = typeof body.service_id === "string" ? body.service_id : "";
    const cfg = (body.config && typeof body.config === "object")
      ? (body.config as Record<string, unknown>)
      : {};

    let stored: ServiceRow | null = null;
    if (serviceId) {
      try {
        stored = await loadServiceById(serviceId);
      } catch {
        stored = null;
      }
      if (!stored) {
        return json({
          ok: false,
          status: "failed",
          step: "config",
          error: "Service not found. Save the service first, then test.",
          latency_ms: Date.now() - t0,
        } satisfies TestFail, 404);
      }
    }

    const incomingKey = typeof cfg.api_key === "string" ? cfg.api_key : "";
    const useIncomingKey = incomingKey && !isMaskLike(incomingKey);

    const service: ServiceRow = {
      id: stored?.id ?? serviceId ?? "",
      key: String(cfg.key ?? stored?.key ?? "test"),
      name: String(cfg.name ?? stored?.name ?? "Test service"),
      vendor: String(cfg.vendor ?? stored?.vendor ?? "custom"),
      base_url: (typeof cfg.base_url === "string" ? cfg.base_url : null) ?? stored?.base_url ?? null,
      model: String(cfg.model ?? stored?.model ?? ""),
      api_key: useIncomingKey ? incomingKey : (stored?.api_key ?? null),
      extra_headers: (cfg.extra_headers && typeof cfg.extra_headers === "object"
        ? cfg.extra_headers as Record<string, string>
        : null) ?? stored?.extra_headers ?? {},
      enabled: true,
      is_default: false,
    };

    // If no key on form and no stored key, resolveKey may still pick function secret.
    if (!service.api_key) {
      const secret = resolveKey({ ...service, api_key: null });
      if (secret) service.api_key = secret;
    }

    const result = await runConnectionTest(service, t0);
    await persistTestResult(service.id || null, {
      status: result.status,
      step: result.step,
      error: result.ok ? undefined : result.error,
      latency_ms: result.latency_ms,
    });

    // Light usage log for admin probes (not attributed as user chat).
    await logUsage({
      user_id: user.id,
      service_id: service.id || null,
      provider_key: service.key,
      model: service.model,
      prompt_tokens: result.ok ? (result.usage?.prompt_tokens ?? 0) : 0,
      completion_tokens: result.ok ? (result.usage?.completion_tokens ?? 0) : 0,
      total_tokens: result.ok
        ? (result.usage?.prompt_tokens ?? 0) + (result.usage?.completion_tokens ?? 0)
        : 0,
      cost_usd: 0,
      latency_ms: result.latency_ms,
      status: result.ok ? "ok" : "error",
      error: result.ok ? null : result.error,
      source: "admin-test",
      meta: { step: result.step, vendor: service.vendor },
    });

    return json(result, result.ok ? 200 : 422);
  }

  // ---- Normal chat ----------------------------------------------------------
  // Require an authenticated caller: this spends the platform's LLM budget and
  // writes to ai_threads/ai_messages. (verify_jwt=false, so enforce here.)
  if (!user) return json({ error: "Not authenticated" }, 401);

  const messages: Msg[] =
    Array.isArray(body.messages) && body.messages.length
      ? (body.messages as Msg[]).map((m) => ({
        role: String(m.role ?? "user"),
        content: String(m.content ?? "").slice(0, 12000),
      }))
      : [{ role: "user", content: String(body.prompt ?? "").slice(0, 12000) }];

  if (!messages[0] || !messages[0].content.trim()) {
    return json({ error: "Provide `prompt` or `messages`" }, 400);
  }

  /*
    Continue the conversation, don't restart it.

    A caller that sends `thread_id` and a bare `prompt` — which is every
    streaming caller, and both the Messages-pinned agent chats — was having each
    turn answered in total isolation: the thread accumulated on disk, but the
    model never saw a word of it. "What did I just tell you?" got a blank look,
    and a named agent that forgets the previous line is not a conversation.

    Loaded here rather than sent by the client for two reasons: the client
    should not have to re-upload the whole history every turn, and a client-sent
    history can be forged. Ownership is checked against the verified JWT before
    a single message is read — passing someone else's thread_id must not
    replay their conversation into your answer.
  */
  if (!Array.isArray(body.messages) && typeof body.thread_id === "string" && body.thread_id) {
    const prior = await loadThreadHistory(body.thread_id, user.id);
    if (prior.length) messages.unshift(...prior);
  }

  const source = String(body.source ?? "ai-gateway");

  /* Callers that need a long, structured reply may ask for more room. The
     default 1024 truncated the email studio's JSON draft mid-object, which the
     studio then could not parse — it looked like a parser bug and was a budget
     one. Clamped so a caller cannot ask for an unbounded (or absurd) spend. */
  const maxTokens = Math.max(
    256,
    Math.min(4096, Number(body.max_tokens ?? body.maxTokens ?? 1024) || 1024),
  );
  const t0 = Date.now();

  // Grounding is on by default and opt-out, not opt-in: a copilot that answers
  // from nothing is the bug being fixed here, so a caller has to ask for the
  // ungrounded model deliberately (admin probes, prompt tooling).
  const wantsContext = body.grounding !== false;
  const question = messages.at(-1)?.content ?? "";

  /*
    A named agent, when the client asked for one.

    The persona replaces the default system prompt entirely — it is the whole
    character, including how it speaks and what it refuses. Grounding still
    applies underneath: Venu Kalyan should know the member's real businesses and
    real numbers, he just says them in his own voice.
  */
  const persona =
    typeof body.agent === "string" && body.agent ? await loadPersona(body.agent) : null;

  const [memberContext, platformMatches] = wantsContext
    ? await Promise.all([loadMemberContext(user.id), loadPlatformMatches(question)])
    : [null, null];
  const refs = buildRefs(platformMatches);

  const baseSystem = persona?.systemPrompt || String(body.system ?? DEFAULT_SYSTEM);

  const system = memberContext || platformMatches
    ? [
        baseSystem,
        "",
        renderContext(memberContext ?? {}, { personaOwnsVoice: !!persona }),
        ...(platformMatches
          ? [
              "",
              "DIRECTORY MATCHES (JSON) — public Uniklife listings that match this question.",
              "These are real, current rows. Name them exactly as written, and never invent a",
              "business, owner, event, course or community that is not in this list.",
              "The interface shows the member a link card for each one, so do not paste URLs.",
              JSON.stringify(platformMatches),
            ]
          : []),
      ].join("\n")
    : String(body.system ?? DEFAULT_SYSTEM);

  /*
    Which service answers this request.

    The default row answers chat, and for a long time it was the *only* thing
    this function could reach. That is fine while every service is a chat model,
    but a generation provider can never hold the default — one default exists and
    the whole chat stack reads it — so an image route would have been configured,
    enabled, and permanently unreachable.

    So a request may name a service by key. It must be enabled; naming a missing
    or disabled one is an error rather than a silent fall back to the default,
    because quietly answering as a different model (and billing for it) is worse
    than saying no.
  */
  let service: ServiceRow | null = null;
  const wantKey = typeof body.service === "string" ? body.service.trim() : "";

  if (wantKey) {
    const requested = await loadServiceByKey(wantKey);
    if (!requested) {
      return json({ error: `No enabled AI service named "${wantKey}".` }, 400);
    }
    service = requested;
  } else {
    try {
      service = await loadDefaultService();
    } catch {
      service = null;
    }
  }

  if (!service) {
    service = {
      id: "",
      key: "anthropic",
      name: "Anthropic Claude",
      vendor: "anthropic",
      base_url: "https://api.anthropic.com",
      model: "claude-sonnet-4-20250514",
      api_key: null,
      extra_headers: {},
      enabled: true,
      is_default: true,
    };
  }

  /*
    The model comes from configuration, not from the caller.

    `body.model` used to be passed straight through, which was survivable while
    the default row was the only reachable service. Now that a request can also
    name the service, an unchecked override would let any signed-in member run
    any model string on the platform's own keys — a more expensive model than the
    admin enabled, or one the admin deliberately turned off — and Admin → AI
    would describe a configuration nothing was actually held to.

    Staff keep the override, since they can change the row anyway; for everyone
    else the configured model wins. No application caller sends `model` on this
    path (the admin's is `config.model` on the test-connection action), so this
    takes nothing away.
  */
  let model = String(service.model || "claude-sonnet-4-20250514");
  const askedModel = typeof body.model === "string" ? body.model.trim() : "";
  if (askedModel && askedModel !== model && (await hasStaffPermission(user, "ai.write"))) {
    model = askedModel;
  }
  const apiKey = resolveKey(service);
  if (needsApiKey(service.vendor) && !apiKey) {
    return json({
      error: `No API key for ${service.name}. Add it in Admin → AI or set the function secret.`,
    }, 500);
  }

  // Attribute usage/threads to the authenticated caller only — never trust a
  // client-supplied user_id (that would let a user pollute another's history).
  const userId = user.id;

  // ---- AI credits -----------------------------------------------------------
  // One credit per request, against the plan's `ai_assistant` monthly allowance
  // (free 0 / pro 100 / max 500, all staff-editable). Spent BEFORE the provider
  // call: charging after a successful response would let a user fire unlimited
  // concurrent requests and only be billed for the ones that came back.
  //
  // p_force is required — this runs as service_role, which consume_entitlement
  // otherwise waives, and the point is to meter the end user rather than us.
  const credit = await spendAiCredit(userId);
  if (!credit.allowed) {
    return json({
      error: credit.message,
      reason: credit.reason,
      plan: credit.plan,
      limit: credit.limit,
      used: credit.used,
      upgrade_required: true,
    }, 402);
  }

  /* ── Streamed answer ─────────────────────────────────────────────────────
     Tried first when the client asks for it. Everything that happens after a
     normal call — thread, messages, usage log — happens here too, once the
     last token has landed. */
  // kie.ai joins Google on the non-streaming path: it is a job queue, so there
  // is no token stream to relay — the result only exists once the task finishes.
  if (body.stream === true && service.vendor !== "google" && service.vendor !== "kie") {
    const started =
      service.vendor === "anthropic"
        ? await startAnthropicStream(apiKey!, model, system, messages)
        : await startOpenAIStream(service, apiKey, model, system, messages);

    if (started.ok && started.chunks) {
      const encoder = new TextEncoder();
      const chunks = started.chunks;
      const question = messages.at(-1)?.content ?? "";
      let full = "";

      const stream = new ReadableStream({
        async start(controller) {
          const send = (obj: unknown) =>
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
          try {
            for await (const delta of chunks) {
              full += delta;
              send({ delta });
            }
          } catch (e) {
            // Mid-stream failure: tell the client rather than truncating in
            // silence. Whatever arrived stays on screen.
            send({ error: (e as Error).message || "Stream interrupted" });
          }

          let threadId: string | null =
            typeof body.thread_id === "string" && body.thread_id ? body.thread_id : null;
          if (full.trim()) {
            try {
              if (!threadId) {
                const { data: t } = await svc()
                  .from("ai_threads")
                  .insert({
                    user_id: user.id,
                    title: messages[0].content.slice(0, 80),
                    /* Stamped at creation so reopening this chat from history
                       resumes it in the same voice. */
                    agent: persona?.key ?? null,
                  })
                  .select("id")
                  .single();
                threadId = t?.id ?? null;
              }
              if (threadId) {
                /* Explicit, and one millisecond apart. Both rows previously
                   took the column default, so the pair shared a created_at and
                   any ordering between them was arbitrary — history could load
                   with the answer ahead of the question it answered. */
                const askedAt = new Date();
                await svc().from("ai_messages").insert([
                  {
                    thread_id: threadId,
                    role: "user",
                    content: question,
                    created_at: askedAt.toISOString(),
                  },
                  {
                    thread_id: threadId,
                    role: "assistant",
                    content: full,
                    created_at: new Date(askedAt.getTime() + 1).toISOString(),
                  },
                ]);
              }
            } catch {
              /* history is best-effort — never fail an answer over it */
            }
          }

          await logUsage({
            user_id: user.id,
            service_id: service.id || null,
            provider_key: service.key,
            model,
            // Streaming responses carry no usage block; the answer's length is
            // what we know, and a rough count beats logging zero.
            prompt_tokens: 0,
            completion_tokens: Math.ceil(full.length / 4),
            total_tokens: Math.ceil(full.length / 4),
            cost_usd: 0,
            latency_ms: Date.now() - t0,
            status: "ok",
            source,
            meta: { vendor: service.vendor, grounded: !!memberContext, streamed: true },
          });

          send({ done: true, thread_id: threadId, grounded: !!memberContext, refs, agent: persona?.key ?? null });
          controller.close();
        },
      });

      return new Response(stream, {
        headers: {
          ...corsHeaders,
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      });
    }
    // Upstream refused to stream — fall through to the one-shot call below.
  }

  try {
    let result: { text: string; model: string; usage: { input: number; output: number } };

    if (service.vendor === "anthropic") {
      result = await callAnthropic(apiKey!, model, system, messages, maxTokens);
    } else if (service.vendor === "google") {
      result = await callGoogle(apiKey!, model, system, messages, maxTokens);
    } else if (service.vendor === "kie") {
      // A generation prompt is the last thing the member typed — the running
      // conversation is not context an image job can use.
      const prompt = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
      result = await callKie(service, apiKey!, model, prompt);
    } else {
      result = await callOpenAICompatible(service, apiKey, model, system, messages, maxTokens);
    }

    const latency = Date.now() - t0;
    const total = result.usage.input + result.usage.output;

    // Declared out here so the response can hand the id back: without it the
    // client cannot continue a conversation, and every turn opened a new
    // thread — which is why history filled with one-message threads.
    let threadId: string | null =
      typeof body.thread_id === "string" && body.thread_id ? body.thread_id : null;

    if (userId) {
      try {
        if (!threadId) {
          const { data: t } = await svc()
            .from("ai_threads")
            .insert({
              user_id: userId,
              title: messages[0].content.slice(0, 80),
              agent: persona?.key ?? null,
            })
            .select("id")
            .single();
          threadId = t?.id ?? null;
        }
        if (threadId) {
          /* One millisecond apart — see the note on the streaming path. */
          const askedAt = new Date();
          await svc().from("ai_messages").insert([
            {
              thread_id: threadId,
              role: "user",
              content: messages.at(-1)?.content ?? "",
              created_at: askedAt.toISOString(),
            },
            {
              thread_id: threadId,
              role: "assistant",
              content: result.text,
              created_at: new Date(askedAt.getTime() + 1).toISOString(),
            },
          ]);
        }
      } catch {
        /* ignore */
      }
    }

    await logUsage({
      user_id: userId,
      service_id: service.id || null,
      provider_key: service.key,
      model: result.model,
      prompt_tokens: result.usage.input,
      completion_tokens: result.usage.output,
      total_tokens: total,
      cost_usd: 0,
      latency_ms: latency,
      status: "ok",
      source,
      meta: { vendor: service.vendor, grounded: !!memberContext },
    });

    return json({
      text: result.text,
      model: result.model,
      provider: service.key,
      provider_name: service.name,
      // Lets the UI say whether the answer was written against the member's
      // real account or against nothing.
      grounded: !!memberContext,
      /** Continue this conversation by sending it back as `thread_id`. */
      thread_id: threadId,
      /** Directory rows the answer drew on — the UI renders them as link cards. */
      refs,
      /** Which named agent answered, if any. */
      agent: persona?.key ?? null,
      usage: {
        prompt_tokens: result.usage.input,
        completion_tokens: result.usage.output,
        total_tokens: total,
      },
      latency_ms: latency,
    });
  } catch (e) {
    const latency = Date.now() - t0;
    const msg = (e as Error).message || "Upstream error";
    await logUsage({
      user_id: userId,
      service_id: service.id || null,
      provider_key: service.key,
      model,
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      cost_usd: 0,
      latency_ms: latency,
      status: "error",
      error: msg.slice(0, 500),
      source,
      meta: { vendor: service.vendor },
    });
    return json({ error: "Upstream model error", detail: msg }, 502);
  }
});
