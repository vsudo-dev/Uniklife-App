"use client";

/**
 * A very small query cache. Not TanStack Query on purpose: the host apps do
 * not use it, and the tracker needs three things only — share a result
 * between screens, refetch on demand, and refetch when a realtime event says
 * the rows moved. Stale results are shown while a refetch is in flight.
 */

import { useCallback, useEffect, useRef, useState } from "react";

type Entry = { data: unknown; at: number; promise: Promise<unknown> | null; listeners: Set<() => void> };
const cache = new Map<string, Entry>();

function entry(key: string): Entry {
  let e = cache.get(key);
  if (!e) {
    e = { data: undefined, at: 0, promise: null, listeners: new Set() };
    cache.set(key, e);
  }
  return e;
}

/** Drop cached data for every key starting with `prefix` and refetch mounted users. */
export function invalidate(prefix: string) {
  for (const [k, e] of cache) {
    if (k.startsWith(prefix)) {
      e.at = 0;
      e.listeners.forEach((l) => l());
    }
  }
}

export function clearQueryCache() {
  cache.clear();
}

export type QueryState<T> = {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
};

export function useQuery<T>(
  key: string | null,
  fn: () => Promise<T>,
  opts: { ttlMs?: number; subscribe?: (refetch: () => void) => () => void } = {},
): QueryState<T> {
  const ttl = opts.ttlMs ?? 15_000;
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [, force] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() => (key ? entry(key).data === undefined : false));

  const run = useCallback(async () => {
    if (!key) return;
    const e = entry(key);
    if (e.promise) {
      await e.promise;
      return;
    }
    if (e.data === undefined) setLoading(true);
    const p = fnRef
      .current()
      .then((d) => {
        e.data = d;
        e.at = Date.now();
        setError(null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        e.promise = null;
        setLoading(false);
        e.listeners.forEach((l) => l());
      });
    e.promise = p;
    await p;
  }, [key]);

  useEffect(() => {
    if (!key) return;
    const e = entry(key);
    const listener = () => {
      force((n) => n + 1);
      if (Date.now() - e.at > ttl && !e.promise) void run();
    };
    e.listeners.add(listener);
    if (e.data === undefined || Date.now() - e.at > ttl) void run();
    else setLoading(false);
    return () => {
      e.listeners.delete(listener);
    };
  }, [key, ttl, run]);

  useEffect(() => {
    if (!key || !opts.subscribe) return;
    return opts.subscribe(() => {
      const e = entry(key);
      e.at = 0;
      void run();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, run]);

  const data = key ? (entry(key).data as T | undefined) : undefined;
  return { data, loading, error, refetch: run };
}
