/**
 * Named agents as conversations.
 *
 * Venu Kalyan already exists on the Unik AI screen, where he is chosen from a
 * picker and answers into an assistant surface. This module makes him reachable
 * the other way round: as a pinned thread at the top of Messages that behaves
 * like every other thread in the list — you open it, you type, a reply comes
 * back, and it is still there tomorrow.
 *
 * Three decisions worth stating, because each one had a plausible alternative:
 *
 * · The conversation id is synthetic (`agent:venu-kalyan`), not a row in
 *   `conversations`. A real conversation row needs two participants and a peer
 *   user, and inventing a fake member account to hold a persona would put a
 *   non-person into connections, mentions, search and every audience count that
 *   reads that table. The messaging code already tolerates non-UUID ids — it
 *   uses them for optimistic shells — so a synthetic id costs one branch in the
 *   two places that talk to the server.
 *
 * · History is real. The thread lives in `ai_threads` with `agent` set, the
 *   same store the /ai screen writes to, so the pinned chat and the agent chat
 *   are ONE ongoing conversation rather than two that each forget the other. A
 *   pinned chat that empties on reload would not feel like a person.
 *
 * · The answer is fetched buffered, not streamed. The AI screen streams because
 *   watching an answer being written is the idiom there. A message thread's
 *   idiom is the opposite — dots while they type, then the message arrives
 *   whole — and that is what makes this read as a person rather than a console.
 */

import { supabase } from "@/lib/supabase/client";
import { listAiPersonas, type AiPersona } from "@/lib/ai-history";

/** Marks a conversation id as an agent thread rather than a server row. */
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

export type { AiPersona };
export { listAiPersonas };

/**
 * The conversation already under way with this agent, if any.
 *
 * Newest wins. Someone who talked to Venu on the /ai screen this morning
 * should find that same conversation waiting in Messages, not a blank one.
 */
export async function latestAgentThreadId(personaKey: string): Promise<string | null> {
  if (!supabase || !personaKey) return null;
  const { data, error } = await supabase
    .from("ai_threads")
    .select("id, created_at")
    .eq("agent", personaKey)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error || !data?.length) return null;
  const id = (data[0] as Record<string, unknown>).id;
  return typeof id === "string" ? id : null;
}

/**
 * Ask the agent and wait for the whole reply.
 *
 * Returns the thread id the gateway used so the next turn continues it — on a
 * first message that id is created server-side and comes back here.
 */
export async function askAgent(opts: {
  personaKey: string;
  threadId: string | null;
  prompt: string;
}): Promise<{ text: string; threadId: string | null; error?: string }> {
  if (!supabase) return { text: "", threadId: opts.threadId, error: "offline" };
  const { data, error } = await supabase.functions.invoke("ai-gateway", {
    body: {
      prompt: opts.prompt,
      thread_id: opts.threadId,
      agent: opts.personaKey,
      source: "agent-chat",
    },
  });
  if (error) return { text: "", threadId: opts.threadId, error: error.message };
  const row = (data ?? {}) as Record<string, unknown>;
  const text =
    (typeof row.text === "string" && row.text) ||
    (typeof row.reply === "string" && row.reply) ||
    "";
  if (!text.trim()) {
    const detail = typeof row.error === "string" ? row.error : "No reply";
    return { text: "", threadId: opts.threadId, error: detail };
  }
  return {
    text: text.trim(),
    threadId: typeof row.thread_id === "string" ? row.thread_id : opts.threadId,
  };
}

/**
 * How long to hold the typing indicator before the reply lands.
 *
 * The model usually takes several seconds, which needs no help. But a cached
 * or very short answer can return almost instantly, and a bubble that appears
 * with no perceptible typing reads as canned rather than composed. This is a
 * floor, never an added delay on top of a slow answer.
 */
export const MIN_TYPING_MS = 900;

/** Preview text for the conversation row — one line, no markdown furniture. */
export function previewOf(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_>`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}
