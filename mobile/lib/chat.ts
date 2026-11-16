/**
 * Messaging — conversations, groups and channels for React Native.
 *
 * THE MODEL, IN ONE PLACE
 *
 * `conversations.kind` is 'direct' | 'group' | 'channel'. The legacy boolean it
 * replaced is superseded and is never read here. What separates a group from a
 * channel is `post_policy`: 'everyone' means anybody in the room may post,
 * 'admins' means only the owners and admins do and everyone else reads. That is
 * the whole distinction, so it is the only thing this file derives posting
 * rights from — see `canPostIn`.
 *
 * BUSINESS CHAT IS GONE
 *
 * The business column on `conversations` is dropped by a later migration, and
 * selecting a dropped column returns HTTP 400 for the WHOLE query — which would
 * empty the inbox rather than degrade it. Nothing in this file names it. The
 * marketplace-era message kinds (quote / invoice / product) are likewise no
 * longer composable, but they are still MAPPED and rendered: real messages of
 * those kinds exist and history has to stay readable.
 *
 * LEAVING IS SOFT
 *
 * `conversation_participants.left_at` retires a membership instead of deleting
 * it, so "who was in this thread when that was said" stays answerable. Every
 * read of that table therefore filters `left_at is null` — a query that forgets
 * to is a query that shows people conversations they left.
 */
import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import { uploadFileViaGateway } from "@/lib/storage-upload";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** A row from a nested PostgREST select comes back as an object or a 1-item array. */
function one(v: unknown): Row {
  if (Array.isArray(v)) return (v[0] ?? {}) as Row;
  return (v && typeof v === "object" ? v : {}) as Row;
}

// ---------------------------------------------------------------- the model --

export type ConversationKind = "direct" | "group" | "channel";
/** 'everyone' = group, 'admins' = broadcast channel. Nothing else separates them. */
export type PostPolicy = "everyone" | "admins";
export type JoinPolicy = "open" | "invite" | "closed";
export type ParticipantRole = "owner" | "admin" | "member";
export type Programme = "boss" | "ubm" | "msgb" | "sip" | "vkm";

export const PROGRAMMES: Programme[] = ["boss", "ubm", "msgb", "sip", "vkm"];

export const PROGRAMME_LABELS: Record<Programme, string> = {
  boss: "BOSS",
  ubm: "UBM",
  msgb: "MSGB",
  sip: "SIP",
  vkm: "VKM",
};

export function programmeOf(value: unknown): Programme | null {
  const key = s(value).toLowerCase();
  return (PROGRAMMES as string[]).includes(key) ? (key as Programme) : null;
}

export function programmeLabel(value: unknown): string | null {
  const p = programmeOf(value);
  return p ? PROGRAMME_LABELS[p] : null;
}

function kindOf(value: unknown): ConversationKind {
  const k = s(value, "direct");
  return k === "group" || k === "channel" ? k : "direct";
}

function roleOf(value: unknown): ParticipantRole {
  const r = s(value, "member");
  return r === "owner" || r === "admin" ? r : "member";
}

/**
 * May I post here?
 *
 * Mirrors `can_post_in_conversation()` exactly, because a client that guesses
 * differently either shows a dead input or hides a working one. The database
 * still enforces it — this only decides what the composer looks like.
 */
export function canPostIn(input: {
  kind: ConversationKind;
  postPolicy: PostPolicy;
  role: ParticipantRole;
  archived?: boolean;
}): boolean {
  if (input.archived) return false;
  if (input.kind === "direct") return true;
  if (input.postPolicy === "everyone") return true;
  return input.role === "owner" || input.role === "admin";
}

export function canManageWith(role: ParticipantRole, archived?: boolean): boolean {
  return !archived && (role === "owner" || role === "admin");
}

export function isMutedUntil(iso?: string | null): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t > Date.now();
}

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
  kind: ConversationKind;
  /**
   * Who or what this row is about.
   *
   * For a direct thread it is the other person. For a group or channel it is
   * the thread itself — its title and its avatar — so one row renderer, one
   * search filter and one memo comparator serve all three kinds instead of
   * three of each.
   */
  peer: ChatPeer;
  title?: string;
  description?: string;
  slug?: string;
  programme: Programme | null;
  communityId: string | null;
  postPolicy: PostPolicy;
  joinPolicy: JoinPolicy;
  archived: boolean;
  myRole: ParticipantRole;
  /** Derived from kind + post_policy + my role. A channel member reads only. */
  canPost: boolean;
  canManage: boolean;
  mutedUntil: string | null;
  muted: boolean;
  last: string;
  time: string;
  unread: number;
  lastMessageAt: string | null;
};

