/**
 * Messaging — web `src/lib/chat.ts` parity for React Native.
 */
import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import { uploadFileViaGateway } from "@/lib/storage-upload";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type ChatPeer = {
  id: string;
  name: string;
  role?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  verified?: boolean;
  trust?: number;
};

export type LiveConv = {
  id: string;
  peer: ChatPeer;
  last: string;
  time: string;
  unread: number;
  lastMessageAt: string | null;
  isGroup?: boolean;
  title?: string;
  /**
   * Set when this thread belongs to a business (conversations.business_id).
   *
   * Drives the Personal / Business split in the messages list, and the byline:
   * a customer sees the company, not whichever manager happened to reply.
   */
  businessId?: string | null;
  business?: { id: string; name: string; slug?: string; logoUrl?: string } | null;
  /** True when I am on the business side of this thread — I manage it. */
  iAmBusiness?: boolean;
};

export type ChatMsgKind =
  | "text"
  | "quote"
  | "invoice"
  | "meeting"
  | "product"
  | "card"
  | "location"
  | "ai";

export type ChatMsg = {
  id: string;
  from: "me" | "them";
  kind: ChatMsgKind;
  text?: string;
  time: string;
  createdAt?: string;
  senderId?: string;
  status?: "sending" | "sent" | "delivered" | "read" | "failed";
  /** Soft-deleted — show “This message was deleted”. */
  deleted?: boolean;
  audioUrl?: string;
  durationSec?: number;
  // rich kinds
  ref?: string;
  item?: string;
  terms?: string;
  total?: string;
  lead?: string;
  title?: string;
  when?: string;
  mode?: string;
  place?: string;
  city?: string;
  price?: string;
  seller?: string;
  name?: string;
  company?: string;
  role?: string;
  quoteId?: string;
  rfqId?: string;
};

export function clockFromIso(iso?: string | null): string {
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
    if (diff < 86_400_000 * 7) {
      return d.toLocaleDateString([], { weekday: "short" });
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
  if (kind === "ai") return "AI note";
  return "Message";
}

function isRowDeleted(row: Row, body: Row): boolean {
  return !!row.deleted_at || body.deleted === true;
}

export function mapDbMessage(row: Row, myUserId: string): ChatMsg {
  const kind = (s(row.kind, "text") || "text") as ChatMsgKind;
  const body = (row.body && typeof row.body === "object" ? row.body : {}) as Row;
  const from: "me" | "them" = s(row.sender_id) === myUserId ? "me" : "them";
  const time = clockFromIso(s(row.created_at)) || "now";
  const base = {
    id: s(row.id),
    from,
    kind,
    time,
    status: "sent" as const,
    senderId: s(row.sender_id) || undefined,
    createdAt: s(row.created_at) || undefined,
  };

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
        ref: s(body.ref),
        item: s(body.item),
        total: s(body.total),
      };
    case "meeting":
      return {
        ...base,
        title: s(body.title),
        when: s(body.when),
        mode: s(body.mode),
      };
    case "product":
      return {
        ...base,
        title: s(body.title),
        price: s(body.price),
        seller: s(body.seller),
      };
    case "card":
      return {
        ...base,
        name: s(body.name),
        company: s(body.company),
        role: s(body.role),
      };
    case "location":
      return {
        ...base,
        place: s(body.place),
        city: s(body.city),
      };
    case "ai":
      return { ...base, text: s(body.text) };
    default: {
      const audioUrl = s(body.audio_url) || undefined;
      return {
        ...base,
        kind: "text",
        text: s(body.text) || (audioUrl ? "Voice message" : ""),
        audioUrl,
        durationSec: n(body.duration_sec) || undefined,
      };
    }
  }
}

