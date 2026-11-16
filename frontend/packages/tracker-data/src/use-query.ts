"use client";

/**
 * A very small query cache. Not TanStack Query on purpose: the host apps do
 * not use it, and the tracker needs three things only — share a result
 * between screens, refetch on demand, and refetch when a realtime event says
 * the rows moved. Stale results are shown while a refetch is in flight.
 *
 * TWO THINGS THIS GETS RIGHT THAT THE FIRST VERSION DID NOT
 *
 * Both showed up as the same symptom — the tracker stuck on "Loading your
 * journey…" forever, and slow with it.
 *
 *  1. `loading` belongs to the CACHE ENTRY, not to the hook instance. It used
 *     to be per-hook state set to false in the `finally` of whichever hook
 *     started the fetch. A second hook mounting onto a request already in
 *     flight took the `if (e.promise) { await e.promise; return; }` path and
 *     therefore never cleared its own flag — so every screen that mounted a
 *     moment after another screen asked for the same key spun forever, with
 *     the data sitting right there in the cache.
 *
 *  2. A FAILED fetch has to count as an attempt. `at` was stamped only on
 *     success, so after an error the entry was permanently stale — and the
 *     listener sweep that runs on settle ("refetch if stale") immediately
 *     fired another attempt, which failed, which swept again. One offline
 *     moment turned into a request loop as fast as the network would answer.
 *     `at` is now stamped whichever way it ends, so a failure backs off for
 *     the TTL like anything else.
 *
 * The rule behind both: the entry is the single source of truth for the state
 * of a request, and a hook is only ever a subscriber to it.
 */

import { useCallback, useEffect, useRef, useState } from "react";

type Entry = {
  data: unknown;
  error: string | null;
  /** When the last attempt SETTLED, success or failure. 0 = never / invalidated. */
  at: number;
  promise: Promise<unknown> | null;
  listeners: Set<() => void>;
};

const cache = new Map<string, Entry>();

function entry(key: string): Entry {
  let e = cache.get(key);
  if (!e) {
    e = { data: undefined, error: null, at: 0, promise: null, listeners: new Set() };
    cache.set(key, e);
  }
  return e;
}

function notify(e: Entry) {
  e.listeners.forEach((l) => l());
}

/** Drop cached data for every key starting with `prefix` and refetch mounted users. */
export function invalidate(prefix: string) {
  for (const [k, e] of cache) {
    if (k.startsWith(prefix)) {
      e.at = 0;
      notify(e);
    }
  }
}

export function clearQueryCache() {
  cache.clear();
}

/**
 * Write a value into the cache directly, and tell every subscriber.
 *
 * This is what makes a tap feel instant: the screen is updated from what the
 * member just did, the write goes to the server afterwards, and a refetch
 * reconciles the two. A screen that waits for the round-trip before the
 * checkbox moves is a screen that feels broken on a phone.
 *
 * Only ever applied to an entry that already holds data. There is nothing to
 * update optimistically before the first load, and inventing a value would
 * hide that the real one has not arrived.
 */
export function setQueryData<T>(key: string, update: (current: T) => T) {
  const e = cache.get(key);
  if (!e || e.data === undefined) return;
  e.data = update(e.data as T);
  notify(e);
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

  const run = useCallback(async () => {
    if (!key) return;
    const e = entry(key);
    /* Join an attempt already in flight rather than starting a second one.
       Nothing is set here on the way out: the attempt that is running owns
       every field, and this caller learns the outcome as a subscriber. */
    if (e.promise) {
      await e.promise;
      return;
    }
    const p = fnRef
      .current()
      .then((d) => {
        e.data = d;
        e.error = null;
      })
      .catch((err: unknown) => {
        e.error = err instanceof Error ? err.message : String(err);
      })
      .finally(() => {
        e.promise = null;
        e.at = Date.now();
        notify(e);
      });
    e.promise = p;
    /* Tell subscribers a request started, so they can render a spinner that
       something will later take away. */
    notify(e);
    await p;
  }, [key]);

  useEffect(() => {
    if (!key) return;
    const e = entry(key);
    const listener = () => {
      force((n) => n + 1);
      if (!e.promise && e.at > 0 && Date.now() - e.at > ttl) void run();
    };
    e.listeners.add(listener);
    if (!e.promise && (e.at === 0 || Date.now() - e.at > ttl)) void run();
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

  const e = key ? entry(key) : null;
  return {
    data: (e?.data as T | undefined),
    /* In flight, or not yet attempted. Read off the entry so every subscriber
       agrees — including one that mounted midway through someone else's
       request. */
    loading: !!e && (e.promise !== null || e.at === 0),
    error: e?.error ?? null,
    refetch: run,
  };
}
