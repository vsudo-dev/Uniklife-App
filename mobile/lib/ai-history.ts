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

/** No token for this long and the answer is treated as stalled. */
export const AI_STREAM_IDLE_MS = 30_000;

/**
 * Ask Unik AI and receive the answer as it is written.
 *
 * Rejects only if the stream never produced any text, so the caller can fall
 * back to the buffered `askUnikAi` — a provider that cannot stream must still
 * answer. Once text has arrived, EVERY ending resolves with what was written:
 * the `done` event, the body closing without one, a network error, a gateway
 * `error` event, the caller's abort, or 30 s with no token. `interrupted` is
 * true for every ending except a proper `done`, so the UI can offer Retry.
 */
export async function streamAiAnswer(opts: {
  prompt: string;
  threadId: string | null;
  /** Key of the named agent answering, or null for the house assistant. */
  agent?: string | null;
  onDelta: (text: string) => void;
  /** Abort mid-answer (the composer's stop button). */
  signal?: AbortSignal;
  idleMs?: number;
}): Promise<{ text: string; threadId: string | null; refs: AiRef[]; interrupted: boolean }> {
  if (!supabase) throw new Error("offline");
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!base) throw new Error("no service url");

  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("not signed in");

  const idleMs = opts.idleMs ?? AI_STREAM_IDLE_MS;
  /* Our own controller, linked to the caller's: the idle watchdog has to be
     able to cancel the request too, including before the headers arrive. */
  const ctrl = new AbortController();
  const onOuterAbort = () => ctrl.abort();
  if (opts.signal?.aborted) ctrl.abort();
  opts.signal?.addEventListener("abort", onOuterAbort);

  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let idleReject: ((e: Error) => void) | null = null;
  const armIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      ctrl.abort();
      idleReject?.(new Error("stream idle"));
    }, idleMs);
  };
  /** Any await below can hang on a dead socket; this one cannot. */
  const guarded = <T,>(p: Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      idleReject = reject;
      armIdle();
      p.then(resolve, reject);
    });

  let full = "";
  let threadId = opts.threadId;
  let refs: AiRef[] = [];
  let gotDone = false;
  let cancelReader: (() => void) | null = null;

  try {
    const res = await guarded(
      expoFetch(`${base}/functions/v1/ai-gateway`, {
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
        signal: ctrl.signal,
      }),
    );

    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok || !res.body || !contentType.includes("text/event-stream")) {
      throw new Error(`stream unavailable (${res.status})`);
    }

    const reader = res.body.getReader();
    cancelReader = () => void reader.cancel().catch(() => {});
    const decoder = new TextDecoder();
    let buffer = "";

    const handle = (raw: string) => {
      const line = raw.trim();
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      let evt: {
        delta?: string;
        done?: boolean;
        thread_id?: string | null;
        refs?: AiRef[];
        error?: string;
      };
      try {
        evt = JSON.parse(payload);
      } catch {
        return; // a malformed frame is skipped, never fatal
      }
      if (evt.delta) {
        full += evt.delta;
        opts.onDelta(evt.delta);
      }
      if (evt.error && !full) throw new Error(evt.error);
      if (evt.done) {
        gotDone = true;
        if (evt.thread_id) threadId = evt.thread_id;
        if (Array.isArray(evt.refs)) refs = evt.refs;
        if (evt.thread_id && evt.thread_id !== opts.threadId) invalidateAiHistory();
      }
    };

    while (!gotDone) {
      const { done, value } = await guarded(reader.read());
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const l of lines) handle(l);
    }
    // A final frame without a trailing newline still counts.
    if (buffer) handle(buffer);
  } catch (e) {
    if (!full.trim()) throw e;
    // Text already on screen: keep it and report the answer as interrupted.
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    opts.signal?.removeEventListener("abort", onOuterAbort);
    if (!gotDone) {
      ctrl.abort();
      (cancelReader as (() => void) | null)?.();
    }
  }

  if (!full.trim()) throw new Error("empty stream");
  if (!gotDone && threadId !== opts.threadId) invalidateAiHistory();
  return { text: full, threadId, refs, interrupted: !gotDone };
}
