"use client";

/**
 * Messaging — Supabase conversations + participants + messages, over Realtime.
 *
 * One spine carries three shapes of thread (migration 0172):
 *   direct   — two people
 *   group    — many people, everyone may post   (post_policy = 'everyone')
 *   channel  — many people, only admins post    (post_policy = 'admins')
 *
 * `post_policy` is the entire difference between the last two, and it is
 * enforced in the database by can_post_in_conversation(), so a client that
 * forgets the check cannot turn a channel into a group.
 *
 * Business chat is gone. `conversations.business_id` is dropped by a later
 * migration and MUST NOT be selected here — PostgREST answers 400 for an
 * unknown column, which would empty the whole inbox rather than degrade.
 */

import type { ChatMessage, MessageReaction, Person } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import { parseJourney, type JourneyKey } from "@/lib/uniklife";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type ConvKind = "direct" | "group" | "channel";
export type ConvRole = "owner" | "admin" | "member";
export type PostPolicy = "everyone" | "admins";
export type JoinPolicy = "open" | "invite" | "closed";
export type JoinSource =
  | "direct"
  | "invite"
  | "link"
  | "admin"
  | "import"
  | "programme"
  | "community";

/**
 * The cohort a programme group serves.
 *
 * The five stages already live in one place (`@/lib/uniklife`, mirrored by the
 * mobile app and by `uniklife_journey_rank()` in Postgres). A sixth copy here
 * would be a sixth thing to keep in step.
 */
export type Programme = JourneyKey;

/**
 * Everything about a thread that is not "what was said in it".
 *
 * Kept beside the store's conv slice rather than inside it: the store holds the
 * live bits (unread, typing, presence), this holds the shape of the room.
 */
export type ConvMeta = {
  id: string;
  kind: ConvKind;
  title: string;
  description: string | null;
  avatarUrl: string | null;
  slug: string | null;
  programme: Programme | null;
  communityId: string | null;
  postPolicy: PostPolicy;
  joinPolicy: JoinPolicy;
  memberLimit: number | null;
  memberCount: number;
  /** My own membership. */
  myRole: ConvRole;
  joinSource: JoinSource;
  mutedUntil: string | null;
  /** Mirrors can_post_in_conversation() — a channel member is a reader. */
  canPost: boolean;
  /** Mirrors can_manage_conversation() for an ordinary member. */
  canManage: boolean;
  archivedAt: string | null;
};

export type LiveConv = {
  id: string;
  /**
   * Who the row is "about". For a direct thread that is the other person; for
   * a group or channel it is the room itself, so one avatar + name path serves
   * every kind of thread in the inbox.
   */
  peer: Person & { id: string };
  last: string;
  time: string;
  unread: number;
  lastMessageAt: string | null;
  meta: ConvMeta;
};

/* ------------------------------------------------------------------ meta ---
   A tiny external store. The conversation list, the composer and the thread
   header all need the shape of the room, and none of them should re-query for
   it — loadMyConversations() already read it once. */

const convMetaCache = new Map<string, ConvMeta>();
const convMetaListeners = new Set<() => void>();
let convMetaVersion = 0;

export function getConvMeta(id: string): ConvMeta | undefined {
  return convMetaCache.get(id);
}

/** Bumped on every change — the snapshot for useSyncExternalStore. */
export function getConvMetaVersion(): number {
  return convMetaVersion;
}

export function subscribeConvMeta(fn: () => void): () => void {
  convMetaListeners.add(fn);
  return () => {
    convMetaListeners.delete(fn);
  };
}

function publishConvMeta(list: ConvMeta[]) {
  if (!list.length) return;
  for (const m of list) convMetaCache.set(m.id, m);
  convMetaVersion += 1;
  for (const fn of [...convMetaListeners]) fn();
}

/** Local patch after a mute / rename, so the UI does not wait for a refetch. */
export function patchConvMeta(id: string, patch: Partial<ConvMeta>) {
  const current = convMetaCache.get(id);
  if (!current) return;
  publishConvMeta([{ ...current, ...patch }]);
}

export function resetConvMeta() {
  convMetaCache.clear();
  convMetaVersion += 1;
  for (const fn of [...convMetaListeners]) fn();
}

function normaliseKind(v: unknown, isGroup?: unknown): ConvKind {
  const k = s(v);
  if (k === "group" || k === "channel" || k === "direct") return k;
  return isGroup === true ? "group" : "direct";
}

function normaliseRole(v: unknown): ConvRole {
  const r = s(v);
  return r === "owner" || r === "admin" ? r : "member";
}

function normaliseProgramme(v: unknown): Programme | null {
  return parseJourney(v);
}

