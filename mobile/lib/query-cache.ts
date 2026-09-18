/**
 * Stale-while-revalidate cache — the reason a revisited screen paints instantly.
 *
 * THE PROBLEM THIS SOLVES
 *
 * Every screen owned its data with `useState(true)` for loading and a
 * `useEffect(() => { fetch() }, [])`. Stack screens unmount on back, so returning
 * to one re-ran the fetch from scratch behind a spinner. With a measured ~195ms
 * per Supabase round trip (300-600ms on mobile data) and several screens issuing
 * 4-8 of them, every navigation cost one to three seconds of blank UI — even when
 * the data was seconds old and had not changed.
 *
 * How X / Instagram feel instant is not faster requests: it is showing the last
 * known data immediately and refreshing underneath. That is what this does.
 *
 *   - read is synchronous, so the first render already has data (no spinner)
 *   - a revalidation runs in the background and swaps in new data when it differs
 *   - concurrent callers for the same key share one in-flight request
 *   - the memory tier survives navigation; the persisted tier survives app restart
 *
 * Keys must include every input the fetcher depends on (user id, filter, slug) or
 * one user's data can be served to another. See key().
 */
import { storage } from "@/lib/storage";

type Entry = { data: unknown; at: number };

/** Memory tier — survives navigation, dies with the process. */
const mem = new Map<string, Entry>();
/** In-flight requests, so N screens mounting at once make one request. */
const inflight = new Map<string, Promise<unknown>>();
/** Subscribers for live updates when a background revalidation lands. */
const listeners = new Map<string, Set<() => void>>();

/** Bounded so a long session with many keys cannot grow without limit. */
const MAX_ENTRIES = 300;
const PERSIST_PREFIX = "ub-qc-";

/**
 * Disk writes are deferred and coalesced.
 *
 * storage.set is a synchronous JSON stringify + write through the expo-sqlite
 * localStorage polyfill. The feed bundle is a few hundred KB, so persisting it
 * inline on every revalidation would stall the JS thread mid-scroll — exactly the
 * jank this cache exists to remove. Writing on a timeout moves it off the render
 * path, and keying the queue means several writes to one key collapse to the last.
 */
const writeQueue = new Map<string, Entry>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flushWrites(): void {
  flushTimer = null;
  const batch = [...writeQueue.entries()];
  writeQueue.clear();
  for (const [k, entry] of batch) {
    try {
      storage.set(`${PERSIST_PREFIX}${k}`, entry);
    } catch {
      /* storage full or unavailable — the memory tier still works */
    }
  }
}

function schedulePersist(k: string, entry: Entry): void {
  writeQueue.set(k, entry);
  if (flushTimer) return;
  // 400ms: long enough to coalesce a burst of revalidations, short enough that a
  // backgrounded app has almost certainly written before the process is killed.
  flushTimer = setTimeout(flushWrites, 400);
}

/** Default freshness. Under this age a background revalidation is skipped. */
export const DEFAULT_TTL = 60_000;

/**
 * A one-time forced wipe of every persisted cache entry, the moment this
 * module first loads on a device that hasn't seen this epoch before.
 *
 * WHY THIS EXISTS
 *
 * `invalidate()` below already does a full wipe — it just had no caller
 * except sign-out. A screen cached with `persist: true` before Communities
 * was surface-gated off, or before the businesses wipe, keeps showing on
 * disk regardless: its TTL only governs whether a background revalidation
 * *fires*, not whether the stale data is *shown* first, and a screen nobody
 * can navigate to anymore (Communities, gated off 2026-09-18) never gets the
 * chance to revalidate at all — its persisted copy would sit there
 * indefinitely. Reported 2026-09-18: old community/member data still
 * visible platform-wide despite both changes being live.
 *
 * Bump CACHE_EPOCH on any future release that needs the same guarantee —
 * a schema change, another wipe, anything where "eventually consistent
 * within a minute" (the normal TTL) isn't good enough and every device
 * needs to drop what it has on next launch, not next revalidation.
 */
const CACHE_EPOCH = 1;
const EPOCH_KEY = "ub-cache-epoch"; // deliberately outside PERSIST_PREFIX — invalidate() must not sweep its own marker
(function forceEpochWipe() {
  try {
    const seen = storage.get<number>(EPOCH_KEY, 0);
    if (seen >= CACHE_EPOCH) return;
    invalidate();
    storage.set(EPOCH_KEY, CACHE_EPOCH);
  } catch {
    /* storage unavailable at boot — nothing persisted yet to be stale */
  }
})();

/**
 * Bumped by every full wipe. A request that was already in flight when the cache
 * was cleared belongs to an era that no longer exists — on sign-out, that means
 * the previous account's data, or an empty result from a request whose token was
 * revoked mid-flight. Either way its result must not be written back: doing so
 * repopulates the cache microseconds after clearUserScopedData() emptied it, and
 * because these entries persist, the next sign-in hydrates that wreckage from
 * disk and serves it without refetching.
 *
 * Read it before starting a fetch, compare after it resolves.
 */
let generation = 0;
export function cacheGeneration(): number {
  return generation;
}

/**
 * Build a cache key. Undefined/null parts are kept as an explicit marker rather
 * than dropped, so key("feed", undefined) and key("feed") cannot collide.
 */
export function key(...parts: (string | number | boolean | null | undefined)[]): string {
  return parts.map((p) => (p === undefined ? "_u" : p === null ? "_n" : String(p))).join(":");
}

