/**
 * Checks for the marketplace intent parser.
 *
 * Plain node, no test runner — same shape as scripts/feed-rank-check.mjs, and
 * run the same way:
 *
 *   node scripts/market-intent-check.mjs
 *
 * These are here because the parser is the one place where a quiet mistake is
 * invisible in the UI. A budget read as ₹4 instead of ₹4,00,000 does not throw
 * and does not look broken — every listing passes the filter, so the feature
 * appears to work while doing nothing. That exact bug existed and is the reason
 * this file was written.
 */

import { parseMarketIntent, budgetCeilingOf } from "../src/lib/market-intent.ts";

let passed = 0;
const failures = [];

function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++;
  else failures.push(`${name}\n     expected ${JSON.stringify(expected)}\n     actual   ${JSON.stringify(actual)}`);
}

/* ── Reading a sourcing sentence ─────────────────────────────────────────── */
const full = parseMarketIntent("I need 500 metres of cotton fabric under ₹2 lakh in Hyderabad");
check("city is lifted out", full.city, "Hyderabad");
check("lakh becomes rupees", full.maxBudget, 200_000);
check("quantity is kept verbatim", full.quantity, "500 metres");
check("keywords drop the structured parts", full.keywords, "cotton fabric");

/* A quantity must never be mistaken for a budget. Without a ceiling word there
   is no budget, however many numbers the sentence contains. */
check("no budget without a ceiling word", parseMarketIntent("500 metres cotton").maxBudget, undefined);
check("quantity still parsed", parseMarketIntent("500 metres cotton").quantity, "500 metres");

/* What people actually type. */
check("vizag resolves to the stored name", parseMarketIntent("boxes in vizag").city, "Visakhapatnam");
check("secunderabad folds into Hyderabad", parseMarketIntent("wire in secunderabad").city, "Hyderabad");
check("bare L suffix", parseMarketIntent("LED bulbs under 5L").maxBudget, 500_000);
check("crore", parseMarketIntent("contract under 2 crore").maxBudget, 20_000_000);
check("thousand", parseMarketIntent("sheets under 50k").maxBudget, 50_000);
check("plain rupees", parseMarketIntent("sheets under 50000").maxBudget, 50_000);

/* Nothing structured at all is a perfectly normal query. */
check("plain keywords survive", parseMarketIntent("cotton twill").keywords, "cotton twill");
check("empty input is safe", parseMarketIntent("").keywords, "");

/* ── Reading a stored budget ─────────────────────────────────────────────── */
/* The bug this file exists for: the scale in "4-6L" applies to both numbers,
   so the lower bound is 4 lakh and not 4 rupees. */
check("range carries its scale to both ends", budgetCeilingOf("₹4-6L"), 400_000);
check("range with an en dash", budgetCeilingOf("₹4–6 lakh"), 400_000);
check("range written with 'to'", budgetCeilingOf("2 to 3 crore"), 20_000_000);
check("grouped digits", budgetCeilingOf("₹2,00,000"), 200_000);
check("trailing period noise", budgetCeilingOf("2 lakh / month"), 200_000);
check("unparseable is null, not zero", budgetCeilingOf("Negotiable"), null);
check("missing is null", budgetCeilingOf(""), null);
check("raw digits", budgetCeilingOf("1113000"), 1_113_000);

if (failures.length) {
  console.error(`\n${failures.length} failed, ${passed} passed\n`);
  for (const f of failures) console.error("  ✗ " + f + "\n");
  process.exit(1);
}
console.log(`market-intent: ${passed} checks passed`);
