/**
 * Shared glass chrome tokens — X (Twitter) iOS material language.
 *
 * ANDROID DOES NOT BLUR HERE, DELIBERATELY.
 *
 * expo-blur only blurs on Android when a view asks for it explicitly
 * (`experimentalBlurMethod` / `blurMethod="dimezisBlurViewSdk31Plus"`), and the
 * chrome BlurViews do not — only the launch splash does. So on Android a
 * BlurView here contributes no blur, and the bar's opacity came entirely from
 * `fill` at 0.55 alpha: forty-five per cent of the feed showed through the tab
 * bar, which is exactly how it looked.
 *
 * Rather than paying for a live blur behind chrome that is on screen constantly,
 * Android takes intensity 0 — the BlurView is never mounted — and consumers fall
 * through to an opaque `solid`. iOS keeps the real material, where the
 * translucent `fill` is correct and costs nothing extra.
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
        fill: "rgba(10, 17, 25, 0.45)",
        // Opaque, not 0.95: on Android this IS the bar, with nothing behind it.
        // Tracks dark.chrome in lib/theme.ts — if the two drift, the tab bar
        // becomes a slightly different dark from the page it sits on.
        solid: isIOS ? "rgba(15, 23, 31, 0.95)" : "#0F171F",
        edge: "rgba(255, 255, 255, 0.08)",
        intensity: isIOS ? 64 : 0,
        tint,
      }
    : {
        fill: "rgba(255, 255, 255, 0.55)",
        solid: isIOS ? "rgba(255, 255, 255, 0.97)" : "#FFFFFF",
        edge: "rgba(0, 0, 0, 0.08)",
        intensity: isIOS ? 55 : 0,
        tint,
      };
  return blurEnabled ? base : { ...base, intensity: 0 };
}
