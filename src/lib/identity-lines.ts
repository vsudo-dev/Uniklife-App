/* ---------------------------------------------------------------------------
   Identity lines, said once.

   Onboarding writes `headline` by joining role, company and industry — the same
   fields every profile surface composes its own line from. Rendering both then
   prints the same sentence twice for everyone who never hand-wrote a headline,
   which is most people:

     Business Owner · ZUNAX ENERGY PRODUCTS LLP
     Business Owner · ZUNAX ENERGY PRODUCTS LLP · Manufacturing

   Comparing the strings would not catch it — they differ by one segment. So
   compare what they SAY: reduce each line to its set of words and drop any line
   whose words are already covered by another. The richer line survives, so the
   example above keeps the one that also mentions Manufacturing.

   A genuinely written headline ("Helping MSMEs export to the Gulf") shares no
   such coverage and is always kept.
--------------------------------------------------------------------------- */

/** Words of a display line, ignoring case, separators and punctuation. */
function lineWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter(Boolean),
  );
}

const covers = (outer: Set<string>, inner: Set<string>) =>
  inner.size > 0 && [...inner].every((w) => outer.has(w));

/**
 * Drop lines that say nothing another line doesn't already say, keeping the
 * richer wording and the original order.
 */
export function dedupeIdentityLines(input: (string | null | undefined)[]): string[] {
  const items = input
    .map((s) => (s ?? "").trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map((text) => ({ text, words: lineWords(text) }));

  const kept: typeof items = [];
  for (const item of items) {
    if (kept.some((k) => covers(k.words, item.words))) continue;
    // This line covers earlier, thinner ones — they go, it stays.
    for (let i = kept.length - 1; i >= 0; i--) {
      if (covers(item.words, kept[i].words)) kept.splice(i, 1);
    }
    kept.push(item);
  }
  return kept.map((k) => k.text);
}