export type ConversationDetail = {
  id: string;
  kind: ConversationKind;
  title: string;
  description?: string;
  avatarUrl?: string;
  slug?: string;
  programme: Programme | null;
  communityId: string | null;
  postPolicy: PostPolicy;
  joinPolicy: JoinPolicy;
  memberLimit: number | null;
  archived: boolean;
  myRole: ParticipantRole;
  canPost: boolean;
  canManage: boolean;
  mutedUntil: string | null;
  muted: boolean;
  memberCount: number;
  /** Direct threads only — groups and channels have members, not a peer. */
  peer: ChatPeer | null;
};

export type ConversationMember = {
  userId: string;
  name: string;
  handle?: string;
  avatarUrl?: string;
  verified: boolean;
  headline?: string;
  role: ParticipantRole;
  joinSource: string;
  joinedAt?: string;
  isMe: boolean;
};

/**
 * Every kind a message body can be.
 *
 * `quote`, `invoice` and `product` are legacy: they can no longer be composed
 * (see `ChatKind`) but they are still mapped and rendered, because messages of
 * those kinds are sitting in real threads.
 */
export type ChatMsgKind =
  | "text"
  | "system"
  | "quote"
  | "invoice"
  | "meeting"
  | "product"
  | "card"
  | "location"
  | "image"
  | "file"
  | "ai";

/** What the composer may still send. Marketplace kinds are deliberately absent. */
export type ChatKind = "image" | "file" | "card" | "location";

