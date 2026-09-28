/**
 * Surface gates for the Expo app — the mirror of web `frontend/src/lib/surfaces.ts`.
 *
 * Same four switches (products, requirements, learning, product posting), same
 * two rules, and they matter more here than on the web:
 *
 *  · A section is visible unless the server has positively said otherwise. A
 *    phone loses its connection routinely, and `resolve_user_access` failing
 *    resolves to an empty entitlement map. If empty meant "hide", a train
 *    tunnel would take the marketplace out of the app.
 *
 *  · Product posting is the opposite — absent reads as off. It ships disabled,
 *    and an offline launch is the last place it should appear.
 *
 * Reads through the same 60-second entitlement cache as everything else, so a
 * screen asking for surfaces costs no extra round trip.
 */

import { useMemo } from "react";
import { FEATURE, useEntitlements, type UserAccess } from "@/lib/entitlements";
import { useSession } from "@/providers/session-provider";

export type Surfaces = {
  products: boolean;
  requirements: boolean;
  learning: boolean;
  /** VKM tracker — habits, weekly progress and proof submissions.
      OPT-IN: off unless `surface.tracker` is positively enabled, unlike the
      sections above. Held back until staff release it. */
  tracker: boolean;
  /** District/interest communities — off 2026-09-18 while the section is
      held back for a later public launch. Off does not touch the data:
      memberships, posts and the auto-join triggers on profile/business
      city all keep running: see the migration that added this flag. */
  communities: boolean;
  productCreate: boolean;
  /** False until the first resolve lands; the flags above are usable either way. */
  ready: boolean;
};

/** Visible unless the server said no. */
function sectionOn(access: UserAccess | null, key: string): boolean {
  const v = access?.entitlements[key];
  return v === undefined ? true : !!v.enabled;
}

/** Off unless the server said yes. */
function actionOn(access: UserAccess | null, key: string): boolean {
  return !!access?.entitlements[key]?.enabled;
}

export function surfacesOf(access: UserAccess | null, ready = true): Surfaces {
  const products = sectionOn(access, FEATURE.surfaceProducts);
  return {
    products,
    requirements: sectionOn(access, FEATURE.surfaceRequirements),
    learning: sectionOn(access, FEATURE.surfaceLearning),
    /* TRACKER IS OPT-IN, NOT OPT-OUT.
       Every other section here follows "absent reads as on", which is right
       for a shipped feature: a phone in a tunnel should not lose the
       marketplace. The tracker is the opposite case — it is held back until
       staff switch it on, so "we could not ask the server" must resolve to
       HIDDEN, not shown. With sectionOn it would appear on every offline
       launch and on any failed entitlement resolve, which is precisely when
       nobody is around to notice it leaked.
       Flip `surface.tracker` in Admin → Plan features to release it; the
       switch governs web and the app together. */
    tracker: actionOn(access, FEATURE.surfaceTracker),
    /* COMMUNITIES IS OPT-IN too (2026-09-28), for the same reason as the
       tracker: the section is held back for a later launch, so "unknown"
       (loading, offline, failed resolve) must mean HIDDEN. With sectionOn it
       flashed on every cold start and leaked on every offline launch. Flip
       `surface.communities` in Admin to release it on web and app together. */
    communities: actionOn(access, FEATURE.surfaceCommunities),
    /* Posting is a child of the section it fills — with Products hidden, a new
       listing lands where nobody can reach it. Mirrors web `frontend/src/lib/surfaces.ts`
       and `product_posting_enabled()` on the server. */
    productCreate: products && actionOn(access, FEATURE.productCreate),
    ready,
  };
}

export function useSurfaces(): Surfaces {
  const { session } = useSession();
  const { access, loading } = useEntitlements(session?.user?.id ?? null);
  return useMemo(() => surfacesOf(access, !loading), [access, loading]);
}
