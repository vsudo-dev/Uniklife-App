/**
 * Shared glass chrome tokens — X (Twitter) iOS material language.
 * Platform-safe tints and tuned intensities for silky 60/120fps performance on Android & iOS.
 */
import type { BlurTint } from "expo-blur";
import { Platform } from "react-native";

export type GlassChrome = {
  fill: string;
  solid: string;
  edge: string;
  intensity: number;
  tint: BlurTint;
};

/**
 * Global blur on/off, driven by the admin "Blur chrome" feature toggle
 * (system_settings.mobile_app → features.blurEffects). When off, intensity
 * drops to 0 so the BlurView renders nothing and the solid chrome shows through.
 */
let blurEnabled = true;
export function setBlurEnabled(on: boolean) {
  blurEnabled = on;
}

export function glassChrome(isDark: boolean): GlassChrome {
  const isIOS = Platform.OS === "ios" || process.env.EXPO_OS === "ios";
  const tint: BlurTint = isIOS
    ? (isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight")
    : (isDark ? "dark" : "light");

  const base: GlassChrome = isDark
    ? {
        fill: "rgba(11, 14, 20, 0.45)",
        solid: "rgba(11, 14, 20, 0.95)",
        edge: "rgba(255, 255, 255, 0.08)",
        intensity: isIOS ? 64 : 20,
        tint,
      }
    : {
        fill: "rgba(255, 255, 255, 0.55)",
        solid: "rgba(255, 255, 255, 0.97)",
        edge: "rgba(0, 0, 0, 0.08)",
        intensity: isIOS ? 55 : 20,
        tint,
      };
  return blurEnabled ? base : { ...base, intensity: 0 };
}
