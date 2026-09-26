/**
 * Unik AI conversation history and streaming, on native.
 *
 * Mirror of frontend/src/lib/ai-history.ts. Same two rules:
 *
 * 1. History is never fetched when the screen mounts. It is read the first time
 *    the history sheet is opened, then served from an in-memory cache until
 *    something changes it.
 * 2. Thirty days is the horizon — the query asks for 30 days and the nightly
 *    database sweep (migration 0116) deletes past 30, so the two agree.
 *
 * Streaming uses `expo/fetch` rather than the global one: React Native's fetch
 * does not expose a readable body, so tokens could not arrive as they are
 * generated. Expo's implementation does, which is what makes the answer appear
 * on native the way it does on web.
 */
import { fetch as expoFetch } from "expo/fetch";
import { supabase } from "@/lib/supabase";
import type { AiRef } from "@/lib/ai";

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

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : "");

let threadCache: AiThread[] | null = null;
const messageCache = new Map<string, AiHistoryMessage[]>();

function since(): string {
  return new Date(Date.now() - AI_HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function invalidateAiHistory(threadId?: string) {
  threadCache = null;
  if (threadId) messageCache.delete(threadId);
}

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

/** "Today" / "Yesterday" / "Previous 7 days" / "Previous 30 days". */
export function historyBucket(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "Earlier";
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = 24 * 60 * 60 * 1000;
  if (then >= start.getTime()) return "Today";
  if (then >= start.getTime() - day) return "Yesterday";
  if (then >= start.getTime() - 7 * day) return "Previous 7 days";
  return "Previous 30 days";
}

/**
 * Ask Unik AI and receive the answer as it is written.
 *
 * Rejects if the stream never starts, so the caller can fall back to the
 * buffered `askUnikAi` — a provider that cannot stream must still answer.
 */
export async function streamAiAnswer(opts: {
  prompt: string;
  threadId: string | null;
  /** Key of the named agent answering, or null for the house assistant. */
  agent?: string | null;
  onDelta: (text: string) => void;
}): Promise<{ text: string; threadId: string | null; refs: AiRef[] }> {
  if (!supabase) throw new Error("offline");
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!base) throw new Error("no service url");

  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("not signed in");

  const res = await expoFetch(`${base}/functions/v1/ai-gateway`, {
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
      source: "unik-ai-mobile",
    }),
  });

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !res.body || !contentType.includes("text/event-stream")) {
    throw new Error(`stream unavailable (${res.status})`);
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