export type ChatMsg = {
  id: string;
  from: "me" | "them";
  kind: ChatMsgKind;
  text?: string;
  time: string;
  createdAt?: string;
  senderId?: string;
  status?: "sending" | "sent" | "delivered" | "read" | "failed";
  /** Soft-deleted — show "This message was deleted". */
  deleted?: boolean;
  /**
   * Body is Markdown and should be rendered as such.
   *
   * Only the named agents set this (see lib/agent-chat). Member messages are
   * deliberately plain: someone typing `**urgent**` in a chat means to send
   * those characters, not to embolden a word.
   */
  markdown?: boolean;
  audioUrl?: string;
  durationSec?: number;
  /** image | file attachment, hosted on R2. */
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  /** Intrinsic pixel size, so a photo bubble reserves the right box before it loads. */
  mediaWidth?: number;
  mediaHeight?: number;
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

/** A note written by the platform, not by a person — centred, never a bubble. */
export function isSystemMessage(m: ChatMsg): boolean {
  return m.kind === "system";
}

// ------------------------------------------------------------------ clocks --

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

/** Inbox stamps stay short so the name keeps the row — 5m / 3h / Mon / Mar 12. */
export function inboxClockFromIso(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const diff = Date.now() - d.getTime();
    if (diff < 45_000) return "now";
    if (diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))}m`;
    if (diff < 86_400_000) return `${Math.max(1, Math.floor(diff / 3_600_000))}h`;
    if (diff < 86_400_000 * 7) {
      return d.toLocaleDateString("en-US", { weekday: "short" });
    }
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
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
  if (kind === "system") return s(body.text, "");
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
    /**
     * "Ravi added Priya" — written by the database, with a null sender.
     *
     * `from` is meaningless for these and must not be read: attributing a
     * membership note to whoever happens to match a null sender would render
     * the platform's own words as something a member said.
     */
    case "system":
      return { ...base, from: "them", status: undefined, text: s(body.text) };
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
    case "image":
    case "file":
      return {
        ...base,
        mediaUrl: s(body.url) || undefined,
        fileName: s(body.name) || undefined,
        fileSize: n(body.size) || undefined,
        mimeType: s(body.mime) || undefined,
        mediaWidth: n(body.width) || undefined,
        mediaHeight: n(body.height) || undefined,
        text: s(body.text) || undefined,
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

// ------------------------------------------------------------- the columns --

/**
 * Everything the inbox and the thread header need from `conversations`.
 *
 * Deliberately explicit rather than `*`: a select list is the contract between
 * this client and the schema, and naming the columns is what makes a dropped
 * one a compile-time conversation instead of a 400 at runtime.
 */
const CONVERSATION_COLUMNS =
  "id, kind, title, description, avatar_url, slug, programme, community_id, post_policy, join_policy, member_limit, archived_at, last_message, last_message_at";

const PROFILE_COLUMNS =
  "id, name, handle, role, company, city, avatar_url, verified, trust_score";

function peerFromProfile(r: Row | undefined, fallbackId = ""): ChatPeer {
  if (!r) return { id: fallbackId, name: "Member" };
  return {
    id: s(r.id) || fallbackId,
    name: s(r.name, "Member"),
    role: s(r.role) || undefined,
    company: s(r.company) || undefined,
    city: s(r.city) || undefined,
    avatarUrl: s(r.avatar_url) || undefined,
    verified: r.verified === true,
    trust: n(r.trust_score) || undefined,
  };
}

// ------------------------------------------------------------------- inbox --

export async function loadMyConversations(): Promise<{
  convs: LiveConv[];
  error?: string;
}> {
  if (!supabase) return { convs: [], error: "Cloud is offline" };
  const uid = await currentUserId();
  if (!uid) return { convs: [] };

  /* left_at is null: a thread someone left is not their inbox any more, but the
     row survives so the history stays attributable. */
  const { data: parts, error } = await supabase
    .from("conversation_participants")
    .select(
      `conversation_id, unread_count, role, muted_until, conversation:conversations(${CONVERSATION_COLUMNS})`,
    )
    .eq("user_id", uid)
    .is("left_at", null);
  if (error) return { convs: [], error: error.message };

  const rows = (parts ?? []) as Row[];

  /**
   * Peers are resolved for DIRECT threads only.
   *
   * A programme cohort can hold thousands of members, and pulling every
   * participant row of every conversation just to name the two-person ones
   * would grow with the size of the biggest group on the platform. Groups and
   * channels carry their own title and avatar, so they need none of this.
   */
  const directIds = rows
    .map((r) => one(r.conversation))
    .filter((c) => kindOf(c.kind) === "direct")
    .map((c) => s(c.id))
    .filter(Boolean);

  const peerIdByConv = new Map<string, string>();
  if (directIds.length) {
    const { data: allParts } = await supabase
      .from("conversation_participants")
      .select("conversation_id, user_id")
      .in("conversation_id", directIds)
      .is("left_at", null);
    for (const raw of (allParts ?? []) as Row[]) {
      const cid = s(raw.conversation_id);
      const u = s(raw.user_id);
      if (u && u !== uid) peerIdByConv.set(cid, u);
    }
  }

  const peerIds = [...new Set(peerIdByConv.values())];
  const { data: profiles } = peerIds.length
    ? await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", peerIds)
    : { data: [] as Row[] };
  const profileMap = new Map(
    ((profiles ?? []) as Row[]).map((p) => [s(p.id), p]),
  );

  const convs: LiveConv[] = [];
  for (const r of rows) {
    const c = one(r.conversation);
    const id = s(c.id) || s(r.conversation_id);
    if (!id) continue;

    const kind = kindOf(c.kind);
    const postPolicy: PostPolicy = s(c.post_policy, "everyone") === "admins" ? "admins" : "everyone";
    const joinPolicyRaw = s(c.join_policy, "invite");
    const joinPolicy: JoinPolicy =
      joinPolicyRaw === "open" || joinPolicyRaw === "closed" ? joinPolicyRaw : "invite";
    const myRole = roleOf(r.role);
    const archived = !!c.archived_at;
    const title = s(c.title).trim();

    const peerId = kind === "direct" ? peerIdByConv.get(id) || "" : "";
    const pr = peerId ? profileMap.get(peerId) : undefined;
    const peer: ChatPeer =
      kind === "direct"
        ? { ...peerFromProfile(pr, peerId), name: s(pr?.name, title || "Chat") }
        : {
            id: "",
            name: title || (kind === "channel" ? "Channel" : "Group"),
            avatarUrl: s(c.avatar_url) || undefined,
          };

    const mutedUntil = s(r.muted_until) || null;

    convs.push({
      id,
      kind,
      peer,
      title: title || undefined,
      description: s(c.description) || undefined,
      slug: s(c.slug) || undefined,
      programme: programmeOf(c.programme),
      communityId: s(c.community_id) || null,
      postPolicy,
      joinPolicy,
      archived,
      myRole,
      canPost: canPostIn({ kind, postPolicy, role: myRole, archived }),
      canManage: canManageWith(myRole, archived),
      mutedUntil,
      muted: isMutedUntil(mutedUntil),
      last: s(c.last_message) || "Start the conversation",
      time: inboxClockFromIso(s(c.last_message_at)),
      unread: n(r.unread_count),
      lastMessageAt: c.last_message_at ? s(c.last_message_at) : null,
    });
  }

  convs.sort((a, b) => {
    const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return tb - ta;
  });

  return { convs };
}

/**
 * Revalidate the inbox when this user's participant row changes.
 *
 * Incoming messages update unread_count through the database trigger, opening a
 * thread updates last_read_at, being added to a group inserts a row and leaving
 * one stamps left_at. Listening to this user-scoped table gives the inbox a
 * small, private live signal without subscribing the client to every message on
 * the platform. Bursts are coalesced because one send can update more than one
 * column.
 */
export function subscribeMyConversationActivity(
  userId: string,
  onChange: () => void,
): () => void {
  const client = supabase;
  if (!client || !userId) return () => {};

  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(onChange, 180);
  };
  const filter = `user_id=eq.${userId}`;
  const channel = client
    .channel(`inbox-${userId}-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "conversation_participants", filter },
      schedule,
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "conversation_participants", filter },
      schedule,
    )
    .on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "conversation_participants", filter },
      schedule,
    )
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
  };
}

