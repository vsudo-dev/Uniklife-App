/* ---------------------------------------------------------------------------
   What you have already been shown.

   This is the single mechanism that makes a feed feel new on every visit, and
   it is the one the old ranking was missing. Re-rolling a random seed each
   mount only rearranges the same handful of posts — the same twenty cards in a
   different order still reads as "I've seen this". What actually changes a feed
   is knowing what you were shown last time and letting it sink.

   It is also the coverage guarantee. Ranking alone buries a low-scoring post
   forever: it loses today, and since nothing about it changes, it loses
   tomorrow too. Because an unseen post always outranks a seen one inside its
   tier, everything surfaces eventually — which is the difference between "we
   rank posts" and "every post gets shown".

   The penalty decays rather than latching. A post seen in this session drops
   hard; by tomorrow it is only mildly demoted; after three days it is a fresh
   candidate again, so a good post can come back around instead of being spent
   on one impression.

   Local, not server-side. This is a personal read-state, it is worthless to
   anyone else, and syncing it would mean a write per card scrolled past. If
   storage is unavailable the whole thing degrades to "nothing seen", which is
   exactly the old behaviour.
--------------------------------------------------------------------------- */

const KEY = "ub_feed_seen_v1";

/** Past this, a post is treated as never seen and can win a slot again. */
export const SEEN_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/** Cap the ledger so a heavy scroller's storage entry cannot grow forever. */
const MAX_ENTRIES = 600;

type SeenMap = Record<string, number>;

let cache: SeenMap | null = null;
/** Ids shown during THIS visit — the strongest demotion, and never persisted
    until they are flushed, so a scroll burst is one write rather than fifty. */
const thisSession = new Set<string>();
let pending: string[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function read(): SeenMap {
  if (cache) return cache;
  if (typeof window === "undefined") return (cache = {});
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as SeenMap) : {};
    const cutoff = Date.now() - SEEN_TTL_MS;
    cache = {};
    for (const [id, at] of Object.entries(parsed)) {
      if (typeof at === "number" && at > cutoff) cache[id] = at;
    }
  } catch {
    cache = {};
  }
  return cache;
}

function write(map: SeenMap) {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map);
    // Keep the most recent — the oldest are closest to expiring anyway.
    const trimmed =
      entries.length > MAX_ENTRIES
        ? Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_ENTRIES))
        : map;
    cache = trimmed as SeenMap;
    window.localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    /* Private mode or a full quota — ranking still works, just without memory. */
  }
}

/**
 * Record that a post was actually on screen.
 *
 * Batched: scrolling past thirty cards should cost one write, not thirty.
 */
export function markPostSeen(postId: string) {
  if (!postId) return;
  thisSession.add(postId);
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
 *
 * Linear decay over the TTL. Exposed so both platforms and the tests can agree
 * on one curve.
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

/** Wipe the ledger — used by "reset feed" style controls and on sign-out. */
export function clearFeedSeen() {
  thisSession.clear();
  pending = [];
  cache = {};
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
