/**
 * Haptic feedback for delightful micro-interactions.
 *
 * Android: uses `performAndroidHapticsAsync` (system HapticFeedback) — preferred
 * over the legacy Vibrator path that `impactAsync` / `selectionAsync` use, which
 * is often silent or buzzy and needs VIBRATE. iOS keeps the standard generators.
 * Web is a no-op.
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

async function fireAndroid(kind: HapticKind): Promise<void> {
  const A = Haptics.AndroidHaptics;
  switch (kind) {
    case "selection":
      await Haptics.performAndroidHapticsAsync(A.Clock_Tick);
      return;
    case "segment":
      await Haptics.performAndroidHapticsAsync(A.Segment_Tick);
      return;
    case "page":
      await Haptics.performAndroidHapticsAsync(A.Confirm);
      return;
    case "light":
    case "soft":
      await Haptics.performAndroidHapticsAsync(A.Virtual_Key);
      return;
    case "medium":
      await Haptics.performAndroidHapticsAsync(A.Context_Click);
      return;
    case "heavy":
    case "rigid":
      await Haptics.performAndroidHapticsAsync(A.Long_Press);
      return;
    case "success":
      await Haptics.performAndroidHapticsAsync(A.Confirm);
      return;
    case "warning":
    case "error":
      await Haptics.performAndroidHapticsAsync(A.Reject);
      return;
  }
}

async function fireIos(kind: HapticKind): Promise<void> {
  switch (kind) {
    case "light":
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    case "medium":
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return;
    case "heavy":
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      return;
    case "soft":
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
      return;
    case "rigid":
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
      return;
    case "selection":
      await Haptics.selectionAsync();
      return;
    case "segment":
      // Soft impact reads more clearly than selection on many iPhones.
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
      return;
    case "page":
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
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
      if (Platform.OS === "android") {
        await fireAndroid(kind);
        return;
      }
      await fireIos(kind);
    } catch {
      // Simulator / restricted devices / missing native module — ignore.
    }
  })();
}
