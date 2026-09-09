"use client";

/**
 * Real-time 1:1 messaging — Supabase messages + Realtime (WhatsApp-style).
 * Optimistic send, live insert fan-out, conversation list sync.
 */

import type { ChatMessage, Person } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type LiveConv = {
  id: string;
  peer: Person & { id: string };
  last: string;
  time: string;
  unread: number;
  lastMessageAt: string | null;
  /**
   * Set when this thread belongs to a business (conversations.business_id).
   *
   * Drives the Personal / Business split, and the byline: a customer sees the
   * company, not whichever manager happened to reply.
   */
  businessId?: string | null;
  business?: { id: string; name: string; slug?: string; logoUrl?: string } | null;
  /** True when I am on the business side of this thread — I manage it. */
  iAmBusiness?: boolean;
};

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

function bodyPreview(kind: string, body: Row, deleted?: boolean): string {
  if (deleted || body.deleted === true) return "This message was deleted";
  if (kind === "text") {
    if (s(body.audio_url)) return "🎤 Voice message";
    return s(body.text, "");
  }
  if (kind === "quote") return `Quotation ${s(body.ref)}`;
  if (kind === "invoice") return `Invoice ${s(body.ref)}`;
  if (kind === "meeting") return `Meeting · ${s(body.title)}`;
  if (kind === "product") return `Product · ${s(body.title)}`;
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
    case "quote":
      return {
        ...base,
        kind: "quote",
        ref: s(body.ref),
        item: s(body.item),
        terms: s(body.terms),
        total: s(body.total),
        lead: s(body.lead),
        quoteId: s(body.quote_id) || undefined,
        rfqId: s(body.rfq_id) || undefined,
      };
    case "invoice":
      return {
        ...base,
        kind: "invoice",
        ref: s(body.ref),
        item: s(body.item),
        total: s(body.total),
        due: s(body.due),
      };
    case "meeting":
      return {
        ...base,
        kind: "meeting",
        title: s(body.title),
        when: s(body.when),
        mode: s(body.mode),
      };
    case "product":
      return {
        ...base,
        kind: "product",
        title: s(body.title),
        price: s(body.price),
        seller: s(body.seller),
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
    case "quote":
      return { ref: msg.ref, item: msg.item, terms: msg.terms, total: msg.total, lead: msg.lead };
    case "invoice":
      return { ref: msg.ref, item: msg.item, total: msg.total, due: msg.due };
    case "meeting":
      return { title: msg.title, when: msg.when, mode: msg.mode };
    case "product":
      return { title: msg.title, price: msg.price, seller: msg.seller };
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

  const { data: parts, error } = await supabase
    .from("conversation_participants")
    .select(
      "conversation_id, unread_count, conversation:conversations(id, last_message, last_message_at, is_group, title, business_id, business:businesses(id, name, slug, logo_url))",
    )
    .eq("user_id", uid);
  if (error) return { convs: [], error: error.message };

  const convIds = (parts ?? [])
    .map((p) => s((p as Row).conversation_id))
    .filter(Boolean);
  if (!convIds.length) return { convs: [] };

  /**
   * Businesses I manage — needed to tell which side of a business thread I am on.
   * A manager should see the customer; the customer should see the company.
   */
  const [{ data: owned }, { data: memberOf }] = await Promise.all([
    supabase.from("businesses").select("id").eq("owner_id", uid),
    supabase
      .from("business_members")
      .select("business_id")
      .eq("user_id", uid)
      .eq("status", "active")
      .in("role", ["owner", "co_owner", "admin", "manager"]),
  ]);
  const myBizIds = new Set<string>(
    [
      ...(owned ?? []).map((r) => s((r as Row).id)),
      ...(memberOf ?? []).map((r) => s((r as Row).business_id)),
    ].filter(Boolean),
  );

  // Peers in each conversation
  const { data: allParts } = await supabase
    .from("conversation_participants")
    .select("conversation_id, user_id")
    .in("conversation_id", convIds);

  const peerIdByConv = new Map<string, string>();
  for (const raw of allParts ?? []) {
    const r = raw as Row;
    const cid = s(r.conversation_id);
    const u = s(r.user_id);
    if (u && u !== uid) peerIdByConv.set(cid, u);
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
    const peerId = peerIdByConv.get(id) || "";
    const pr = peerId ? profileMap.get(peerId) : undefined;
    const peerAvatar = s(pr?.avatar_url).trim();

    const bizRaw = (c.business ?? null) as Row | null;
    const bizId = s(c.business_id) || null;
    const iAmBusiness = !!bizId && myBizIds.has(bizId);
    const biz =
      bizId && bizRaw
        ? {
            id: bizId,
            name: s(bizRaw.name, "Business"),
            slug: s(bizRaw.slug) || undefined,
            logoUrl: s(bizRaw.logo_url) || undefined,
          }
        : null;

    const peer: Person & { id: string } = {
      id: peerId,
      // Customer side of a business thread: the company is the counterparty.
      name: biz && !iAmBusiness ? biz.name : s(pr?.name, s(c.title, "Chat")),
      role: s(pr?.role),
      company: s(pr?.company),
      city: s(pr?.city),
      verified: pr?.verified === true,
      trust: n(pr?.trust_score) || undefined,
      avatarUrl:
        biz && !iAmBusiness ? biz.logoUrl || undefined : peerAvatar || undefined,
    };
    convs.push({
      id,
      peer,
      businessId: bizId,
      business: biz,
      iAmBusiness,
      last: s(c.last_message, "Start the conversation"),
      time: clockFromIso(s(c.last_message_at)) || "",
      unread: n(r.unread_count),
      lastMessageAt: c.last_message_at ? s(c.last_message_at) : null,
    });
  }

  /**
   * Drop threads nobody has ever spoken in.
   *
   * Both create paths write the conversation row the moment a chat is opened —
   * tapping "Message this business" is enough — so an enquiry that was opened
   * and abandoned sat in the inbox forever showing "Start the conversation".
   * Next to a real thread with the same person it read as a duplicate of it.
   *
   * The row is only hidden, never deleted: the first message brings it back,
   * and the thread stays reachable by id (which is where the opener already is).
   */
  const visible = convs.filter((c) => c.lastMessageAt || c.id === opts?.keepId);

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
    .eq("conversation_id", conversationId);
  const peer = (parts ?? []).find((p) => s((p as Row).user_id) !== uid) as
    | Row
    | undefined;
  return peer?.last_read_at ? s(peer.last_read_at) : null;
}

/** Subscribe when the other party updates last_read_at (read receipts). */
export function subscribePeerReadReceipts(
  conversationId: string,
  onPeerRead: (lastReadAt: string | null) => void,
): () => void {
  if (!supabase || !conversationId) return () => {};
  const name = nextChannelName(`read-${conversationId.slice(0, 8)}`);
  const channel = supabase.channel(name);
  channel
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "conversation_participants",
        filter: `conversation_id=eq.${conversationId}`,
      },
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
    .subscribe();
  return () => hardRemoveChannel(channel);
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
      .select("conversation_id, conversations!inner(is_group)")
      .eq("user_id", peerUserId)
      .in("conversation_id", myConvIds);
    const hit = (peerParts ?? []).find((p) => {
      const c = (p as Row).conversations as Row | null;
      return c && c.is_group !== true;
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
    is_group: false,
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

let globalMsgsChannel: RealtimeChannel | null = null;
let globalMsgsHandler: ((row: MessageInsertPayload) => void) | null = null;
let globalConvListChannel: RealtimeChannel | null = null;
let globalConvListHandler: (() => void) | null = null;
let globalDelChannel: RealtimeChannel | null = null;
let globalDelHandler: ((row: MessageDeleteEvent) => void) | null = null;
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
      (payload) => {
        const n = payload.new as Row;
        onInsert({
          id: s(n.id),
          conversation_id: s(n.conversation_id),
          sender_id: s(n.sender_id),
          kind: s(n.kind, "text"),
          body: (n.body && typeof n.body === "object" ? n.body : {}) as Record<string, unknown>,
          created_at: s(n.created_at),
        });
      },
    );
    channel.subscribe();
    return () => hardRemoveChannel(channel);
  }

  // Global bus: swap handler if already live — never re-bind .on() after subscribe
  globalMsgsHandler = onInsert;
  if (globalMsgsChannel) {
    return () => {
      if (globalMsgsHandler === onInsert) globalMsgsHandler = null;
    };
  }

  hardRemoveChannel(globalMsgsChannel);
  const channel = supabase.channel(nextChannelName("msgs-all"));
  channel.on(
    "postgres_changes",
    {
      event: "INSERT",
      schema: "public",
      table: "messages",
    },
    (payload) => {
      const handler = globalMsgsHandler;
      if (!handler) return;
      const n = payload.new as Row;
      handler({
        id: s(n.id),
        conversation_id: s(n.conversation_id),
        sender_id: s(n.sender_id),
        kind: s(n.kind, "text"),
        body: (n.body && typeof n.body === "object" ? n.body : {}) as Record<string, unknown>,
        created_at: s(n.created_at),
      });
    },
  );
  channel.subscribe();
  globalMsgsChannel = channel;

  return () => {
    if (globalMsgsHandler === onInsert) globalMsgsHandler = null;
    // Only tear down the bus when explicitly closed by messaging teardown
    if (globalMsgsChannel === channel) {
      hardRemoveChannel(channel);
      globalMsgsChannel = null;
    }
  };
}

