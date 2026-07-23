/* ---------------------------------------------------------------------------
   Feed ranking — the structure top-tier apps use to keep tabs distinct.

   The incoming `posts` are already newest-first (created_at desc), so array
   INDEX is the recency signal (0 = newest). Each tab derives a different order
   from the same pool:

     • For You  — a personalized BLEND: diminishing engagement + recency +
                  affinity (people you follow) + relevance, then authors spread
                  out. Never pure engagement (≠ Trending), never pure recency
                  (≠ Latest).
     • Trending — engagement HEAT with a gentle recency decay and no
                  personalization: what's hot for everyone right now.
     • Latest   — the array as-is (pure recency).

   Kept in sync with src/lib/feed-rank.ts (web).
--------------------------------------------------------------------------- */

import type { FeedPost } from "@/lib/types";

export type ForYouContext = {
  /** Author ids the viewer follows/connects with — a strong For-You boost. */
  connectionIds?: Set<string>;
  /** Lowercased interest keywords (industry, city…) for soft relevance. */
  keywords?: string[];
};

/** Comments and shares signal more intent than a like — weight them higher. */
function engagementWeight(p: FeedPost): number {
  return (p.like_count || 0) + 2 * (p.comment_count || 0) + 1.5 * (p.share_count || 0);
}

function relevance(p: FeedPost, keys: string[]): number {
  if (!keys.length) return 0;
  const hay = `${p.text || ""} ${p.author?.company || ""} ${p.author?.city || ""}`.toLowerCase();
  return keys.reduce((n, k) => n + (hay.includes(k) ? 1 : 0), 0);
}

/**
 * For You — personalized blend. Engagement is log-scaled so one viral post
 * can't dominate (that's Trending's job); recency, affinity and relevance make
 * it personal; a final pass spreads authors so no one stacks consecutively.
 */
export function rankForYou(posts: FeedPost[], ctx: ForYouContext = {}): FeedPost[] {
  const conns = ctx.connectionIds;
  const keys = ctx.keywords ?? [];
  const scored = posts.map((p, i) => {
    const engagement = Math.log2(1 + engagementWeight(p)) * 1.4;
    const recency = Math.exp(-i / 14) * 5;
    const affinity = conns && p.author_id && conns.has(p.author_id) ? 4 : 0;
    const rel = relevance(p, keys) * 1.2;
    const trust = (p.author?.verified ? 1 : 0) + Math.min(2, (p.author?.trust_score || 0) / 50);
    return { p, i, score: engagement + recency + affinity + rel + trust };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return diversifyByAuthor(scored.map((x) => x.p));
}

/**
 * Trending — engagement heat with a gentle recency decay. High-engagement
 * posts rise regardless of who you follow, but stale ones fade. No affinity or
 * relevance, so it never matches For You.
 */
export function rankTrending(posts: FeedPost[]): FeedPost[] {
  return posts
    .map((p, i) => ({ p, i, heat: engagementWeight(p) * Math.exp(-i / 40) }))
    .sort((a, b) => b.heat - a.heat || a.i - b.i)
    .map((x) => x.p);
}

/** Round-robin authors so the same person never appears back-to-back. */
function diversifyByAuthor(posts: FeedPost[]): FeedPost[] {
  const out: FeedPost[] = [];
  const pending = posts.map((p, i) => ({ p, key: p.author_id || `__${i}` }));
  let last: string | null = null;
  while (pending.length) {
    let idx = pending.findIndex((x) => x.key !== last);
    if (idx === -1) idx = 0;
    const [pick] = pending.splice(idx, 1);
    out.push(pick.p);
    last = pick.key;
  }
  return out;
}
