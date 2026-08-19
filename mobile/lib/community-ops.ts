import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export type CommunityChannel = {
  id: string;
  communityId: string;
  name: string;
  kind: string;
};

export type CommunityChatMessage = {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt: string;
  mine: boolean;
};

export type CommunityDiscussion = {
  id: string;
  communityId: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  tag: string | null;
  pinned: boolean;
  solved: boolean;
  replyCount: number;
  createdAt: string;
  /** True when the signed-in viewer wrote it — drives the delete affordance. */
  mine?: boolean;
};

/**
 * The community's default chat channel, created on first use.
 *
 * Goes through an RPC rather than inserting directly: community_channels is
 * admin-writable only, so a plain member opening a community that has no channel used
 * to get a silent RLS refusal and permanently dead chat — which is every community
 * created before channels existed. The RPC checks membership and hands back exactly
 * one channel named "general", so it cannot be used to spam channels or to reach a
 * community you are not in.
 */
export async function ensureGeneralChannel(communityId: string): Promise<CommunityChannel | null> {
  if (!supabase || !communityId) return null;
  const { data, error } = await supabase.rpc("p_community_ensure_channel", {
    p_community: communityId,
  });
  if (error) return null;
  const r = (data ?? {}) as { ok?: boolean; id?: string; name?: string };
  if (r.ok !== true || !r.id) return null;
  return { id: s(r.id), communityId, name: s(r.name, "general"), kind: "text" };
}

export async function listChannelMessages(
  channelId: string,
  myId: string | null,
  limit = 80,
): Promise<CommunityChatMessage[]> {
  if (!supabase || !channelId) return [];
  // Newest `limit` (descending) then reversed to chronological — ascending+limit
  // returned the oldest 80 and never showed recent chat.
  const plain = await supabase
    .from("community_messages")
    .select("id, channel_id, author_id, text, created_at")
    .eq("channel_id", channelId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!plain.data?.length) return [];
  plain.data.reverse();
  const ids = [...new Set(plain.data.map((r) => s((r as { author_id: string }).author_id)))];
  const { data: profiles } = await supabase.from("profiles").select("id, name, avatar_url").in("id", ids);
  const byId = new Map((profiles ?? []).map((p) => [s((p as { id: string }).id), p as Record<string, unknown>]));
  return plain.data.map((raw) => {
    const r = raw as Record<string, unknown>;
    const authorId = s(r.author_id);
    const p = byId.get(authorId) ?? {};
    return {
      id: s(r.id),
      channelId: s(r.channel_id),
      authorId,
      authorName: s(p.name, "Member"),
      authorAvatar: p.avatar_url ? s(p.avatar_url) : undefined,
      text: s(r.text),
      createdAt: s(r.created_at),
      mine: !!myId && authorId === myId,
    };
  });
}

export async function sendChannelMessage(
  channelId: string,
  authorId: string,
  text: string,
): Promise<{ error: string | null; id?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const t = text.trim();
  if (!t) return { error: "Message is empty" };
  const { data, error } = await supabase
    .from("community_messages")
    .insert({ channel_id: channelId, author_id: authorId, text: t })
    .select("id")
    .single();
  if (error) return { error: error.message };
  return { error: null, id: data?.id ? String(data.id) : undefined };
}

export async function listDiscussions(
  communityId: string,
  myId?: string | null,
): Promise<CommunityDiscussion[]> {
  if (!supabase) return [];
  const plain = await supabase
    .from("discussions")
    .select("*")
    .eq("community_id", communityId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (!plain.data?.length) return [];
  const ids = [...new Set(plain.data.map((r) => s((r as { author_id: string }).author_id)))];
  const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", ids);
  const byId = new Map((profiles ?? []).map((p) => [s((p as { id: string }).id), s((p as { name: string }).name, "Member")]));
  return plain.data.map((raw) => {
    const r = raw as Record<string, unknown>;
    const authorId = s(r.author_id);
    return {
      id: s(r.id),
      communityId: s(r.community_id),
      authorId,
      authorName: byId.get(authorId) ?? "Member",
      title: s(r.title),
      body: s(r.body),
      tag: r.tag == null ? null : s(r.tag),
      pinned: r.pinned === true,
      solved: r.solved === true,
      replyCount: Number(r.reply_count ?? 0),
      createdAt: s(r.created_at),
      mine: !!myId && authorId === myId,
    };
  });
}

export async function createDiscussion(input: {
  communityId: string;
  authorId: string;
  title: string;
  body: string;
}): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Cloud is offline" };
  const title = input.title.trim();
  if (!title) return { error: "Title is required" };
  const { error } = await supabase.from("discussions").insert({
    community_id: input.communityId,
    author_id: input.authorId,
    title,
    body: input.body.trim() || null,
    tag: "Open",
  });
  return { error: error?.message ?? null };
}

export async function addCommunityMember(
  communityId: string,
  userId: string,
  role: "member" | "moderator" | "admin" = "member",
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Cloud is offline" };
  const { error } = await supabase.from("community_members").upsert(
    { community_id: communityId, user_id: userId, role },
    { onConflict: "community_id,user_id" },
  );
  return { error: error?.message ?? null };
}

export async function removeCommunityMember(
  communityId: string,
  userId: string,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Cloud is offline" };
  const { error } = await supabase
    .from("community_members")
    .delete()
    .eq("community_id", communityId)
    .eq("user_id", userId);
  return { error: error?.message ?? null };
}

