/**
 * Shared glass chrome tokens — X (Twitter) iOS material language.
 * Safe tints only (supported across expo-blur 57+).
 */
import type { BlurTint } from "expo-blur";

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
  const base: GlassChrome = isDark
    ? {
        fill: "rgba(0,0,0,0.45)",
        solid: "rgba(0,0,0,0.94)",
        edge: "rgba(255,255,255,0.09)",
        intensity: process.env.EXPO_OS === "ios" ? 64 : 40,
        tint: "systemChromeMaterialDark",
      }
    : {
        fill: "rgba(255,255,255,0.55)",
        solid: "rgba(255,255,255,0.97)",
        edge: "rgba(0,0,0,0.08)",
        intensity: process.env.EXPO_OS === "ios" ? 55 : 35,
        tint: "systemChromeMaterialLight",
      };
  return blurEnabled ? base : { ...base, intensity: 0 };
}