/**
 * Subscribe to soft-delete (UPDATE) and hard-delete (DELETE) so peers update
 * live. Soft-delete shows “This message was deleted”; hard-delete removes it.
 */
export function subscribeToMessageDeletes(
  onDelete: (row: MessageDeleteEvent) => void,
): () => void {
  if (!supabase) return () => {};
  globalDelHandler = onDelete;
  if (globalDelChannel) {
    return () => {
      if (globalDelHandler === onDelete) globalDelHandler = null;
    };
  }
  const channel = supabase.channel(nextChannelName("msgs-del"));
  channel.on(
    "postgres_changes",
    { event: "DELETE", schema: "public", table: "messages" },
    (payload) => {
      const handler = globalDelHandler;
      if (!handler) return;
      const o = payload.old as Row;
      const id = s(o.id);
      if (!id) return;
      handler({ id, conversation_id: s(o.conversation_id), mode: "remove" });
    },
  );
  channel.on(
    "postgres_changes",
    { event: "UPDATE", schema: "public", table: "messages" },
    (payload) => {
      const handler = globalDelHandler;
      if (!handler) return;
      const n = payload.new as Row;
      const body = (n.body && typeof n.body === "object" ? n.body : {}) as Row;
      if (!isRowDeleted(n, body)) return;
      const id = s(n.id);
      if (!id) return;
      handler({
        id,
        conversation_id: s(n.conversation_id),
        mode: "tombstone",
      });
    },
  );
  channel.subscribe();
  globalDelChannel = channel;
  return () => {
    if (globalDelHandler === onDelete) globalDelHandler = null;
    if (globalDelChannel === channel) {
      hardRemoveChannel(channel);
      globalDelChannel = null;
    }
  };
}

