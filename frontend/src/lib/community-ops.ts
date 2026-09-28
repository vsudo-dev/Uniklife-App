/* ---------------------------------------------------------------------------
   Community operations — chat, discussions, members (Supabase).
--------------------------------------------------------------------------- */

import { shareUrl } from "@/lib/site";
import { supabase } from "@/lib/supabase/client";

export type CommunityChannel = {
  id: string;
  communityId: string;
  name: string;
  kind: string;
  position: number;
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
  authorAvatar?: string;
  title: string;
  body: string;
  tag: string | null;
  pinned: boolean;
  solved: boolean;
  replyCount: number;
  createdAt: string;
};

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

export type ProfileHit = {
  id: string;
  name: string;
  email?: string;
  role?: string;
  company?: string;
  avatarUrl?: string;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export async function ensureGeneralChannel(communityId: string): Promise<CommunityChannel | null> {
  if (!supabase || !communityId) return null;
  const { data: existing } = await supabase
    .from("community_channels")
    .select("*")
    .eq("community_id", communityId)
    .eq("name", "general")
    .maybeSingle();
  if (existing) {
    return {
      id: s(existing.id),
      communityId,
      name: s(existing.name, "general"),
      kind: s(existing.kind, "text"),
      position: Number(existing.position ?? 0),
    };
  }
  const { data, error } = await supabase
    .from("community_channels")
    .insert({ community_id: communityId, name: "general", kind: "text", position: 0 })
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: s(data.id),
    communityId,
    name: "general",
    kind: "text",
    position: 0,
  };
}

export async function listChannels(communityId: string): Promise<CommunityChannel[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("community_channels")
    .select("*")
    .eq("community_id", communityId)
    .order("position", { ascending: true });
  if (!data?.length) {
    const gen = await ensureGeneralChannel(communityId);
    return gen ? [gen] : [];
  }
  return data.map((r) => ({
    id: s((r as { id: string }).id),
    communityId,
    name: s((r as { name: string }).name),
    kind: s((r as { kind: string }).kind, "text"),
    position: Number((r as { position: number }).position ?? 0),
  }));
}

