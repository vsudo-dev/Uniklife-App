/**
 * Groups and channels — the data layer for the Rooms screen.
 *
 * Mirrors `frontend/src/lib/rooms.ts` on the web exactly. Two copies of one rule is one
 * too many, but the alternative here is a shared package the Expo bundler does
 * not reach; keep them in step, and keep the reasoning in the web copy.
 *
 * WHY "room" HERE AND "Channels" ON THE PAGE
 *
 * The page is called Channels because that is what members call these. "Room"
 * is the umbrella the database uses — `browse_rooms()`, `join_room()`, `kind in
 * (group, channel)` — and this module keeps those names so a reader can follow
 * a function straight through to the SQL. Renaming half of a chain is how the
 * two halves drift.
 *
 * WHAT A ROOM IS
 *
 * Not a new object. A group and a channel are both rows in `conversations`
 * with `kind` in ('group','channel'), and one column separates them:
 * `post_policy`. 'everyone' is a group — anyone in it may speak. 'admins' is a
 * channel — a broadcast, where only the people running it post and everyone
 * else reads. `can_post_in_conversation()` enforces that in the database, so
 * this module never has to.
 *
 * That is why there is no message-sending code here. Rooms ride the chat spine
 * the app already has: history, realtime, unread counts, images, replies, read
 * receipts and reactions all arrive for free through `selectConversation` and
 * `ChatThread`. Anything this module adds would be a second, worse copy.
 *
 * WHAT THIS ADDS
 *
 * Finding a room you are not in yet, and getting into it. Rooms attached to a
 * community are deliberately absent: a district group is read on that
 * community's own page, and fifty place names buried the ten level rooms this
 * page exists for. See 0206.
 *
 * Finding a room you are not in yet, and getting into it. Reading a room is
 * membership (`can_access_conversation`), which is correct and stays — but it
 * also means a plain `select` can never produce a directory. `browse_rooms()`
 * is a SECURITY DEFINER function that returns the SHELL of a room (its name,
 * blurb, member count) and never a message, so a browse list cannot leak the
 * contents of a room you have not joined.
 *
 * Who may find and join is gated by member level through the same
 * `audience_allows()` that gates courses and events. Deliberately only find and
 * join: a member already in a room keeps reading it even if their level later
 * changes, because dropping someone out of a conversation they are part of is
 * not a thing a level change should silently do.
 */

import { supabase } from "@/lib/supabase";
import { parseJourney, readAudience, type Audience, type JourneyKey } from "@/lib/uniklife";

export type RoomKind = "group" | "channel";

export type Room = {
  id: string;
  kind: RoomKind;
  title: string;
  description: string | null;
  avatarUrl: string | null;
  communityId: string | null;
  communityName: string | null;
  /**
   * The member level this room belongs to, when it is a level room.
   *
   * The older column, set when the cohort rooms were seeded, and the one the
   * membership trigger keys on — a member reaches their cohort by their stage,
   * not by hand. Distinct from `audience`, which gates who may find and join a
   * room; a staff-made channel has an audience and no programme.
   */
  programme: JourneyKey | null;
  /** 'everyone' | 'admins' — the column that makes a channel a channel. */
  postPolicy: string;
  joinPolicy: string;
  audience: Audience;
  memberCount: number;
  lastMessageAt: string | null;
  isMember: boolean;
  canJoin: boolean;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

function toRoom(row: Record<string, unknown>): Room {
  return {
    id: s(row.id),
    kind: s(row.kind) === "channel" ? "channel" : "group",
    title: s(row.title, "Untitled room"),
    description: s(row.description) || null,
    avatarUrl: s(row.avatar_url) || null,
    communityId: s(row.community_id) || null,
    communityName: s(row.community_name) || null,
    programme: parseJourney(row.programme),
    postPolicy: s(row.post_policy, "everyone"),
    joinPolicy: s(row.join_policy, "closed"),
    audience: readAudience(row),
    memberCount: Number(row.member_count ?? 0),
    lastMessageAt: s(row.last_message_at) || null,
    isMember: row.is_member === true,
    canJoin: row.can_join === true,
  };
}

/** Every room this member is in, plus every open room their level allows. */
export async function browseRooms(opts?: {
  query?: string;
  kind?: RoomKind;
  limit?: number;
}): Promise<{ data: Room[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase.rpc("browse_rooms", {
    p_query: opts?.query?.trim() || null,
    p_kind: opts?.kind ?? null,
    p_limit: opts?.limit ?? 200,
  });
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r: Record<string, unknown>) => toRoom(r)), error: null };
}

