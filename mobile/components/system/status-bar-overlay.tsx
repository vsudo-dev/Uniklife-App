/**
 * SystemGlassOverlay — the only thing that sits over the status bar.
 *
 * Two things it must not be, both of which it previously was in some form:
 *
 *   a blurred slab   GlassStatusCap: rgba(255,255,255,0.55) plus a blur, sized to
 *                    insets.top with a hard bottom edge. A white container.
 *   a white gradient The first replacement: rgba(255,255,255,0.72) fading out over
 *                    insets.top + 24. Softer, still plainly a white wash.
 *
 * Neither is glass. Glass is a material you see THROUGH; both of those were paint
 * you see. So this is the real material — Apple's Liquid Glass on iOS 26+, a
 * genuine backdrop blur elsewhere — over the status-bar inset plus 16dp, and a
 * gradient does nothing but mask the material's own bottom edge so there is no
 * line where it stops.
 *
 * STRENGTH
 *
 * Near zero at the top of a screen: the surface behind is the app's own background
 * and the icons are already legible, so there is nothing to correct. It comes up
 * across the first 100px, by which point arbitrary content — a dark video still, a
 * bright sky — is passing under the clock. Even at full strength it tops out around
 * a quarter tint, so white content stays white and the overlay effectively
 * disappears against it, exactly as it should.
 *
 * Interpolated on the UI thread from the shared scroll value, so scrolling costs no
 * React renders. pointerEvents none always — decoration must never eat a tap at the
 * top of a feed.
 */
import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SystemGlass } from "@/components/system/system-glass";
import { useTheme } from "@/providers/theme-provider";
import { useSystemUI } from "@/providers/system-ui-provider";

/** Fade below the inset. Enough to hide the material's edge, per the 12–20dp brief. */
const FADE = 16;

/** Scroll distance over which the material reaches full strength. */
const RAMP = 100;

/** Barely there at rest — the icons do not need help over the app's own background. */
const AT_REST = 0.12;

export function SystemGlassOverlay() {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const { scrollY } = useSystemUI();

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, RAMP], [AT_REST, 1], Extrapolation.CLAMP),
  }));

  // No top inset (landscape on some devices) means nothing to protect.
  if (insets.top <= 0) return null;

  /**
   * The mask, not the effect.
   *
   * Opaque at the top so the material shows through fully, transparent at the
   * bottom so it ends without a line. The colours are irrelevant — this gradient
   * is used purely as a fade, which is why it goes from full to zero alpha of the
   * same colour rather than from white to clear.
   */
  const mask = isDark
    ? (["rgba(0,0,0,0.9)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0)"] as const)
    : (["rgba(255,255,255,0.9)", "rgba(255,255,255,0.35)", "rgba(255,255,255,0)"] as const);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.wrap, { height: insets.top + FADE }, style]}
    >
      <SystemGlass style={StyleSheet.absoluteFill as never} strength={0.7} />
      {/* Softens the bottom edge only. */}
      <LinearGradient
        colors={mask}
        locations={[0, 0.65, 1]}
        style={[StyleSheet.absoluteFill, styles.mask]}
        pointerEvents="none"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    // Above every header (40), because the status bar is the last thing that
    // should ever be covered.
    zIndex: 60,
  },
  mask: {
    // Very low: this is a fade, not a tint. Any higher and it becomes the wash it
    // is meant to replace.
    opacity: 0.22,
  },
});
