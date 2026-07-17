/**
 * Haptic feedback — **installed PWA only** (not regular mobile browser tabs).
 * Uses the Vibration API (Android / Chromium PWAs). iOS web has no vibrate API.
 */

export type HapticKind =
  | "light"
  | "selection"
  | "medium"
  | "success"
  | "warning"
  | "error"
  | "pull"
  | "refresh"
  | "rigid";

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  selection: 6,
  medium: 14,
  success: [10, 36, 14],
  warning: [18, 28, 18],
  error: [28, 40, 24, 40, 36],
  pull: 10,
  refresh: [8, 28, 16],
  rigid: 22,
};

let lastAt = 0;
const MIN_GAP_MS = 28;

/** Remote / settings kill-switch (default on). Store updates this from mobileConfig. */
let configEnabled = true;

export function setHapticsConfigEnabled(enabled: boolean) {
  configEnabled = enabled;
}

/** True when launched as home-screen / installed app (not a normal browser tab). */
export function isPwaStandalone(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (document.documentElement.classList.contains("ub-standalone")) return true;
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
    if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
    const nav = navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function hapticsAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (!isPwaStandalone()) return false;
  if (!configEnabled) return false;
  try {
    if (window.localStorage.getItem("ub-haptics") === "off") return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  } catch {
    /* private mode */
  }
  return true;
}

function vibrate(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - lastAt < MIN_GAP_MS) return;
  lastAt = now;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* needs user gesture on some browsers */
  }
}

/**
 * Fire a named haptic pattern. No-op outside installed PWA.
 * @example haptic("selection") // tab tap
 * @example haptic("success")   // post published
 * @example haptic()            // default light tap
 */
export function haptic(kind: HapticKind | number = "light") {
  if (!hapticsAllowed()) return;
  if (typeof kind === "number") {
    vibrate(Math.max(1, Math.min(80, kind)));
    return;
  }
  vibrate(PATTERNS[kind] ?? PATTERNS.light);
}

export function hapticSelection() {
  haptic("selection");
}

export function hapticSuccess() {
  haptic("success");
}

export function hapticImpact() {
  haptic("medium");
}