/**
 * Join, or report why not.
 *
 * The checks live in `join_room` rather than here — level, join policy, member
 * limit, and the archived case. A client-side copy would be a second rule to
 * keep in step, and the one that can be edited in a browser.
 */
export async function joinRoom(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.rpc("join_room", { p_conversation: id });
  return { error: error?.message ?? null };
}

export async function leaveRoom(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.rpc("conversation_leave", { p_conversation: id });
  return { error: error?.message ?? null };
}

/* ------------------------------ announcements ------------------------------ */

/**
 * Post an announcement into a room.
 *
 * An announcement is an ordinary message with `announcement` set, not a
 * separate table: it must appear in the thread, in the unread count, in the
 * realtime feed and in search exactly like everything else, and a parallel
 * table would have meant re-earning all five. The flag is what the renderer
 * reads to give it a banner; `pinned_at` is what holds it at the top.
 */
export async function postAnnouncement(input: {
  conversationId: string;
  text: string;
  pin?: boolean;
}): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const body = input.text.trim();
  if (!body) return { error: "Write something first" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id;
  if (!uid) return { error: "Sign in first" };

  const { error } = await supabase.from("messages").insert({
    conversation_id: input.conversationId,
    sender_id: uid,
    kind: "text",
    body: { text: body },
    announcement: true,
    pinned_at: input.pin === false ? null : new Date().toISOString(),
  });
  return { error: error?.message ?? null };
}

/** The pinned announcements of a room, newest first. */
export async function fetchPinned(
  conversationId: string,
): Promise<{ id: string; text: string; at: string }[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("messages")
    .select("id, body, pinned_at")
    .eq("conversation_id", conversationId)
    .not("pinned_at", "is", null)
    .is("deleted_at", null)
    .order("pinned_at", { ascending: false })
    .limit(5);
  return (data ?? []).map((r) => ({
    id: s(r.id),
    text: s((r.body as Record<string, unknown>)?.text),
    at: s(r.pinned_at),
  }));
}

export async function unpin(messageId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("messages").update({ pinned_at: null }).eq("id", messageId);
  return { error: error?.message ?? null };
}

/* --------------------------------- unread --------------------------------- */

/**
 * The viewer's unread count per room they are in.
 *
 * Nothing new is stored for this: rooms are conversations, and the chat spine
 * already keeps a per-member counter — `conversation_participants.unread_count`
 * is bumped by the message trigger (0181, skipping the sender and system
 * lines) and zeroed by `markConversationRead` when the thread is open. A
 * second read-marker table for rooms would be a second count to drift.
 *
 * Reading only `user_id = me` rows keeps it to the caller's own counters; RLS
 * (`can_access_conversation`) already limits the rest. Returns null on any
 * error so the caller can fall back to the activity dot.
 */
export async function fetchRoomUnread(ids: string[]): Promise<Record<string, number> | null> {
  if (!supabase || ids.length === 0) return ids.length === 0 ? {} : null;
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id;
  if (!uid) return null;
  const { data, error } = await supabase
    .from("conversation_participants")
    .select("conversation_id, unread_count")
    .eq("user_id", uid)
    .is("left_at", null)
    .in("conversation_id", ids);
  if (error) return null;
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { conversation_id: string; unread_count: number | null }[]) {
    out[r.conversation_id] = Math.max(0, Number(r.unread_count ?? 0));
  }
  return out;
}

/** "99+" past ninety-nine, so a busy room never widens the badge. */
export function unreadLabel(n: number): string {
  return n > 99 ? "99+" : String(n);
}