export async function loadMyConversations(): Promise<{
  convs: LiveConv[];
  error?: string;
}> {
  if (!supabase) return { convs: [], error: "Cloud is offline" };
  const uid = await currentUserId();
  if (!uid) return { convs: [] };

  const { data: parts, error } = await supabase
    .from("conversation_participants")
    .select(
      "conversation_id, unread_count, conversation:conversations(id, last_message, last_message_at, is_group, title, business_id, business:businesses(id, name, slug, logo_url, owner_id))",
    )
    .eq("user_id", uid);
  if (error) return { convs: [], error: error.message };

  const convIds = (parts ?? []).map((p) => s((p as Row).conversation_id)).filter(Boolean);
  if (!convIds.length) return { convs: [] };

  /**
   * Businesses I manage — needed to tell which side of a business thread I am on.
   * Owner rows and manager-grade membership rows, in one pair of reads.
   */
  const [{ data: owned }, { data: member }] = await Promise.all([
    supabase.from("businesses").select("id").eq("owner_id", uid),
    supabase
      .from("business_members")
      .select("business_id")
      .eq("user_id", uid)
      .eq("status", "active")
      .in("role", ["owner", "co_owner", "admin", "manager"]),
  ]);
  const myBizIds = new Set<string>([
    ...(owned ?? []).map((r) => s((r as Row).id)),
    ...(member ?? []).map((r) => s((r as Row).business_id)),
  ].filter(Boolean));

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

    /**
     * Business threads have two sides, and each side wants to see the OTHER one.
     *
     * A customer should see the company; the company's staff should see the
     * customer. myBizIds is the set of businesses I manage, so if this thread
     * belongs to one of them I am the business side and keep the human peer.
     */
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
    const lastBody =
      typeof c.last_message === "string"
        ? c.last_message
        : bodyPreview("text", {});
    convs.push({
      id,
      businessId: bizId,
      business: biz,
      iAmBusiness,
      peer: {
        id: peerId,
        // Customer side of a business thread: the company is the counterparty.
        name: biz && !iAmBusiness ? biz.name : s(pr?.name, s(c.title, "Chat")),
        role: s(pr?.role) || undefined,
        company: s(pr?.company) || undefined,
        city: s(pr?.city) || undefined,
        verified: pr?.verified === true,
        trust: n(pr?.trust_score) || undefined,
        avatarUrl:
          biz && !iAmBusiness ? biz.logoUrl || undefined : peerAvatar || undefined,
      },
      last: lastBody || "Start the conversation",
      time: clockFromIso(s(c.last_message_at)) || "",
      unread: n(r.unread_count),
      lastMessageAt: c.last_message_at ? s(c.last_message_at) : null,
      isGroup: c.is_group === true,
      title: s(c.title) || undefined,
    });
  }

  convs.sort((a, b) => {
    const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return tb - ta;
  });

  return { convs };
}

export async function loadMessages(
  conversationId: string,
  myUserId: string,
  limit = 100,
): Promise<{ messages: ChatMsg[]; error?: string }> {
  if (!supabase) return { messages: [], error: "Cloud is offline" };
  // Take the NEWEST `limit` (descending), then flip to chronological order.
  // Ascending + limit returned the oldest N and hid every recent message.
  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, kind, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { messages: [], error: error.message };
  return {
    messages: (data ?? [])
      .reverse()
      .map((r) => mapDbMessage(r as Row, myUserId)),
  };
}

