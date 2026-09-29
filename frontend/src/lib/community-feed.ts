/**
 * Live data for one community's page, read by community id rather than derived
 * from the global store (which only re-polls shared content every ~90s).
 */
import { mapEventRow } from "@/lib/events";
import type { EventItem } from "@/lib/mock";
import { mapPostRow } from "@/lib/posts";
import type { FeedPost } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";

type Row = Record<string, unknown>;

export const POST_SELECT =
  "*, author:profiles!posts_author_id_fkey(id, handle, name, role, company, city, verified, trust_score, avatar_url), business:businesses!posts_business_id_fkey(id, name, slug, logo_url, verified), media:post_media(id, kind, url, label, position)";

/**
 * Posts shared into a community, newest first. A post is linked either by its
 * own posts.community_id or through post_communities (the composer's
 * "share to communities" path), so both are read and merged.
 * Returns null when the read fails, so the caller can keep what it shows.
 */
export async function fetchCommunityPosts(communityId: string, limit = 50): Promise<FeedPost[] | null> {
  const sb = supabase;
  if (!sb) return null;
  const [direct, linked] = await Promise.all([
    sb.from("posts").select(POST_SELECT).eq("community_id", communityId).order("created_at", { ascending: false }).limit(limit),
    sb.from("post_communities").select("post_id").eq("community_id", communityId).limit(limit * 2),
  ]);
  if (direct.error) return null;
  const rows = new Map<string, Row>();
  for (const r of (direct.data ?? []) as Row[]) rows.set(String(r.id), r);
  const missing = [
    ...new Set(((linked.data ?? []) as Row[]).map((r) => String(r.post_id ?? "")).filter((id) => id && !rows.has(id))),
  ];
  if (missing.length) {
    const more = await sb.from("posts").select(POST_SELECT).in("id", missing.slice(0, limit));
    for (const r of (more.data ?? []) as Row[]) rows.set(String(r.id), r);
  }
  return [...rows.values()]
    .filter((r) => !r.deleted_at)
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .slice(0, limit)
    .map((r): FeedPost | null => {
      const p = mapPostRow(r);
      return p ? { ...p, createdAt: String(r.created_at ?? "") || undefined } : null;
    })
    .filter((p): p is FeedPost => !!p);
}

/** Events hosted in a community (not soft-deleted). Null on failure. */
export async function fetchCommunityEvents(communityId: string): Promise<EventItem[] | null> {
  const sb = supabase;
  if (!sb) return null;
  const { data, error } = await sb
    .from("events")
    .select("*")
    .eq("community_id", communityId)
    .is("deleted_at", null)
    .order("starts_at", { ascending: true })
    .limit(100);
  if (error) return null;
  return ((data ?? []) as Row[]).map(mapEventRow);
}
