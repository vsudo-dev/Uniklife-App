/**
 * Haptic feedback for micro-interactions.
 *
 * WHY ANDROID DOES NOT USE expo-haptics
 *
 * It did, and on Android that meant nothing was felt. expo-haptics maps its
 * impact styles onto `VibrationEffect.createWaveform(timings, amplitudes)`
 * with amplitudes out of 255, and the values it ships are tiny
 * (expo-haptics/android/.../HapticsImpactType.kt):
 *
 *     light / soft   50ms @ amplitude 30   (~12%)
 *     selection      50ms @ amplitude 30   (~12%)
 *     medium / rigid 43ms @ amplitude 50   (~20%)
 *     heavy          60ms @ amplitude 70   (~27%)
 *
 * `Touchable` defaults to `haptics="light"`, so effectively every tap in the
 * app was asking the motor for 12% strength. On an LRA that is a faint
 * flutter; on the ERM motors in most mid-range Android phones — which is what
 * this app's members carry — it is nothing at all, and nothing at all through
 * a case. iOS renders the same calls properly on the Taptic Engine, which is
 * why this only ever read as "haptics are broken" on Android.
 *
 * So: iOS keeps expo-haptics, because the Taptic Engine is the whole point of
 * those APIs. Android drives the Vibrator directly through React Native's
 * `Vibration`, which fires at the device's DEFAULT amplitude — full strength —
 * and gets its character from duration and rhythm instead. A 12ms pulse at
 * full amplitude is a crisp tick you can actually feel; 50ms at 12% is not.
 *
 * We still do not use `performAndroidHapticsAsync`: several of its
 * HapticFeedbackConstants need Android 14+ and honour the system touch-feedback
 * toggle, so they silently do nothing on many devices.
 *
 * Requires the VIBRATE permission, which is present in AndroidManifest.xml.
 * Web is a no-op.
 */
import { AppState, Platform, Vibration } from "react-native";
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
 * Android durations, in milliseconds, at the device's default (full) amplitude.
 *
 * Tuned by feel rather than by matching iOS: the Taptic Engine can render a
 * "soft" 50ms pulse as something distinct, a vibration motor cannot. What an
 * ERM motor CAN express is how long and how many — so weight is carried by
 * duration, and meaning by rhythm.
 *
 * A single number is one pulse. An array is an Android pattern, which alternates
 * [wait, vibrate, wait, vibrate…] — hence the leading 0.
 */
const ANDROID_MS: Record<HapticKind, number | number[]> = {
  // Taps. Short enough to feel like a tick rather than a buzz.
  light: 12,
  soft: 10,
  selection: 12,
  segment: 16,
  medium: 20,
  page: 20,
  rigid: 24,
  heavy: 32,
  // Outcomes. Two rising pulses for yes, a long-short stutter for careful,
  // three flat pulses for no — legible without looking at the screen.
  success: [0, 18, 70, 26],
  warning: [0, 30, 80, 18],
  error: [0, 26, 60, 26, 60, 26],
};

/**
 * One generator map for BOTH platforms — expo-haptics on iOS for the Taptic
 * Engine, the Vibrator at full amplitude on Android. See the file header.
 */
async function fire(kind: HapticKind): Promise<void> {
  if (Platform.OS === "android") {
    // Vibration.vibrate takes no amplitude, which is exactly why it is used
    // here: no amplitude means the platform default, i.e. full strength.
    const ms = ANDROID_MS[kind];
    if (Array.isArray(ms)) Vibration.vibrate(ms, false);
    else Vibration.vibrate(ms);
    return;
  }
  // iOS only from here — Android returned above.
  const S = Haptics.ImpactFeedbackStyle;
  switch (kind) {
    case "light":
      await Haptics.impactAsync(S.Light);
      return;
    case "soft":
      await Haptics.impactAsync(S.Soft);
      return;
    case "medium":
    case "page":
      await Haptics.impactAsync(S.Medium);
      return;
    case "heavy":
      await Haptics.impactAsync(S.Heavy);
      return;
    case "rigid":
      await Haptics.impactAsync(S.Rigid);
      return;
    case "selection":
      await Haptics.selectionAsync();
      return;
    case "segment":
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
  // Never buzz from the background. Async work (an XP claim resolving, a
  // timer, an audio-only lesson still playing) can land after the app was
  // put away; a vibration with nothing on screen reads as a phantom alert.
  if (AppState.currentState !== "active") return;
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