export async function listChannelMessages(
  channelId: string,
  myId: string | null,
  limit = 80,
): Promise<CommunityChatMessage[]> {
  if (!supabase || !channelId) return [];
  const { data, error } = await supabase
    .from("community_messages")
    .select("id, channel_id, author_id, text, created_at, author:profiles!community_messages_author_id_fkey(name, avatar_url)")
    .eq("channel_id", channelId)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error || !data) {
    // Fallback without embed
    const plain = await supabase
      .from("community_messages")
      .select("id, channel_id, author_id, text, created_at")
      .eq("channel_id", channelId)
      .order("created_at", { ascending: true })
      .limit(limit);
    if (!plain.data?.length) return [];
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

  return data.map((raw) => {
    const r = raw as Record<string, unknown>;
    const author = (r.author ?? null) as Record<string, unknown> | null;
    const authorId = s(r.author_id);
    return {
      id: s(r.id),
      channelId: s(r.channel_id),
      authorId,
      authorName: s(author?.name, "Member"),
      authorAvatar: author?.avatar_url ? s(author.avatar_url) : undefined,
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
  if (!supabase) return { error: "Service unavailable" };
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

export async function listDiscussions(communityId: string): Promise<CommunityDiscussion[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("discussions")
    .select("*, author:profiles!discussions_author_id_fkey(name, avatar_url)")
    .eq("community_id", communityId)
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);

  if (!data) {
    const plain = await supabase
      .from("discussions")
      .select("*")
      .eq("community_id", communityId)
      .order("created_at", { ascending: false })
      .limit(50);
    return (plain.data ?? []).map((raw) => {
      const r = raw as Record<string, unknown>;
      return {
        id: s(r.id),
        communityId: s(r.community_id),
        authorId: s(r.author_id),
        authorName: "Member",
        title: s(r.title),
        body: s(r.body),
        tag: r.tag == null ? null : s(r.tag),
        pinned: r.pinned === true,
        solved: r.solved === true,
        replyCount: Number(r.reply_count ?? 0),
        createdAt: s(r.created_at),
      };
    });
  }

  return data.map((raw) => {
    const r = raw as Record<string, unknown>;
    const author = (r.author ?? null) as Record<string, unknown> | null;
    const av = s(author?.avatar_url).trim();
    return {
      id: s(r.id),
      communityId: s(r.community_id),
      authorId: s(r.author_id),
      authorName: s(author?.name, "Member"),
      authorAvatar: av || undefined,
      title: s(r.title),
      body: s(r.body),
      tag: r.tag == null ? null : s(r.tag),
      pinned: r.pinned === true,
      solved: r.solved === true,
      replyCount: Number(r.reply_count ?? 0),
      createdAt: s(r.created_at),
    };
  });
}

export async function createDiscussion(input: {
  communityId: string;
  authorId: string;
  title: string;
  body: string;
}): Promise<{ error: string | null; id?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const title = input.title.trim();
  if (!title) return { error: "Title is required" };
  const { data, error } = await supabase
    .from("discussions")
    .insert({
      community_id: input.communityId,
      author_id: input.authorId,
      title,
      body: input.body.trim() || null,
      tag: "Open",
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  return { error: null, id: data?.id ? String(data.id) : undefined };
}

export async function listDiscussionReplies(
  discussionId: string,
  myId: string | null,
): Promise<DiscussionReply[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("discussion_replies")
    .select("*, author:profiles!discussion_replies_author_id_fkey(name, avatar_url)")
    .eq("discussion_id", discussionId)
    .order("created_at", { ascending: true })
    .limit(100);

  if (!data) {
    const plain = await supabase
      .from("discussion_replies")
      .select("*")
      .eq("discussion_id", discussionId)
      .order("created_at", { ascending: true });
    return (plain.data ?? []).map((raw) => {
      const r = raw as Record<string, unknown>;
      const authorId = s(r.author_id);
      return {
        id: s(r.id),
        discussionId: s(r.discussion_id),
        authorId,
        authorName: "Member",
        body: s(r.body),
        createdAt: s(r.created_at),
        mine: !!myId && authorId === myId,
      };
    });
  }

  return data.map((raw) => {
    const r = raw as Record<string, unknown>;
    const author = (r.author ?? null) as Record<string, unknown> | null;
    const authorId = s(r.author_id);
    const av = s(author?.avatar_url).trim();
    return {
      id: s(r.id),
      discussionId: s(r.discussion_id),
      authorId,
      authorName: s(author?.name, "Member"),
      authorAvatar: av || undefined,
      body: s(r.body),
      createdAt: s(r.created_at),
      mine: !!myId && authorId === myId,
    };
  });
}

export async function postDiscussionReply(input: {
  discussionId: string;
  authorId: string;
  body: string;
}): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const body = input.body.trim();
  if (!body) return { error: "Reply is empty" };
  const { error } = await supabase.from("discussion_replies").insert({
    discussion_id: input.discussionId,
    author_id: input.authorId,
    body,
  });
  if (error) return { error: error.message };
  // Best-effort reply_count bump
  try {
    const { count } = await supabase
      .from("discussion_replies")
      .select("*", { count: "exact", head: true })
      .eq("discussion_id", input.discussionId);
    if (typeof count === "number") {
      await supabase.from("discussions").update({ reply_count: count }).eq("id", input.discussionId);
    }
  } catch {
    /* ignore */
  }
  return { error: null };
}

export async function searchProfiles(q: string, limit = 12): Promise<ProfileHit[]> {
  if (!supabase) return [];
  // Strip PostgREST filter metacharacters — a comma or paren in the term would
  // rewrite the .or() filter structure (same guard as search.ts).
  const term = q.replace(/[%_*,()]/g, " ").replace(/\s+/g, " ").trim();
  if (term.length < 2) return [];
  const { data } = await supabase
    .from("profiles")
    .select("id, name, email, role, company, avatar_url")
    .or(`name.ilike.%${term}%,email.ilike.%${term}%,company.ilike.%${term}%`)
    .limit(limit);
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      name: s(row.name, "Member"),
      email: row.email ? s(row.email) : undefined,
      role: row.role ? s(row.role) : undefined,
      company: row.company ? s(row.company) : undefined,
      avatarUrl: row.avatar_url ? s(row.avatar_url) : undefined,
    };
  });
}

export type CommunityMemberRow = {
  userId: string;
  role: string;
  badge?: string;
  name: string;
  roleLabel?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  /** profiles.trust_score, when above zero. */
  trust?: number;
};

/** Members per page. A district community has thousands; loading them all
    (and then `.in()`-ing every id against profiles) is what made community
    pages hang — the profile request URL alone ran past what servers accept. */
export const MEMBER_PAGE_SIZE = 50;

/**
 * One page of a community roster, joined onto profiles.
 *
 * Mirrors mobile's fetchCommunityMembers. Staff first (the `member_role` enum
 * is declared owner → member, so ordering by it is the rank), then by join
 * date, and the profile lookup is only ever this page's ids.
 */
export async function listCommunityMembers(
  communityId: string,
  offset = 0,
  limit = MEMBER_PAGE_SIZE,
): Promise<{ rows: CommunityMemberRow[]; total: number | null; hasMore: boolean }> {
  const empty = { rows: [], total: 0, hasMore: false };
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(communityId)) return empty;
  const { data: rows, count } = await supabase
    .from("community_members")
    .select("user_id, role, badge", { count: "exact" })
    .eq("community_id", communityId)
    .order("role", { ascending: true })
    .order("joined_at", { ascending: true })
    .order("user_id", { ascending: true })
    .range(offset, offset + limit - 1);
  if (!rows?.length) return { ...empty, total: count ?? 0 };
  const ids = rows.map((r) => s((r as { user_id: string }).user_id)).filter(Boolean);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, name, role, company, city, avatar_url, trust_score")
    .in("id", ids);
  const byId = new Map(
    (profiles ?? []).map((p) => [s((p as { id: string }).id), p as Record<string, unknown>]),
  );
  const mapped = rows.map((r) => {
    const row = r as { user_id: string; role: string; badge?: string };
    const p = byId.get(row.user_id) ?? {};
    return {
      userId: row.user_id,
      role: s(row.role, "member"),
      badge: row.badge ? s(row.badge) : undefined,
      name: s(p.name, "Member"),
      roleLabel: p.role ? s(p.role) : undefined,
      company: p.company ? s(p.company) : undefined,
      city: p.city ? s(p.city) : undefined,
      avatarUrl: p.avatar_url ? s(p.avatar_url) : undefined,
      trust: typeof p.trust_score === "number" && p.trust_score > 0 ? p.trust_score : undefined,
    };
  });
  return {
    rows: mapped,
    total: count ?? null,
    hasMore: count != null ? offset + rows.length < count : rows.length >= limit,
  };
}

