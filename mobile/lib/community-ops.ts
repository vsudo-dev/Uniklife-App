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
};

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
      id: s((existing as { id: string }).id),
      communityId,
      name: s((existing as { name: string }).name, "general"),
      kind: s((existing as { kind: string }).kind, "text"),
    };
  }
  const { data, error } = await supabase
    .from("community_channels")
    .insert({ community_id: communityId, name: "general", kind: "text", position: 0 })
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: s((data as { id: string }).id),
    communityId,
    name: "general",
    kind: "text",
  };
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

export async function listDiscussions(communityId: string): Promise<CommunityDiscussion[]> {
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
