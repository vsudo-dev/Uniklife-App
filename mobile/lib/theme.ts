import { Appearance } from "react-native";

export type ThemeMode = "light" | "dark";

/**
 * Semantic surfaces — aligned with web Color System v3.2
 * (frontend/src/app/globals.css `:root` + `[data-theme="dark"]`).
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
  /* Darkened from #10B981, which was 2.54:1 on white — under even the 3:1
     minimum for a UI element, let alone body text. Same hue, AA on white. */
  green: "#008753",
  orange: "#F59E0B",
  /* 3.76:1 on white before. */
  danger: "#DD3035",
  /* 3.19:1 on white before. */
  gold: "#BB5B00",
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
  /* One accent, five names — the same collapse dark already has.
     These were indigo, green, amber, pink and blue, so light mode still read as
     five separate designs while dark read as one. The vocabulary stays because
     the app looks these up by name in hundreds of places; only the answer
     changed. */
  /* Engagement accents (2026-10-05). The brand stays navy/blue; these are
     supporting highlights for heroes, stats, badges and feature identity so
     screens stop reading as one flat blue. Pairs are gradient stops. */
  vividBlue: "#1B5189",
  vividBlueEnd: "#14406E",
  vividViolet: "#4A4E9C",
  vividVioletEnd: "#2E3A78",
  vividCoral: "#C2525F",
  vividCoralEnd: "#B85A3C",
  vividMint: "#0F7A63",
  vividMintEnd: "#14706E",
  vividAmber: "#A8661A",
  vividAmberEnd: "#B87A22",
  glow: "rgba(37, 99, 235, 0.18)",
  learn: "#14406E",
  community: "#14406E",
  ai: "#14406E",
  events: "#14406E",
  market: "#14406E",
} as const;

/**
 * Dark mode — X Lights Out.
 *
 * X's mobile dark mode is not a navy wash with floating cards. It is a true
 * black canvas, posts sitting on that canvas with a hairline between them,
 * elevated surfaces only for sheets and grouped lists, white ink, a grey that
 * is actually grey, and one blue for anything interactive.
 *
 * Tokens match X Lights Out, measured:
 *   bg #000000 · elevated #16181C · nested #202327
 *   text #E7E9EA · muted #8B98A5 (5.9:1 on elevated) · tertiary #71767B
 *   hairline #2F3336 (the real line X uses, not a 6% white whisper)
 *   accent #1D9BF0 (6.3:1 on black)
 *
 * Soft tints stay at 0.12 so a chip label on its own wash still clears AA.
 */
export const dark = {
  bg: "#000000",
  surface: "#16181C",
  card: "#16181C",
  card2: "#202327",

  text: "#E7E9EA",
  muted: "#8B98A5",
  /* X uses #71767B on pure black, where it is 4.58:1 — already marginal, and
     this app also puts tertiary ink on cards, where it fell to 3.88:1 and 3.44:1.
     Same hue and chroma, lifted until it clears AA on the lightest panel. */
  muted3: "#868B90",

  border: "#2F3336",
  hairline: "#2F3336",
  borderStrong: "#3E4144",

  blue: "#1D9BF0",
  gold: "#DDB96B",
  green: "#00BA7C",
  /* X’s like-red, lifted from #F4212E: at that value it read 4.32:1 on card and
     3.96:1 on its own soft tint — the chip pairing that has broken twice now. */
  danger: "#FF4143",
  orange: "#FF7A00",
  purple: "#A083EA",
  teal: "#00BA7C",

  blueSoft: "rgba(29, 155, 240, 0.12)",
  softBlue: "rgba(29, 155, 240, 0.12)",
  softGold: "rgba(221, 185, 107, 0.12)",
  softMint: "rgba(0, 186, 124, 0.12)",
  softRed: "rgba(244, 33, 46, 0.12)",
  softOrange: "rgba(255, 122, 0, 0.12)",
  softPurple: "rgba(160, 131, 234, 0.12)",
  softTeal: "rgba(0, 186, 124, 0.12)",

  tabBar: "rgba(0, 0, 0, 0.92)",
  overlay: "rgba(91, 112, 131, 0.4)",
  chrome: "#000000",
  chromeVeil: "rgba(0, 0, 0, 0.72)",
  inputBg: "#202327",
  white: "#FFFFFF",

  launch: "#000000",
  launchMid: "#16181C",
  launchAccent: "#1D9BF0",

  /* Engagement accents (2026-10-05). The brand stays navy/blue; these are
     supporting highlights for heroes, stats, badges and feature identity so
     screens stop reading as one flat blue. Pairs are gradient stops. */
  vividBlue: "#1D9BF0",
  vividBlueEnd: "#1683D0",
  vividViolet: "#5B5FA8",
  vividVioletEnd: "#3F4A8F",
  vividCoral: "#C85E69",
  vividCoralEnd: "#B9694A",
  vividMint: "#1F8F74",
  vividMintEnd: "#1E7F79",
  vividAmber: "#B97E27",
  vividAmberEnd: "#C99436",
  glow: "rgba(29, 155, 240, 0.22)",
  learn: "#1D9BF0",
  community: "#1D9BF0",
  ai: "#1D9BF0",
  events: "#1D9BF0",
  market: "#1D9BF0",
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
  /* Native keyboard, date pickers, Alert and the system chrome follow the app
     theme rather than the OS. Without this, a dark-mode user whose phone is
     still in light mode gets a white keyboard over a black composer — the
     single most common "dark mode is broken" report on this app. */
  try {
    Appearance.setColorScheme(mode);
  } catch {
    /* web / older runtimes */
  }
  return colors;
};

/** Status-bar / system chrome — seamless transition without background flashes */
export const THEME_CHROME = {
  light: { background: "#F6F8FB", themeColor: "#FFFFFF" },
  dark: { background: "#000000", themeColor: "#000000" },
} as const;
