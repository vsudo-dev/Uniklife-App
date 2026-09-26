/* ---------------------------------------------------------------------------
   Feed ranking.

   The shape every large feed converges on — LinkedIn, Instagram, TikTok all
   describe some version of it — is four stages, and the interesting one is the
   last:

     retrieve candidates → score → re-rank for diversity → decay what was seen

   Stage four is what makes a feed feel alive. Randomness does not: reshuffling
   the same twenty cards produces a different order of the same feed, which
   reads as noise, not novelty. Knowing what you were already shown, and letting
   it sink, is what makes the next visit genuinely different.

   Two rules from the brief shape everything here:

   · "Last 7 days first, but show every post." Those pull against each other if
     you filter, so nothing is filtered. Posts are TIERED — recent ones form the
     primary pool, older ones are appended behind them. Every post stays
     reachable; the recent ones simply get the top of the feed.

   · "Changes frequently, based on personalization topics." Personalization was
     the missing input entirely: the old ranker greped the member's own company,
     role and city out of their profile and never looked at the topics they
     actually chose during onboarding.

   Kept in sync with mobile/lib/feed-rank.ts.
--------------------------------------------------------------------------- */

import type { FeedPost } from "@/lib/store";
import { seenPenalty, seenSnapshot, sessionSeen } from "@/lib/feed-seen";

/** The window that owns the top of the feed. Everything older is backfill. */
export const FRESH_WINDOW_DAYS = 7;
const FRESH_WINDOW_MS = FRESH_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export type ForYouContext = {
  /** Display names of connected people — a strong For-You boost. */
  connectedNames?: Set<string>;
  /** Lowercased interest keywords (industry, city…) for soft relevance. */
  keywords?: string[];
  /**
   * Topics the member explicitly chose during onboarding, lowercased.
   *
   * Weighted above `keywords`: "I follow Exports" is a stated preference,
   * where a keyword scraped from a headline is an inference.
   */
  topics?: string[];
  /**
   * Topics inferred from what they actually engage with, lowercased.
   *
   * Stated interest and revealed interest disagree more often than people
   * expect — this is the half that keeps the feed honest when they do.
   */
  engagedTopics?: string[];
  /**
   * Changes per visit. Applies a small deterministic jitter so equally-scored
   * posts trade places between sessions. Deliberately small: rotation is the
   * job of the seen-decay below, not of randomness.
   */
  seed?: number;
  /** Injectable for tests; defaults to now. */
  now?: number;
};

/** How far a post may drift from its formula rank (additive score). */
const FORYOU_JITTER = 1.2;

/** What a full seen-penalty costs. Large enough to sink a post below unseen
    peers of similar quality, not so large that a great post never returns. */
const SEEN_WEIGHT = 6;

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

/**
 * Age in hours, from the real timestamp.
 *
 * Falls back to array position when a post has no timestamp — seeded demo rows
 * and optimistic local posts do not. Treating those as "brand new" would let
 * every unsaved draft outrank the whole feed, so position stands in at roughly
 * an hour per slot.
 */
function ageHours(p: FeedPost, index: number, now: number): number {
  if (p.createdAt) {
    const t = Date.parse(p.createdAt);
    if (Number.isFinite(t)) return Math.max(0, (now - t) / 3600000);
  }
  return index;
}

function isFresh(p: FeedPost, index: number, now: number): boolean {
  return ageHours(p, index, now) * 3600000 < FRESH_WINDOW_MS;
}

/** The text a post can be matched against for topical relevance. */
function haystack(p: FeedPost): string {
  return `${p.text || ""} ${p.author?.company || ""} ${p.author?.city || ""} ${
    p.author?.role || ""
  } ${p.business?.name || ""}`.toLowerCase();
}

function matchCount(hay: string, keys: string[]): number {
  if (!keys.length) return 0;
  let n = 0;
  for (const k of keys) if (k && hay.includes(k)) n += 1;
  return n;
}

/**
 * Topics a member demonstrably cares about, read from what they engaged with.
 *
 * Cheap and local: the posts they reacted to, commented on or saved are already
 * in the store. Stated topics say what someone wants to be interested in;
 * this says what they actually opened.
 */
