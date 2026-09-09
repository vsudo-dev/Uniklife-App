/* Landing page schema — behavioural checks.
 *
 *   node --experimental-strip-types scripts/landing-check.mts
 *
 * The project has no test runner, and the thing worth pinning here is small
 * and total: whatever is stored in system_settings.landing_page, the public
 * homepage has to render. So these checks are almost all about damage —
 * unknown block types, missing fields, wrong-typed lists, enum values that
 * were never valid — and about the one case that must NOT be treated as
 * damage: a list an editor deliberately emptied.
 *
 * The other half pins the shipped default, because it is the fallback the
 * homepage falls back TO. If it stops matching the page as designed, every
 * failure path quietly starts serving the wrong marketing copy.
 *
 * Runs on plain node via type stripping — src/lib/landing.ts imports nothing,
 * which is what makes that possible and is worth keeping true.
 */

import {
  BLOCK_META,
  blockRuns,
  defaultLanding,
  emphasisParts,
  normalizeLayout,
  visibleBlocks,
} from "../src/lib/landing.ts";

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) {
    fails++;
    console.log(`FAIL  ${name}`, extra ?? "");
  } else {
    console.log(`ok    ${name}`);
  }
};

/* ------------------------------- the default ------------------------------ */

const def = defaultLanding();
ok("default has 19 blocks", def.blocks.length === 19, def.blocks.length);
ok("default has one hero", def.blocks.filter((b) => b.type === "hero").length === 1);
ok("default has 6 features", def.blocks.filter((b) => b.type === "feature").length === 6);
ok("no block hidden by default", def.blocks.every((b) => !b.hidden));
ok("every block id unique", new Set(def.blocks.map((b) => b.id)).size === def.blocks.length);
ok(
  "every type is in BLOCK_META",
  def.blocks.every((b) => b.type in BLOCK_META),
);
const presets = def.blocks.filter((b) => b.type === "feature").map((b: any) => b.content.preset);
ok("feature presets are all distinct", new Set(presets).size === 6, presets);

/* ----------------------------- round trip ------------------------------- */

const round = normalizeLayout(JSON.parse(JSON.stringify(def)));
ok(
  "JSON round trip is lossless",
  JSON.stringify(round.blocks.map((b) => ({ t: b.type, c: b.content }))) ===
    JSON.stringify(def.blocks.map((b) => ({ t: b.type, c: b.content }))),
);

/* --------------------------- malformed payloads --------------------------- */

ok("null → default", normalizeLayout(null).blocks.length === 19);
ok("garbage string → default", normalizeLayout("nope" as unknown).blocks.length === 19);
ok("empty object → default", normalizeLayout({}).blocks.length === 19);
ok("blocks not an array → default", normalizeLayout({ blocks: 7 }).blocks.length === 19);
ok("empty block list → default", normalizeLayout({ blocks: [] }).blocks.length === 19);

const unknownType = normalizeLayout({
  blocks: [{ type: "hero" }, { type: "somethingNewer" }, { type: "closing" }],
});
ok("unknown block type is dropped", unknownType.blocks.length === 2, unknownType.blocks.map((b) => b.type));
ok(
  "surviving blocks are repaired to shipped copy",
  (unknownType.blocks[0] as any).content.title.includes("Verified businesses"),
);

const partial = normalizeLayout({
  blocks: [{ type: "hero", content: { kicker: "Mine", navLinks: "not a list" } }],
});
ok("edited field survives", (partial.blocks[0] as any).content.kicker === "Mine");
ok(
  "missing field falls back to shipped",
  (partial.blocks[0] as any).content.body.includes("verified business profile"),
);
ok(
  "wrong-typed list falls back to shipped",
  (partial.blocks[0] as any).content.navLinks.length === 4,
);

/* An emptied list is an edit, not damage — it must NOT resurrect the defaults. */
const emptied = normalizeLayout({ blocks: [{ type: "stats", content: { items: [] } }] });
ok("deliberately empty list stays empty", (emptied.blocks[0] as any).content.items.length === 0);

/* The preset decides which shipped section a feature block falls back to. */
const featureFallback = normalizeLayout({
  blocks: [{ type: "feature", content: { preset: "learning" } }],
});
ok(
  "feature falls back to its own preset's copy",
  (featureFallback.blocks[0] as any).content.title === "Courses for owners, not for students",
  (featureFallback.blocks[0] as any).content.title,
);
const badPreset = normalizeLayout({
  blocks: [{ type: "feature", content: { preset: "does-not-exist" } }],
});
ok("unknown preset falls back to directory", (badPreset.blocks[0] as any).content.preset === "directory");

