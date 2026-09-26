"use client";

/**
 * Groups and channels — the staff side.
 *
 * The shape of a thread is decided by one column. `post_policy = 'everyone'` is
 * a WhatsApp-style group; `post_policy = 'admins'` is a Telegram-style channel
 * where the team broadcasts and everybody else reads. Migration 0172 enforces
 * that in `can_post_in_conversation()`, so nothing here has to be trusted with
 * it — this module only has to make sure an admin is told which one they are
 * creating.
 *
 * Every write goes through a `security definer` RPC from 0173, each of which
 * re-checks permission in the database. Creating a channel, a programme group
 * or a community group is staff-only there, not here; the UI check is for the
 * person, the database check is for the system.
 *
 * WHAT THIS MODULE DELIBERATELY CANNOT DO
 *
 * Delete. There is no delete RPC and that is the point — a conversation holds
 * other people's messages, and tidying an admin list is not a reason to lose
 * them. `archiveConversation()` sets `archived_at`, which stops posting and
 * hides the thread, and leaves every word in place.
 *
 * Removing someone is likewise a soft leave: `left_at` is stamped, the row
 * stays, and "was this person ever in here" remains answerable.
 *
 * ONE READ, AND IT SAYS WHEN IT FAILED
 *
 * `loadMessagingAdmin()` returns an `error` rather than an empty array, because
 * an empty table and a failed query look identical on screen and mean opposite
 * things.
 */

import { supabase } from "@/lib/supabase/client";
import { parseJourney, readAudience, type Audience, type JourneyKey } from "@/lib/uniklife";

/* ------------------------------------------------------------------ types -- */

export type ConversationKind = "group" | "channel";
export type PostPolicy = "everyone" | "admins";
export type JoinPolicy = "open" | "invite" | "closed";
export type MemberRole = "owner" | "admin" | "member";
export type JoinSource =
  | "direct"
  | "invite"
  | "link"
  | "admin"
  | "import"
  | "programme"
  | "community";

export type ConversationRow = {
  id: string;
  kind: ConversationKind;
  title: string;
  /** What the importer matches a spreadsheet cell against. Unique where set. */
  slug: string | null;
  description: string | null;
  avatarUrl: string | null;
  postPolicy: PostPolicy;
  joinPolicy: JoinPolicy;
  programme: JourneyKey | null;
  /** Which member levels may find and join this room. See 0204. */
  audience: Audience;
  communityId: string | null;
  communityName: string | null;
  memberLimit: number | null;
  /** Active memberships — people who left are not counted. */
  memberCount: number;
  lastMessageAt: string | null;
  createdAt: string | null;
  archivedAt: string | null;
};

export type MemberRow = {
  userId: string;
  name: string;
  handle: string | null;
  email: string | null;
  avatarUrl: string | null;
  role: MemberRole;
  joinSource: JoinSource;
  joinedAt: string | null;
  addedById: string | null;
  mutedUntil: string | null;
};

export type DirectoryPerson = {
  id: string;
  name: string;
  handle: string | null;
  email: string | null;
  avatarUrl: string | null;
  programme: JourneyKey | null;
};

export type CommunityOption = { id: string; name: string };

export type MessagingAdminData = {
  conversations: ConversationRow[];
  communities: CommunityOption[];
  totals: {
    groups: number;
    channels: number;
    programmeThreads: number;
    archived: number;
    memberships: number;
  };
  error: string | null;
};

export type Result = { ok: boolean; error?: string };

/* ----------------------------------------------------------------- labels -- */

export const POST_POLICY_LABEL: Record<PostPolicy, string> = {
  everyone: "Everyone can post",
  admins: "Only admins post",
};

export const JOIN_POLICY_LABEL: Record<JoinPolicy, string> = {
  open: "Anyone can join",
  invite: "By invitation",
  closed: "Admins add people",
};

