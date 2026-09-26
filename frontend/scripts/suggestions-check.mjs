/**
 * Checks for the suggestion rules.
 *
 *   node frontend/scripts/suggestions-check.mjs
 *
 * These exist because a recommendation fails quietly. A rule that suggests a
 * business its own listing, or fills three slots with unrelated items, does not
 * throw and does not look broken — it just teaches people the section is noise
 * and they stop looking. That is unrecoverable, and invisible from a bug report.
 */

import {
  hasOwnProducts,
  matchProfileFrom,
  ownsProduct,
  suggestProducts,
  suggestRequirements,
  suggestionGap,
} from "../src/lib/suggestions.ts";

let passed = 0;
const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) passed++;
  else failures.push(`${name}\n     expected ${JSON.stringify(expected)}\n     actual   ${JSON.stringify(actual)}`);
};

const me = matchProfileFrom(
  { id: "biz-1", city: "Hyderabad", category: "Manufacturing" },
  { city: "Hyderabad" },
  "user-1",
);

check("descriptor reads as a sentence", me.descriptor, "a Manufacturing business in Hyderabad");
check("usable with city and trade", me.usable, true);
check("not usable with neither", matchProfileFrom({}, {}, "u").usable, false);
check("profile city is the fallback", matchProfileFrom({}, { city: "Guntur" }, "u").city, "Guntur");

/* ── Products ──────────────────────────────────────────────────────────────
   NOTE ON THESE FIXTURES. The first version of this file gave the viewer's own
   product `id: "biz-1"` — the same value as the business id — because the code
   compared a product's id to a business id. The fixture encoded the bug, so the
   test passed while a business could be shown its own catalogue back.

   Products now carry ids of their own and a separate `businessId`, which is how
   every real row looks. Written this way the old code fails these outright. */
const products = [
  { id: "p1", dbId: "p1", businessId: "biz-9", title: "Steel sheet", city: "Hyderabad", price: "₹100", rating: 3 },
  { id: "p2", dbId: "p2", businessId: "biz-9", title: "Cotton roll", city: "Chennai", price: "₹200", rating: 5 },
  /* Owned by the viewer, and sharing NO id with the business that owns it. */
  { id: "p3", dbId: "p3", businessId: "biz-1", title: "Mine", city: "Hyderabad", price: "₹1", rating: 5 },
  /* A stray row with no owner at all — must not be treated as the viewer's. */
  { id: "p4", dbId: "p4", title: "Orphan", city: "Hyderabad", price: "₹5", rating: 1 },
];

check("ownership reads businessId", ownsProduct(products[2], me), true);
check("someone else's product is not owned", ownsProduct(products[0], me), false);
check("a product with no owner is not owned", ownsProduct(products[3], me), false);

const picked = suggestProducts(products, me, 3);
check("own listing is never suggested", picked.some((s) => s.item.id === "p3"), false);
check("same city outranks a better rating elsewhere", picked[0].item.id, "p1");
check("the reason names the city", picked[0].why, "Because it is in Hyderabad, where you are");
check("no suggestions without a usable profile", suggestProducts(products, matchProfileFrom({}, {}, "u")).length, 0);

/* The same mismatch drove the "add a product" prompt, so it gets its own check:
   a business WITH a catalogue was being told to create one. */
check("a viewer with a listing is recognised", hasOwnProducts(products, me), true);
check("a viewer with no listing is recognised", hasOwnProducts([products[0]], me), false);

/* ── Requirements ──────────────────────────────────────────────────────── */
const rfqs = [
  { id: "r1", title: "Need sheets", category: "Manufacturing", city: "Hyderabad", status: "open", quotes: 0, budget: "₹1L", buyer: { id: "other" } },
  { id: "r2", title: "Need catering", category: "Food", city: "Chennai", status: "open", quotes: 2, budget: "₹1L", buyer: { id: "other" } },
  { id: "r3", title: "Mine", category: "Manufacturing", city: "Hyderabad", status: "open", quotes: 0, budget: "₹1L", buyer: { id: "user-1" } },
  { id: "r4", title: "Closed one", category: "Manufacturing", city: "Hyderabad", status: "awarded", quotes: 1, budget: "₹1L", buyer: { id: "other" } },
];
const rp = suggestRequirements(rfqs, me, 3);
check("your own requirement is excluded", rp.some((s) => s.item.id === "r3"), false);
check("closed requirements are excluded", rp.some((s) => s.item.id === "r4"), false);
/* The important one: an unrelated trade in another city is dropped rather than
   used to fill the third slot. */
check("unrelated requirements are dropped, not padded", rp.some((s) => s.item.id === "r2"), false);
check("the matching one is kept", rp[0].item.id, "r1");
check("the reason names the basis", rp[0].why, "Because you are a Manufacturing business in Hyderabad");

/* ── The gap ───────────────────────────────────────────────────────────── */
check(
  "no profile asks for the profile",
  suggestionGap(matchProfileFrom({}, {}, "u"), false, { products: 0, requirements: 0 })?.cta,
  "Complete your profile",
);
check(
  "no catalogue asks for a product",
  suggestionGap(me, false, { products: 3, requirements: 3 })?.cta,
  "Add a product",
);
check(
  "a business WITH a catalogue is not told to add one",
  suggestionGap(me, hasOwnProducts(products, me), { products: 3, requirements: 3 }),
  null,
);
check("nothing to say when there are suggestions", suggestionGap(me, true, { products: 2, requirements: 1 }), null);

if (failures.length) {
  console.error(`\n${failures.length} failed, ${passed} passed\n`);
  for (const f of failures) console.error("  ✗ " + f + "\n");
  process.exit(1);
}
console.log(`suggestions: ${passed} checks passed`);
