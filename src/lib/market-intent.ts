/**
 * Reading a plain-language sourcing request.
 *
 * "I need 500 metres of cotton fabric under ₹2 lakh in Hyderabad" becomes a set
 * of filters, or — when nothing in the catalogue matches — a part-filled
 * requirement. That is the single most useful thing an assistant can do on this
 * platform: it lets somebody who has never met the filter system get to an
 * answer, and it turns a vague ask into a posted requirement in one step.
 *
 * ── WHY THIS IS CODE AND NOT A MODEL CALL ─────────────────────────────────
 * It is tempting to send the sentence to the AI gateway. Three reasons not to,
 * and the third is the one that decides it:
 *
 * 1. Latency. Filtering a list the user is already looking at should be
 *    instant. A second and a half of "thinking" to apply a city filter is
 *    worse than the filter chips they could have tapped.
 * 2. Cost. This runs on every keystroke-completed query, for free users.
 * 3. IT HAS TO BE EXPLAINABLE. The design requirement here — for an audience
 *    that is rightly wary of software making decisions for them — is that the
 *    assistant always shows what it used. A regex that found "Hyderabad" can
 *    say so with certainty. A model that inferred it can only claim it. When
 *    the promise is "no black box", a deterministic parser is not the cheap
 *    option, it is the correct one.
 *
 * Open-ended questions — "is this supplier reliable", "how do I get more
 * enquiries" — are a different job and belong to the real assistant at /ai.
 * This module is only for turning a sourcing sentence into filters.
 *
 * ── ON INDIAN MONEY ───────────────────────────────────────────────────────
 * People write budgets as "2 lakh", "2L", "₹2,00,000", "2 lakhs", "200000" and
 * "2 crore". All of them have to land on the same number, because a buyer who
 * types the phrase they say out loud and gets no results concludes the search
 * is broken rather than that their spelling was.
 */

export type MarketIntent = {
  /** Words left after the structured parts were lifted out. */
  keywords: string;
  city?: string;
  /** Rupees. Undefined when no budget was stated. */
  maxBudget?: number;
  /** e.g. "500 metres" — kept verbatim, since units here are the buyer's. */
  quantity?: string;
  /** Plain-language account of what was understood, shown to the reader. */
  used: string[];
};

/** Districts we can match by name. Kept lowercase for comparison. */
const CITY_HINTS = [
  "hyderabad", "visakhapatnam", "vizag", "vijayawada", "guntur", "warangal",
  "nellore", "kurnool", "rajahmundry", "kakinada", "tirupati", "karimnagar",
  "nizamabad", "khammam", "anakapalli", "ramagundam", "mahbubnagar",
  "suryapet", "eluru", "ongole", "adilabad", "kothur", "secunderabad",
];

/** "vizag" is what people say; "Visakhapatnam" is what the data holds. */
const CITY_ALIASES: Record<string, string> = {
  vizag: "visakhapatnam",
  secunderabad: "hyderabad",
};

const MONEY = /(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs|l|k|thousand)?\b/gi;

