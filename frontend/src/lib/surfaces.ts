"use client";

/**
 * Surface gates — whether a whole section of the product exists right now.
 *
 * Entitlements answer "does this member's level include it". Surfaces answer a
 * blunter question: is the catalogue, requirement posting, the Learning
 * section, or catalogue posting switched on for the platform at all. Staff flip
 * them on Member levels & feature flags → Feature flags, and the next resolve picks it
 * up with no deploy.
 *
 * Two rules make this safe to put in front of navigation:
 *
 *  · A section is visible unless the server has positively said otherwise.
 *    `resolve_user_access` fails closed — an offline phone or an older database
 *    resolves to an empty entitlement map — and if that emptiness meant "hide",
 *    a dropped request would take Learning off the app. A key that is absent
 *    therefore reads as on; only `enabled: false` hides anything.
 *
 *  · Catalogue posting is the opposite: absent reads as off. It ships disabled,
 *    so failing open would put a half-finished feature in front of members on
 *    exactly the requests we know least about.
 *
 * Both halves also matter for the first paint, before the resolve returns:
 * sections must not flash out, and posting must not flash in.
 */

import { useMemo } from "react";
import { FEATURE, useEntitlements, type UserAccess } from "@/lib/entitlements";

export type Surfaces = {
  /** Business catalogues — the profile tab, catalogue counts, catalogue rails. */
  products: boolean;
  /** Requirement posts — the composer kind and the feed filter for them. */
  requirements: boolean;
  /** Learning (LMS) — courses, lessons and the Learn nav group. */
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
  /** Catalogue posting — the Create tile and the home prompts. */
  productCreate: boolean;
  /** False until the first resolve lands; the flags above are usable either way. */
  ready: boolean;
};

/** Visible unless the server said no. See the "absent reads as on" rule above. */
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
    /* COMMUNITIES IS OPT-IN too, for the tracker's reason. The section is
       held back for a later public launch, so "unknown" — first paint before
       the resolve lands, offline, a failed resolve — must read as HIDDEN.
       With sectionOn it flashed into the nav on every load and stayed visible
       whenever the resolve failed. Flip `surface.communities` in Admin →
       Member levels & feature flags → Feature flags to release it on web,
       mobile web and the apps together. */
    communities: actionOn(access, FEATURE.surfaceCommunities),
    /**
     * Posting is a child of the section it fills.
     *
     * The two flags are independent in the database, which allows a state that
     * makes no sense: Products hidden but posting on. A member would fill in a
     * listing that lands nowhere anyone can reach — no tab, no product page, no
     * search hit — and neither they nor the staff who switched the section off
     * would see it again. Inventory that exists and cannot be viewed is worse
     * than no inventory.
     *
     * So the parent gates the child here, and `product_posting_enabled()` makes
     * the same check on the server. Turning Products back on restores whatever
     * `product.create` was set to; nothing about the stored flag changes.
     */
    productCreate: products && actionOn(access, FEATURE.productCreate),
    ready,
  };
}

/** The hook every nav, tab row and create menu asks before it renders a section. */
export function useSurfaces(): Surfaces {
  const { access, loading } = useEntitlements();
  return useMemo(() => surfacesOf(access, !loading), [access, loading]);
}
