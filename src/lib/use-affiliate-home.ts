"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import {
  loadAffiliateHome,
  loadAffiliateStats,
  subscribeToAffiliate,
  type AffiliateHome,
  type AffiliateStats,
} from "@/lib/affiliates";
import { useStore } from "@/lib/store";

/**
 * One read of the affiliate programme, shared by everything on the page.
 *
 * WHY THIS EXISTS
 *
 * `/refer` renders the portal *and* three right-rail modules, and each of the
 * four used to call the loader itself. That is four identical round trips —
 * four offer reads, four balance reads, four ledger reads — for one page load,
 * and worse, four snapshots that could disagree with each other: the rail could
 * still be showing "not joined" seconds after the portal said "pending".
 *
 * So the fetch lives here, at module scope, not in any one component:
 *
 *   · a request already in flight is joined, never duplicated;
 *   · the answer is cached and handed to every later subscriber;
 *   · `reload()` refetches once and pushes the new snapshot to all of them, so
 *     joining or applying in the portal updates the rail beside it.
 *
 * The cache is keyed on the signed-in user, because it holds one person's
 * balances and nobody else's may ever be shown from it.
 *
 * TWO MORE THINGS LIVE HERE FOR THE SAME REASON
 *
 * · CLICK STATS. `loadAffiliateStats` answers a different question from the
 *   ledger — did anyone even open the link — and it is deliberately allowed to
 *   fail on its own. It is cached beside the home snapshot rather than inside
 *   it so a broken stats RPC leaves the portal showing real balances with the
 *   click counts simply absent, never a blank screen.
 *
 * · REALTIME. One channel per partner, opened here rather than in any one
 *   component: /refer renders the portal and three rail cards, and four
 *   components each opening their own subscription would be four websockets
 *   pushing four independent refetches of the same rows. Subscribing once and
 *   refetching once means a cleared credit or a settled payout lands in the
 *   portal and the rail together, which is the only version a partner can
 *   trust — two numbers that disagree for a second read as a bug about money.
 */

/**
 * The floor `affiliate_request_payout` enforces, mirrored here so the portal
 * and the rail can say it before the round trip. The database remains the one
 * that decides — this number only ever shapes a sentence, never a balance.
 */
/* Defined in affiliates.ts, beside the database rule it mirrors. Re-exported
   here so the portal and the rail keep their existing import. */
export { AFFILIATE_MIN_PAYOUT_INR } from "@/lib/affiliates";

type Listener = () => void;

let cacheKey: string | null = null;
let cache: AffiliateHome | null = null;
let inflight: Promise<AffiliateHome> | null = null;
let statsCache: AffiliateStats | null = null;
let statsInflight: Promise<void> | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  for (const fn of listeners) fn();
}

/* ------------------------------------------------------- realtime plumbing -- */

let liveFor: string | null = null;
let liveOff: (() => void) | null = null;
let liveTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Open, move or close the one subscription, to match what is on screen.
 *
 * Called after every fetch and whenever a component mounts or unmounts, so the
 * channel exists exactly while there is an approved partner *and* somebody
 * looking at their numbers. It is idempotent — asking for the partner it is
 * already following is free.
 */
function syncRealtime(): void {
  const want = listeners.size > 0 ? (cache?.partner?.id ?? null) : null;
  if (want === liveFor) return;

  liveOff?.();
  liveOff = null;
  liveFor = want;
  if (!want) return;

  const uid = cacheKey;
  liveOff = subscribeToAffiliate(want, () => {
    /* A payment writes a conversion and can touch a payout in the same breath;
       coalescing means one refetch for the burst rather than three. */
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      liveTimer = null;
      if (cacheKey !== uid) return;
      void loadShared(uid, true);
    }, 350);
  });
}