export const JOIN_SOURCE_LABEL: Record<JoinSource, string> = {
  direct: "Started the thread",
  invite: "Invited",
  link: "Joined by link",
  admin: "Added by an admin",
  import: "Added by an import",
  programme: "Added by their programme stage",
  community: "Added with their community",
};

export const ROLE_LABEL: Record<MemberRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/* ---------------------------------------------------------------- helpers -- */

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const nullStr = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const asKind = (v: unknown): ConversationKind => (str(v) === "channel" ? "channel" : "group");
const asPost = (v: unknown): PostPolicy => (str(v) === "admins" ? "admins" : "everyone");
const asJoin = (v: unknown): JoinPolicy => {
  const s = str(v);
  return s === "open" || s === "closed" ? s : "invite";
};
const asRole = (v: unknown): MemberRole => {
  const s = str(v);
  return s === "owner" || s === "admin" ? s : "member";
};
const asSource = (v: unknown): JoinSource => {
  const s = str(v);
  return s === "invite" || s === "link" || s === "admin" || s === "import" || s === "programme" || s === "community"
    ? s
    : "direct";
};

/**
 * Every RPC in 0173 answers with `{ ok, error? }`, so one wrapper serves them
 * all — and a Postgres error and a refusal from inside the function both come
 * back as the same shape, which is what the console needs to show.
 */
async function rpc(fn: string, args: Record<string, unknown>): Promise<Result & { data?: Record<string, unknown> }> {
  if (!supabase) return { ok: false, error: "Not connected" };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: error.message };
  const row = (data ?? {}) as Record<string, unknown>;
  if (row.ok === false) return { ok: false, error: str(row.error) || "That did not work" };
  return { ok: true, data: row };
}

const EMPTY: MessagingAdminData = {
  conversations: [],
  communities: [],
  totals: { groups: 0, channels: 0, programmeThreads: 0, archived: 0, memberships: 0 },
  error: null,
};

/* ------------------------------------------------------------------ reads -- */

/**
 * Every group and channel, with its live member count.
 *
 * Direct threads are excluded on purpose: a one-to-one conversation between two
 * members is not a thing an admin administers, and listing thousands of them
 * would bury the twelve that are.
 *
 * The count is a second query rather than an embedded aggregate because
 * `left_at is null` has to be applied to it — an embedded count would include
 * everyone who has ever left, which is precisely the number nobody wants.
 */