export async function markConversationRead(conversationId: string): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  await supabase
    .from("conversation_participants")
    .update({ unread_count: 0, last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", uid);
}

export async function getPeerLastReadAt(
  conversationId: string,
): Promise<string | null> {
  if (!supabase || !conversationId) return null;
  const uid = await currentUserId();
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

export function applyReadReceipts(
  messages: ChatMsg[],
  peerLastReadAt: string | null,
): ChatMsg[] {
  const readMs = peerLastReadAt ? new Date(peerLastReadAt).getTime() : NaN;
  return messages.map((m) => {
    if (m.from !== "me" || m.status === "failed" || m.status === "sending") {
      return m;
    }
    if (!m.createdAt) return m;
    const t = new Date(m.createdAt).getTime();
    // Peer opened the thread past this message → double blue ticks
    if (Number.isFinite(readMs) && t <= readMs) {
      return { ...m, status: "read" as const };
    }
    // Server accepted, not yet read → single tick
    return { ...m, status: "sent" as const };
  });
}

export async function sendTextMessage(
  conversationId: string,
  text: string,
  opts?: { audioUrl?: string; durationSec?: number },
): Promise<{ message?: ChatMsg; error?: string }> {
  if (!supabase) return { error: "Offline" };
  const trimmed = text.trim();
  if (!trimmed && !opts?.audioUrl) return { error: "Empty message" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to send messages" };

  const body: Record<string, unknown> = {
    text: trimmed || (opts?.audioUrl ? "Voice message" : ""),
  };
  if (opts?.audioUrl) {
    body.audio_url = opts.audioUrl;
    body.duration_sec = opts.durationSec ?? null;
  }

  // Prefer RPC when available (same as web)
  const { data: rpcRow, error: rpcErr } = await supabase.rpc(
    "send_chat_message",
    {
      p_conversation_id: conversationId,
      p_kind: "text",
      p_body: body,
    },
  );
  if (!rpcErr && rpcRow) {
    const row = (Array.isArray(rpcRow) ? rpcRow[0] : rpcRow) as Row;
    if (row?.id) {
      const preview = opts?.audioUrl
        ? "🎤 Voice message"
        : String(body.text).slice(0, 280);
      void supabase
        .from("conversations")
        .update({
          last_message: preview,
          last_message_at: new Date().toISOString(),
        })
        .eq("id", conversationId);
      return {
        message: mapDbMessage(
          {
            id: s(row.id),
            sender_id: uid,
            kind: "text",
            body,
            created_at: s(row.created_at) || new Date().toISOString(),
          },
          uid,
        ),
      };
    }
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: uid,
      kind: "text",
      body,
    })
    .select("id, conversation_id, sender_id, kind, body, created_at")
    .single();

  if (error) return { error: error.message || rpcErr?.message || "Send failed" };
  if (!data) return { error: "Message not saved" };

  const preview = opts?.audioUrl
    ? "🎤 Voice message"
    : String(body.text).slice(0, 280);
  void supabase
    .from("conversations")
    .update({
      last_message: preview,
      last_message_at: new Date().toISOString(),
    })
    .eq("id", conversationId);

  return { message: mapDbMessage(data as Row, uid) };
}

export type ChatKind = Exclude<ChatMsgKind, "text" | "ai">;

/**
 * Send a rich business message (product / quote / invoice / meeting / card /
 * location) — the composer "attach" menu, matching web. The thread already
 * renders every kind; realtime fans the insert back in.
 */
export async function sendChatKind(
  conversationId: string,
  kind: ChatKind,
  body: Record<string, unknown>,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to send" };
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) {
    return { error: "Chat is still opening — try again in a moment" };
  }

  const { data: rpcRow, error: rpcErr } = await supabase.rpc("send_chat_message", {
    p_conversation_id: conversationId,
    p_kind: kind,
    p_body: body,
  });
  let ok = false;
  if (!rpcErr && rpcRow) {
    const row = (Array.isArray(rpcRow) ? rpcRow[0] : rpcRow) as Row;
    if (row?.id) ok = true;
  }
  if (!ok) {
    const { error } = await supabase
      .from("messages")
      .insert({ conversation_id: conversationId, sender_id: uid, kind, body })
      .select("id")
      .single();
    if (error) return { error: error.message || rpcErr?.message || "Send failed" };
  }

  const preview = bodyPreview(kind, body as Row);
  void supabase
    .from("conversations")
    .update({ last_message: preview.slice(0, 280), last_message_at: new Date().toISOString() })
    .eq("id", conversationId);
  return {};
}

export async function uploadChatAudioUri(
  localUri: string,
  userId: string,
  mimeType = "audio/m4a",
): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };
  void userId; // the gateway keys objects by the authenticated JWT, not this arg
  const ext = mimeType.includes("webm") ? "webm" : "m4a";

  // R2-only: upload through the gateway (category messages, → Cloudflare R2).
  // No direct Supabase-bucket fallback — a gateway failure surfaces an error.
  void ext;
  try {
    // Native multipart upload — a JS FormData file part throws "Unsupported
    // FormDataPart implementation" on current RN.
    const { url, error } = await uploadFileViaGateway({
      uri: localUri,
      type: mimeType,
      kind: "video",
      category: "messages",
    });
    if (url) return { url };
    return { error: error || "Upload failed" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
}

/** Create or reuse a 1:1 conversation with peerUserId. */
export async function ensureDmConversation(
  peerUserId: string,
): Promise<{ conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to message" };
  if (peerUserId === uid) return { error: "Cannot message yourself" };
  if (!/^[0-9a-f-]{36}$/i.test(peerUserId)) {
    return { error: "Invalid user" };
  }

  const { data: rpcId, error: rpcErr } = await supabase.rpc("create_or_get_dm", {
    peer_id: peerUserId,
  });
  if (!rpcErr && rpcId) return { conversationId: String(rpcId) };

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

  return { error: rpcErr?.message || "Could not open chat" };
}

export async function loadConversationPeer(
  conversationId: string,
  myUserId: string,
): Promise<ChatPeer | null> {
  if (!supabase || !conversationId) return null;
  const { data: parts } = await supabase
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversationId);
  const peerId = (parts ?? [])
    .map((p) => s((p as Row).user_id))
    .find((id) => id && id !== myUserId);
  if (!peerId) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id, name, role, company, city, avatar_url, verified, trust_score")
    .eq("id", peerId)
    .maybeSingle();
  if (!data) return { id: peerId, name: "Member" };
  const r = data as Row;
  return {
    id: s(r.id),
    name: s(r.name, "Member"),
    role: s(r.role) || undefined,
    company: s(r.company) || undefined,
    city: s(r.city) || undefined,
    avatarUrl: s(r.avatar_url) || undefined,
    verified: r.verified === true,
    trust: n(r.trust_score) || undefined,
  };
}

/**
 * Soft-delete for everyone (WhatsApp / Hangouts style tombstone).
 * Falls back to hard DELETE when UPDATE is blocked (pre-0066).
 */
export async function deleteMessageRemote(
  messageId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return { ok: true };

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

  const { error: hardErr, count } = await supabase
    .from("messages")
    .delete({ count: "exact" })
    .eq("id", messageId);
  if (hardErr) return { ok: false, error: hardErr.message || error?.message };
  if (!count) return { ok: false, error: "Only your own messages can be deleted" };
  return { ok: true };
}

/**
 * Re-point a conversation's inbox preview at whatever message is now last.
 * Without this a just-deleted message keeps showing in the conversation list
 * even though the thread shows the tombstone. Mirrors web chat.ts.
 */
export async function refreshConversationPreview(conversationId: string): Promise<void> {
  if (!supabase || !conversationId) return;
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
