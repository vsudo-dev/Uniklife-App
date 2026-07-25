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
  /**
   * Changes each refresh / re-enter. Applies a small, deterministic-per-seed
   * jitter so the SAME formula produces a slightly different order every time —
   * posts shuffle up/down a little so the feed never feels frozen. Same seed →
   * same order (stable while scrolling); new seed → gentle reshuffle.
   */
  seed?: number;
};

/** How far a post may drift from its formula rank (For You additive score). */
const FORYOU_JITTER = 1.8;

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Deterministic 0..1 from (seed, id) — a post keeps its jitter for a given seed. */
function seededRand(seed: number, id: string): number {
  let x = (hashStr(id) ^ Math.imul(seed >>> 0 || 1, 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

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
  const seed = ctx.seed ?? 0;
  const scored = posts.map((p, i) => {
    const engagement = Math.log2(1 + engagementWeight(p)) * 1.4;
    const recency = Math.exp(-i / 14) * 5;
    const affinity = conns && p.author?.name && conns.has(p.author.name) ? 4 : 0;
    const rel = relevance(p, keys) * 1.2;
    const trust = (p.author?.verified ? 1 : 0) + Math.min(2, (p.author?.trust || 0) / 50);
    const jitter = (seededRand(seed, p.id || String(i)) - 0.5) * FORYOU_JITTER;
    return { p, i, score: engagement + recency + affinity + rel + trust + jitter };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return diversifyByAuthor(scored.map((x) => x.p));
}

/**
 * Trending — engagement heat with a gentle recency decay. High-engagement
 * posts rise regardless of who you follow, but stale ones fade. No affinity or
 * relevance, so it never matches For You.
 */
export function rankTrending(posts: FeedPost[], seed = 0): FeedPost[] {
  return posts
    .map((p, i) => {
      const heat = engagementWeight(p) * Math.exp(-i / 40);
      const r = seededRand(seed, p.id || String(i));
      // ±20% wobble keeps hot posts on top but swaps near-neighbours; the tiny
      // additive term randomises otherwise-tied (zero-engagement) posts.
      return { p, i, key: heat * (0.8 + r * 0.4) + r * 0.01 };
    })
    .sort((a, b) => b.key - a.key || a.i - b.i)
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
