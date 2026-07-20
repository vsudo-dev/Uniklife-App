export type ThemeMode = "light" | "dark";

/**
 * Semantic surfaces — aligned with web Color System v3.2
 * (src/app/globals.css `:root` + `[data-theme="dark"]`).
 *
 * Light-first product shell · X density · Tesla clarity · hairline borders.
 * Feature accents (market / learn / ai / events) stay the same in both themes.
 */
export const light = {
  /** App wash — web --bg */
  bg: "#F5F5F7",
  /** Elevated chrome / sheets — web --card */
  surface: "#FFFFFF",
  /** Feed cards, list rows — web --card */
  card: "#FFFFFF",
  /** Nested / muted panels — web --card-2 */
  card2: "#F0F0F3",
  /** Primary ink — web --ink */
  text: "#0A0A0B",
  /** Secondary ink — web --ink-2 */
  muted: "#52525B",
  /** Tertiary ink — web --ink-3 */
  muted3: "#A1A1AA",
  /** Hairline — web --line */
  border: "#E8E8ED",
  hairline: "#E8E8ED",
  /** Stronger divider — web --line-strong */
  borderStrong: "#D2D2D7",
  /** Brand — web --brand */
  blue: "#1D4ED8",
  /** Brand soft fill */
  blueSoft: "#E8F0FE",
  green: "#10B981",
  orange: "#F59E0B",
  danger: "#EF4444",
  gold: "#F59E0B",
  softBlue: "#EAF2FF",
  softMint: "#ECFDF5",
  softOrange: "#FFFBEB",
  softGold: "#FFFBEB",
  softPurple: "#F5F3FF",
  softTeal: "#F0FDFA",
  softRed: "#FEF2F2",
  /** Bottom tab / frosted chrome — solid white like web .ub-bottom-nav */
  tabBar: "rgba(255,255,255,0.96)",
  overlay: "rgba(10,10,11,0.50)",
  chrome: "#FFFFFF",
  chromeVeil: "rgba(255,255,255,0.45)",
  inputBg: "#F0F0F3",
  white: "#FFFFFF",
  /** Feature accents (same both themes — web @theme) */
  learn: "#4F46E5",
  ai: "#7C3AED",
  events: "#0D9488",
  market: "#F59E0B",
} as const;

export const dark = {
  /** OLED pure black — web --bg */
  bg: "#000000",
  /** Top bar / bottom nav / sheets — web --card + .ub-topbar dark */
  surface: "#0C0C0E",
  /** Primary cards — web --card */
  card: "#0C0C0E",
  /** Nested panels / chips — web --card-2 */
  card2: "#16161A",
  /** Primary ink — web --ink */
  text: "#FAFAFA",
  /** Secondary — web --ink-2 */
  muted: "#A1A1AA",
  /** Tertiary — web --ink-3 */
  muted3: "#63636B",
  /** Hairline — web --line */
  border: "#222228",
  hairline: "#222228",
  borderStrong: "#3A3A42",
  /** Brand — web --brand dark */
  blue: "#3B82F6",
  /** Brand soft (~14% brand on dark card) */
  blueSoft: "#142844",
  green: "#34D399",
  orange: "#FBBF24",
  danger: "#F87171",
  gold: "#FBBF24",
  softBlue: "#0F1C33",
  softMint: "#052E24",
  softOrange: "#2A1F0A",
  softGold: "#2A1F0A",
  softPurple: "#1A1230",
  softTeal: "#042F2E",
  softRed: "#2A0F0F",
  /** Solid nav like web dark .ub-bottom-nav */
  tabBar: "rgba(12,12,14,0.98)",
  overlay: "rgba(0,0,0,0.72)",
  chrome: "#0C0C0E",
  chromeVeil: "rgba(12,12,14,0.55)",
  inputBg: "#16161A",
  white: "#FFFFFF",
  learn: "#818CF8",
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