export async function loadMessagingAdmin(): Promise<MessagingAdminData> {
  if (!supabase) return { ...EMPTY, error: "Not connected" };

  try {
    const convRes = await supabase
      .from("conversations")
      .select(
        "id, kind, title, slug, description, avatar_url, post_policy, join_policy, programme, audience_all, audience_levels, community_id, member_limit, last_message_at, created_at, archived_at",
      )
      .in("kind", ["group", "channel"])
      /* Programme rooms only (BOSS, UBM, MSGB, SIP, VKM groups and channels).
         Every community also has its own group chat row here; those are
         managed from Communities and read on the community's own page.
         Excluding them by community_id — never by archiving: archived_at also
         hides a community's Chat tab (0207, reverted in 0215). */
      .is("community_id", null)
      .order("last_message_at", { ascending: false })
      .limit(500);

    if (convRes.error) return { ...EMPTY, error: convRes.error.message };

    const rows = (convRes.data ?? []) as Record<string, unknown>[];
    const ids = rows.map((r) => str(r.id)).filter(Boolean);

    const [countRes, communityRes] = await Promise.all([
      ids.length
        ? supabase
            .from("conversation_participants")
            .select("conversation_id")
            .in("conversation_id", ids)
            .is("left_at", null)
            .limit(20000)
        : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
      supabase.from("communities").select("id, name").order("name").limit(300),
    ]);

    /* A failed count is worth saying out loud — a member count of zero on a
       group with two hundred people in it is a lie, not a gap. */
    if (countRes.error) return { ...EMPTY, error: countRes.error.message };

    const counts = new Map<string, number>();
    for (const p of (countRes.data ?? []) as Record<string, unknown>[]) {
      const key = str(p.conversation_id);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    /* The community list only names the community column; losing it costs a
       label, not a fact, so it never fails the console. */
    const communities: CommunityOption[] = communityRes.error
      ? []
      : ((communityRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
          id: str(c.id),
          name: str(c.name) || "Community",
        }));
    const communityName = new Map(communities.map((c) => [c.id, c.name]));

    const conversations: ConversationRow[] = rows.map((c) => {
      const id = str(c.id);
      const communityId = nullStr(c.community_id);
      return {
        id,
        kind: asKind(c.kind),
        title: str(c.title) || "Untitled",
        slug: nullStr(c.slug),
        description: nullStr(c.description),
        avatarUrl: nullStr(c.avatar_url),
        postPolicy: asPost(c.post_policy),
        joinPolicy: asJoin(c.join_policy),
        programme: parseJourney(c.programme),
        audience: readAudience(c),
        communityId,
        communityName: communityId ? (communityName.get(communityId) ?? null) : null,
        memberLimit: c.member_limit == null ? null : num(c.member_limit),
        memberCount: counts.get(id) ?? 0,
        lastMessageAt: nullStr(c.last_message_at),
        createdAt: nullStr(c.created_at),
        archivedAt: nullStr(c.archived_at),
      };
    });

    return {
      conversations,
      communities,
      totals: {
        groups: conversations.filter((c) => c.kind === "group" && !c.archivedAt).length,
        channels: conversations.filter((c) => c.kind === "channel" && !c.archivedAt).length,
        programmeThreads: conversations.filter((c) => c.programme && !c.archivedAt).length,
        archived: conversations.filter((c) => c.archivedAt).length,
        memberships: conversations.reduce((a, c) => a + c.memberCount, 0),
      },
      error: null,
    };
  } catch (e) {
    return { ...EMPTY, error: e instanceof Error ? e.message : "Could not read groups and channels" };
  }
}

/**
 * Who is in one thread, and how they got there.
 *
 * People who left are filtered out rather than deleted from the database — the
 * row survives them, which is what makes "who saw this message" answerable.
 */
export async function loadConversationMembers(
  conversationId: string,
): Promise<{ members: MemberRow[]; error: string | null }> {
  if (!supabase) return { members: [], error: "Not connected" };

  const { data, error } = await supabase
    .from("conversation_participants")
    .select(
      "user_id, role, join_source, joined_at, added_by, muted_until, profiles:user_id(name, handle, email, avatar_url)",
    )
    .eq("conversation_id", conversationId)
    .is("left_at", null)
    .limit(5000);

  if (error) return { members: [], error: error.message };

  const members: MemberRow[] = ((data ?? []) as Record<string, unknown>[]).map((p) => {
    const prof = p.profiles as { name?: string; handle?: string; email?: string; avatar_url?: string } | null;
    return {
      userId: str(p.user_id),
      name: prof?.name || prof?.handle || "Member",
      handle: prof?.handle ?? null,
      email: prof?.email ?? null,
      avatarUrl: prof?.avatar_url ?? null,
      role: asRole(p.role),
      joinSource: asSource(p.join_source),
      joinedAt: nullStr(p.joined_at),
      addedById: nullStr(p.added_by),
      mutedUntil: nullStr(p.muted_until),
    };
  });

  const rank: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 };
  members.sort((a, b) => rank[a.role] - rank[b.role] || a.name.localeCompare(b.name));

  return { members, error: null };
}

/**
 * The member directory, for the "add people" search.
 *
 * A name, a handle or an email all get typed into that box, so all three are
 * matched. Blank query returns the most recent signups rather than nothing, so
 * the panel has something in it before anyone types.
 */
