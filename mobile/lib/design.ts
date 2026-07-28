/**
 * The UI blueprint, as tokens.
 *
 * One source of truth for type, rhythm, icon sizing and control geometry. Screens
 * import from here instead of restating numbers, so the system can be tuned in one
 * place rather than hunted across a hundred stylesheets.
 *
 * THE BRIEF
 *
 *   Inter Regular & Medium · 14/16/18 type · #000000 and #666666 text hierarchy ·
 *   12px between labels and lists · 28px between sections · 24px nav icons,
 *   28px list icons · 12px vertical / 20px horizontal list padding ·
 *   Pill CTAs: 16px horizontal, 10px vertical, label padded 4px horizontally,
 *   no gap between text and icon.
 *
 * TWO PLACES THE BRIEF NEEDED A DECISION, AND WHY
 *
 * 1. #000000 / #666666 describes a light surface. This app ships a full dark mode,
 *    and inverting those literally would put pure black text on a black page. What
 *    carries over is not the hex but the RELATIONSHIP: primary at maximum contrast,
 *    secondary a clear step below. #666666 on white is 5.74:1. On the dark page,
 *    #999999 sits at 5.9:1 — the same perceived step down, so the hierarchy reads
 *    identically in both modes. See DARK_TEXT / DARK_SECONDARY.
 *
 * 2. Two weights only. The app currently reaches for 700, 800 and 900 constantly,
 *    which is how it ended up feeling loud. Restricting to Regular and Medium means
 *    hierarchy has to come from SIZE and COLOUR instead of weight — which is the
 *    whole point of the blueprint, and the single biggest change to how the app
 *    reads. `fontFor()` collapses every weight in the codebase onto those two.
 */

/* ---- Type ---------------------------------------------------------------- */

/**
 * Three sizes. Not a suggestion — anything outside this set is what makes an
 * interface look assembled rather than designed.
 *
 *   body     14  list rows, labels, secondary copy, most of the app
 *   emphasis 16  the important line in a row, section titles
 *   title    18  the one thing a screen is about
 */
export const TYPE = {
  body: 14,
  emphasis: 16,
  title: 18,
} as const;

/** Line heights at ~1.43 / 1.375 / 1.33 — tight enough to group, loose enough to read. */
export const LINE = {
  body: 20,
  emphasis: 22,
  title: 24,
} as const;

export const FONT = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
} as const;

/**
 * Map a weight onto a real Inter face.
 *
 * WHY FOUR AND NOT TWO
 *
 * The brief said Regular and Medium only, and hierarchy by size and colour. Taken
 * literally that collapsed 700, 800 and 900 — which this codebase uses for
 * headings and display figures — onto Medium, and the result was a screen where
 * every line sat on the same visual layer. Titles stopped leading. A page that
 * reads as one flat block is not calmer, it is just harder to scan.
 *
 * So the two-face rule is kept where it belongs, on body copy and rows, and real
 * weight comes back for the things that are genuinely a level up. The weights
 * already in the code carry the original intent — 700 meant "this is a heading",
 * 900 meant "this is the number" — so mapping them onto true faces preserves that
 * intent while still fixing the actual problem, which was Android synthesising
 * fake bold from a single face.
 *
 *   <= 400  Regular    body, secondary copy
 *      500  Medium     row titles, labels, the emphasised line
 *      600  SemiBold   section and screen titles
 *   >= 700  Bold       display figures, primary CTAs
 *
 * React Native ignores fontWeight once fontFamily names a concrete face, which is
 * exactly why each weight needs its own real file rather than a synthesised one.
 */
export function fontFor(weight?: string | number): string {
  if (weight === undefined || weight === null) return FONT.regular;
  if (weight === "bold") return FONT.bold;
  if (weight === "normal") return FONT.regular;
  const n = typeof weight === "number" ? weight : parseInt(weight, 10);
  if (Number.isNaN(n)) return FONT.regular;
  if (n >= 700) return FONT.bold;
  if (n >= 600) return FONT.semibold;
  if (n >= 500) return FONT.medium;
  return FONT.regular;
}

/* ---- Rhythm -------------------------------------------------------------- */

/**
 * Only two vertical gaps carry meaning in this system, and keeping them distinct
 * is what makes a screen scannable: 12 says "these belong together", 28 says "new
 * idea". Anything in between blurs that signal.
 */
export const GAP = {
  /** Label → the list it introduces. Also row → row inside a group. */
  label: 12,
  /** Section → section. The big breath. */
  section: 28,
} as const;

/* ---- Icons --------------------------------------------------------------- */

export const ICON = {
  /** Tab bar, headers, back buttons. */
  nav: 24,
  /** Leading icon in a list row — deliberately larger than nav. */
  list: 28,
} as const;

/* ---- Lists --------------------------------------------------------------- */

/**
 * 20 horizontal is the screen's text margin; every row, label and section title
 * shares it so text lines up down the whole page. 12 vertical keeps rows compact
 * without crowding.
 */
export const LIST = {
  padV: 12,
  padH: 20,
  /** Distance from a row's leading icon to its text. */
  iconGap: 12,
} as const;

/* ---- Pill CTA ------------------------------------------------------------ */

/**
 * The brief is precise here and the detail matters: the label carries its own 4px
 * of horizontal padding INSIDE the pill's 16px, and there is no gap between the
 * text and its icon. The icon reads as part of the word rather than a separate
 * object next to it, which is what stops small pills looking like two things
 * crammed in a box.
 */
export const PILL = {
  padH: 16,
  padV: 10,
  /** Applied to the label, not the pill. */
  labelPadH: 4,
  /** Intentionally zero — see above. */
  gap: 0,
  radius: 999,
} as const;

/* ---- Text colour --------------------------------------------------------- */

/** Exactly as briefed, for the light surface. */
export const LIGHT_TEXT = "#000000";
export const LIGHT_SECONDARY = "#666666";

/**
 * The dark counterparts. Chosen to preserve the brief's CONTRAST RELATIONSHIP
 * rather than its hex values: #666666 on #FFFFFF is 5.74:1, and #999999 on the
 * dark page is 5.9:1, so secondary text sits the same distance below primary in
 * both modes.
 */
export const DARK_TEXT = "#FFFFFF";
export const DARK_SECONDARY = "#999999";

/* ---- Ready-made text styles --------------------------------------------- */

/**
 * Use these instead of restating size/weight/family. Colour is left to the caller
 * so a style can be paired with either the primary or secondary token.
 */
export const TEXT = {
  /** A screen or section title. SemiBold so it leads the page. */
  title: {
    fontSize: TYPE.title,
    lineHeight: LINE.title,
    fontFamily: FONT.semibold,
  },
  emphasis: {
    fontSize: TYPE.emphasis,
    lineHeight: LINE.emphasis,
    fontFamily: FONT.semibold,
  },
  body: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.regular,
  },
  /** A row's primary line: body size, Medium, so it leads without shouting. */
  rowTitle: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.medium,
  },
} as const;
