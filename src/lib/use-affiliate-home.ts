"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { loadAffiliateHome, type AffiliateHome } from "@/lib/affiliates";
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
const listeners = new Set<Listener>();

function emit(): void {
  for (const fn of listeners) fn();
}

/** Fetch at most once per user, unless `force` says the answer is stale. */
function loadShared(uid: string | null, force = false): Promise<AffiliateHome> {
  if (cacheKey !== uid) {
    /* A different member: the previous snapshot is not theirs to see. */
    cacheKey = uid;
    cache = null;
    inflight = null;
  } else if (!force) {
    if (cache) return Promise.resolve(cache);
    if (inflight) return inflight;
  }

  const run = loadAffiliateHome().then(
    (home) => {
      if (cacheKey === uid) {
        cache = home;
        if (inflight === run) inflight = null;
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
  emit();
}

export type UseAffiliateHome = {
  /** Null while the first read is in flight. */
  home: AffiliateHome | null;
  loading: boolean;
  /** Refetch and update every subscriber, portal and rail alike. */
  reload: () => Promise<AffiliateHome>;
};

function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useAffiliateHome(): UseAffiliateHome {
  const uid = useStore((s) => s.authUser?.id) ?? null;

  /* Snapshot identity only changes when a fetch lands, so this re-renders on
     real news and never on its own. The server snapshot is always null — the
     portal renders its loading state until the browser has read the ledger. */
  const getSnapshot = useMemo(() => () => (cacheKey === uid ? cache : null), [uid]);
  const home = useSyncExternalStore(subscribe, getSnapshot, () => null);

  useEffect(() => {
    void loadShared(uid);
  }, [uid]);

  const reload = useCallback(() => loadShared(uid, true), [uid]);

  return { home, loading: home === null, reload };
}