/** The signed-in member's role in a community, or null when not a member —
    asked directly, since with a paged roster they may not be on page one. */
export async function fetchMyCommunityRole(
  communityId: string,
  userId: string | null | undefined,
): Promise<string | null> {
  if (!supabase || !userId || !/^[0-9a-f-]{36}$/i.test(communityId)) return null;
  const { data } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", communityId)
    .eq("user_id", userId)
    .maybeSingle();
  return data ? s((data as { role: string }).role, "member") : null;
}

export async function addCommunityMember(
  communityId: string,
  userId: string,
  role: "member" | "moderator" | "admin" = "member",
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("community_members").upsert(
    { community_id: communityId, user_id: userId, role },
    { onConflict: "community_id,user_id" },
  );
  if (error) return { error: error.message };
  // Best-effort count
  try {
    const { count } = await supabase
      .from("community_members")
      .select("*", { count: "exact", head: true })
      .eq("community_id", communityId);
    if (typeof count === "number") {
      await supabase.from("communities").update({ member_count: count }).eq("id", communityId);
    }
  } catch {
    /* ignore */
  }
  return { error: null };
}

export async function removeCommunityMember(
  communityId: string,
  userId: string,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase
    .from("community_members")
    .delete()
    .eq("community_id", communityId)
    .eq("user_id", userId);
  if (error) return { error: error.message };
  try {
    const { count } = await supabase
      .from("community_members")
      .select("*", { count: "exact", head: true })
      .eq("community_id", communityId);
    if (typeof count === "number") {
      await supabase.from("communities").update({ member_count: count }).eq("id", communityId);
    }
  } catch {
    /* ignore */
  }
  return { error: null };
}

export async function setCommunityMemberRole(
  communityId: string,
  userId: string,
  role: "member" | "moderator" | "admin",
): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase
    .from("community_members")
    .update({ role })
    .eq("community_id", communityId)
    .eq("user_id", userId);
  return { error: error?.message ?? null };
}

export async function deleteCommunityRemote(communityId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!/^[0-9a-f-]{36}$/i.test(communityId)) {
    return { error: "Community is not synced to the server yet" };
  }
  // Soft-delete first (keeps history); fall back to hard delete.
  const soft = await supabase
    .from("communities")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", communityId);
  if (!soft.error) return { error: null };
  const hard = await supabase.from("communities").delete().eq("id", communityId);
  return { error: hard.error?.message ?? soft.error.message };
}

/** Pinned to the published address — see lib/site.ts. */
export function communityInviteUrl(slugOrId: string): string {
  return shareUrl(`/community/${slugOrId}`);
}

export function relTime(iso: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  if (days < 14) return `${days}d`;
  return new Date(iso).toLocaleDateString();
}

/* ------------------------------- deleting -------------------------------- */

/*
 * Each of these checks the number of rows affected rather than the absence of an
 * error. RLS removes a forbidden row from the statement instead of raising, so
 * PostgREST answers success for a delete that changed nothing — which is how "delete
 * message" shipped looking like it worked while doing nothing at all.
 */

export async function deleteChannelMessage(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error, count } = await supabase
    .from("community_messages")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "You can only delete your own messages" };
  return {};
}

export async function deleteDiscussion(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error, count } = await supabase
    .from("discussions")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "You can only delete your own threads" };
  return {};
}

export async function deleteDiscussionReply(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error, count } = await supabase
    .from("discussion_replies")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "You can only delete your own replies" };
  return {};
}
