/**
 * What to put in front of a business without being asked.
 *
 * ── WHY THIS IS A LIBRARY AND NOT ANOTHER COMPONENT ───────────────────────
 * Recommendations already exist in two places: the Directory's For You tab and
 * the Lead Generator module inside Unik AI. Adding a third set of rules for a
 * popover would mean three definitions of "relevant to this business" drifting
 * apart, and the whole point of a suggestion is that the reader trusts it
 * enough not to check. Three engines that disagree is worse than none.
 *
 * So the rules live here. The popover consumes them today; `RecommendView`
 * should be migrated onto them too — it currently repeats a version of this
 * inline, which is exactly the divergence this file exists to stop. That is a
 * follow-up rather than part of this change, because rewriting a working
 * recommendation surface to prove a point is a poor trade.
 *
 * ── ON EXPLAINING ITSELF ──────────────────────────────────────────────────
 * Every suggestion carries the reason it was chosen, in the reader's terms —
 * "Because you're a Manufacturing business in Hyderabad", not a score. This
 * audience is wary of software deciding on their behalf, and a reason they can
 * check is the difference between a recommendation and an instruction. The
 * reason is derived from the same fields the match used, so it cannot describe
 * a rule the code did not actually apply.
 */

import type { Product, Rfq } from "./mock";

export type MatchProfile = {
  city: string;
  category: string;
  /**
   * BUSINESS ids the viewer owns.
   *
   * Named for what it holds, because the first version was called `ownIds` and
   * was compared against `product.id` — a product's own identifier, not its
   * owner's. The comparison never matched, so the "never suggest your own
   * listing" filter silently passed everything through.
   */
  ownBusinessIds: Set<string>;
  ownUserId?: string;
  /** Plain-language basis for a suggestion, e.g. "a Manufacturing business in Hyderabad". */
  descriptor: string;
  /** False when there is too little profile to match on at all. */
  usable: boolean;
};

/**
 * Takes only the three fields it reads, rather than a whole Business.
 *
 * `Partial<Business>` looked tidier and was wrong: the store's own
 * `UserBusiness` types `lat` as nullable where `Business` does not, so the
 * broader signature rejected the very value this is always called with. A
 * parameter should ask for what it uses.
 */
export function matchProfileFrom(
  userBusiness: { id?: string; city?: string | null; category?: string | null },
  profile: { city?: string; company?: string },
  authUserId?: string | null,
): MatchProfile {
  const city = (userBusiness.city || profile.city || "").trim();
  const category = (userBusiness.category || "").trim();
  const ownBusinessIds = new Set<string>();
  if (userBusiness.id) ownBusinessIds.add(userBusiness.id);

  const parts: string[] = [];
  if (category) parts.push(`a ${category} business`);
  if (city) parts.push(`in ${city}`);

  return {
    city,
    category,
    ownBusinessIds,
    ownUserId: authUserId || undefined,
    descriptor: parts.join(" "),
    /* One field is enough to say something honest. With neither, any ranking
       would be arbitrary dressed up as personal. */
    usable: !!(city || category),
  };
}

/**
 * Does this product belong to the viewer?
 *
 * Exported so the popover's "have they listed anything" check and the "do not
 * suggest their own" filter ask the same question. Two callers each writing
 * their own version of this is how they came to disagree in the first place.
 */
export function ownsProduct(
  product: { businessId?: string },
  match: MatchProfile,
): boolean {
  return !!product.businessId && match.ownBusinessIds.has(product.businessId);
}

/** Has the viewer listed anything at all? Drives the "add a product" prompt. */
export function hasOwnProducts(
  products: { businessId?: string }[],
  match: MatchProfile,
): boolean {
  return products.some((p) => ownsProduct(p, match));
}

export type Suggestion<T> = {
  item: T;
  /** Shown under the card, one line, beginning "Because …". */
  why: string;
};

const sameCity = (a: string, b: string) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const sameCategory = (a: string, b: string) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Products worth knowing about.
 *
 * Ranked by proximity first and verification second, because a supplier you can
 * drive to and check is worth more to this audience than a marginally better
 * price two states away.
 */
export function suggestProducts(
  products: Product[],
  match: MatchProfile,
  limit = 3,
): Suggestion<Product>[] {
  if (!match.usable) return [];

  const scored = products
    /* `businessId` is the seller. `id`/`dbId` identify the product itself, so
       the original comparison could never match and every business could be
       shown its own catalogue back. */
    .filter((p) => !ownsProduct(p, match))
    .map((p) => {
      const near = sameCity(p.city, match.city);
      const rating = p.rating || 0;
      return {
        item: p,
        near,
        score: (near ? 100 : 0) + rating * 5,
        why: near
          ? `Because it is in ${match.city}, where you are`
          : match.descriptor
            ? `Because you are ${match.descriptor}`
            : "Because it is active on the marketplace",
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ item, why }) => ({ item, why }));
}

/**
 * Open requirements this business is placed to answer.
 *
 * Category match matters more than city here, and that asymmetry is deliberate:
 * a fabricator can ship to the next district, but cannot fabricate something
 * outside their trade. Their own requirements are excluded — being invited to
 * quote on your own listing is the bug this platform already had once.
 */
export function suggestRequirements(
  rfqs: Rfq[],
  match: MatchProfile,
  limit = 3,
): Suggestion<Rfq>[] {
  if (!match.usable) return [];

  const scored = rfqs
    .filter((r) => r.status === "open")
    .filter((r) => !match.ownUserId || r.buyer?.id !== match.ownUserId)
    .map((r) => {
      const cat = sameCategory(r.category, match.category);
      const near = sameCity(r.city, match.city);
      return {
        item: r,
        score: (cat ? 100 : 0) + (near ? 60 : 0) + (r.quotes === 0 ? 10 : 0),
        why:
          cat && near
            ? `Because you are ${match.descriptor}`
            : cat
              ? `Because it is in ${match.category}, your trade`
              : near
                ? `Because it is in ${match.city}, where you are`
                : "Because it is open for quotes now",
        relevant: cat || near,
      };
    })
    /* Only genuinely related ones. Filling three slots with whatever was left
       teaches people the section is noise, and they stop looking. */
    .filter((s) => s.relevant)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ item, why }) => ({ item, why }));
}

/**
 * What the business should do first, when there is nothing to suggest.
 *
 * Returns null when suggestions exist. Otherwise one short, specific action —
 * mirroring what Lead Generator already does rather than showing an empty box,
 * because "nothing here" reads as a broken feature and "add your first product"
 * reads as a next step.
 */
export function suggestionGap(
  match: MatchProfile,
  hasProducts: boolean,
  counts: { products: number; requirements: number },
): { line: string; cta: string; href: string } | null {
  if (!match.usable) {
    return {
      line: "Add your city and trade so we can match you to the right buyers.",
      cta: "Complete your profile",
      href: "/profile",
    };
  }
  if (!hasProducts) {
    return {
      line: "List your first product and buyers searching your trade can find you.",
      cta: "Add a product",
      href: "/marketplace",
    };
  }
  if (counts.products === 0 && counts.requirements === 0) {
    return {
      line: `Nothing open in ${match.city || "your area"} yet. Post what you need and sellers will come to you.`,
      cta: "Post a requirement",
      href: "/marketplace?tab=rfqs",
    };
  }
  return null;
}