function evictIfNeeded(): void {
  if (mem.size <= MAX_ENTRIES) return;
  // Map preserves insertion order and we re-insert on write, so the first keys
  // are the least recently written.
  const excess = mem.size - MAX_ENTRIES;
  let i = 0;
  for (const k of mem.keys()) {
    if (i++ >= excess) break;
    mem.delete(k);
  }
}

/** Synchronous read. Returns undefined when nothing is cached. */
export function peek<T>(k: string): T | undefined {
  const hit = mem.get(k);
  return hit ? (hit.data as T) : undefined;
}

/** Age in ms of a cached entry, or Infinity when absent. */
export function ageOf(k: string): number {
  const hit = mem.get(k);
  return hit ? Date.now() - hit.at : Infinity;
}

export function put<T>(k: string, data: T, opts?: { persist?: boolean }): void {
  mem.delete(k);
  mem.set(k, { data, at: Date.now() });
  evictIfNeeded();
  if (opts?.persist) schedulePersist(k, mem.get(k)!);
  const subs = listeners.get(k);
  if (subs) for (const fn of subs) fn();
}

/**
 * Apply an optimistic edit to cached data in place.
 *
 * Screens used to hold their list in useState and patch it locally (join a
 * community, bump a quote count). Serving the list from the cache means a local
 * patch alone would be reverted on the next cache read, so the edit has to be
 * written back through here — which also notifies every other screen on the key.
 *
 * No-ops when nothing is cached: there is no list on screen to keep in sync.
 */
export function update<T>(
  k: string,
  fn: (current: T) => T,
  opts?: { persist?: boolean },
): void {
  const current = peek<T>(k);
  if (current === undefined) return;
  // Preserve the original timestamp — an optimistic edit is not a fresh server
  // read, so it must not delay the next revalidation.
  const at = mem.get(k)?.at ?? Date.now();
  const next = fn(current);
  mem.delete(k);
  mem.set(k, { data: next, at });
  if (opts?.persist) schedulePersist(k, { data: next, at });
  const subs = listeners.get(k);
  if (subs) for (const fn2 of subs) fn2();
}

/**
 * Warm the memory tier from disk. Call before first paint for keys that should
 * survive an app restart (the feed, the user's own profile).
 */
export function hydrate<T>(k: string, maxAge = 24 * 60 * 60 * 1000): T | undefined {
  const existing = peek<T>(k);
  if (existing !== undefined) return existing;
  try {
    const saved = storage.get<Entry | null>(`${PERSIST_PREFIX}${k}`, null);
    if (!saved || typeof saved.at !== "number") return undefined;
    if (Date.now() - saved.at > maxAge) return undefined;
    // Keep the original timestamp: restored data is old and must still trigger a
    // revalidation rather than looking fresh.
    mem.set(k, saved);
    return saved.data as T;
  } catch {
    return undefined;
  }
}

export function subscribe(k: string, fn: () => void): () => void {
  const set = listeners.get(k) ?? new Set();
  set.add(fn);
  listeners.set(k, set);
  return () => {
    set.delete(fn);
    if (set.size === 0) listeners.delete(k);
  };
}

/**
 * Fetch through the cache, collapsing concurrent callers for the same key.
 * Always performs the request — callers decide staleness via ageOf/TTL.
 */
export async function fetchThrough<T>(
  k: string,
  fetcher: () => Promise<T>,
  opts?: { persist?: boolean },
): Promise<T> {
  const existing = inflight.get(k);
  if (existing) return existing as Promise<T>;

  const startedAt = generation;
  const p = (async () => {
    try {
      const data = await fetcher();
      // Dropped, not cached, if the cache was wiped while this was in flight.
      // See the note on `generation`.
      if (startedAt === generation) put(k, data, opts);
      return data;
    } finally {
      inflight.delete(k);
    }
  })();
  inflight.set(k, p);
  return p;
}

/**
 * Drop cached data. With no argument, drops everything — used on sign-out so the
 * next user cannot be shown the previous user's screens.
 */
export function invalidate(prefix?: string): void {
  if (!prefix) {
    // Invalidate results from requests that are already in flight. Only on the
    // full wipe: a prefix wipe is a delete, where a late result is merely stale
    // and self-heals, whereas dropping it would leave the screen it belongs to
    // with nothing to show.
    generation++;
    // Drop queued writes FIRST. A pending deferred write would otherwise fire
    // after this and re-persist the signed-out account's data to disk — the exact
    // leak clearUserScopedData() calls this to prevent.
    writeQueue.clear();
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    mem.clear();
    inflight.clear();
    try {
      // Sweep by prefix rather than from mem.keys(). The memory tier only holds
      // keys this process has touched, so after a fresh launch it names almost
      // nothing — and every screen not visited since would keep its persisted
      // copy of the signed-out account's data.
      const persisted = storage.keys(PERSIST_PREFIX);
      if (persisted.length) storage.remove(...persisted);
    } catch {
      /* ignore */
    }
    for (const subs of listeners.values()) for (const fn of subs) fn();
    return;
  }
  const doomed = [...mem.keys()].filter((k) => k.startsWith(prefix));
  for (const k of doomed) {
    mem.delete(k);
    inflight.delete(k);
    // Same reason as above, scoped to this key.
    writeQueue.delete(k);
    try {
      storage.remove(`${PERSIST_PREFIX}${k}`);
    } catch {
      /* ignore */
    }
    const subs = listeners.get(k);
    if (subs) for (const fn of subs) fn();
  }
}