/* Enum fields cannot escape their closed sets. */
const badEnum = normalizeLayout({
  blocks: [{ type: "why", content: { cards: [{ icon: "<script>", accent: "#ff0000", heading: "x" }] } }],
});
const card = (badEnum.blocks[0] as any).content.cards[0];
/* Repaired to the SHIPPED card at that position, not to a generic icon —
   card 01 of "Why Uniklife" is the handshake. */
ok("bad icon repairs to the shipped card's icon", card.icon === "handshake", card.icon);
ok("bad accent repairs to the shipped card's accent", card.accent === "blue", card.accent);

/* Past the end of the shipped list there is no positional value to repair to,
   so the generic fallback has to hold. */
const beyond = normalizeLayout({
  blocks: [
    {
      type: "why",
      content: {
        cards: [1, 2, 3, 4, 5, 6, 7].map(() => ({ icon: "nope", accent: "nope", heading: "x" })),
      },
    },
  ],
});
const seventh = (beyond.blocks[0] as any).content.cards[6];
ok("7th card falls back to the generic icon", seventh.icon === "sparkles", seventh.icon);
ok("7th card gets a real accent", ["blue", "green", "violet", "amber", "cyan", "rose"].includes(seventh.accent), seventh.accent);

/* --------------------------------- hidden -------------------------------- */

const withHidden = normalizeLayout({
  blocks: [{ type: "hero", hidden: true }, { type: "closing" }],
});
ok("hidden survives normalisation", withHidden.blocks[0].hidden === true);
ok("visibleBlocks drops hidden", visibleBlocks(withHidden).length === 1);

/* ------------------------------ render order ------------------------------ */

/* The regression that made blockRuns exist: the renderer used to filter the
   list into full-bleed and centred blocks and render the groups one after the
   other, so any reorder that crossed the two was accepted in the builder and
   thrown away on the page. These checks flatten the runs back into a block
   order and assert it is the order that went in. */
const flat = (bs: any[]) => blockRuns(bs).flatMap((r) => r.items.map((b: any) => b.type));

ok(
  "shipped layout keeps its order",
  JSON.stringify(flat(def.blocks)) === JSON.stringify(def.blocks.map((b) => b.type)),
);
ok("shipped layout is four runs", blockRuns(def.blocks).length === 4, blockRuns(def.blocks).length);
ok("shipped layout leads with a full-bleed run", blockRuns(def.blocks)[0].bleed === true);

/* A centred block dragged above a full-bleed one — the exact case that broke. */
const crossed = normalizeLayout({
  blocks: [{ type: "hero" }, { type: "stats" }, { type: "districts" }, { type: "closing" }],
});
ok(
  "a centred block dragged above a full-bleed one keeps its place",
  JSON.stringify(flat(crossed.blocks)) === JSON.stringify(["hero", "stats", "districts", "closing"]),
  flat(crossed.blocks),
);
ok("that layout splits into four runs", blockRuns(crossed.blocks).length === 4);

/* Full-bleed last, centred first — the whole page inverted. */
const inverted = normalizeLayout({
  blocks: [{ type: "closing" }, { type: "stats" }, { type: "hero" }],
});
ok(
  "an inverted layout renders inverted",
  JSON.stringify(flat(inverted.blocks)) === JSON.stringify(["closing", "stats", "hero"]),
  flat(inverted.blocks),
);
ok(
  "adjacent centred blocks share one column",
  blockRuns(inverted.blocks).length === 2 && blockRuns(inverted.blocks)[0].items.length === 2,
);

/* Hidden blocks must not merge two runs that were separated by one. */
const hiddenBetween = visibleBlocks(
  normalizeLayout({
    blocks: [{ type: "stats" }, { type: "hero", hidden: true }, { type: "closing" }],
  }),
);
ok(
  "a hidden full-bleed block collapses its neighbours into one run",
  blockRuns(hiddenBetween).length === 1 && blockRuns(hiddenBetween)[0].items.length === 2,
);

ok("no blocks is no runs", blockRuns([]).length === 0);

/* -------------------------------- emphasis -------------------------------- */

ok(
  "emphasis splits correctly",
  JSON.stringify(emphasisParts("What owners *actually come for.*")) ===
    JSON.stringify([
      { text: "What owners ", em: false },
      { text: "actually come for.", em: true },
    ]),
);
ok("plain text is one run", emphasisParts("no stars").length === 1);
ok("empty string is safe", emphasisParts("").length === 1);
ok(
  "unclosed asterisk is literal, not emphasis",
  emphasisParts("half *open").every((p) => !p.em),
);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
