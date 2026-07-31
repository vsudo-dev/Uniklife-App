/**
 * Unik AI conversation history.
 *
 * Two rules shape this file:
 *
 * 1. History is never fetched on page load. Opening /ai should cost nothing —
 *    the thread list is read the first time the history panel is actually
 *    opened, and then served from an in-tab cache until something changes it.
 *    A sidebar nobody expanded should not be a database query.
 *
 * 2. Thirty days is the whole horizon. The queries ask for 30 days and the
 *    nightly sweep (migration 0116) deletes past 30 days, so the list can never
 *    quietly page over a year of conversations.
 *
 * Reads and writes go through the normal client with the caller's session —
 * RLS on ai_threads/ai_messages already scopes both to their owner.
 */

import { supabase } from "@/lib/supabase/client";

export const AI_HISTORY_DAYS = 30;

export type AiThread = {
  id: string;
  title: string;
  createdAt: string;
  /** Persona key this chat is with, or null for the house assistant. */
  agent: string | null;
};

export type AiHistoryMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

/** A real Unikbiz listing the answer drew on, with the page it lives on. */
export type AiRef = {
  type: "business" | "product" | "rfq" | "event" | "course" | "community";
  title: string;
  subtitle?: string;
  href: string;
};

/**
 * A named agent with its own voice — Venu Kalyan and anyone added after.
 *
 * Deliberately does NOT carry the system prompt: that lives in `ai_personas`
 * behind the service role and is read by the gateway per request. A prompt the
 * browser can read is a prompt the browser can rewrite, and the whole point of
 * a persona is that its rules are not the caller's to change.
 */
export type AiPersona = {
  key: string;
  name: string;
  tagline: string;
  icon: string;
  accent: string;
  greeting: string;
};

let personaCache: AiPersona[] | null = null;

/** The agents members may talk to, in display order. Cached for the tab. */
export async function listAiPersonas(): Promise<AiPersona[]> {
  if (personaCache) return personaCache;
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("ai_personas_public")
    .select("key, name, tagline, icon, accent, greeting, sort_order")
    .order("sort_order", { ascending: true });
  if (error || !data) return [];
  personaCache = (data as Record<string, unknown>[]).map((r) => ({
    key: s(r.key),
    name: s(r.name),
    tagline: s(r.tagline),
    icon: s(r.icon),
    accent: s(r.accent) || "ai",
    greeting: s(r.greeting),
  }));
  return personaCache;
}

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : "");

/** In-tab cache. Cleared by any mutation, so the list never shows a stale title. */
let threadCache: AiThread[] | null = null;
const messageCache = new Map<string, AiHistoryMessage[]>();

