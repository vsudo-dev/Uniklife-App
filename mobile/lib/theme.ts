export type ThemeMode = "light" | "dark";

/**
 * Semantic surfaces — aligned with web Color System v3.2
 * (src/app/globals.css `:root` + `[data-theme="dark"]`).
 *
 * Light-first product shell · X density · Tesla clarity · hairline borders.
 */
export const light = {
  /** App wash — modern clean slate */
  bg: "#F6F8FB",
  /** Elevated chrome / sheets */
  surface: "#FFFFFF",
  /** Feed cards, list rows */
  card: "#FFFFFF",
  /** Nested / muted panels */
  card2: "#EDF1F6",
  /** Primary ink — deep obsidian slate */
  text: "#0B1626",
  /** Secondary ink — slate-500 */
  muted: "#44526B",
  /** Tertiary ink — slate-400 */
  muted3: "#606D85",
  /** Hairline border */
  border: "#DDE3EC",
  hairline: "#DDE3EC",
  /** Stronger divider */
  borderStrong: "#C3CCDA",
  /** Brand blue */
  blue: "#14406E",
  /** Brand soft fill */
  blueSoft: "#E7EDF6",
  green: "#10B981",
  orange: "#F59E0B",
  danger: "#EF4444",
  gold: "#D97706",
  purple: "#8B5CF6",
  teal: "#0D9488",
  softBlue: "#EFF6FF",
  softMint: "#ECFDF5",
  softOrange: "#FFFBEB",
  softGold: "#FEF3C7",
  softPurple: "#F5F3FF",
  softTeal: "#F0FDFA",
  softRed: "#FEF2F2",
  /** Bottom tab / frosted chrome */
  tabBar: "rgba(255,255,255,0.96)",
  overlay: "rgba(15, 23, 42, 0.54)",
  chrome: "#FFFFFF",
  chromeVeil: "rgba(255,255,255,0.65)",
  inputBg: "#EDF1F6",
  white: "#FFFFFF",
  /** Feature accents */
  launch: "#050E21",
  launchMid: "#0C204B",
  launchAccent: "#9DB9F6",
  learn: "#4F46E5",
  community: "#059669",
  ai: "#D97706",
  events: "#DB2777",
  market: "#2563EB",
} as const;

/**
 * Dark mode, built on X's structure.
 *
 * What makes X's dark mode work is not its exact colours: it is that the card
 * sits clearly above the ground AND the border is a real line rather than a
 * whisper of white at 6% alpha, so neither has to shout. Secondary text is a
 * proper grey at readable contrast — quiet because it is grey, not because it
 * has been dimmed until it is hard to read. And one bright accent carries
 * everything interactive.
 *
 * Same structure, this product's hue, on a darker ground than X Dim. Every
 * pairing here was checked against WCAG before it was written, including an
 * accent drawn on its own soft tint — the pairing that had made every chip in
 * the app unreadable.
 */
export const dark = {
  /* ── SURFACES ─────────────────────────────────────────────────────────
     X's structure, this product's hue.

     What makes X's dark mode work is not the exact colours, it is that the card
     sits clearly above the ground AND the border is a real line rather than a
     whisper of white at 6% — X's #38444D reads 1.51:1 on its card. Both are
     doing work, so neither has to shout.

     Here: bg → card 1.17:1, card → card2 1.21:1, border on card 1.56:1. A
     darker ground than X Dim, which keeps the product's own character. */
  bg: "#0A1119",
  surface: "#18212B",
  card: "#18212B",
  card2: "#26303B",

  /* ── INK ──────────────────────────────────────────────────────────────
     Secondary text is a grey at genuine contrast — 7.07:1 on card — the way
     X's #8B98A5 is. It reads as quiet because it is grey, not because it has
     been dimmed until it is hard to read. muted3's lightness is not a taste
     decision: L67.5 is the floor that holds 4.5:1 on card2. */
  text: "#F3F5F8",
  muted: "#A3ACB5",
  muted3: "#8F98A1",

  border: "#35414D",
  hairline: "#35414D",
  borderStrong: "#4F5C6A",

  /* ── ACCENTS ──────────────────────────────────────────────────────────
     Bright enough to be read ON the dark ground, which is the whole point:
     blue 5.28:1 on card, and 4.58:1 on its own soft tint — the pairing that
     made every chip in the app unreadable. danger sits at L69 rather than L65
     for exactly that reason; at L65 it failed its own tint at 4.17:1. */
  blue: "#2B99E7",
  gold: "#DDB96B",
  green: "#47B777",
  danger: "#F26A64",
  orange: "#E99F50",
  purple: "#A083EA",
  teal: "#39BAB4",

  /* 0.10, not 0.16. The alpha was chosen by the failing test above: at 0.16 the
     tint lifts far enough toward its own accent that the text on it drops under
     AA. This is the number that keeps a chip's label readable. */
  blueSoft: "rgba(43, 153, 231, 0.12)",
  softBlue: "rgba(43, 153, 231, 0.1)",
  softGold: "rgba(221, 185, 107, 0.1)",
  softMint: "rgba(71, 183, 119, 0.1)",
  softRed: "rgba(242, 106, 100, 0.1)",
  softOrange: "rgba(233, 159, 80, 0.1)",
  softPurple: "rgba(160, 131, 234, 0.1)",
  softTeal: "rgba(57, 186, 180, 0.1)",

  /* ── CHROME ───────────────────────────────────────────────────────────
     Below the content rather than above it, like X's bars. */
  tabBar: "rgba(15, 23, 31, 0.94)",
  overlay: "rgba(0, 0, 0, 0.72)",
  chrome: "#0F171F",
  chromeVeil: "rgba(15, 23, 31, 0.7)",
  inputBg: "#26303B",
  white: "#FFFFFF",

  /** Launch. Identical to bg so the splash hands off without a step. */
  launch: "#0A1119",
  launchMid: "#16202B",
  launchAccent: "#7CBAF2",

  /* One accent, five names. X gets its calm from having a single interactive
     colour; five section colours is the opposite of that. The vocabulary stays
     because the app reads these by name in hundreds of places. */
  learn: "#2B99E7",
  community: "#2B99E7",
  ai: "#2B99E7",
  events: "#2B99E7",
  market: "#2B99E7",
} as const;

export type AppColors = { -readonly [K in keyof typeof light]: string };

/** Live palette — always mirrors current mode (for hooks / factories). */
export const colors: AppColors = { ...light };

let currentMode: ThemeMode = "light";

export function getThemeMode(): ThemeMode {
  return currentMode;
}

export function getColors(mode: ThemeMode = currentMode): AppColors {
  return { ...(mode === "dark" ? dark : light) };
}

export const applyTheme = (mode: ThemeMode) => {
  currentMode = mode;
  Object.assign(colors, mode === "dark" ? dark : light);
  return colors;
};

/** Status-bar / system chrome — seamless transition without background flashes */
export const THEME_CHROME = {
  light: { background: "#F6F8FB", themeColor: "#FFFFFF" },
  dark: { background: "#0A1119", themeColor: "#0A1119" },
} as const;
