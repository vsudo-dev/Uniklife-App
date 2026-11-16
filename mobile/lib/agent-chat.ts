/**
 * Named agents as conversations — native.
 *
 * Mirror of frontend/src/lib/agent-chat.ts. Venu Kalyan already exists on the Unik AI
 * screen; this makes him reachable the other way round, as a pinned thread at
 * the top of Messages that behaves like every other thread in the list.
 *
 * The same three decisions hold here:
 *
 * · The conversation id is synthetic (`agent:venu-kalyan`), not a row in
 *   `conversations`. A real conversation needs two participants, and inventing
 *   a member account to hold a persona would put a non-person into
 *   connections, mentions and search. The chat screen already special-cases a
 *   synthetic id (`welcome`), so the guard pattern exists.
 *
 * · History is real, stored in `ai_threads` with `agent` set — the same rows
 *   the /ai screen writes. The pinned chat and the agent chat are ONE ongoing
 *   conversation, not two that forget each other.
 *
 * · The reply is fetched whole rather than streamed. A message thread's idiom
 *   is dots while they type, then the message arrives complete; that is what
 *   makes this read as a person rather than a console.
 */

import { supabase } from "@/lib/supabase";
import { listAiPersonas, type AiPersona } from "@/lib/ai";
import { loadAiThread } from "@/lib/ai-history";
import type { LiveConv } from "@/lib/chat";

export const AGENT_CONV_PREFIX = "agent:";

export function agentConvId(personaKey: string): string {
  return `${AGENT_CONV_PREFIX}${personaKey}`;
}

export function isAgentConv(convId: string | null | undefined): boolean {
  return !!convId && convId.startsWith(AGENT_CONV_PREFIX);
}

/** The persona key behind an agent conversation id, or null if it isn't one. */
export function agentKeyOf(convId: string | null | undefined): string | null {
  return isAgentConv(convId) ? convId!.slice(AGENT_CONV_PREFIX.length) : null;
}

/**
 * The conversation already under way with this agent, if any.
 *
 * Newest wins, so a chat started on the web this morning is the one waiting
 * here rather than a blank thread.
 */
export async function latestAgentThreadId(personaKey: string): Promise<string | null> {
  if (!supabase || !personaKey) return null;
  try {
    const { data, error } = await supabase
      .from("ai_threads")
      .select("id, created_at")
      .eq("agent", personaKey)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error || !data?.length) return null;
    const id = (data[0] as Record<string, unknown>).id;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

/**
 * How long to hold the typing indicator before the reply lands.
 *
 * The model usually takes seconds, which needs no help — but a short answer can
 * return almost instantly, and a bubble that appears with no perceptible typing
 * reads as canned rather than composed. A floor, never an added delay.
 */
export const MIN_TYPING_MS = 900;

/** Preview text for the inbox row — one line, no markdown furniture. */
export function previewOf(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_>`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

export { listAiPersonas };
export type { AiPersona };

/**
 * The agent rows for the inbox, shaped as ordinary conversations.
 *
 * Returning `LiveConv` rather than a parallel type is the whole trick: the
 * list, the row component, the search filter and the memo comparator keep
 * working without knowing an agent exists, and there is one row renderer to
 * keep in step instead of two.
 */
export async function loadAgentConversations(): Promise<LiveConv[]> {
  const personas = await listAiPersonas();
  if (!personas.length) return [];
  return Promise.all(
    personas.map(async (p): Promise<LiveConv> => {
      const threadId = await latestAgentThreadId(p.key);
      const rows = threadId ? await loadAiThread(threadId) : [];
      const last = rows.at(-1);
      return {
        id: agentConvId(p.key),
        peer: {
          id: "",
          name: p.name,
          role: p.tagline,
          company: p.tagline,
          verified: true,
        },
        last: last
          ? (last.role === "user" ? "You: " : "") + previewOf(last.content)
          : previewOf(p.greeting) || "Tap to start",
        time: last?.createdAt ? shortTime(last.createdAt) : "",
        unread: 0,
        lastMessageAt: last?.createdAt ?? null,
        /* A synthetic thread with no row in `conversations`: it behaves like a
           direct chat with one person who always answers, so it takes the
           direct-thread defaults rather than inventing a fourth kind. */
        kind: "direct",
        programme: null,
        communityId: null,
        postPolicy: "everyone",
        joinPolicy: "closed",
        archived: false,
        myRole: "member",
        canPost: true,
        canManage: false,
        mutedUntil: null,
        muted: false,
      };
    }),
  );
}

/** "14:05" today, "12 Jul" before that — the inbox's own clock format. */
export function shortTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}
