export type ThemeMode = "light" | "dark";

/**
 * Semantic surfaces — aligned with web Color System v3.2
 * (src/app/globals.css `:root` + `[data-theme="dark"]`).
 *
 * Light-first product shell · X density · Tesla clarity · hairline borders.
 * Feature accents (market / learn / ai / events) stay the same in both themes.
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
  /* The action colour. Deep navy, not indigo and not a bright social blue —
     white on it is 10.56:1. Named `blue` only because ~200 call sites say so. */
  blue: "#14406E",
  /** Brand soft fill */
  blueSoft: "#E7EDF6",
  green: "#14406E",
  orange: "#8A6A1F",
  danger: "#8A6A1F",
  /* Champagne, dark enough to read on white (5.05:1). */
  gold: "#8A6A1F",
  softBlue: "#E7EDF6",
  softMint: "#E7EDF6",
  softOrange: "#F5EFE0",
  softGold: "#F5EFE0",
  softPurple: "#E7EDF6",
  softTeal: "#E7EDF6",
  softRed: "#F5EFE0",
  /** Bottom tab / frosted chrome */
  tabBar: "rgba(255,255,255,0.96)",
  overlay: "rgba(15, 23, 42, 0.54)",
  chrome: "#FFFFFF",
  chromeVeil: "rgba(255,255,255,0.65)",
  inputBg: "#EDF1F6",
  white: "#FFFFFF",
  /** Feature accents */
  /** Launch screen. Derived from `blue`; must mirror app.json splash.backgroundColor. */
  launch: "#050E21",
  launchMid: "#0C204B",
  launchAccent: "#9DB9F6",
  /* ── ONE ACCENT ───────────────────────────────────────────────────────
     Five section colours collapsed into the brand. Kept as separate keys
     because the app reads them by name in hundreds of places; the value is what
     changed, not the vocabulary. */
  learn: "#14406E",
  community: "#14406E",
  ai: "#14406E",
  events: "#14406E",
  market: "#14406E",
} as const;

export const dark = {
  /* ── SURFACES ─────────────────────────────────────────────────────────
     A ramp with real steps in it. The previous one moved 3.8 and 4.1 points
     of lightness between levels (1.09:1 and 1.12:1), which is no visible edge
     at all — so every card was defined by its border and the whole screen read
     as one flat navy field. These sit 1.23:1 and 1.28:1 apart: the fills carry
     the depth again and the borders go back to being detail. */

  /** Page ground. Within 1.004:1 of the launch screen, so the splash hands off
      to the app without a step. */
  bg: "#050F20",
  /** Elevated surfaces */
  surface: "#172438",
  /** Primary cards */
  card: "#172438",
  /** Nested panels / chips */
  card2: "#26364D",

  /* ── INK ──────────────────────────────────────────────────────────────
     Not pure white. #FFFFFF on a near-black ground is the cheap-dark-mode
     tell — it vibrates, and at 21:1 it was far past what AA asks for. */
  text: "#F1F4F8",
  muted: "#B5BECC",
  /** Lifted from L 66 to L 70: at 66 it fell to 3.93:1 on card2, under AA. */
  muted3: "#939FB1",

  border: "#34445D",
  hairline: "#34445D",
  borderStrong: "#4B5F7C",

  /* ── ACCENTS ──────────────────────────────────────────────────────────
     More chroma than before (0.088 → 0.115), so the accent reads as a decision
     rather than as more of the background. 7.5:1 on card. */
  blue: "#73AFF1",
  blueSoft: "rgba(115, 175, 241, 0.16)",
  green: "#73AFF1",
  orange: "#E2C17C",
  danger: "#E2C17C",
  /** The reference gold. 10.0:1 on card. */
  gold: "#E2C17C",

  softBlue: "rgba(115, 175, 241, 0.14)",
  softMint: "rgba(115, 175, 241, 0.14)",
  softOrange: "rgba(226, 193, 124, 0.14)",
  softGold: "rgba(226, 193, 124, 0.14)",
  softPurple: "rgba(115, 175, 241, 0.14)",
  softTeal: "rgba(115, 175, 241, 0.14)",
  softRed: "rgba(226, 193, 124, 0.14)",

  /* ── CHROME ───────────────────────────────────────────────────────────
     Now in the page's own hue. This was #111827 — hue 265° against the page's
     259°, and greyer — so the tab bar read as a grey band under a navy screen. */
  tabBar: "rgba(14, 27, 45, 0.96)",
  overlay: "rgba(0, 0, 0, 0.72)",
  chrome: "#0E1B2D",
  chromeVeil: "rgba(14, 27, 45, 0.65)",
  inputBg: "#26364D",
  white: "#FFFFFF",

  /** Launch screen. Must mirror app.json splash.backgroundColor. */
  launch: "#050E21",
  launchMid: "#0C204B",
  launchAccent: "#9DB9F6",

  /* One accent, five names — the app reads them by name in hundreds of places,
     so the vocabulary stays and only the value moves. */
  learn: "#73AFF1",
  community: "#73AFF1",
  ai: "#73AFF1",
  events: "#73AFF1",
  market: "#73AFF1",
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

/** Status-bar / system chrome — same idea as web THEME_CHROME */
export const THEME_CHROME = {
  light: { background: "#F5F5F7", themeColor: "#FFFFFF" },
  dark: { background: "#000000", themeColor: "#0C0C0E" },
} as const;
