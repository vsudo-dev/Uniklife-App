/**
 * Haptic feedback for delightful micro-interactions.
 *
 * Both platforms use the standard expo-haptics generators
 * (impact / notification / selection). On Android these drive the Vibrator
 * with predefined VibrationEffects, which fire reliably on API 26+ regardless
 * of the system "touch feedback" toggle. We deliberately do NOT use
 * `performAndroidHapticsAsync` — several of its HapticFeedbackConstants
 * (Segment_Tick, Confirm, Reject…) need Android 14+ and honour the touch-
 * feedback system setting, so they silently do nothing on many devices.
 * Requires the VIBRATE permission (added by expo-haptics). Web is a no-op.
 */
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

/**
 * - light / medium / heavy / soft / rigid — impact weights
 * - selection — picker / chip / tab segment tick
 * - segment — in-page section change (For You → Following, filters)
 * - page — full screen / bottom-tab page change
 * - success / warning / error — notification outcomes
 */
export type HapticKind =
  | "light"
  | "medium"
  | "heavy"
  | "soft"
  | "rigid"
  | "selection"
  | "segment"
  | "page"
  | "success"
  | "warning"
  | "error";

const isNative = Platform.OS === "ios" || Platform.OS === "android";

/**
 * Global on/off, driven by the admin "Haptics" feature toggle
 * (system_settings.mobile_app → features.haptics). Defaults on; the config
 * provider flips it once the published config hydrates.
 */
let enabled = true;
export function setHapticsEnabled(on: boolean) {
  enabled = on;
}

/** Debounce rapid identical ticks (e.g. double-fire from threshold + commit). */
let lastKey = "";
let lastAt = 0;

function shouldSkip(kind: HapticKind, minGapMs: number): boolean {
  const now = Date.now();
  if (kind === lastKey && now - lastAt < minGapMs) return true;
  lastKey = kind;
  lastAt = now;
  return false;
}

/**
 * One generator map for BOTH platforms — the standard expo-haptics calls that
 * are reliable on real Android hardware (Vibrator-backed) and iOS alike.
 */
async function fire(kind: HapticKind): Promise<void> {
  const S = Haptics.ImpactFeedbackStyle;
  switch (kind) {
    case "light":
    case "soft":
      await Haptics.impactAsync(Platform.OS === "ios" && kind === "soft" ? S.Soft : S.Light);
      return;
    case "medium":
    case "page":
      await Haptics.impactAsync(S.Medium);
      return;
    case "heavy":
      await Haptics.impactAsync(S.Heavy);
      return;
    case "rigid":
      await Haptics.impactAsync(Platform.OS === "ios" ? S.Rigid : S.Heavy);
      return;
    case "selection":
      await Haptics.selectionAsync();
      return;
    case "segment":
      // A light impact reads more clearly than a bare selection tick on Android.
      await Haptics.impactAsync(S.Light);
      return;
    case "success":
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    case "warning":
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    case "error":
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
  }
}

/**
 * Fire haptic feedback. Safe to call from UI handlers and from
 * `runOnJS` (Reanimated). Never throws.
 */
export function haptic(kind: HapticKind = "light") {
  if (!isNative || !enabled) return;
  // Page / segment / notifications: allow slightly closer repeats than selection spam.
  const gap =
    kind === "selection" || kind === "light" || kind === "soft" ? 40 : 80;
  if (shouldSkip(kind, gap)) return;

  void (async () => {
    try {
      await fire(kind);
    } catch {
      // Simulator / restricted devices / missing native module — ignore.
    }
  })();
}