export async function searchMemberDirectory(
  query: string,
  limit = 40,
): Promise<{ people: DirectoryPerson[]; error: string | null }> {
  if (!supabase) return { people: [], error: "Not connected" };

  const q = query.trim();
  let req = supabase
    .from("profiles")
    .select("id, name, handle, email, avatar_url, uniklife_journey")
    .limit(limit);

  if (q) {
    const like = `%${q.replace(/[%,]/g, " ")}%`;
    req = req.or(`name.ilike.${like},handle.ilike.${like},email.ilike.${like}`);
  } else {
    req = req.order("created_at", { ascending: false });
  }

  const { data, error } = await req;
  if (error) return { people: [], error: error.message };

  const people: DirectoryPerson[] = ((data ?? []) as Record<string, unknown>[]).map((p) => ({
    id: str(p.id),
    name: str(p.name) || str(p.handle) || "Member",
    handle: nullStr(p.handle),
    email: nullStr(p.email),
    avatarUrl: nullStr(p.avatar_url),
    programme: parseJourney(p.uniklife_journey),
  }));

  return { people, error: null };
}

/* ----------------------------------------------------------------- writes -- */

export type CreateConversationInput = {
  kind: ConversationKind;
  title: string;
  description?: string;
  /** Who it is for. Defaults to everyone, like every other audience on the platform. */
  audience?: Audience;
  /** Blank is fine. When set it must be unique — the database says so. */
  slug?: string;
  postPolicy: PostPolicy;
  joinPolicy: JoinPolicy;
  programme?: JourneyKey | null;
  communityId?: string | null;
  memberLimit?: number | null;
};

/**
 * Create a group or a channel.
 *
 * `post_policy` is passed explicitly rather than inferred, even though the
 * function would default it from the kind: a channel someone deliberately
 * opened to everyone is a legitimate thing to want, and the form should be able
 * to express it.
 *
 * The member limit is a follow-up update because `conversation_create` has no
 * parameter for it. It is not worth failing the creation over — a group that
 * exists without its cap is recoverable, one that never got created is a form
 * to fill in again.
 */
export async function createConversation(input: CreateConversationInput): Promise<Result & { id?: string }> {
  const res = await rpc("conversation_create", {
    p_kind: input.kind,
    p_title: input.title.trim(),
    p_description: input.description?.trim() || null,
    p_post_policy: input.postPolicy,
    p_join_policy: input.joinPolicy,
    p_community: input.communityId || null,
    p_programme: input.programme || null,
    p_slug: input.slug?.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || null,
  });

  if (!res.ok) return res;
  const id = str(res.data?.id);

  /* The member limit and the audience are follow-up updates because
     `conversation_create` has no parameter for either. Neither is worth failing
     the creation over — a room that exists without its cap is recoverable, one
     that never got created is a form to fill in again. */
  const after: Record<string, unknown> = {};
  if (input.memberLimit) after.member_limit = input.memberLimit;
  if (input.audience && input.audience.all === false) {
    after.audience_all = false;
    after.audience_levels = input.audience.levels;
  }
  if (id && Object.keys(after).length && supabase) {
    const { error } = await supabase.from("conversations").update(after).eq("id", id);
    if (error) return { ok: true, id, error: `Created, but its settings were not saved: ${error.message}` };
  }

  return { ok: true, id };
}

