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
  green: "#10B981",
  orange: "#F59E0B",
  danger: "#EF4444",
  /* Champagne, dark enough to read on white (5.05:1). */
  gold: "#8A6A1F",
  softBlue: "#E7EDF6",
  softMint: "#ECFDF5",
  softOrange: "#FFFBEB",
  softGold: "#F5EFE0",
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
  /** Launch screen. Derived from `blue`; must mirror app.json splash.backgroundColor. */
  launch: "#050E21",
  launchMid: "#0C204B",
  launchAccent: "#9DB9F6",
  learn: "#4F46E5",
  community: "#287c68",
  ai: "#7C3AED",
  events: "#0D9488",
  market: "#F59E0B",
} as const;

export const dark = {
  /** Deep space midnight background */
  bg: "#0A1424",
  /** Elevated surfaces */
  surface: "#0F1D31",
  /** Primary cards */
  card: "#0F1D31",
  /** Nested panels / chips */
  card2: "#16273E",
  /** Primary ink, dark */
  text: "#FFFFFF",
  /** Secondary ink, dark */
  muted: "#C3CEE3",
  /** Tertiary */
  muted3: "#8FA0BC",
  /** Hairline */
  border: "#22344E",
  hairline: "#22344E",
  borderStrong: "#33496A",
  /** Brand luminous blue */
  /* Light enough to read as text on navy (6.94:1). Button fills use a darker
     navy so white labels still clear AA — see softBlue's neighbours. */
  blue: "#7FA9DC",
  /** Brand soft (~16% brand on dark) */
  blueSoft: "rgba(127, 169, 220, 0.16)",
  green: "#34D399",
  orange: "#FBBF24",
  danger: "#F87171",
  /* The reference gold, 9.40:1 on the navy card. */
  gold: "#D9BE86",
  softBlue: "rgba(59, 130, 246, 0.14)",
  softMint: "rgba(52, 211, 153, 0.14)",
  softOrange: "rgba(251, 191, 36, 0.14)",
  softGold: "rgba(251, 191, 36, 0.14)",
  softPurple: "rgba(167, 139, 250, 0.14)",
  softTeal: "rgba(45, 212, 191, 0.14)",
  softRed: "rgba(248, 113, 113, 0.14)",
  /** Solid nav */
  tabBar: "rgba(17, 24, 39, 0.96)",
  overlay: "rgba(0, 0, 0, 0.72)",
  chrome: "#111827",
  chromeVeil: "rgba(17, 24, 39, 0.65)",
  inputBg: "#16273E",
  white: "#FFFFFF",
  /** Launch screen. Derived from `blue`; must mirror app.json splash.backgroundColor. */
  launch: "#050E21",
  launchMid: "#0C204B",
  launchAccent: "#9DB9F6",
  learn: "#818CF8",
  community: "#3f9d84",
  ai: "#A78BFA",
  events: "#2DD4BF",
  market: "#FBBF24",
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
