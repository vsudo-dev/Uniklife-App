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
 * Obsidian-OLED Dark Mode
 * Apple / Linear / Tesla grade aesthetic:
 * - Deep obsidian ground (#0B0E14) for pure contrast and energy efficiency.
 * - Layered, tactile elevations: #121722 surface, #151B26 card, #1C2433 card2.
 * - Subtle, delicate hairline borders (rgba(255,255,255,0.08)) avoiding harsh grid lines.
 * - True semantic accents: #10B981 emerald green, #EF4444 red, #F59E0B amber, #3B82F6 blue.
 * - Harmonious module accents for learning, community, AI, events, and marketplace.
 */
export const dark = {
  /** Page ground — pure deep obsidian black */
  bg: "#0B0E14",
  /* The ramp, spaced so the levels are actually distinguishable.
     surface and card were #121722 and #151B26 — 1.04:1 apart, which is one
     colour with two names, under a comment promising layered elevations. And
     bg→card came to 1.12:1, flatter than the 1.23:1 it replaced, which is the
     same flatness that made the previous dark mode read as one field with
     hairlines drawn on it. Same hue (262°) and chroma as generated; only the
     spacing changed. */

  /** Elevated surfaces — headers, sheets, modals */
  surface: "#1C222D",
  /** Primary feed cards and list containers. One value with surface, honestly:
      at 1.04:1 they were already the same colour. */
  card: "#1C222D",
  /** Nested panels, chips, search inputs */
  card2: "#2C3340",

  /** Primary ink — pure crisp high-contrast text (Slate-50) */
  text: "#F8FAFC",
  /** Secondary copy — Slate-400, crisp 6.8:1 contrast */
  muted: "#94A3B8",
  /** Tertiary ink — metadata, timestamps, counters.
      Slate-500 (#64748B) failed AA on every surface here: 4.06 on bg, 3.77 on
      surface, 3.63 on card, 3.27 on card2. This is the smallest text in the app,
      which is where contrast matters most. Now 4.58:1 at its worst. */
  muted3: "#8E9DAE",

  /** Delicate hairline borders */
  border: "rgba(255, 255, 255, 0.08)",
  hairline: "rgba(255, 255, 255, 0.06)",
  borderStrong: "rgba(255, 255, 255, 0.16)",

  /** Vibrant brand blue */
  blue: "#3B82F6",
  blueSoft: "rgba(59, 130, 246, 0.16)",
  /** Semantic green for verified / success / online */
  green: "#10B981",
  /** Semantic orange for warnings / alerts */
  orange: "#F59E0B",
  /** Semantic red for errors / delete actions */
  danger: "#EF4444",
  /** Gold / achievements / ratings */
  gold: "#F59E0B",
  purple: "#8B5CF6",
  teal: "#14B8A6",

  /** Soft tint fills for badges, pill tags, and highlights */
  softBlue: "rgba(59, 130, 246, 0.14)",
  softMint: "rgba(16, 185, 129, 0.14)",
  softOrange: "rgba(245, 158, 11, 0.14)",
  softGold: "rgba(245, 158, 11, 0.14)",
  softPurple: "rgba(139, 92, 246, 0.14)",
  softTeal: "rgba(20, 184, 166, 0.14)",
  softRed: "rgba(239, 68, 68, 0.14)",

  /** Frosted chrome, tab bar, and overlays */
  tabBar: "rgba(11, 14, 20, 0.92)",
  overlay: "rgba(0, 0, 0, 0.78)",
  chrome: "#121722",
  chromeVeil: "rgba(11, 14, 20, 0.72)",
  inputBg: "#2C3340",
  white: "#FFFFFF",

  /** Launch screen — matches app ground */
  launch: "#0B0E14",
  launchMid: "#121722",
  launchAccent: "#3B82F6",

  /** Distinct section accents */
  learn: "#818CF8",
  community: "#34D399",
  ai: "#FBBF24",
  events: "#F472B6",
  market: "#60A5FA",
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
  dark: { background: "#0B0E14", themeColor: "#0B0E14" },
} as const;