export function engagedTopicsFrom(posts: FeedPost[], limit = 12): string[] {
  const freq = new Map<string, number>();
  for (const p of posts) {
    const engaged = p.liked || p.saved || !!p.reaction;
    if (!engaged) continue;
    const words = `${p.text || ""} ${p.author?.company || ""}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 4 && !STOPWORDS.has(w));
    for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  }
  return [...freq.entries()]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

const STOPWORDS = new Set([
  "about", "after", "again", "their", "there", "these", "those", "which", "would",
  "could", "should", "where", "while", "being", "every", "other", "under", "still",
  "https", "http", "www", "com", "from", "with", "have", "this", "that", "your",
  "will", "just", "than", "then", "them", "they", "what", "when", "been", "more",
  "most", "some", "such", "only", "over", "also", "into", "here", "very", "much",
]);

type Scored = { p: FeedPost; i: number; score: number; fresh: boolean };

/**
 * For You — a personalized blend, freshest seven days first.
 *
 * Engagement is log-scaled so one viral post cannot dominate (that is
 * Trending's job). Recency, affinity and topical fit make it personal. Anything
 * already shown is pushed down but never dropped, so the feed rotates through
 * everything instead of replaying its greatest hits.
 */
export function rankForYou(posts: FeedPost[], ctx: ForYouContext = {}): FeedPost[] {
  const conns = ctx.connectedNames;
  const keys = ctx.keywords ?? [];
  const topics = ctx.topics ?? [];
  const engaged = ctx.engagedTopics ?? [];
  const seed = ctx.seed ?? 0;
  const now = ctx.now ?? Date.now();
  const snapshot = seenSnapshot();
  const session = sessionSeen();

  const scored: Scored[] = posts.map((p, i) => {
    const hours = ageHours(p, i, now);
    const hay = haystack(p);

    /* Log-scaled AND capped. Log scaling alone only slows the growth — it does
       not stop it, so a post with thousands of reactions still outscored every
       other signal combined and For You quietly collapsed into Trending. The
       cap is what actually keeps the tabs different. */
    const engagement = Math.min(8, Math.log2(1 + engagementWeight(p)) * 1.4);
    /* Decays over days rather than array slots, so a quiet day does not make
       a week-old post look current just because nothing was posted after it. */
    const recency = Math.exp(-hours / 36) * 5;
    /* Someone you know is worth roughly a very well-engaged post. Deliberately
       not worth MORE: the Following tab already exists for network-only, so For
       You stays a blend rather than a second copy of it. */
    const affinity = conns && p.author?.name && conns.has(p.author.name) ? 5.5 : 0;
    /* Stated topics outrank scraped keywords: one is a choice, the other a
       guess. Both are capped so a post stuffed with matches cannot run away. */
    const topical = Math.min(3, matchCount(hay, topics)) * 2.2;
    const rel = Math.min(3, matchCount(hay, keys)) * 1.1;
    const behaviour = Math.min(3, matchCount(hay, engaged)) * 1.4;
    const trust = (p.author?.verified ? 1 : 0) + Math.min(2, (p.author?.trust || 0) / 50);
    const jitter = (seededRand(seed, p.id || String(i)) - 0.5) * FORYOU_JITTER;
    const seenDrop = seenPenalty(p.id, now, snapshot, session) * SEEN_WEIGHT;

    return {
      p,
      i,
      fresh: hours * 3600000 < FRESH_WINDOW_MS,
      score:
        engagement + recency + affinity + topical + rel + behaviour + trust + jitter - seenDrop,
    };
  });

  return tierAndDiversify(scored);
}

/**
 * Trending — what is hot right now, for everyone.
 *
 * Velocity, not volume: engagement per hour since posting. Raw totals just rank
 * the oldest popular posts forever, which is how a "Trending" tab ends up
 * showing the same month-old post every day. A three-day-old post with fifty
 * reactions is genuinely hotter than a month-old one with sixty, and this says
 * so. No affinity or topical scoring, so it never collapses into For You.
 */
export function rankTrending(
  posts: FeedPost[],
  seed = 0,
  opts: { now?: number } = {},
): FeedPost[] {
  const now = opts.now ?? Date.now();
  const snapshot = seenSnapshot();
  const session = sessionSeen();

  const scored: Scored[] = posts.map((p, i) => {
    const hours = ageHours(p, i, now);
    /* +6 keeps a minutes-old post with two likes from dividing its way to the
       top before anyone has had a chance to see it. */
    const velocity = engagementWeight(p) / (hours + 6);
    const heat = Math.log2(1 + velocity * 24) * 4;
    const r = seededRand(seed, p.id || String(i));
    const wobble = (r - 0.5) * 0.6;
    const seenDrop = seenPenalty(p.id, now, snapshot, session) * SEEN_WEIGHT;
    return {
      p,
      i,
      fresh: hours * 3600000 < FRESH_WINDOW_MS,
      score: heat + wobble - seenDrop,
    };
  });

  return tierAndDiversify(scored);
}

/**
 * Recent posts first, everything else behind them, authors spread out.
 *
 * The tier split is a hard boundary rather than another score term on purpose:
 * a weight can always be outbid, and "this week's posts come first" is a
 * promise about the feed, not a preference. Sorting inside each tier is what
 * the scores are for.
 */
function tierAndDiversify(scored: Scored[]): FeedPost[] {
  const fresh = scored.filter((s) => s.fresh).sort(byScore);
  const older = scored.filter((s) => !s.fresh).sort(byScore);
  return [
    ...diversifyByAuthor(fresh.map((s) => s.p)),
    ...diversifyByAuthor(older.map((s) => s.p)),
  ];
}

function byScore(a: Scored, b: Scored): number {
  return b.score - a.score || a.i - b.i;
}

/** Round-robin authors so the same person never appears back-to-back. */
function diversifyByAuthor(posts: FeedPost[]): FeedPost[] {
  const out: FeedPost[] = [];
  const pending = posts.map((p, i) => ({ p, key: p.business?.name || p.author?.name || `__${i}` }));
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
