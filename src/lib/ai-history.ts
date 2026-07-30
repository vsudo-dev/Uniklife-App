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
};

export type AiHistoryMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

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
    .select("id, title, created_at")
    .gte("created_at", since())
    .order("created_at", { ascending: false })
    .limit(100);
  if (error || !data) return threadCache ?? [];
  threadCache = (data as Row[]).map((r) => ({
    id: s(r.id),
    title: s(r.title) || "New chat",
    createdAt: s(r.created_at),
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
