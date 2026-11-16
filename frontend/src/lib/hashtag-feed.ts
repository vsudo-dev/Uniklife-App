/**
 * Posts carrying one hashtag, newest first, for the /hashtag/[tag] page.
 *
 * The database narrows with a case-insensitive `ilike '%#tag%'`, which also
 * matches longer tags (`#ubm` inside `#ubmx`), so every page is then filtered
 * with the shared tokeniser. Reads go through the signed-in client, so RLS
 * decides visibility exactly as it does for the home feed.
 */
import { POST_SELECT } from "@/lib/community-feed";
import { hasHashtag, normalizeHashtag } from "@/lib/hashtags";
import { mapPostRow } from "@/lib/posts";
import type { FeedPost } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";

type Row = Record<string, unknown>;

export const HASHTAG_PAGE_SIZE = 20;

/**
 * One page of rows starting at `offset` (a row offset, not a post count).
 * Returns the matching posts, the next offset and whether more rows exist.
 * Null when the read fails.
 */
export async function fetchHashtagPosts(
  tag: string,
  offset = 0,
  limit = HASHTAG_PAGE_SIZE,
): Promise<{ posts: FeedPost[]; nextOffset: number; hasMore: boolean } | null> {
  const sb = supabase;
  const t = normalizeHashtag(tag);
  if (!sb || !t) return null;
  // Escape ilike wildcards so a `_` in a tag is literal.
  const pattern = `%#${t.replace(/[\%_]/g, (c) => `\${c}`)}%`;
  const { data, error } = await sb
    .from("posts")
    .select(POST_SELECT)
    .ilike("text", pattern)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) return null;
  const rows = (data ?? []) as Row[];
  const posts = rows
    .filter((r) => !r.deleted_at && hasHashtag(String(r.text ?? ""), t))
    .map((r): FeedPost | null => {
      const p = mapPostRow(r);
      return p ? { ...p, createdAt: String(r.created_at ?? "") || undefined } : null;
    })
    .filter((p): p is FeedPost => !!p);
  return { posts, nextOffset: offset + rows.length, hasMore: rows.length === limit };
}