/** Edit the parts of a thread that are description rather than rule. */
export async function updateConversation(
  conversationId: string,
  patch: {
    title?: string;
    description?: string | null;
    postPolicy?: PostPolicy;
    joinPolicy?: JoinPolicy;
    audience?: Audience;
    memberLimit?: number | null;
    /** R2 url of the room's icon; null clears it back to the default. */
    avatarUrl?: string | null;
  },
): Promise<Result> {
  if (!supabase) return { ok: false, error: "Not connected" };
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.description !== undefined) row.description = patch.description?.trim() || null;
  if (patch.postPolicy !== undefined) row.post_policy = patch.postPolicy;
  if (patch.joinPolicy !== undefined) row.join_policy = patch.joinPolicy;
  if (patch.audience !== undefined) {
    row.audience_all = patch.audience.all !== false;
    row.audience_levels = patch.audience.all !== false ? [] : patch.audience.levels;
  }
  if (patch.memberLimit !== undefined) row.member_limit = patch.memberLimit;
  if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl || null;
  if (Object.keys(row).length === 0) return { ok: true };

  const { error } = await supabase.from("conversations").update(row).eq("id", conversationId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Add people in bulk.
 *
 * `source` is written on every row so "how did I end up in this group" always
 * has an answer. It also decides whether a previous departure is honoured: the
 * function refuses to resurrect someone who left when the source is `import` or
 * `programme`, so a spreadsheet re-run cannot quietly undo a decision to leave.
 * An admin adding one person by hand ("admin") does clear it, deliberately.
 */
export async function addMembers(
  conversationId: string,
  userIds: string[],
  source: JoinSource = "admin",
): Promise<Result & { added?: number; full?: boolean }> {
  if (userIds.length === 0) return { ok: true, added: 0 };
  const res = await rpc("conversation_add_members", {
    p_conversation: conversationId,
    p_users: userIds,
    p_source: source,
  });
  if (!res.ok) return res;
  return { ok: true, added: num(res.data?.added), full: res.data?.full === true };
}

/** A soft leave. The membership row stays; `left_at` is stamped. */
export async function removeMember(conversationId: string, userId: string): Promise<Result> {
  const res = await rpc("conversation_remove_member", { p_conversation: conversationId, p_user: userId });
  if (!res.ok) return res;
  return { ok: true };
}

export async function setMemberRole(
  conversationId: string,
  userId: string,
  role: MemberRole,
): Promise<Result> {
  const res = await rpc("conversation_set_role", {
    p_conversation: conversationId,
    p_user: userId,
    p_role: role,
  });
  if (!res.ok) return res;
  return { ok: true };
}

/**
 * Archive, or bring back.
 *
 * There is no delete here and none in the database either. Archiving stops
 * posting (`can_post_in_conversation` requires `archived_at is null`) and takes
 * the thread out of the working list, and every message that was ever sent in
 * it survives.
 */
export async function setConversationArchived(conversationId: string, archived: boolean): Promise<Result> {
  if (!supabase) return { ok: false, error: "Not connected" };
  const { error } = await supabase
    .from("conversations")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", conversationId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/* ------------------------------------------------------------- formatting -- */

export function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
}

export function whenExact(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN");
}

/** "3 days ago" reads faster than a date when the question is "is this alive". */
export function since(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "Never";
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return when(iso);
}

/** What the importer will accept in a spreadsheet cell for this thread. */
export function slugSuggestion(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Post an announcement into a room, as staff.
 *
 * An announcement is an ordinary message with `announcement` set, not a table
 * of its own: it has to appear in the thread, in the unread count, in realtime
 * and in search exactly like every other message, and a parallel table would
 * have meant re-earning all four. The flag is what gives it a banner;
 * `pinned_at` is what holds it above the scroll.
 *
 * `admin_join_room` runs first because posting is `can_post_in_conversation()`
 * — membership with the right role. Staff are put in as an admin rather than
 * given a bypass, so the announcement carries a name and the participant list
 * records who let themselves in. An announcement from nobody is worse than one
 * with an author.
 */
export async function announce(
  conversationId: string,
  text: string,
  pin = true,
): Promise<Result> {
  if (!supabase) return { ok: false, error: "Not connected" };
  const body = text.trim();
  if (!body) return { ok: false, error: "Write the announcement first" };

  const joined = await rpc("admin_join_room", { p_conversation: conversationId });
  if (!joined.ok) return joined;

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id;
  if (!uid) return { ok: false, error: "Sign in first" };

  const { error } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    sender_id: uid,
    kind: "text",
    body: { text: body },
    announcement: true,
    pinned_at: pin ? new Date().toISOString() : null,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}
