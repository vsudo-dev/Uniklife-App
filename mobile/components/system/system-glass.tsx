/**
 * One glass material for the whole app, best available on each platform.
 *
 * Order of preference:
 *
 *   1. expo-glass-effect's GlassView — Apple's real Liquid Glass, on iOS 26+.
 *      It samples and refracts what is behind it in the compositor, which no
 *      amount of layering in JS can imitate.
 *   2. expo-blur's BlurView — a real backdrop blur everywhere else.
 *   3. Nothing but a whisper of tint, if blur has been switched off in admin.
 *
 * WHY THIS EXISTS AS A COMPONENT
 *
 * The previous top bar stacked four layers to fake glass: an opaque
 * rgba(255,255,255,0.97) base, a BlurView ON TOP of that, another 0.55 white
 * fill, and a scroll-driven veil reaching 0.88. The result composited to roughly
 * opaque white — a toolbar — and the blur did nothing at all, because there was
 * nothing behind it to sample. Glass only reads as glass when the content behind
 * it is genuinely visible, so the material has to be ONE thin layer, never a
 * stack.
 *
 * The tint values here are deliberately low. Anything at or above 0.5 stops being
 * a material and becomes a surface.
 */
import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { glassChrome } from "@/components/glass-chrome";
import { useTheme } from "@/providers/theme-provider";

/** True when Apple's native material is available; iOS 26+ only. */
export const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

export function SystemGlass({
  children,
  style,
  /**
   * How much the material asserts itself, 0–1. Scaled against a low ceiling, so
   * even 1 stays a material rather than a slab.
   */
  strength = 1,
  /** Chrome sits over the top edge of content; sheets sit over the middle. */
  variant = "chrome",
}: {
  children?: ReactNode;
  style?: ViewStyle | ViewStyle[];
  strength?: number;
  variant?: "chrome" | "sheet";
}) {
  const { isDark } = useTheme();
  const g = glassChrome(isDark);
  const blurOff = g.intensity === 0;

  /**
   * Ceilings, not values.
   *
   * Dark surfaces need slightly more help than light ones because status-bar
   * icons go white and white-on-light-photo is the harder case. Both are far
   * below the 0.55–0.97 the old chrome used.
   */
  const ceiling = isDark ? 0.34 : 0.26;
  const tint = Math.max(0, Math.min(1, strength)) * ceiling;

  const fill = isDark
    ? `rgba(16,16,18,${tint.toFixed(3)})`
    : `rgba(255,255,255,${tint.toFixed(3)})`;

  // 1. Apple's own material. Nothing else is layered over it — that would defeat it.
  if (HAS_LIQUID_GLASS && variant === "chrome") {
    return (
      <GlassView
        style={[styles.fill, style] as never}
        glassEffectStyle="regular"
        // Carries the theme without turning the glass into a coloured panel.
        tintColor={fill}
      >
        {children}
      </GlassView>
    );
  }

  // 2. A real blur, with only a thin tint above it for legibility.
  return (
    <View style={[styles.fill, style]}>
      {!blurOff ? (
        <BlurView
          // Android's blur is an approximation and costs more per pixel, so it
          // runs lighter and leans on the tint instead.
          intensity={Platform.OS === "ios" ? 40 : 18}
          tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          // With blur off this is all there is, so it needs to carry a little more.
          { backgroundColor: blurOff ? fill.replace(/[\d.]+\)$/, "0.9)") : fill },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { overflow: "hidden" },
});