/** One money phrase to a number of rupees. */
function toRupees(amount: string, scale?: string): number | null {
  const n = Number(amount.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  switch ((scale || "").toLowerCase()) {
    case "crore":
    case "cr":
      return n * 10_000_000;
    case "lakh":
    case "lac":
    case "lakhs":
    case "l":
      return n * 100_000;
    case "k":
    case "thousand":
      return n * 1_000;
    default:
      return n;
  }
}

/** Indian grouping, no decimals — the way a budget is read aloud. */
export function formatRupees(value: number): string {
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value)}`;
}

const QUANTITY =
  /\b(\d[\d,]*(?:\.\d+)?)\s*(metres|meters|mtr|m|kgs|kg|tonnes|tons|ton|units|pieces|pcs|nos|sets|litres|liters|ltr|boxes|rolls|bags|sheets)\b/i;

/**
 * Parse a sourcing sentence.
 *
 * Everything it recognises is also removed from `keywords`, so "500 metres of
 * cotton in Hyderabad under 2 lakh" searches for "cotton" rather than for the
 * whole sentence — which would match nothing.
 */
export function parseMarketIntent(input: string): MarketIntent {
  const raw = (input || "").trim();
  if (!raw) return { keywords: "", used: [] };

  let rest = ` ${raw.toLowerCase()} `;
  const used: string[] = [];
  let city: string | undefined;
  let maxBudget: number | undefined;
  let quantity: string | undefined;

  /* City. Longest name first so "visakhapatnam" is not shadowed by a shorter
     substring match elsewhere in the list. */
  for (const name of [...CITY_HINTS].sort((a, b) => b.length - a.length)) {
    if (rest.includes(name)) {
      const canonical = CITY_ALIASES[name] || name;
      city = canonical.replace(/\b\w/g, (c) => c.toUpperCase());
      rest = rest.replace(new RegExp(`\\b${name}\\b`, "gi"), " ");
      used.push(`city: ${city}`);
      break;
    }
  }

  /* Quantity before budget: "500 metres" would otherwise be read as ₹500. */
  const qty = raw.match(QUANTITY);
  if (qty) {
    quantity = `${qty[1]} ${qty[2]}`;
    rest = rest.replace(qty[0].toLowerCase(), " ");
    used.push(`quantity: ${quantity}`);
  }

  /* Budget. Only when the sentence frames it as a ceiling — "under", "below",
     "max", "budget", "upto". A bare number in "500 metres of cotton" is not a
     budget, and guessing that it is produces a filter nobody asked for. */
  if (/\b(under|below|max|maximum|upto|up to|within|budget|less than)\b/i.test(rest)) {
    let best: number | null = null;
    for (const m of rest.matchAll(MONEY)) {
      const value = toRupees(m[1], m[2]);
      /* Ignore small bare numbers with no scale word — far more likely to be a
         stray quantity than a budget. */
      if (value === null) continue;
      if (!m[2] && value < 1000) continue;
      if (best === null || value > best) best = value;
    }
    if (best !== null) {
      maxBudget = best;
      used.push(`budget: up to ${formatRupees(best)}`);
      rest = rest.replace(MONEY, " ");
      rest = rest.replace(
        /\b(under|below|max|maximum|upto|up to|within|budget|less than)\b/gi,
        " ",
      );
    }
  }

  /* Whatever is left is what they are actually looking for. */
  const keywords = rest
    .replace(/\b(i|need|want|looking|for|of|the|a|an|in|at|to|and|near|me|my|please|some|get|find|buy)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (keywords) used.unshift(`words: ${keywords}`);

  return { keywords, city, maxBudget, quantity, used };
}

/**
 * The three fields any listing has to offer up to be judged against an intent.
 *
 * `text` is the free-text haystack — title, seller, category, whatever the
 * caller thinks is searchable. `city` and `budget` are the structured parts,
 * left as the strings they are stored as.
 */
export type IntentFields = {
  text: string;
  city?: string | null;
  budget?: string | null;
};

/**
 * Does this listing satisfy the intent?
 *
 * ── WHY THIS IS SHARED ────────────────────────────────────────────────────
 * The same rule was written three times: the marketplace grid, the search
 * dropdown, and now the assistant's own result list. That last one is what
 * forced this together — the dialog says "2 matches on the page behind this"
 * and then shows the matches. If its rule drifts from the grid's by a word,
 * the reader is looking at a count and a list that contradict each other, in
 * the one place the product is asking to be trusted.
 *
 * Free text matches on ANY word, because "cotton twill fabric" should still
 * find "cotton twill". City is exact. A listing with no stated budget is kept:
 * absence of a price is not evidence of being too expensive, and dropping it
 * would hide exactly the suppliers worth asking.
 */
export function matchesIntent(
  intent: MarketIntent | null | undefined,
  f: IntentFields,
): boolean {
  if (!intent) return true;
  const words = intent.keywords.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = f.text.toLowerCase();
  if (words.length && !words.some((w) => hay.includes(w))) return false;
  if (intent.city && (f.city || "").toLowerCase() !== intent.city.toLowerCase()) {
    return false;
  }
  if (intent.maxBudget) {
    const low = budgetCeilingOf(f.budget);
    if (low !== null && low > intent.maxBudget) return false;
  }
  return true;
}

/**
 * Read a stored budget string as a number so it can be compared.
 *
 * Budgets on listings are free text for the same reason the query is: people
 * type "₹4-6L", "2 lakh / month", "Negotiable". A range is judged on its LOWER
 * bound — a supplier asking 4-6 lakh can meet a 5 lakh ceiling, and excluding
 * them because the top of their range exceeds it would hide a real match.
 */
export function budgetCeilingOf(budget?: string | null): number | null {
  const text = (budget || "").trim();
  if (!text) return null;

  /**
   * A range carries its scale once, at the end.
   *
   * "₹4-6L" means four to six lakh, not "four rupees to six lakh" — but a
   * naive scan reads the leading "4" as a bare number, and taking the lower
   * bound then returns ₹4. That number is not merely wrong, it is wrong in the
   * direction that makes every filter match, which is the kind of bug that
   * looks like the feature working.
   */
  const range = text.match(
    /([\d,]+(?:\.\d+)?)\s*(?:-|–|—|to)\s*([\d,]+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs|l|k|thousand)\b/i,
  );
  if (range) {
    const low = toRupees(range[1], range[3]);
    if (low !== null) return low;
  }

  const values: number[] = [];
  for (const m of text.matchAll(MONEY)) {
    const value = toRupees(m[1], m[2]);
    if (value !== null) values.push(value);
  }
  if (!values.length) return null;

  /* Drop bare sub-1000 figures when a scaled figure is also present — they are
     nearly always a stray fragment rather than a real budget. */
  const scaled = values.filter((v) => v >= 1000);
  const pool = scaled.length ? scaled : values;
  return Math.min(...pool);
}