/** Force-close the global message bus (auth logout / full rehydrate). */
export function resetMessageSubscriptions() {
  hardRemoveChannel(globalMsgsChannel);
  globalMsgsChannel = null;
  globalMsgsHandler = null;
  hardRemoveChannel(globalDelChannel);
  globalDelChannel = null;
  globalDelHandler = null;
  hardRemoveChannel(globalConvListChannel);
  globalConvListChannel = null;
  globalConvListHandler = null;
}

export function subscribeToConversationList(onChange: () => void): () => void {
  if (!supabase) return () => {};

  globalConvListHandler = onChange;
  if (globalConvListChannel) {
    return () => {
      if (globalConvListHandler === onChange) globalConvListHandler = null;
    };
  }

  const channel = supabase.channel(nextChannelName("conv-list"));
  channel
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "conversations" },
      () => globalConvListHandler?.(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "conversation_participants" },
      () => globalConvListHandler?.(),
    );
  channel.subscribe();
  globalConvListChannel = channel;

  return () => {
    if (globalConvListHandler === onChange) globalConvListHandler = null;
    if (globalConvListChannel === channel) {
      hardRemoveChannel(channel);
      globalConvListChannel = null;
    }
  };
}

export function previewFromMessage(msg: ChatMessage): string {
  return bodyPreview(msg.kind, messageBody(msg) as Row);
}