function since(): string {
  return new Date(Date.now() - AI_HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function invalidateAiHistory(threadId?: string) {
  threadCache = null;
  if (threadId) messageCache.delete(threadId);
}

/** The member's recent conversations. Cached until a mutation clears it. */
export async function listAiThreads(opts?: { force?: boolean }): Promise<AiThread[]> {
  if (!opts?.force && threadCache) return threadCache;
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("ai_threads")
    .select("id, title, created_at, agent")
    .gte("created_at", since())
    .order("created_at", { ascending: false })
    .limit(100);
  if (error || !data) return threadCache ?? [];
  threadCache = (data as Row[]).map((r) => ({
    id: s(r.id),
    title: s(r.title) || "New chat",
    createdAt: s(r.created_at),
    agent: s(r.agent) || null,
  }));
  return threadCache;
}

/** One conversation, oldest message first. Cached per thread. */
export async function loadAiThread(threadId: string): Promise<AiHistoryMessage[]> {
  const cached = messageCache.get(threadId);
  if (cached) return cached;
  if (!supabase || !threadId) return [];
  const { data, error } = await supabase
    .from("ai_messages")
    .select("id, role, content, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error || !data) return [];
  const rows = (data as Row[]).map((r) => ({
    id: s(r.id),
    role: s(r.role) === "user" ? ("user" as const) : ("assistant" as const),
    content: s(r.content),
    createdAt: s(r.created_at),
  }));
  messageCache.set(threadId, rows);
  return rows;
}

export async function renameAiThread(threadId: string, title: string): Promise<boolean> {
  if (!supabase) return false;
  const clean = title.trim().slice(0, 120);
  if (!clean) return false;
  const { error } = await supabase.from("ai_threads").update({ title: clean }).eq("id", threadId);
  if (error) return false;
  if (threadCache) {
    threadCache = threadCache.map((t) => (t.id === threadId ? { ...t, title: clean } : t));
  }
  return true;
}

/** Messages go with the thread — the cascade added in migration 0116. */
export async function deleteAiThread(threadId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("ai_threads").delete().eq("id", threadId);
  if (error) return false;
  messageCache.delete(threadId);
  if (threadCache) threadCache = threadCache.filter((t) => t.id !== threadId);
  return true;
}

/** Everything, on request. RLS keeps the delete to the caller's own rows. */
export async function clearAiHistory(userId: string): Promise<boolean> {
  if (!supabase || !userId) return false;
  const { error } = await supabase.from("ai_threads").delete().eq("user_id", userId);
  if (error) return false;
  threadCache = [];
  messageCache.clear();
  return true;
}

/**
 * Ask Unik AI and receive the answer as it is written.
 *
 * `supabase.functions.invoke` buffers the whole response, which is the one
 * thing a streamed answer must not do — so this calls the function endpoint
 * directly and reads the body. The session token is passed explicitly because
 * the raw fetch does not get the client's auth headers for free.
 *
 * `onDelta` fires per token chunk. The promise resolves once the stream closes,
 * or rejects if the stream never started — the caller then falls back to the
 * buffered path, so a provider that cannot stream still answers.
 */
export async function streamAiAnswer(opts: {
  prompt: string;
  threadId: string | null;
  /** Key of the named agent answering, or null for the house assistant. */
  agent?: string | null;
  onDelta: (text: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; threadId: string | null; refs: AiRef[] }> {
  if (!supabase) throw new Error("offline");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    "";
  if (!base) throw new Error("no service url");

  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("not signed in");

  const res = await fetch(`${base}/functions/v1/ai-gateway`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: opts.prompt,
      thread_id: opts.threadId,
      agent: opts.agent ?? null,
      stream: true,
      source: "unik-ai",
    }),
    signal: opts.signal,
  });

  // A non-stream reply here means the gateway fell back (or refused). Surface
  // the message it sent rather than silently showing nothing.
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !res.body || !contentType.includes("text/event-stream")) {
    let message = `AI request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string; text?: string };
      if (body?.text) {
        opts.onDelta(body.text);
        return { text: body.text, threadId: opts.threadId, refs: [] };
      }
      if (body?.error) message = body.error;
    } catch {
      /* keep the status message */
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  let threadId = opts.threadId;
  let refs: AiRef[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        const evt = JSON.parse(payload) as {
          delta?: string;
          done?: boolean;
          thread_id?: string | null;
          refs?: AiRef[];
          error?: string;
        };
        if (evt.delta) {
          full += evt.delta;
          opts.onDelta(evt.delta);
        }
        if (evt.error && !full) throw new Error(evt.error);
        if (evt.done) {
          if (evt.thread_id) threadId = evt.thread_id;
          if (Array.isArray(evt.refs)) refs = evt.refs;
          // A new thread means the cached history list is out of date.
          if (evt.thread_id && evt.thread_id !== opts.threadId) invalidateAiHistory();
        }
      } catch (e) {
        if (!full) throw e;
      }
    }
  }

  if (!full.trim()) throw new Error("empty stream");
  return { text: full, threadId, refs };
}

/** "Today" / "Yesterday" / "Previous 7 days" / "Previous 30 days" — ChatGPT's grouping. */
export function historyBucket(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "Earlier";
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 24 * 60 * 60 * 1000;
  if (then >= startOfToday.getTime()) return "Today";
  if (then >= startOfToday.getTime() - day) return "Yesterday";
  if (then >= startOfToday.getTime() - 7 * day) return "Previous 7 days";
  return "Previous 30 days";
}