/** Click counts, refreshed with the rest. Never allowed to fail the portal. */
function loadStats(uid: string | null): void {
  if (!uid) {
    statsCache = null;
    return;
  }
  if (statsInflight) return;
  const run = loadAffiliateStats().then(
    (stats) => {
      if (cacheKey === uid) {
        statsCache = stats;
        emit();
      }
    },
    () => {
      /* The loader swallows its own errors; this only catches a rejected
         promise. Leaving the previous counts in place is kinder than blanking
         them — and if there were none, the UI simply shows no click figures. */
    },
  );
  statsInflight = run.finally(() => {
    if (statsInflight === run) statsInflight = null;
  });
}

/** Fetch at most once per user, unless `force` says the answer is stale. */
function loadShared(uid: string | null, force = false): Promise<AffiliateHome> {
  if (cacheKey !== uid) {
    /* A different member: the previous snapshot is not theirs to see. */
    cacheKey = uid;
    cache = null;
    inflight = null;
    statsCache = null;
    statsInflight = null;
    syncRealtime();
  } else if (!force) {
    if (cache) return Promise.resolve(cache);
    if (inflight) return inflight;
  }

  const run = loadAffiliateHome().then(
    (home) => {
      if (cacheKey === uid) {
        cache = home;
        if (inflight === run) inflight = null;
        /* Do these before the emit so subscribers re-render once, with the
           channel already following whichever partner the read just found. */
        syncRealtime();
        loadStats(uid);
        emit();
      }
      return home;
    },
    (err: unknown) => {
      /* The loader already swallows its own failures; this is the last resort
         so a rejected promise cannot leave every subscriber spinning forever. */
      const home: AffiliateHome = {
        partner: null,
        balances: {
          approvedInr: 0,
          pendingInr: 0,
          reversedInr: 0,
          paidInr: 0,
          lockedInr: 0,
          availableInr: 0,
        },
        offers: [],
        conversions: [],
        payouts: [],
        error: err instanceof Error ? err.message : "Could not load the programme",
      };
      if (cacheKey === uid) {
        cache = home;
        if (inflight === run) inflight = null;
        syncRealtime();
        emit();
      }
      return home;
    },
  );

  inflight = run;
  return run;
}

/** Drop the snapshot — used on sign-out so nothing is left in memory. */
export function resetAffiliateHome(): void {
  cacheKey = null;
  cache = null;
  inflight = null;
  statsCache = null;
  statsInflight = null;
  syncRealtime();
  emit();
}

export type UseAffiliateHome = {
  /** Null while the first read is in flight. */
  home: AffiliateHome | null;
  /**
   * How the partner's links are performing. Null when it has not landed — or
   * could not be read at all, which is a state the UI must survive: click
   * counts are nice to know, balances are not optional.
   */
  stats: AffiliateStats | null;
  loading: boolean;
  /** Refetch and update every subscriber, portal and rail alike. */
  reload: () => Promise<AffiliateHome>;
};

function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  syncRealtime();
  return () => {
    listeners.delete(fn);
    /* Last one off the page closes the channel — a websocket held open for a
       screen nobody is looking at is a cost with no reader. */
    syncRealtime();
  };
}

export function useAffiliateHome(): UseAffiliateHome {
  const uid = useStore((s) => s.authUser?.id) ?? null;

  /* Snapshot identity only changes when a fetch lands, so this re-renders on
     real news and never on its own. The server snapshot is always null — the
     portal renders its loading state until the browser has read the ledger.

     Home and stats are read as two separate snapshots rather than one combined
     object on purpose: a combined `{ home, stats }` would be a fresh object on
     every call and `useSyncExternalStore` would never stop re-rendering. */
  const getHome = useMemo(() => () => (cacheKey === uid ? cache : null), [uid]);
  const home = useSyncExternalStore(subscribe, getHome, () => null);

  const getStats = useMemo(() => () => (cacheKey === uid ? statsCache : null), [uid]);
  const stats = useSyncExternalStore(subscribe, getStats, () => null);

  useEffect(() => {
    void loadShared(uid);
  }, [uid]);

  const reload = useCallback(() => loadShared(uid, true), [uid]);

  return { home, stats, loading: home === null, reload };
}
