/* ---------------------------------------------------------------------------
   What you have already been shown — native.

   Mirror of frontend/src/lib/feed-seen.ts. This is the mechanism that makes a feed feel
   new on every visit, and the one the old ranking was missing: re-rolling a
   random seed each mount only rearranges the same handful of posts, and the
   same twenty cards in a different order still reads as "I've seen this".

   It is also the coverage guarantee. Ranking alone buries a low-scoring post
   forever — it loses today and, since nothing about it changes, it loses
   tomorrow too. Because an unseen post always outranks a seen one inside its
   tier, everything surfaces eventually.

   The penalty decays rather than latching: a post seen this session drops hard,
   by tomorrow it is mildly demoted, after three days it is a fresh candidate
   again — so a good post comes back around instead of being spent on one
   impression.

   Local, not server-side. This is a personal read-state, worthless to anyone
   else, and syncing it would mean a write per card scrolled past.
--------------------------------------------------------------------------- */

import { storage } from "@/lib/storage";

const KEY = "ub_feed_seen_v1";

/** Past this, a post is treated as never seen and can win a slot again. */
export const SEEN_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/** Cap the ledger so a heavy scroller's entry cannot grow forever. */
const MAX_ENTRIES = 600;

type SeenMap = Record<string, number>;

let cache: SeenMap | null = null;
const thisSession = new Set<string>();
let pending: string[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Storage here is the expo-sqlite localStorage polyfill — synchronous, so
 * unlike the web there is no async hydrate step and the first render already
 * ranks with full history.
 */
function read(): SeenMap {
  if (cache) return cache;
  const parsed = storage.get<SeenMap>(KEY, {});
  const cutoff = Date.now() - SEEN_TTL_MS;
  cache = {};
  for (const [id, at] of Object.entries(parsed)) {
    if (typeof at === "number" && at > cutoff) cache[id] = at;
  }
  return cache;
}

function write(map: SeenMap) {
  const entries = Object.entries(map);
  // Keep the most recent — the oldest are closest to expiring anyway.
  const trimmed =
    entries.length > MAX_ENTRIES
      ? (Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_ENTRIES)) as SeenMap)
      : map;
  cache = trimmed;
  try {
    storage.set(KEY, trimmed);
  } catch {
    /* Storage full or unavailable — ranking works, just without memory. */
  }
}

/**
 * Kept for symmetry with the web module and as the place a future migration
 * would hook in. Storage is synchronous, so this only warms the cache.
 */
export async function hydrateFeedSeen(): Promise<void> {
  read();
}

/**
 * Record that a post was actually on screen.
 * Batched: scrolling past thirty cards costs one write, not thirty.
 */
export function markPostSeen(postId: string) {
  if (!postId) return;
  thisSession.add(postId);
  if (thisSession.size > 2000) {
    const oldest = thisSession.values().next().value;
    if (oldest !== undefined) thisSession.delete(oldest);
  }
  pending.push(postId);
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (!pending.length) return;
    const map = { ...read() };
    const now = Date.now();
    for (const id of pending) map[id] = now;
    pending = [];
    write(map);
  }, 1500);
}

/** A snapshot for the ranker: id → when it was last shown. */
export function seenSnapshot(): SeenMap {
  return read();
}

/** Ids shown during this visit, demoted hardest. */
export function sessionSeen(): Set<string> {
  return thisSession;
}

/**
 * How much to subtract from a post's score, 0 (unseen) to 1 (just seen).
 * Linear decay over the TTL, so both platforms agree on one curve.
 */
export function seenPenalty(
  postId: string,
  now: number,
  snapshot: SeenMap,
  session: Set<string>,
): number {
  if (session.has(postId)) return 1;
  const at = snapshot[postId];
  if (!at) return 0;
  const age = now - at;
  if (age >= SEEN_TTL_MS) return 0;
  return 1 - age / SEEN_TTL_MS;
}

/** Wipe the ledger — used on sign-out and by any "reset my feed" control. */
export function clearFeedSeen() {
  thisSession.clear();
  pending = [];
  cache = {};
  try {
    storage.remove(KEY);
  } catch {
    /* nothing to clear */
  }
}
