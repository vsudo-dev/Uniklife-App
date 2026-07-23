/* ---------------------------------------------------------------------------
   Feed ranking — the structure top-tier apps use to keep tabs distinct.

   The store's `posts` are newest-first, so array INDEX is the recency signal
   (0 = newest). Each tab derives a different order from the same pool:

     • For You  — a personalized BLEND: diminishing engagement + recency +
                  affinity (connections) + relevance, then authors spread out.
                  Never pure engagement (≠ Trending), never pure recency
                  (≠ Latest).
     • Trending — engagement HEAT with a gentle recency decay, no
                  personalization: what's hot for everyone right now.
     • Latest   — the array as-is (pure recency).

   Kept in sync with mobile/lib/feed-rank.ts.
--------------------------------------------------------------------------- */

import type { FeedPost } from "@/lib/store";

export type ForYouContext = {
  /** Display names of connected people — a strong For-You boost. */
  connectedNames?: Set<string>;
  /** Lowercased interest keywords (industry, city…) for soft relevance. */
  keywords?: string[];
};

/** Comments and shares signal more intent than a like — weight them higher. */
function commentsCount(p: FeedPost): number {
  return Math.max(p.comments || 0, p.commentList?.length || 0);
}
function engagementWeight(p: FeedPost): number {
  return (p.likes || 0) + 2 * commentsCount(p) + 1.5 * (p.shares || 0);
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
  const conns = ctx.connectedNames;
  const keys = ctx.keywords ?? [];
  const scored = posts.map((p, i) => {
    const engagement = Math.log2(1 + engagementWeight(p)) * 1.4;
    const recency = Math.exp(-i / 14) * 5;
    const affinity = conns && p.author?.name && conns.has(p.author.name) ? 4 : 0;
    const rel = relevance(p, keys) * 1.2;
    const trust = (p.author?.verified ? 1 : 0) + Math.min(2, (p.author?.trust || 0) / 50);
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
  const pending = posts.map((p, i) => ({ p, key: p.author?.name || `__${i}` }));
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