// ------------------------------------------------- one conversation, whole --

/**
 * The thread header: what this conversation is, and what I am allowed to do in it.
 *
 * One call rather than three, because the composer cannot be drawn until
 * `canPost` is known and a composer that appears and then disables itself reads
 * as a bug.
 */
export async function loadConversationDetail(
  conversationId: string,
  myUserId: string,
): Promise<ConversationDetail | null> {
  if (!supabase || !conversationId || !isUuid(conversationId)) return null;

  const [{ data: conv }, { data: mine }, { count }] = await Promise.all([
    supabase.from("conversations").select(CONVERSATION_COLUMNS).eq("id", conversationId).maybeSingle(),
    supabase
      .from("conversation_participants")
      .select("role, muted_until")
      .eq("conversation_id", conversationId)
      .eq("user_id", myUserId)
      .is("left_at", null)
      .maybeSingle(),
    supabase
      .from("conversation_participants")
      .select("user_id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .is("left_at", null),
  ]);
  if (!conv) return null;

  const c = conv as Row;
  const kind = kindOf(c.kind);
  const postPolicy: PostPolicy = s(c.post_policy, "everyone") === "admins" ? "admins" : "everyone";
  const joinPolicyRaw = s(c.join_policy, "invite");
  const joinPolicy: JoinPolicy =
    joinPolicyRaw === "open" || joinPolicyRaw === "closed" ? joinPolicyRaw : "invite";
  const myRole = roleOf((mine as Row | null)?.role);
  const archived = !!c.archived_at;
  const mutedUntil = s((mine as Row | null)?.muted_until) || null;

  let peer: ChatPeer | null = null;
  if (kind === "direct") {
    peer = await loadConversationPeer(conversationId, myUserId);
  }

  return {
    id: s(c.id) || conversationId,
    kind,
    title: s(c.title).trim() || peer?.name || (kind === "channel" ? "Channel" : kind === "group" ? "Group" : "Conversation"),
    description: s(c.description) || undefined,
    avatarUrl: s(c.avatar_url) || undefined,
    slug: s(c.slug) || undefined,
    programme: programmeOf(c.programme),
    communityId: s(c.community_id) || null,
    postPolicy,
    joinPolicy,
    memberLimit: c.member_limit == null ? null : n(c.member_limit),
    archived,
    myRole,
    canPost: canPostIn({ kind, postPolicy, role: myRole, archived }),
    canManage: canManageWith(myRole, archived),
    mutedUntil,
    muted: isMutedUntil(mutedUntil),
    memberCount: count ?? 0,
    peer,
  };
}

/** Why the composer is not there. Empty string when it is. */
export function readOnlyReason(detail: {
  kind: ConversationKind;
  postPolicy: PostPolicy;
  myRole: ParticipantRole;
  archived: boolean;
  canPost: boolean;
}): string {
  if (detail.canPost) return "";
  if (detail.archived) return "This conversation is archived";
  if (detail.kind === "channel" || detail.postPolicy === "admins") {
    return "Only admins can post here";
  }
  return "You cannot post in this conversation";
}

export async function loadConversationMembers(
  conversationId: string,
  myUserId: string,
  limit = 300,
): Promise<{ members: ConversationMember[]; error?: string }> {
  if (!supabase || !isUuid(conversationId)) return { members: [] };

  const { data, error } = await supabase
    .from("conversation_participants")
    .select(
      `user_id, role, join_source, joined_at, profile:profiles(${PROFILE_COLUMNS})`,
    )
    .eq("conversation_id", conversationId)
    .is("left_at", null)
    .limit(limit);
  if (error) return { members: [], error: error.message };

  const rank: Record<ParticipantRole, number> = { owner: 0, admin: 1, member: 2 };
  const members = ((data ?? []) as Row[]).map((r) => {
    const p = one(r.profile);
    const role = roleOf(r.role);
    const userId = s(r.user_id);
    return {
      userId,
      name: s(p.name, "Member"),
      handle: s(p.handle) || undefined,
      avatarUrl: s(p.avatar_url) || undefined,
      verified: p.verified === true,
      headline: [s(p.role), s(p.company)].filter(Boolean).join(" · ") || undefined,
      role,
      joinSource: s(r.join_source, "direct"),
      joinedAt: s(r.joined_at) || undefined,
      isMe: userId === myUserId,
    } satisfies ConversationMember;
  });

  members.sort((a, b) => {
    if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
    return a.name.localeCompare(b.name);
  });
  return { members };
}

/**
 * Membership changed in this thread — someone added, removed, promoted or gone.
 *
 * The detail sheet listens so a list of people does not go stale while it is
 * open, which is exactly when someone is changing it.
 */
export function subscribeConversationMembership(
  conversationId: string,
  onChange: () => void,
): () => void {
  const client = supabase;
  if (!client || !conversationId || !isUuid(conversationId)) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(onChange, 220);
  };
  const filter = `conversation_id=eq.${conversationId}`;
  const channel = client
    .channel(`members-${conversationId}-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "conversation_participants", filter },
      schedule,
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "conversation_participants", filter },
      schedule,
    )
    .subscribe();
  return () => {
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
  };
}

// -------------------------------------------------------- membership: write --

type RpcResult = { ok: boolean; error?: string };

function rpcResult(data: unknown, error?: { message?: string } | null): RpcResult {
  if (error) return { ok: false, error: error.message || "Something went wrong" };
  const res = (data ?? {}) as Row;
  if (res.ok === true) return { ok: true };
  return { ok: false, error: s(res.error) || "Something went wrong" };
}

export async function createConversation(input: {
  kind: "group" | "channel";
  title: string;
  description?: string;
  postPolicy?: PostPolicy;
  joinPolicy?: JoinPolicy;
  communityId?: string | null;
  programme?: Programme | null;
  slug?: string | null;
}): Promise<{ id?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data, error } = await supabase.rpc("conversation_create", {
    p_kind: input.kind,
    p_title: input.title,
    p_description: input.description ?? null,
    p_post_policy: input.postPolicy ?? (input.kind === "channel" ? "admins" : "everyone"),
    p_join_policy: input.joinPolicy ?? "invite",
    p_community: input.communityId ?? null,
    p_programme: input.programme ?? null,
    p_slug: input.slug ?? null,
  });
  const res = rpcResult(data, error);
  if (!res.ok) return { error: res.error };
  return { id: s((data as Row).id) || undefined };
}

export async function addConversationMembers(
  conversationId: string,
  userIds: string[],
  source: "admin" | "invite" | "link" = "admin",
): Promise<{ added?: number; full?: boolean; error?: string }> {
  if (!supabase) return { error: "Offline" };
  const clean = [...new Set(userIds.filter((u) => isUuid(u)))];
  if (!clean.length) return { added: 0 };
  const { data, error } = await supabase.rpc("conversation_add_members", {
    p_conversation: conversationId,
    p_users: clean,
    p_source: source,
  });
  const res = rpcResult(data, error);
  if (!res.ok) return { error: res.error };
  const row = (data ?? {}) as Row;
  return { added: n(row.added), full: row.full === true };
}

export async function removeConversationMember(
  conversationId: string,
  userId: string,
): Promise<RpcResult> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data, error } = await supabase.rpc("conversation_remove_member", {
    p_conversation: conversationId,
    p_user: userId,
  });
  return rpcResult(data, error);
}

export async function leaveConversation(conversationId: string): Promise<RpcResult> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data, error } = await supabase.rpc("conversation_leave", {
    p_conversation: conversationId,
  });
  return rpcResult(data, error);
}

export async function setConversationRole(
  conversationId: string,
  userId: string,
  role: ParticipantRole,
): Promise<RpcResult> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data, error } = await supabase.rpc("conversation_set_role", {
    p_conversation: conversationId,
    p_user: userId,
    p_role: role,
  });
  return rpcResult(data, error);
}

/**
 * Mute this thread for me.
 *
 * A straight column write rather than an RPC: `muted_until` is mine, the
 * participant update policy already limits it to my own row, and there is no
 * rule beyond "it is your notification setting".
 */
export async function setConversationMute(
  conversationId: string,
  until: Date | null,
): Promise<RpcResult> {
  if (!supabase) return { ok: false, error: "Offline" };
  const uid = await currentUserId();
  if (!uid) return { ok: false, error: "Sign in first" };
  const { error } = await supabase
    .from("conversation_participants")
    .update({ muted_until: until ? until.toISOString() : null })
    .eq("conversation_id", conversationId)
    .eq("user_id", uid);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ---------------------------------------------------------------- messages --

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

/**
 * Chronological order for a thread.
 *
 * Ties break on id so the comparator is total and the sort is stable: two
 * messages can share a created_at to the millisecond, and an unstable
 * comparator would let them swap places on every re-render — a flicker with no
 * data change behind it.
 */
function byCreatedAt(a: ChatMsg, b: ChatMsg): number {
  const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
  const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
  if (ta !== tb) return (ta || 0) - (tb || 0);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Is this server row the confirmation of that still-sending optimistic bubble? */
function confirmsOptimistic(optimistic: ChatMsg, server: ChatMsg): boolean {
  if (optimistic.status !== "sending" || optimistic.from !== "me") return false;
  if (server.from !== "me" || optimistic.kind !== server.kind) return false;
  if (optimistic.audioUrl || server.audioUrl) return optimistic.audioUrl === server.audioUrl;
  if (optimistic.mediaUrl || server.mediaUrl) return optimistic.mediaUrl === server.mediaUrl;
  return (optimistic.text ?? "") === (server.text ?? "");
}

/**
 * Do these two rows hold the same values?
 *
 * The thread list runs itemLayoutAnimation, which re-runs for any row React
 * re-renders, and a row re-renders when its object identity changes. Keeping
 * identity stable for unchanged rows is what stops the whole thread re-springing
 * a moment after it paints.
 */
function sameMsg(a: ChatMsg, b: ChatMsg): boolean {
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (A[k] !== B[k]) return false;
  }
  return true;
}

/**
 * Fold new messages into the thread already on screen.
 *
 * load() and the realtime subscription both start on mount, so a message
 * arriving while the fetch was in flight would be thrown away by the fetch
 * landing after it. Merging keeps it, and keeps row identity stable.
 */
export function mergeThread(prev: ChatMsg[], incoming: ChatMsg[]): ChatMsg[] {
  if (incoming.length === 0) return prev;
  const out = new Map<string, ChatMsg>();
  for (const m of prev) out.set(m.id, m);

  for (const msg of incoming) {
    // Drop the optimistic bubble this row confirms, or the message shows twice —
    // once under its local_ id and once under the real one.
    for (const [k, p] of out) {
      if (k.startsWith("local_") && confirmsOptimistic(p, msg)) out.delete(k);
    }
    const existing = out.get(msg.id);
    if (!existing) {
      out.set(msg.id, msg);
      continue;
    }
    // Server content wins, but a locally-known delivered/read state is not
    // downgraded by a reload that has not seen the receipt yet.
    const next = { ...existing, ...msg, status: msg.status ?? existing.status };
    out.set(msg.id, sameMsg(existing, next) ? existing : next);
  }

  const sorted = [...out.values()].sort(byCreatedAt);
  if (sorted.length === prev.length && sorted.every((m, i) => m === prev[i])) {
    return prev;
  }
  return sorted;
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

/**
 * When the other person last read this thread.
 *
 * Only meaningful one-to-one: in a group of forty there is no single "they", and
 * a tick that means "somebody read it" means nothing at all. Groups and channels
 * therefore get no read receipts, which is also what every other messenger does.
 */
export async function getPeerLastReadAt(
  conversationId: string,
): Promise<string | null> {
  if (!supabase || !conversationId) return null;
  const uid = await currentUserId();
  if (!uid) return null;
  const { data: parts } = await supabase
    .from("conversation_participants")
    .select("user_id, last_read_at")
    .eq("conversation_id", conversationId)
    .is("left_at", null)
    .limit(3);
  const rows = (parts ?? []) as Row[];
  if (rows.length > 2) return null;
  const peer = rows.find((p) => s(p.user_id) !== uid);
  return peer?.last_read_at ? s(peer.last_read_at) : null;
}

export function applyReadReceipts(
  messages: ChatMsg[],
  peerLastReadAt: string | null,
): ChatMsg[] {
  const readMs = peerLastReadAt ? new Date(peerLastReadAt).getTime() : NaN;
  let changed = false;
  const out = messages.map((m) => {
    if (m.kind === "system") return m;
    if (m.from !== "me" || m.status === "failed" || m.status === "sending") {
      return m;
    }
    if (!m.createdAt) return m;
    const t = new Date(m.createdAt).getTime();
    const next =
      Number.isFinite(readMs) && t <= readMs ? ("read" as const) : ("sent" as const);
    if (m.status === next) return m;
    changed = true;
    return { ...m, status: next };
  });
  return changed ? out : messages;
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

  const { data: rpcRow, error: rpcErr } = await supabase.rpc("send_chat_message", {
    p_conversation_id: conversationId,
    p_kind: "text",
    p_body: body,
  });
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

  if (error) return { error: postFailure(error.message || rpcErr?.message) };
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

/**
 * Turn the RLS refusal into the sentence that explains it.
 *
 * A member posting into a broadcast channel gets "new row violates row-level
 * security policy", which is true and useless. The client already knows the
 * rule, so it can say what actually happened.
 */
function postFailure(message?: string | null): string {
  const raw = message || "Send failed";
  if (/row-level security|violates.*policy/i.test(raw)) {
    return "Only admins can post here";
  }
  return raw;
}

/**
 * Send a photo, file, business card or location.
 *
 * Quotations, invoices, meetings and products used to be composable here. They
 * are not any more — they were marketplace furniture, and the ones the composer
 * offered fabricated their own contents. The kinds still RENDER, so the threads
 * that contain them stay readable.
 */
export async function sendChatKind(
  conversationId: string,
  kind: ChatKind,
  body: Record<string, unknown>,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to send" };
  if (!isUuid(conversationId)) {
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
    if (error) return { error: postFailure(error.message || rpcErr?.message) };
  }

  const preview = bodyPreview(kind, body as Row);
  void supabase
    .from("conversations")
    .update({ last_message: preview.slice(0, 280), last_message_at: new Date().toISOString() })
    .eq("id", conversationId);
  return {};
}

/**
 * Delete this whole conversation for me.
 *
 * Per-participant and reference counted server-side (migration 0085): my copy
 * goes now, the other person keeps theirs, and only when the last participant
 * leaves are the messages hard-deleted and their R2 media queued for removal.
 *
 * Direct threads only. A group or a channel is LEFT, not deleted — see
 * `leaveConversation` — because a shared room does not belong to any one member
 * and the soft leave is what keeps its history attributable.
 */
export async function deleteConversationRemote(
  conversationId: string,
): Promise<{ purged?: boolean; queued?: number; error?: string }> {
  if (!supabase) return { error: "Offline" };
  if (!isUuid(conversationId)) return { error: "Invalid conversation" };

  const { data, error } = await supabase.rpc("delete_conversation_for_me", {
    p_conversation_id: conversationId,
  });
  if (error) {
    if (/not a participant/i.test(error.message)) return { error: "You are not in this chat" };
    return { error: error.message };
  }
  const res = (data ?? {}) as Record<string, unknown>;
  const purged = res.purged === true;
  const queued = n(res.queued);

  // Best-effort R2 sweep. Deliberately not awaited: the URLs are already durably
  // queued, so a failure here costs nothing and the next sweep picks them up.
  if (purged && queued > 0) void purgeOrphanedMedia();

  return { purged, queued };
}

/**
 * Ask the storage gateway to delete media that nothing references any more.
 * The work and the authority both live server-side — this only pokes it.
 */
export async function purgeOrphanedMedia(): Promise<{ deleted?: number; error?: string }> {
  if (!supabase) return { error: "Offline" };
  try {
    const { data, error } = await supabase.functions.invoke("storage", {
      body: { action: "gc", limit: 40 },
    });
    if (error) return { error: error.message };
    const res = (data ?? {}) as Record<string, unknown>;
    return { deleted: n(res.deleted) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Sweep failed" };
  }
}

/**
 * Upload a photo or document picked from the device, then post it into the chat.
 * R2-only, through the gateway, like every other upload in the app.
 */
export async function sendChatAttachment(
  conversationId: string,
  file: {
    uri: string;
    mime: string;
    name?: string;
    size?: number;
    width?: number;
    height?: number;
  },
  caption?: string,
): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };
  if (!isUuid(conversationId)) {
    return { error: "Chat is still opening — try again in a moment" };
  }
  const isImage = file.mime.startsWith("image/");

  const { url, error } = await uploadFileViaGateway({
    uri: file.uri,
    type: file.mime,
    // The gateway routes by kind; "doc" keeps documents out of the image pipeline.
    kind: isImage ? "image" : "doc",
    category: "messages",
  });
  if (!url) return { error: error || "Upload failed" };

  const res = await sendChatKind(conversationId, isImage ? "image" : "file", {
    url,
    name: file.name ?? (isImage ? "Photo" : "File"),
    size: file.size ?? null,
    mime: file.mime,
    width: file.width ?? null,
    height: file.height ?? null,
    text: caption?.trim() || null,
  });
  if (res.error) return { url, error: res.error };
  return { url };
}

export async function uploadChatAudioUri(
  localUri: string,
  userId: string,
  mimeType = "audio/m4a",
): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };
  void userId; // the gateway keys objects by the authenticated JWT, not this arg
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
  if (!isUuid(peerUserId)) return { error: "Invalid user" };

  const { data: rpcId, error: rpcErr } = await supabase.rpc("create_or_get_dm", {
    peer_id: peerUserId,
  });
  if (!rpcErr && rpcId) return { conversationId: String(rpcId) };

  // Fallback: find the existing direct thread client-side.
  const { data: myParts } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", uid)
    .is("left_at", null);
  const myConvIds = ((myParts ?? []) as Row[])
    .map((p) => s(p.conversation_id))
    .filter(Boolean);

  if (myConvIds.length) {
    const { data: peerParts } = await supabase
      .from("conversation_participants")
      .select("conversation_id, conversations!inner(kind)")
      .eq("user_id", peerUserId)
      .is("left_at", null)
      .in("conversation_id", myConvIds);
    const hit = ((peerParts ?? []) as Row[]).find(
      (p) => kindOf(one(p.conversations).kind) === "direct",
    );
    if (hit) return { conversationId: s(hit.conversation_id) };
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
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  const peerId = ((parts ?? []) as Row[])
    .map((p) => s(p.user_id))
    .find((pid) => pid && pid !== myUserId);
  if (!peerId) return null;
  const { data } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", peerId)
    .maybeSingle();
  if (!data) return { id: peerId, name: "Member" };
  return peerFromProfile(data as Row, peerId);
}

/**
 * Sender names for a group thread.
 *
 * A bubble in a room of forty is unreadable without a name on it, and the
 * message rows only carry a uuid. One lookup for the whole visible thread
 * rather than one per bubble.
 */
export async function loadSenderProfiles(
  senderIds: string[],
): Promise<Map<string, ChatPeer>> {
  const out = new Map<string, ChatPeer>();
  const ids = [...new Set(senderIds.filter((v) => isUuid(v)))];
  if (!supabase || !ids.length) return out;
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", ids);
  for (const r of (data ?? []) as Row[]) {
    out.set(s(r.id), peerFromProfile(r));
  }
  return out;
}

/**
 * Soft-delete for everyone (WhatsApp / Hangouts style tombstone).
 * Falls back to hard DELETE when UPDATE is blocked (pre-0066).
 */
export async function deleteMessageRemote(
  messageId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  if (!isUuid(messageId)) return { ok: true };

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
 * even though the thread shows the tombstone.
 */
export async function refreshConversationPreview(conversationId: string): Promise<void> {
  if (!supabase || !conversationId) return;
  const { data } = await supabase
    .from("messages")
    .select("kind, body, created_at, deleted_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(1);
  const last = ((data ?? []) as Row[])[0];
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
