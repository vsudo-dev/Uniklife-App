/**
 * The bits of a conversation that should survive leaving it.
 *
 * Opening a chat, tapping through to someone's profile and coming back is a
 * completely ordinary thing to do, and until now it cost you everything that was
 * not on the server: the half-typed message, and where you were reading. The
 * chat screen is a stack route, so that round trip unmounts it, and both lived
 * in useState.
 *
 * Three things are kept here:
 *
 *   draft    what you had typed, per conversation
 *   anchor   which message you were looking at, per conversation
 *   active   which conversation is on screen right now
 *
 * Drafts and anchors go through the query cache so they persist to disk and come
 * back after the app is killed — a draft that survives navigation but not a
 * restart would still lose the message someone was composing when they got a
 * call. `active` is deliberately in-memory only: it describes this instant, and
 * a stale value read from disk on launch would be wrong.
 */
import { key, peek, put } from "@/lib/query-cache";

/* ---- draft --------------------------------------------------------------- */

const draftKey = (conversationId: string) => key("chat-draft", conversationId);

export function loadDraft(conversationId: string): string {
  if (!conversationId) return "";
  return peek<string>(draftKey(conversationId)) ?? "";
}

export function saveDraft(conversationId: string, text: string): void {
  if (!conversationId) return;
  // Store even when empty: clearing the box has to clear the draft, or the old
  // text reappears the next time the thread is opened.
  put(draftKey(conversationId), text, { persist: true });
}

/* ---- reading position ---------------------------------------------------- */

export type ChatAnchor = {
  /**
   * Scroll offset from the top, in points.
   *
   * A pixel offset is normally the wrong thing to store for a chat, because
   * anything arriving while you are away shifts the content under you. It is the
   * right thing HERE because this list is append-only: messages are sorted
   * ascending and new ones land at the end, so nothing above your position ever
   * moves. An offset recorded at the top of message 40 still points at message 40
   * after ten more arrive.
   *
   * If the thread ever grows upwards — paging in older history — this has to
   * become a message id, because then earlier content does move.
   */
  offsetY: number;
  /**
   * True when the reader was at the live end, which is the common case and the
   * one where "restore" means "go to the newest message", not to a stale offset.
   */
  atBottom: boolean;
};

const anchorKey = (conversationId: string) => key("chat-anchor", conversationId);

export function loadAnchor(conversationId: string): ChatAnchor | null {
  if (!conversationId) return null;
  return peek<ChatAnchor>(anchorKey(conversationId)) ?? null;
}

export function saveAnchor(conversationId: string, anchor: ChatAnchor): void {
  if (!conversationId) return;
  put(anchorKey(conversationId), anchor, { persist: true });
}

/* ---- which thread is on screen ------------------------------------------ */

let activeConversationId: string | null = null;

/** Called by the chat screen as it gains and loses focus. */
export function setActiveConversation(conversationId: string | null): void {
  activeConversationId = conversationId;
}

/**
 * Is the user looking at this conversation right now?
 *
 * Used to keep an incoming-message notification from interrupting someone who is
 * already reading that exact thread — the message is about to appear in front of
 * them anyway, and a banner over the top of it is noise, not news.
 */
export function isViewingConversation(conversationId: string | null | undefined): boolean {
  if (!conversationId || !activeConversationId) return false;
  return activeConversationId === conversationId;
}