export async function searchProfiles(q: string, limit = 12) {
  if (!supabase) return [] as { id: string; name: string; company?: string; avatarUrl?: string }[];
  const term = q.trim();
  if (term.length < 2) return [];
  const { data } = await supabase
    .from("profiles")
    .select("id, name, company, avatar_url")
    .or(`name.ilike.%${term}%,company.ilike.%${term}%`)
    .limit(limit);
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      name: s(row.name, "Member"),
      company: row.company ? s(row.company) : undefined,
      avatarUrl: row.avatar_url ? s(row.avatar_url) : undefined,
    };
  });
}

export function communityRelTime(iso: string): string {
  if (!iso) return "";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  if (days < 14) return `${days}d`;
  return new Date(iso).toLocaleDateString();
}

/* --------------------------- thread replies ------------------------------ */

export type DiscussionReply = {
  id: string;
  discussionId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  body: string;
  createdAt: string;
  mine: boolean;
};

/** One thread with its author, for the thread screen's header. */
export async function fetchDiscussion(
  id: string,
  myId: string | null,
): Promise<CommunityDiscussion | null> {
  if (!supabase || !id) return null;
  const { data } = await supabase.from("discussions").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const r = data as Record<string, unknown>;
  const authorId = s(r.author_id);
  const { data: p } = await supabase
    .from("profiles")
    .select("name")
    .eq("id", authorId)
    .maybeSingle();
  return {
    id: s(r.id),
    communityId: s(r.community_id),
    authorId,
    authorName: s((p as { name?: string } | null)?.name, "Member"),
    title: s(r.title),
    body: s(r.body),
    tag: r.tag == null ? null : s(r.tag),
    pinned: r.pinned === true,
    solved: r.solved === true,
    replyCount: Number(r.reply_count ?? 0),
    createdAt: s(r.created_at),
    mine: !!myId && authorId === myId,
  };
}

export async function listDiscussionReplies(
  discussionId: string,
  myId: string | null,
): Promise<DiscussionReply[]> {
  if (!supabase || !discussionId) return [];
  const { data } = await supabase
    .from("discussion_replies")
    .select("id, discussion_id, author_id, body, created_at")
    .eq("discussion_id", discussionId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (!data?.length) return [];
  // One profile query for the whole thread rather than one per reply.
  const ids = [...new Set(data.map((r) => s((r as { author_id: string }).author_id)))];
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, name, avatar_url")
    .in("id", ids);
  const byId = new Map(
    (profiles ?? []).map((p) => [s((p as { id: string }).id), p as Record<string, unknown>]),
  );
  return data.map((raw) => {
    const r = raw as Record<string, unknown>;
    const authorId = s(r.author_id);
    const p = byId.get(authorId) ?? {};
    return {
      id: s(r.id),
      discussionId: s(r.discussion_id),
      authorId,
      authorName: s(p.name, "Member"),
      authorAvatar: p.avatar_url ? s(p.avatar_url) : undefined,
      body: s(r.body),
      createdAt: s(r.created_at),
      mine: !!myId && authorId === myId,
    };
  });
}

export async function postDiscussionReply(
  discussionId: string,
  authorId: string,
  body: string,
): Promise<{ error: string | null; id?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const t = body.trim();
  if (!t) return { error: "Write something first" };
  const { data, error } = await supabase
    .from("discussion_replies")
    .insert({ discussion_id: discussionId, author_id: authorId, body: t })
    .select("id")
    .single();
  if (error) return { error: error.message };
  return { error: null, id: data?.id ? String(data.id) : undefined };
}

/* ------------------------------ deleting --------------------------------- */

/*
 * Every delete checks the number of rows affected rather than the absence of an error.
 * RLS filters a forbidden row out of the statement instead of raising, so PostgREST
 * answers 204 for a delete that removed nothing — the exact shape of the bug that made
 * "delete message" appear to work while changing nothing.
 */

export async function deleteChannelMessage(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error, count } = await supabase
    .from("community_messages")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "You can only delete your own messages" };
  return { error: null };
}

export async function deleteDiscussion(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error, count } = await supabase
    .from("discussions")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "You can only delete your own threads" };
  return { error: null };
}

export async function deleteDiscussionReply(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error, count } = await supabase
    .from("discussion_replies")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "You can only delete your own replies" };
  return { error: null };
}

/** Cheap reason-to-return for the Clubs hub — one count + one next event. */
export type ClubPulse = {
  openQuestions: number;
  nextEvent: {
    id: string;
    slug?: string;
    title: string;
    communityId: string;
    startsAt?: string;
    city?: string;
  } | null;
};

export async function fetchClubPulse(communityIds: string[]): Promise<ClubPulse> {
  const empty: ClubPulse = { openQuestions: 0, nextEvent: null };
  if (!supabase || communityIds.length === 0) return empty;
  const ids = communityIds.slice(0, 40);
  const now = new Date().toISOString();
  const [questions, events] = await Promise.all([
    supabase
      .from("discussions")
      .select("id", { count: "exact", head: true })
      .in("community_id", ids)
      .not("solved", "eq", true),
    supabase
      .from("events")
      .select("id, slug, title, community_id, starts_at, city")
      .in("community_id", ids)
      .is("deleted_at", null)
      .neq("admin_status", "rejected")
      .gte("starts_at", now)
      .order("starts_at", { ascending: true })
      .limit(1),
  ]);
  const row = (events.data?.[0] ?? null) as Record<string, unknown> | null;
  return {
    openQuestions: questions.count ?? 0,
    nextEvent: row
      ? {
          id: s(row.id),
          slug: s(row.slug) || undefined,
          title: s(row.title),
          communityId: s(row.community_id),
          startsAt: s(row.starts_at) || undefined,
          city: s(row.city) || undefined,
        }
      : null,
  };
}