function clockFromIso(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const now = Date.now();
    const diff = now - d.getTime();
    if (diff < 60_000) return "now";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
    if (diff < 86_400_000) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

/**
 * Plain text for a message kind the platform no longer sends.
 *
 * Quotations, invoices and products belonged to the marketplace, which was
 * removed in 0151. Fifteen of them are sitting in real threads. They stop being
 * offered in the composer and stop rendering as interactive cards — an "Accept"
 * button on a quote nothing can accept is worse than no button — but the words
 * somebody actually sent still read back as what they were.
 */
function legacyText(kind: string, body: Row): string {
  const parts: string[] = [];
  if (kind === "quote") parts.push(`Quotation ${s(body.ref)}`.trim());
  else if (kind === "invoice") parts.push(`Invoice ${s(body.ref)}`.trim());
  else parts.push("Product");
  const detail = [
    s(body.item) || s(body.title),
    s(body.terms),
    s(body.total) || s(body.price),
    s(body.lead) ? `Lead time ${s(body.lead)}` : "",
    s(body.due) ? `Due ${s(body.due)}` : "",
    s(body.seller),
  ]
    .map((x) => x.trim())
    .filter(Boolean);
  return [parts[0], ...detail].filter(Boolean).join(" · ");
}

function bodyPreview(kind: string, body: Row, deleted?: boolean): string {
  if (deleted || body.deleted === true) return "This message was deleted";
  if (kind === "text") {
    if (s(body.audio_url)) return "🎤 Voice message";
    return s(body.text, "");
  }
  if (kind === "system") return s(body.text, "");
  if (kind === "quote" || kind === "invoice" || kind === "product") {
    return legacyText(kind, body);
  }
  if (kind === "meeting") return `Meeting · ${s(body.title)}`;
  if (kind === "card") return "Business card";
  if (kind === "location") return `Location · ${s(body.place)}`;
  if (kind === "image") return "📷 Photo";
  if (kind === "file") return `📎 ${s(body.name, "File")}`;
  if (kind === "ai") return "AI note";
  return "Message";
}

function isRowDeleted(row: Row, body: Row): boolean {
  return !!row.deleted_at || body.deleted === true;
}

export function mapDbMessage(row: Row, myUserId: string): ChatMessage {
  const kind = s(row.kind, "text") as ChatMessage["kind"];
  const body = (row.body && typeof row.body === "object" ? row.body : {}) as Row;
  const from: "me" | "them" = s(row.sender_id) === myUserId ? "me" : "them";
  const time = clockFromIso(s(row.created_at)) || "now";
  const base = {
    id: s(row.id),
    from,
    time,
    status: "sent" as const,
    senderId: s(row.sender_id) || undefined,
    createdAt: s(row.created_at) || undefined,
  };

  // Soft-delete tombstone (WhatsApp / Hangouts style).
  if (isRowDeleted(row, body)) {
    return {
      ...base,
      kind: "text",
      text: "",
      deleted: true,
    };
  }

  switch (kind) {
    /* Written by the database, never by a person (0173): "Priya was added by
       the Uniklife team". sender_id is null, so it must never be drawn as a
       bubble with an author — the thread renders it as a centred note. */
    case "system":
      return {
        ...base,
        from: "them",
        kind: "system",
        text: s(body.text),
      };
    case "quote":
    case "invoice":
    case "product":
      return {
        ...base,
        kind: "text",
        text: legacyText(kind, body),
      };
    case "meeting":
      return {
        ...base,
        kind: "meeting",
        title: s(body.title),
        when: s(body.when),
        mode: s(body.mode),
      };
    case "card":
      return {
        ...base,
        kind: "card",
        name: s(body.name),
        company: s(body.company),
        role: s(body.role),
      };
    case "location":
      return {
        ...base,
        kind: "location",
        place: s(body.place),
        city: s(body.city),
      };
    case "image":
      return {
        ...base,
        kind: "image",
        mediaUrl: s(body.url),
        mediaWidth: n(body.width) || undefined,
        mediaHeight: n(body.height) || undefined,
        fileName: s(body.name) || undefined,
        text: s(body.text) || undefined,
      };
    case "file":
      return {
        ...base,
        kind: "file",
        mediaUrl: s(body.url),
        fileName: s(body.name, "File"),
        fileSize: n(body.size) || undefined,
        mimeType: s(body.mime) || undefined,
        text: s(body.text) || undefined,
      };
    case "ai":
      return { ...base, kind: "ai", text: s(body.text) };
    default: {
      const audioUrl = s(body.audio_url) || undefined;
      const durationSec = n(body.duration_sec) || undefined;
      return {
        ...base,
        kind: "text",
        text: s(body.text) || (audioUrl ? "Voice message" : ""),
        audioUrl,
        durationSec: durationSec || undefined,
      };
    }
  }
}

function messageBody(msg: ChatMessage): Record<string, unknown> {
  switch (msg.kind) {
    case "text":
      if (msg.audioUrl) {
        return {
          text: msg.text || "Voice message",
          audio_url: msg.audioUrl,
          duration_sec: msg.durationSec ?? null,
        };
      }
      return { text: msg.text };
    case "ai":
      return { text: msg.text };
    case "system":
      return { text: msg.text };
    case "meeting":
      return { title: msg.title, when: msg.when, mode: msg.mode };
    case "card":
      return { name: msg.name, company: msg.company, role: msg.role };
    case "location":
      return { place: msg.place, city: msg.city };
    case "image":
      return {
        url: msg.mediaUrl,
        width: msg.mediaWidth ?? null,
        height: msg.mediaHeight ?? null,
        name: msg.fileName ?? null,
        text: msg.text ?? null,
      };
    case "file":
      return {
        url: msg.mediaUrl,
        name: msg.fileName,
        size: msg.fileSize ?? null,
        mime: msg.mimeType ?? null,
        text: msg.text ?? null,
      };
    default:
      return {};
  }
}

export async function loadMyConversations(opts?: {
  /**
   * Conversation to keep even if nothing has been sent in it yet — the one the
   * member currently has open, so it does not vanish from under them.
   */
  keepId?: string;
}): Promise<{
  convs: LiveConv[];
  error?: string;
}> {
  if (!supabase) return { convs: [], error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { convs: [] };

  /* left_at is a SOFT leave — the row survives so "who was in this thread when
     that was said" stays answerable. Every read of participation filters it. */
  const { data: parts, error } = await supabase
    .from("conversation_participants")
    .select(
      "conversation_id, unread_count, role, join_source, muted_until, conversation:conversations(id, kind, title, description, avatar_url, slug, community_id, programme, post_policy, join_policy, member_limit, created_by, archived_at, last_message, last_message_at, is_group)",
    )
    .eq("user_id", uid)
    .is("left_at", null);
  if (error) return { convs: [], error: error.message };

  const convIds = (parts ?? [])
    .map((p) => s((p as Row).conversation_id))
    .filter(Boolean);
  if (!convIds.length) return { convs: [] };

  const kindByConv = new Map<string, ConvKind>();
  for (const raw of parts ?? []) {
    const r = raw as Row;
    const c = (r.conversation ?? {}) as Row;
    kindByConv.set(
      s(c.id) || s(r.conversation_id),
      normaliseKind(c.kind, c.is_group),
    );
  }
  const directIds = convIds.filter((id) => kindByConv.get(id) === "direct");
  const roomIds = convIds.filter((id) => kindByConv.get(id) !== "direct");

  /* Peers, for one-to-one threads only. A cohort group can hold thousands of
     members and the inbox needs a number, not a list — so rooms are counted
     with a head request rather than pulled down row by row. */
  const peerIdByConv = new Map<string, string>();
  if (directIds.length) {
    const { data: allParts } = await supabase
      .from("conversation_participants")
      .select("conversation_id, user_id")
      .in("conversation_id", directIds)
      .is("left_at", null);
    for (const raw of allParts ?? []) {
      const r = raw as Row;
      const u = s(r.user_id);
      if (u && u !== uid) peerIdByConv.set(s(r.conversation_id), u);
    }
  }

  /* Every room gets a real count. This used to count only the first 40 rooms
     (the rest read as 0 → "No members yet"), and counted through RLS, which
     runs can_access_conversation() once per row — thousands of times for a
     broadcast channel. countRoomMembers() goes through the definer helper. */
  const memberCountByConv = new Map<string, number>();
  if (roomIds.length) {
    for (let i = 0; i < roomIds.length; i += 20) {
      const chunk = roomIds.slice(i, i + 20);
      const counts = await Promise.all(
        chunk.map(async (id) => [id, await countRoomMembers(id)] as const),
      );
      for (const [id, count] of counts) memberCountByConv.set(id, count);
    }
  }

  const peerIds = [...new Set(peerIdByConv.values())];
  const { data: profiles } = peerIds.length
    ? await supabase
        .from("profiles")
        .select("id, name, role, company, city, avatar_url, verified, trust_score")
        .in("id", peerIds)
    : { data: [] as Row[] };

  const profileMap = new Map((profiles ?? []).map((p) => [s((p as Row).id), p as Row]));

  const convs: LiveConv[] = [];
  for (const raw of parts ?? []) {
    const r = raw as Row;
    const c = (r.conversation ?? {}) as Row;
    const id = s(c.id) || s(r.conversation_id);
    if (!id) continue;
    const kind = kindByConv.get(id) ?? "direct";
    const peerId = peerIdByConv.get(id) || "";
    const pr = peerId ? profileMap.get(peerId) : undefined;
    const peerAvatar = s(pr?.avatar_url).trim();
    const myRole = normaliseRole(r.role);
    const postPolicy: PostPolicy = s(c.post_policy) === "admins" ? "admins" : "everyone";
    const archivedAt = c.archived_at ? s(c.archived_at) : null;
    const title = s(c.title).trim();

    const meta: ConvMeta = {
      id,
      kind,
      title: title || (kind === "direct" ? s(pr?.name, "Chat") : "Untitled"),
      description: s(c.description) || null,
      avatarUrl: s(c.avatar_url) || null,
      slug: s(c.slug) || null,
      programme: normaliseProgramme(c.programme),
      communityId: s(c.community_id) || null,
      postPolicy,
      joinPolicy:
        s(c.join_policy) === "open" || s(c.join_policy) === "closed"
          ? (s(c.join_policy) as JoinPolicy)
          : "invite",
      memberLimit: c.member_limit == null ? null : n(c.member_limit) || null,
      memberCount:
        kind === "direct" ? (peerId ? 2 : 1) : (memberCountByConv.get(id) ?? 0),
      myRole,
      joinSource: (s(r.join_source, "direct") as JoinSource) || "direct",
      mutedUntil: r.muted_until ? s(r.muted_until) : null,
      /* Mirrors can_post_in_conversation(). The database is still the authority
         — this only decides whether we show a composer or explain its absence. */
      canPost: !archivedAt && (postPolicy === "everyone" || myRole !== "member"),
      canManage: kind !== "direct" && myRole !== "member",
      archivedAt,
    };

    /* One identity per row, whatever the thread is: a person for a DM, the
       room itself for a group or a channel. */
    const peer: Person & { id: string } =
      kind === "direct"
        ? {
            id: peerId,
            name: s(pr?.name, title || "Chat"),
            role: s(pr?.role),
            company: s(pr?.company),
            city: s(pr?.city),
            verified: pr?.verified === true,
            trust: n(pr?.trust_score) || undefined,
            avatarUrl: peerAvatar || undefined,
          }
        : {
            id: "",
            name: meta.title,
            role: "",
            company: "",
            city: "",
            verified: false,
            avatarUrl: meta.avatarUrl || undefined,
          };

    convs.push({
      id,
      peer,
      meta,
      last: s(c.last_message, kind === "direct" ? "Start the conversation" : "No messages yet"),
      time: clockFromIso(s(c.last_message_at)) || "",
      unread: n(r.unread_count),
      lastMessageAt: c.last_message_at ? s(c.last_message_at) : null,
    });
  }

  publishConvMeta(convs.map((c) => c.meta));

  /**
   * Drop one-to-one threads nobody has ever spoken in.
   *
   * The conversation row is written the moment a chat is opened, so a DM that
   * was opened and abandoned sat in the inbox forever showing "Start the
   * conversation" — next to a real thread with the same person it read as a
   * duplicate of it.
   *
   * Groups and channels are exempt: a cohort group you were added to this
   * morning is a real place even before anyone speaks, and hiding it would
   * leave the member unable to find the room they were told about.
   *
   * The row is only hidden, never deleted: the first message brings it back,
   * and the thread stays reachable by id.
   */
  const visible = convs.filter(
    (c) => c.meta.kind !== "direct" || c.lastMessageAt || c.id === opts?.keepId,
  );

  visible.sort((a, b) => {
    const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return tb - ta;
  });

  return { convs: visible };
}

/**
 * Phone number for a chat peer, or null.
 *
 * Server-gated (migration 0104): a number comes back only when its owner has
 * switched on "Show phone on profile" and the caller shares a conversation with
 * them. Never infer a number from the profile row directly — profiles is world
 * readable, and doing so would turn a private number into a one-tap dial.
 */
export async function loadPeerPhone(userId: string): Promise<string | null> {
  if (!supabase || !userId) return null;
  try {
    const { data, error } = await supabase.rpc("peer_contact_phone", {
      p_user_id: userId,
    });
    if (error) return null;
    const phone = s(data).trim();
    return phone || null;
  } catch {
    return null;
  }
}

/** Digits only, for tel: and wa.me links. */
export function dialDigits(phone: string): string {
  return phone.replace(/[^\d+]/g, "").replace(/^\+/, "");
}

export async function loadMessages(
  conversationId: string,
  myUserId: string,
  limit = 80,
): Promise<{ messages: ChatMessage[]; error?: string }> {
  if (!supabase) return { messages: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, kind, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) return { messages: [], error: error.message };
  return {
    messages: (data ?? []).map((r) => mapDbMessage(r as Row, myUserId)),
  };
}

export async function markConversationRead(conversationId: string): Promise<void> {
  if (!supabase) return;
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return;
  await supabase
    .from("conversation_participants")
    .update({ unread_count: 0, last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", uid);
}

/** Peer's last_read_at for read receipts (double blue ticks). */
export async function getPeerLastReadAt(
  conversationId: string,
): Promise<string | null> {
  if (!supabase || !conversationId) return null;
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return null;
  const { data: parts } = await supabase
    .from("conversation_participants")
    .select("user_id, last_read_at")
    .eq("conversation_id", conversationId)
    .neq("user_id", uid)
    .is("left_at", null)
    .limit(1);
  const peer = (parts ?? []).find((p) => s((p as Row).user_id) !== uid) as
    | Row
    | undefined;
  return peer?.last_read_at ? s(peer.last_read_at) : null;
}

/* ------------------------------------------------- groups and channels ---- */

export type ConvMember = {
  userId: string;
  name: string;
  handle?: string;
  role: ConvRole;
  company?: string;
  city?: string;
  avatarUrl?: string;
  verified?: boolean;
  joinSource: JoinSource;
  joinedAt?: string;
  /** Who put them here, when it was not their own doing. */
  addedByName?: string;
  isMe: boolean;
};

/** Every RPC in 0173 answers with {ok, error?}. One reader for all of them. */
function rpcResult(data: unknown, error: { message: string } | null): {
  ok: boolean;
  error?: string;
  data?: Row;
} {
  if (error) return { ok: false, error: error.message.replace(/^.*?:\s*/, "") };
  const row = (data && typeof data === "object" ? data : {}) as Row;
  if (row.ok === true) return { ok: true, data: row };
  return { ok: false, error: s(row.error) || "That did not work", data: row };
}

/**
 * Live member count of a room. Uses the SECURITY DEFINER
 * conversation_member_count() (0179) — one indexed count instead of an
 * RLS check per participant row — and falls back to a head count.
 */
export async function countRoomMembers(conversationId: string): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc("conversation_member_count", {
    cid: conversationId,
  });
  if (!error && data != null) return Number(data) || 0;
  const { count } = await supabase
    .from("conversation_participants")
    .select("user_id", { count: "exact", head: true })
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  return count ?? 0;
}

/**
 * Everyone currently in a group or channel, with the reason each of them is
 * there.
 *
 * `join_source` is the answer to "how did I end up in this group", which is a
 * question people ask — an unexplained membership reads as a mistake, or worse.
 */
export async function loadConversationMembers(
  conversationId: string,
  limit = 300,
  offset = 0,
): Promise<{ members: ConvMember[]; total: number; error?: string }> {
  if (!supabase) return { members: [], total: 0, error: "Service unavailable" };
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return { members: [], total: 0 };

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id || "";

  /* Paged: a broadcast channel holds thousands of people. Stable order
     (joined_at, user_id) so "load more" never repeats or skips anyone. */
  const [{ data: rows, error }, count] = await Promise.all([
    supabase
      .from("conversation_participants")
      .select("user_id, role, join_source, joined_at, added_by")
      .eq("conversation_id", conversationId)
      .is("left_at", null)
      .order("joined_at", { ascending: true })
      .order("user_id", { ascending: true })
      .range(offset, offset + limit - 1),
    countRoomMembers(conversationId),
  ]);
  if (error) return { members: [], total: 0, error: error.message };

  const ids = new Set<string>();
  for (const raw of rows ?? []) {
    const r = raw as Row;
    if (s(r.user_id)) ids.add(s(r.user_id));
    if (s(r.added_by)) ids.add(s(r.added_by));
  }
  const { data: profiles } = ids.size
    ? await supabase
        .from("profiles")
        .select("id, name, handle, company, city, avatar_url, verified")
        .in("id", [...ids])
    : { data: [] as Row[] };
  const byId = new Map((profiles ?? []).map((p) => [s((p as Row).id), p as Row]));

  const members: ConvMember[] = (rows ?? []).map((raw) => {
    const r = raw as Row;
    const userId = s(r.user_id);
    const pr = byId.get(userId);
    const addedBy = s(r.added_by);
    return {
      userId,
      name: s(pr?.name, "Member"),
      handle: s(pr?.handle) || undefined,
      role: normaliseRole(r.role),
      company: s(pr?.company) || undefined,
      city: s(pr?.city) || undefined,
      avatarUrl: s(pr?.avatar_url) || undefined,
      verified: pr?.verified === true,
      joinSource: (s(r.join_source, "direct") as JoinSource) || "direct",
      joinedAt: s(r.joined_at) || undefined,
      addedByName:
        addedBy && addedBy !== userId ? s(byId.get(addedBy)?.name) || undefined : undefined,
      isMe: !!uid && userId === uid,
    };
  });

  /* Owners, then admins, then everyone else by name — a member looking for who
     to ask should not have to scan a list ordered by join date. */
  const rank: Record<ConvRole, number> = { owner: 0, admin: 1, member: 2 };
  members.sort(
    (a, b) => rank[a.role] - rank[b.role] || a.name.localeCompare(b.name),
  );

  return { members, total: count ?? members.length };
}

/** Human sentence for why someone is in the room. */
export function joinSourceLabel(source: JoinSource, addedByName?: string): string {
  switch (source) {
    case "import":
    case "programme":
      return "Added by the Uniklife team";
    case "community":
      return "Joined with the community";
    case "link":
      return "Joined via a link";
    case "invite":
      return addedByName ? `Invited by ${addedByName}` : "Invited";
    case "admin":
      return addedByName ? `Added by ${addedByName}` : "Added by an admin";
    default:
      return "";
  }
}

/**
 * Start a group.
 *
 * Only groups: a channel carries the platform's voice and 0173 refuses to
 * create one for anybody but staff, so offering the option here would be a
 * button that always fails.
 */
export async function createGroupConversation(input: {
  title: string;
  description?: string;
  memberIds?: string[];
}): Promise<{ id?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const title = input.title.trim();
  if (!title) return { error: "Give the group a name" };

  const { data, error } = await supabase.rpc("conversation_create", {
    p_kind: "group",
    p_title: title,
    p_description: input.description?.trim() || null,
    p_post_policy: "everyone",
    p_join_policy: "invite",
    p_community: null,
    p_programme: null,
    p_slug: null,
  });
  const res = rpcResult(data, error);
  if (!res.ok) return { error: res.error };
  const id = s(res.data?.id);
  if (!id) return { error: "Group created but could not be opened" };

  const others = (input.memberIds ?? []).filter(Boolean);
  if (others.length) {
    const add = await addConversationMembers(id, others, "invite");
    if (add.error) return { id, error: add.error };
  }
  return { id };
}

export async function addConversationMembers(
  conversationId: string,
  userIds: string[],
  source: JoinSource = "admin",
): Promise<{ added?: number; full?: boolean; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const ids = userIds.filter((u) => /^[0-9a-f-]{36}$/i.test(u));
  if (!ids.length) return { error: "Choose someone to add" };
  const { data, error } = await supabase.rpc("conversation_add_members", {
    p_conversation: conversationId,
    p_users: ids,
    p_source: source,
  });
  const res = rpcResult(data, error);
  if (!res.ok) return { error: res.error };
  return { added: n(res.data?.added), full: res.data?.full === true };
}

export async function removeConversationMember(
  conversationId: string,
  userId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("conversation_remove_member", {
    p_conversation: conversationId,
    p_user: userId,
  });
  const res = rpcResult(data, error);
  return { ok: res.ok, error: res.error };
}

export async function leaveConversation(
  conversationId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("conversation_leave", {
    p_conversation: conversationId,
  });
  const res = rpcResult(data, error);
  return { ok: res.ok, error: res.error };
}

export async function setConversationRole(
  conversationId: string,
  userId: string,
  role: ConvRole,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("conversation_set_role", {
    p_conversation: conversationId,
    p_user: userId,
    p_role: role,
  });
  const res = rpcResult(data, error);
  return { ok: res.ok, error: res.error };
}

/**
 * Mute, or unmute.
 *
 * A plain row update rather than an RPC: muting is a change to your own
 * membership and the p_part_update_peer policy already allows exactly that.
 */
export async function setConversationMuted(
  conversationId: string,
  mutedUntil: string | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { ok: false, error: "Sign in first" };
  const { error } = await supabase
    .from("conversation_participants")
    .update({ muted_until: mutedUntil })
    .eq("conversation_id", conversationId)
    .eq("user_id", uid);
  if (error) return { ok: false, error: error.message };
  patchConvMeta(conversationId, { mutedUntil });
  return { ok: true };
}

/** People to invite — the same search the new-message dialog uses. */
export async function searchPeople(
  term: string,
  opts?: { exclude?: string[]; limit?: number },
): Promise<{ id: string; name: string; handle?: string; company?: string; city?: string; avatarUrl?: string }[]> {
  if (!supabase) return [];
  const exclude = new Set(opts?.exclude ?? []);
  let query = supabase
    .from("profiles")
    .select("id, name, handle, company, city, avatar_url")
    .limit(opts?.limit ?? 20);
  const t = term.trim().replace(/[,()%]/g, " ").trim();
  if (t) query = query.or(`name.ilike.%${t}%,handle.ilike.%${t}%`);
  else query = query.order("trust_score", { ascending: false, nullsFirst: false });
  const { data } = await query;
  return (data ?? [])
    .map((raw) => {
      const r = raw as Row;
      return {
        id: s(r.id),
        name: s(r.name, "Member"),
        handle: s(r.handle) || undefined,
        company: s(r.company) || undefined,
        city: s(r.city) || undefined,
        avatarUrl: s(r.avatar_url) || undefined,
      };
    })
    .filter((p) => p.id && !exclude.has(p.id));
}

/**
 * Subscribe when the other party updates last_read_at (read receipts).
 *
 * Called when a thread is opened, so the same conversation-filtered channel
 * also carries that thread's live messages (INSERT) and soft deletes (UPDATE)
 * to the global message / delete handlers. Bounded to MAX_OPEN_THREADS
 * channels; the least recently opened is dropped beyond that.
 */
export function subscribePeerReadReceipts(
  conversationId: string,
  onPeerRead: (lastReadAt: string | null) => void,
): () => void {
  if (!supabase || !conversationId) return () => {};
  removeOpenThread(conversationId);
  const name = nextChannelName(`read-${conversationId.slice(0, 8)}`);
  const channel = supabase.channel(name);
  const filter = `conversation_id=eq.${conversationId}`;
  channel
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "conversation_participants", filter },
      (payload) => {
        void (async () => {
          const { data: auth } = await supabase!.auth.getUser();
          const uid = auth.user?.id;
          const row = payload.new as Row;
          if (!uid || s(row.user_id) === uid) return;
          onPeerRead(row.last_read_at ? s(row.last_read_at) : null);
        })();
      },
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter },
      (payload) => deliverMessage(toInsertPayload(payload.new as Row)),
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter },
      (payload) => {
        const handler = globalDelHandler;
        if (!handler) return;
        const n = payload.new as Row;
        const body = (n.body && typeof n.body === "object" ? n.body : {}) as Row;
        if (!isRowDeleted(n, body)) return;
        const id = s(n.id);
        if (!id) return;
        handler({ id, conversation_id: s(n.conversation_id), mode: "tombstone" });
      },
    )
    .subscribe();
  openThreadChannels.set(conversationId, channel);
  while (openThreadChannels.size > MAX_OPEN_THREADS) {
    const oldest = openThreadChannels.keys().next().value as string;
    removeOpenThread(oldest);
  }
  return () => {
    if (openThreadChannels.get(conversationId) === channel) removeOpenThread(conversationId);
    else hardRemoveChannel(channel);
  };
}

