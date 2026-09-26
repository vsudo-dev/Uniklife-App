/**
 * The screen-facing half of the SWR cache.
 *
 * Replaces the pattern every screen had:
 *
 *   const [data, setData] = useState([]);
 *   const [loading, setLoading] = useState(true);      // <- spinner on every visit
 *   useEffect(() => { void load(); }, []);             // <- refetch on every mount
 *
 * with one that returns cached data on the FIRST render, so a revisited screen
 * paints its content immediately and refreshes underneath. `loading` is true only
 * when there is genuinely nothing to show — a true cold start.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_TTL,
  ageOf,
  cacheGeneration,
  fetchThrough,
  hydrate,
  peek,
  subscribe,
} from "@/lib/query-cache";

/**
 * Force-refreshers of every mounted useCached, by key. Lets a realtime handler or
 * a focus effect say "refetch whatever is showing under this prefix" WITHOUT
 * invalidate(), which drops the data and blanks the screen while it reloads.
 */
const refreshers = new Map<string, Set<() => void>>();

/** Refetch in place (current data stays on screen) every mounted query whose key starts with `prefix`. */
export function revalidateCached(prefix: string): void {
  for (const [k, set] of refreshers) {
    if (!k.startsWith(prefix)) continue;
    for (const fn of set) fn();
  }
}

export type CachedResult<T> = {
  data: T | undefined;
  /** Only true on a cold start with nothing cached — safe to gate a spinner on. */
  loading: boolean;
  /** A background revalidation is running while cached data stays on screen. */
  revalidating: boolean;
  error: unknown;
  /** Force a fetch regardless of TTL (pull-to-refresh). */
  refresh: () => Promise<void>;
};

export function useCached<T>(
  /** Null/undefined disables the query (e.g. waiting for a user id). */
  cacheKey: string | null | undefined,
  fetcher: () => Promise<T>,
  opts?: {
    /** Skip revalidation when cached data is younger than this. */
    ttl?: number;
    /** Also keep this key on disk so it survives an app restart. */
    persist?: boolean;
    /** Revalidate when the screen regains focus and data is older than ttl. */
    revalidateOnFocus?: boolean;
  },
): CachedResult<T> {
  const ttl = opts?.ttl ?? DEFAULT_TTL;
  const persist = opts?.persist ?? false;

  // Read synchronously during the first render — this is what removes the spinner.
  const initial = cacheKey
    ? persist
      ? hydrate<T>(cacheKey) ?? peek<T>(cacheKey)
      : peek<T>(cacheKey)
    : undefined;

  const [data, setData] = useState<T | undefined>(initial);
  const [loading, setLoading] = useState(cacheKey ? initial === undefined : false);
  const [revalidating, setRevalidating] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Kept in a ref so a fetcher defined inline in the screen body (a new function
  // identity every render) does not restart the effect on every render.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(
    async (force: boolean) => {
      if (!cacheKey) return;
      if (!force && ageOf(cacheKey) < ttl) return;
      const hadData = peek<T>(cacheKey) !== undefined;
      if (hadData) setRevalidating(true);
      else setLoading(true);
      const startedAt = cacheGeneration();
      try {
        const next = await fetchThrough<T>(cacheKey, () => fetcherRef.current(), {
          persist,
        });
        if (!alive.current) return;
        // The cache was wiped mid-flight — on sign-out, this result is the departing
        // account's. It was not cached; it must not be rendered either.
        if (startedAt !== cacheGeneration()) return;
        setData(next);
        setError(null);
      } catch (e) {
        if (!alive.current) return;
        // Keep showing cached data on failure — an error must not blank a screen
        // that already had content.
        setError(e);
      } finally {
        if (alive.current) {
          setLoading(false);
          setRevalidating(false);
        }
      }
    },
    [cacheKey, ttl, persist],
  );

  // Adopt the cached value when the key changes (switching filter / slug), so the
  // new key's data shows instantly if we already have it.
  useEffect(() => {
    if (!cacheKey) {
      setLoading(false);
      return;
    }
    const cached = persist
      ? hydrate<T>(cacheKey) ?? peek<T>(cacheKey)
      : peek<T>(cacheKey);
    setData(cached);
    setLoading(cached === undefined);
    void run(false);
  }, [cacheKey, persist, run]);

  // Another screen writing the same key (or an invalidate) updates this one.
  useEffect(() => {
    if (!cacheKey) return;
    return subscribe(cacheKey, () => {
      if (!alive.current) return;
      const next = peek<T>(cacheKey);
      setData(next);
      if (next !== undefined) setLoading(false);
    });
  }, [cacheKey]);

  const refresh = useCallback(async () => {
    await run(true);
  }, [run]);

  useEffect(() => {
    if (!cacheKey) return;
    const fn = () => void run(true);
    const set = refreshers.get(cacheKey) ?? new Set<() => void>();
    set.add(fn);
    refreshers.set(cacheKey, set);
    return () => {
      set.delete(fn);
      if (set.size === 0) refreshers.delete(cacheKey);
    };
  }, [cacheKey, run]);

  return { data, loading, revalidating, error, refresh };
}
