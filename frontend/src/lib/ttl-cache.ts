/**
 * Tiny client-side stale-while-revalidate cache for PUBLIC, read-mostly
 * results (never per-user / RLS-dependent data — key those by viewer or don't
 * cache them).
 *
 * - fresh (< ttlMs): served from memory, no request.
 * - stale: the cached value is returned at once and one background refresh
 *   runs; concurrent callers share it.
 * - miss: concurrent identical calls share one in-flight request.
 * - failures are never cached; the next call retries.
 * - bounded: at most `max` keys, oldest evicted first.
 */
export type TtlCache<T> = {
  get(key: string, load: () => Promise<T>): Promise<T>;
  clear(): void;
};

export function createTtlCache<T>(ttlMs: number, max = 50): TtlCache<T> {
  const entries = new Map<string, { value: T; at: number }>();
  const inflight = new Map<string, Promise<T>>();

  function put(key: string, value: T) {
    entries.delete(key);
    entries.set(key, { value, at: Date.now() });
    while (entries.size > max) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  function refresh(key: string, load: () => Promise<T>): Promise<T> {
    const running = inflight.get(key);
    if (running) return running;
    const p = load()
      .then((v) => {
        put(key, v);
        return v;
      })
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, p);
    return p;
  }

  return {
    get(key, load) {
      const hit = entries.get(key);
      if (hit) {
        if (Date.now() - hit.at >= ttlMs) {
          // Stale: serve now, revalidate quietly.
          refresh(key, load).catch(() => {});
        }
        return Promise.resolve(hit.value);
      }
      return refresh(key, load);
    },
    clear() {
      entries.clear();
    },
  };
}