/** Upload a voice blob to storage; returns public URL.
    R2-only: routes through the `storage` gateway (category `messages`, → R2).
    No Supabase-bucket fallback — a gateway failure surfaces an error. */
export async function uploadChatAudio(
  blob: Blob,
  userId: string,
): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };
  void userId;
  const ext = blob.type.includes("mp4") || blob.type.includes("m4a") ? "m4a" : "webm";

  try {
    const fd = new FormData();
    fd.append("file", new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type || "audio/webm" }));
    fd.append("kind", "video");
    fd.append("category", "messages");
    fd.append("service", "chat-audio");
    const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
      "storage",
      { body: fd },
    );
    if (error) return { error: error.message || "Upload failed" };
    if (data?.url) return { url: data.url };
    return { error: data?.error || "Upload failed" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
}

/** Create or reuse a 1:1 conversation with peerUserId. */
export async function ensureDmConversation(peerUserId: string): Promise<{
  conversationId?: string;
  error?: string;
}> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to message" };
  if (peerUserId === uid) return { error: "Cannot message yourself" };
  if (!/^[0-9a-f-]{36}$/i.test(peerUserId)) {
    return { error: "Invalid user — open their Uniklife profile to message" };
  }

  // Preferred path: security-definer RPC (bypasses INSERT…RETURNING RLS trap)
  const { data: rpcId, error: rpcErr } = await supabase.rpc("create_or_get_dm", {
    peer_id: peerUserId,
  });
  if (!rpcErr && rpcId) {
    return { conversationId: s(rpcId) };
  }

  // Fallback: find existing DM client-side
  const { data: myParts } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", uid);
  const myConvIds = (myParts ?? []).map((p) => s((p as Row).conversation_id)).filter(Boolean);

  if (myConvIds.length) {
    const { data: peerParts } = await supabase
      .from("conversation_participants")
      .select("conversation_id, conversations!inner(kind)")
      .eq("user_id", peerUserId)
      .in("conversation_id", myConvIds)
      .is("left_at", null);
    const hit = (peerParts ?? []).find((p) => {
      const c = (p as Row).conversations as Row | null;
      return c && s(c.kind, "direct") === "direct";
    });
    if (hit) return { conversationId: s((hit as Row).conversation_id) };
  }

  // Fallback create: client-generated UUID + no RETURNING select
  // (INSERT…RETURNING fails RLS until you're a participant — proven on remote)
  const cid =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-xxxx-4xxx-yxxx-xxxxxxxxxxxx`.replace(/[xy]/g, (ch) => {
          const r = (Math.random() * 16) | 0;
          const v = ch === "x" ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });

  const { error: cErr } = await supabase.from("conversations").insert({
    id: cid,
    kind: "direct",
    last_message: "Start the conversation",
  });
  if (cErr) {
    return {
      error:
        rpcErr?.message ||
        cErr.message ||
        "Could not create chat",
    };
  }

  // Self first (required for peer insert policy)
  const { error: p1 } = await supabase.from("conversation_participants").insert({
    conversation_id: cid,
    user_id: uid,
    unread_count: 0,
  });
  if (p1) return { error: p1.message };

  const { error: p2 } = await supabase.from("conversation_participants").insert({
    conversation_id: cid,
    user_id: peerUserId,
    unread_count: 0,
  });
  if (p2) return { error: p2.message };

  return { conversationId: cid };
}

export async function findProfileByName(name: string): Promise<{
  profile?: {
    id: string;
    name: string;
    role: string;
    company: string;
    city: string;
    avatarUrl?: string;
  };
  error?: string;
}> {
  if (!supabase || !name.trim()) return { error: "Missing name" };
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, role, company, city, avatar_url")
    .ilike("name", name.trim())
    .limit(5);
  if (error) return { error: error.message };
  const exact = (data ?? []).find(
    (p) => s((p as Row).name).toLowerCase() === name.trim().toLowerCase(),
  );
  const row = (exact || (data ?? [])[0]) as Row | undefined;
  if (!row) return { error: "No Uniklife user with that name" };
  const av = s(row.avatar_url).trim();
  return {
    profile: {
      id: s(row.id),
      name: s(row.name),
      role: s(row.role),
      company: s(row.company),
      city: s(row.city),
      avatarUrl: av || undefined,
    },
  };
}

export async function findProfileById(id: string): Promise<{
  profile?: {
    id: string;
    name: string;
    role: string;
    company: string;
    city: string;
    avatarUrl?: string;
  };
}> {
  if (!supabase || !id) return {};
  const { data } = await supabase
    .from("profiles")
    .select("id, name, role, company, city, avatar_url")
    .eq("id", id)
    .maybeSingle();
  if (!data) return {};
  const row = data as Row;
  const av = s(row.avatar_url).trim();
  return {
    profile: {
      id: s(row.id),
      name: s(row.name),
      role: s(row.role),
      company: s(row.company),
      city: s(row.city),
      avatarUrl: av || undefined,
    },
  };
}

/** Persist a chat message (caller already applied optimistic UI). */
export async function insertMessageRemote(input: {
  conversationId: string;
  message: ChatMessage;
}): Promise<{ id?: string; createdAt?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to send" };
  if (!/^[0-9a-f-]{36}$/i.test(input.conversationId)) {
    return { error: "Chat is still opening — try again in a moment" };
  }

  const body = messageBody(input.message);
  const kind = input.message.kind || "text";

  // Preferred: security-definer RPC (stable under RLS)
  const { data: rpcRow, error: rpcErr } = await supabase.rpc("send_chat_message", {
    p_conversation_id: input.conversationId,
    p_kind: kind,
    p_body: body,
  });
  if (!rpcErr && rpcRow) {
    const row = (Array.isArray(rpcRow) ? rpcRow[0] : rpcRow) as Row;
    if (row?.id) {
      return { id: s(row.id), createdAt: s(row.created_at) };
    }
  }

  // Fallback direct insert + select (works once user is a participant)
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: input.conversationId,
      sender_id: uid,
      kind,
      body,
    })
    .select("id, created_at")
    .single();

  if (error || !data) {
    return { error: error?.message || rpcErr?.message || "Send failed" };
  }
  return { id: s((data as Row).id), createdAt: s((data as Row).created_at) };
}

/**
 * Soft-delete for everyone (WhatsApp / Hangouts style).
 * Keeps the row and sets deleted_at + body.deleted so peers see
 * “This message was deleted”. Falls back to hard DELETE if UPDATE is blocked
 * (migration 0066 not applied yet).
 */
/**
 * Delete this whole conversation for the signed-in user.
 *
 * There was previously no way to remove a thread at all: deleteMessageRemote()
 * takes a single message, and nothing took a conversation, so a chat stayed in the
 * list forever and its media stayed on R2 with it.
 *
 * Per-participant and reference counted server-side (migration 0085). My copy goes
 * immediately; the other person keeps theirs. Only when the last participant
 * leaves are the messages hard-deleted and their R2 objects queued for removal —
 * one tap must not erase history from someone who never agreed to it. `purged`
 * reports which of those happened so the UI can tell the truth about it.
 */
export async function deleteConversationRemote(
  conversationId: string,
): Promise<{ purged?: boolean; queued?: number; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return { error: "Invalid conversation" };

  const { data, error } = await supabase.rpc("delete_conversation_for_me", {
    p_conversation_id: conversationId,
  });
  if (error) {
    if (/not a participant/i.test(error.message)) return { error: "You are not in this chat" };
    return { error: error.message };
  }
  const res = (data ?? {}) as Record<string, unknown>;
  const purged = res.purged === true;
  const queued = Number(res.queued ?? 0) || 0;

  // Best-effort sweep. Not awaited for correctness: the URLs are durably queued,
  // so a failure here costs nothing and the next sweep clears them. Never block
  // the UI on object storage.
  if (purged && queued > 0) void purgeOrphanedMedia();

  return { purged, queued };
}

/** Nudge the storage gateway to delete media nothing references any more. */
export async function purgeOrphanedMedia(): Promise<{ deleted?: number; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  try {
    const { data, error } = await supabase.functions.invoke("storage", {
      body: { action: "gc", limit: 40 },
    });
    if (error) return { error: error.message };
    return { deleted: Number((data as Record<string, unknown>)?.deleted ?? 0) || 0 };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Sweep failed" };
  }
}

/**
 * Upload a picked photo or document to R2 and post it into the chat.
 *
 * Uses the same multipart gateway call as post media — R2-only, no Supabase
 * Storage fallback. Returns the error instead of throwing so the composer can
 * surface it without losing the draft.
 */
export async function sendChatAttachment(
  conversationId: string,
  file: File,
  caption?: string,
): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const isImage = file.type.startsWith("image/");
  // 25 MB: R2 costs money and a chat is not a file server.
  if (file.size > 25 * 1024 * 1024) return { error: "Attachments are capped at 25 MB." };

  let url = "";
  try {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", isImage ? "image" : "doc");
    fd.append("service", "messages");
    const { data, error } = await supabase.functions.invoke("storage", { body: fd });
    if (error) return { error: error.message };
    url = String((data as Record<string, unknown>)?.url ?? "");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
  if (!url) return { error: "Upload failed" };

  // Intrinsic size for images so the bubble reserves its box and the thread does
  // not reflow as pictures load.
  let width: number | null = null;
  let height: number | null = null;
  if (isImage) {
    const dims = await imageDimensions(file).catch(() => null);
    if (dims) { width = dims.w; height = dims.h; }
  }

  // insertMessageRemote serialises the body from the message itself (messageBody),
  // so the shape is declared once in the type rather than twice here.
  const message: ChatMessage = isImage
    ? {
        id: `local_${Date.now()}`,
        from: "me",
        kind: "image",
        mediaUrl: url,
        mediaWidth: width ?? undefined,
        mediaHeight: height ?? undefined,
        fileName: file.name || "Photo",
        text: caption?.trim() || undefined,
        time: "now",
      }
    : {
        id: `local_${Date.now()}`,
        from: "me",
        kind: "file",
        mediaUrl: url,
        fileName: file.name || "File",
        fileSize: file.size,
        mimeType: file.type || undefined,
        text: caption?.trim() || undefined,
        time: "now",
      };
  const res = await insertMessageRemote({ conversationId, message });
  if (res.error) return { url, error: res.error };
  return { url };
}

/** Natural pixel size of an image File, via an object URL that is always revoked. */
function imageDimensions(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image"));
    };
    img.src = url;
  });
}
export async function deleteMessageRemote(
  messageId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return { ok: true }; // optimistic-only bubble

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("messages")
    .update({
      deleted_at: now,
      body: { deleted: true },
    })
    .eq("id", messageId)
    .select("id");

  if (!error && data && data.length > 0) return { ok: true };

  // Fallback: hard delete (pre-0066 environments without UPDATE policy).
  const hard = await supabase
    .from("messages")
    .delete()
    .eq("id", messageId)
    .select("id");
  if (hard.error) return { ok: false, error: hard.error.message || error?.message };
  if (!hard.data || hard.data.length === 0) {
    return { ok: false, error: "You can only delete your own messages" };
  }
  return { ok: true };
}

/**
 * Re-point a conversation's inbox preview at whatever message is now last.
 * Without this the deleted text keeps showing in the conversation list even
 * though the message itself is gone.
 */
export async function refreshConversationPreview(conversationId: string): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase
    .from("messages")
    .select("kind, body, created_at, deleted_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(1);
  const last = (data ?? [])[0] as Row | undefined;
  const body = (last?.body && typeof last.body === "object" ? last.body : {}) as Row;
  const preview = last
    ? bodyPreview(s(last.kind, "text"), body, isRowDeleted(last, body))
    : "";
  await supabase
    .from("conversations")
    .update({
      last_message: preview.slice(0, 280),
      last_message_at: last ? s(last.created_at) : null,
    })
    .eq("id", conversationId);
}

export type MessageInsertPayload = {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: string;
  body: Record<string, unknown>;
  created_at: string;
};

export type MessageDeleteEvent = {
  id: string;
  conversation_id: string;
  /** Soft-delete → show tombstone. Hard-delete → remove row. */
  mode: "tombstone" | "remove";
};

/**
 * Realtime channel helper.
 * Never reuse a name after subscribe() — supabase-js returns the old channel and
 * throws if you call .on() again. Always use a unique name + drop the prior instance.
 */
type RealtimeChannel = ReturnType<NonNullable<typeof supabase>["channel"]>;

/*
 * Scaling rule: no realtime subscription here is platform-wide. Every channel
 * carries a server-side filter scoped to the signed-in member or to a thread
 * they have open, so one message does not wake every connected client.
 *
 *  - inbox channel: conversation_participants filtered by user_id. The 0181
 *    trigger bumps unread_count on each incoming message, so this is the
 *    "something new in conversation X" signal; new rows are then fetched for
 *    that conversation only (catch-up) and fed to the message handler.
 *  - open-thread channels: messages filtered by conversation_id, for the
 *    conversations opened via subscribePeerReadReceipts (bounded, LRU).
 *  - reactions: message_reactions filtered by message_id=in.(visible ids).
 */
let globalMsgsHandler: ((row: MessageInsertPayload) => void) | null = null;
let globalConvListHandler: (() => void) | null = null;
let globalDelHandler: ((row: MessageDeleteEvent) => void) | null = null;
let inboxChannel: RealtimeChannel | null = null;
let inboxStarting: Promise<void> | null = null;
/** Bumped on reset so a slow async start does not resurrect a torn-down bus. */
let inboxGeneration = 0;
/** Per conversation: newest created_at already delivered to the handler. */
const convWatermark = new Map<string, string>();
/** Lower bound for catch-up of conversations not yet seen (2 min clock-skew margin). */
let inboxOpenedAt = "";
const catchUpTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** Conversations with a live, conversation-filtered channel (LRU order). */
const MAX_OPEN_THREADS = 4;
const openThreadChannels = new Map<string, RealtimeChannel>();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}
let channelSeq = 0;

function nextChannelName(prefix: string): string {
  channelSeq += 1;
  return `${prefix}-${channelSeq}-${Date.now().toString(36)}`;
}

function hardRemoveChannel(ch: RealtimeChannel | null) {
  if (!ch || !supabase) return;
  try {
    void supabase.removeChannel(ch);
  } catch {
    /* already closed */
  }
}

/** Subscribe to new messages (optionally scoped to one conversation). */
/* ------------------------------------------------------------- reactions ---
   A room needs a way to answer without speaking. Fifty "👍" messages is not a
   conversation, it is a conversation buried.

   Reading and REACTING are different rights from POSTING, which is the whole
   point of a channel: 0191's policies ask can_access_conversation, not
   can_post_in_conversation, so a member who may only read an announcement can
   still applaud it. */

/** Every reaction on a page of messages, grouped per message. */
export async function loadMessageReactions(
  messageIds: string[],
  myUserId?: string | null,
): Promise<Map<string, MessageReaction[]>> {
  const out = new Map<string, MessageReaction[]>();
  if (!supabase || !messageIds.length) return out;
  rememberReactionIds(messageIds.slice(0, MAX_REACTION_FILTER_IDS));

  const { data, error } = await supabase
    .from("message_reactions")
    .select("message_id, user_id, emoji")
    .in("message_id", messageIds.slice(0, 500));
  if (error || !data) return out;

  /* Grouped here rather than in the database: the rows are small, the page is
     bounded by what is on screen, and a view would have to be maintained. */
  const byMessage = new Map<string, Map<string, { count: number; mine: boolean }>>();
  for (const row of data) {
    const mid = s(row.message_id);
    const emoji = s(row.emoji);
    if (!mid || !emoji) continue;
    let group = byMessage.get(mid);
    if (!group) byMessage.set(mid, (group = new Map()));
    const cur = group.get(emoji) ?? { count: 0, mine: false };
    cur.count += 1;
    if (myUserId && s(row.user_id) === myUserId) cur.mine = true;
    group.set(emoji, cur);
  }
  for (const [mid, group] of byMessage) {
    out.set(
      mid,
      [...group.entries()]
        .map(([emoji, v]) => ({ emoji, count: v.count, mine: v.mine }))
        /* Most-used first, then alphabetical, so the row does not reshuffle
           under a thumb every time somebody reacts. */
        .sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji)),
    );
  }
  return out;
}

/**
 * Add or remove my reaction. Returns what the row should now look like, so the
 * caller can paint it before the round trip.
 */
export async function toggleMessageReaction(
  messageId: string,
  emoji: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { ok: false, error: "Sign in to react" };

  const { data: existing } = await supabase
    .from("message_reactions")
    .select("message_id")
    .eq("message_id", messageId)
    .eq("user_id", uid)
    .eq("emoji", emoji)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("message_reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", uid)
      .eq("emoji", emoji);
    return error ? { ok: false, error: error.message } : { ok: true };
  }

  const { error } = await supabase
    .from("message_reactions")
    .insert({ message_id: messageId, user_id: uid, emoji });
  return error ? { ok: false, error: error.message } : { ok: true };
}

/* Message ids the open thread(s) are showing — fed by loadMessageReactions. */
const MAX_REACTION_FILTER_IDS = 100; // realtime "in" filter limit
let reactionWatchIds: string[] = [];
const reactionHandlers = new Set<(messageId: string) => void>();
let reactionChannel: RealtimeChannel | null = null;
let reactionChannelKey = "";

function rememberReactionIds(ids: string[]) {
  if (!ids.length) return;
  const merged = [...reactionWatchIds.filter((id) => !ids.includes(id)), ...ids];
  reactionWatchIds = merged.slice(-MAX_REACTION_FILTER_IDS);
  syncReactionChannel();
}

function syncReactionChannel() {
  const ids = reactionHandlers.size ? reactionWatchIds.filter((id) => isUuid(id)) : [];
  const key = ids.join(",");
  if (key === reactionChannelKey) return;
  hardRemoveChannel(reactionChannel);
  reactionChannel = null;
  reactionChannelKey = key;
  if (!ids.length || !supabase) return;
  const channel = supabase.channel(nextChannelName("msg-reactions"));
  /* INSERT only: Postgres Changes cannot filter DELETE events, so a peer
     removing a reaction shows on the next thread load / own refresh. */
  channel.on(
    "postgres_changes",
    {
      event: "INSERT",
      schema: "public",
      table: "message_reactions",
      filter: `message_id=in.(${key})`,
    },
    (payload) => {
      const mid = s((payload.new as Row)?.message_id);
      if (!mid) return;
      for (const h of reactionHandlers) h(mid);
    },
  );
  channel.subscribe();
  reactionChannel = channel;
}

/**
 * Watch reactions while a thread is open.
 *
 * Filtered to the message ids the thread has loaded reactions for (the last
 * 100), rather than the whole table — message_reactions has no conversation
 * column. The filter follows loadMessageReactions automatically.
 */
export function subscribeToMessageReactions(onChange: (messageId: string) => void): () => void {
  if (!supabase) return () => {};
  reactionHandlers.add(onChange);
  syncReactionChannel();
  return () => {
    reactionHandlers.delete(onChange);
    syncReactionChannel();
  };
}

function toInsertPayload(n: Row): MessageInsertPayload {
  return {
    id: s(n.id),
    conversation_id: s(n.conversation_id),
    sender_id: s(n.sender_id),
    kind: s(n.kind, "text"),
    body: (n.body && typeof n.body === "object" ? n.body : {}) as Record<string, unknown>,
    created_at: s(n.created_at),
  };
}

function deliverMessage(row: MessageInsertPayload) {
  const prev = convWatermark.get(row.conversation_id);
  if (row.created_at && (!prev || row.created_at > prev)) {
    convWatermark.set(row.conversation_id, row.created_at);
  }
  globalMsgsHandler?.(row);
}

/** Fetch rows newer than the watermark for ONE conversation (inbox signal). */
async function catchUpConversation(conversationId: string) {
  if (!supabase || !globalMsgsHandler || !isUuid(conversationId)) return;
  // An open thread already streams its own inserts.
  if (openThreadChannels.has(conversationId)) return;
  const since = convWatermark.get(conversationId) ?? inboxOpenedAt;
  let q = supabase
    .from("messages")
    .select("id, conversation_id, sender_id, kind, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(50);
  if (since) q = q.gt("created_at", since);
  const { data, error } = await q;
  if (error || !data) return;
  for (const r of data as Row[]) deliverMessage(toInsertPayload(r));
}

function scheduleCatchUp(conversationId: string) {
  if (!conversationId) return;
  const prev = catchUpTimers.get(conversationId);
  if (prev) clearTimeout(prev);
  catchUpTimers.set(
    conversationId,
    setTimeout(() => {
      catchUpTimers.delete(conversationId);
      void catchUpConversation(conversationId);
    }, 150),
  );
}

/** One user-filtered conversation_participants channel per client. */
function ensureInboxChannel(): Promise<void> {
  if (inboxChannel) return Promise.resolve();
  if (inboxStarting) return inboxStarting;
  const gen = inboxGeneration;
  inboxStarting = (async () => {
    const client = supabase;
    if (!client) return;
    const { data } = await client.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid || gen !== inboxGeneration || inboxChannel) return;
    if (!globalMsgsHandler && !globalConvListHandler) return;
    inboxOpenedAt = new Date(Date.now() - 120_000).toISOString();
    const filter = `user_id=eq.${uid}`;
    const onRow = (payload: { new?: unknown; old?: unknown }) => {
      const fresh = payload.new as Row | undefined;
      const row = (fresh && Object.keys(fresh).length ? fresh : (payload.old as Row | undefined)) ?? {};
      globalConvListHandler?.();
      scheduleCatchUp(s(row.conversation_id));
    };
    const channel = client.channel(nextChannelName(`inbox-${uid.slice(0, 8)}`));
    for (const event of ["INSERT", "UPDATE", "DELETE"] as const) {
      channel.on(
        "postgres_changes",
        { event, schema: "public", table: "conversation_participants", filter },
        onRow,
      );
    }
    channel.subscribe();
    inboxChannel = channel;
  })()
    .catch(() => {
      /* offline — next hydrate retries */
    })
    .finally(() => {
      inboxStarting = null;
    });
  return inboxStarting;
}

function releaseInboxIfIdle() {
  if (globalMsgsHandler || globalConvListHandler) return;
  hardRemoveChannel(inboxChannel);
  inboxChannel = null;
}

function removeOpenThread(conversationId: string) {
  const ch = openThreadChannels.get(conversationId);
  if (!ch) return;
  openThreadChannels.delete(conversationId);
  hardRemoveChannel(ch);
}

export function subscribeToMessages(
  onInsert: (row: MessageInsertPayload) => void,
  conversationId?: string,
): () => void {
  if (!supabase) return () => {};

  // Scoped conversation: always a fresh unique channel (short-lived)
  if (conversationId) {
    const name = nextChannelName(`msgs-${conversationId.slice(0, 8)}`);
    const channel = supabase.channel(name);
    channel.on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => onInsert(toInsertPayload(payload.new as Row)),
    );
    channel.subscribe();
    return () => hardRemoveChannel(channel);
  }

  // Global bus: user-scoped inbox signal + per-conversation catch-up.
  globalMsgsHandler = onInsert;
  void ensureInboxChannel();
  return () => {
    if (globalMsgsHandler === onInsert) {
      globalMsgsHandler = null;
      releaseInboxIfIdle();
    }
  };
}

/**
 * Soft-delete (UPDATE → tombstone) and hard-delete events so peers update live.
 *
 * Delivered only for conversations open in this client (conversation-filtered
 * channels). Postgres Changes cannot filter DELETE, so hard deletes by a peer
 * appear when the thread is next loaded rather than live.
 */
export function subscribeToMessageDeletes(
  onDelete: (row: MessageDeleteEvent) => void,
): () => void {
  if (!supabase) return () => {};
  globalDelHandler = onDelete;
  return () => {
    if (globalDelHandler === onDelete) globalDelHandler = null;
  };
}

/** Force-close the global message bus (auth logout / full rehydrate). */
export function resetMessageSubscriptions() {
  inboxGeneration += 1;
  hardRemoveChannel(inboxChannel);
  inboxChannel = null;
  inboxStarting = null;
  globalMsgsHandler = null;
  globalDelHandler = null;
  globalConvListHandler = null;
  for (const id of [...openThreadChannels.keys()]) removeOpenThread(id);
  for (const tm of catchUpTimers.values()) clearTimeout(tm);
  catchUpTimers.clear();
  convWatermark.clear();
  reactionWatchIds = [];
  syncReactionChannel();
  /* The room shapes belong to the signed-in member — another account must not
     inherit "you are an admin here" from the last one. */
  resetConvMeta();
}

/**
 * Inbox list changes (new thread, unread bump, read, left). Driven by the
 * member's own conversation_participants rows — the 0181 trigger bumps
 * unread_count for every incoming message, which is the list's signal.
 */
export function subscribeToConversationList(onChange: () => void): () => void {
  if (!supabase) return () => {};
  globalConvListHandler = onChange;
  void ensureInboxChannel();
  return () => {
    if (globalConvListHandler === onChange) {
      globalConvListHandler = null;
      releaseInboxIfIdle();
    }
  };
}

export function previewFromMessage(msg: ChatMessage): string {
  return bodyPreview(msg.kind, messageBody(msg) as Row);
}
