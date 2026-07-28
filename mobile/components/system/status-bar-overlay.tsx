/**
 * The only thing that sits over the status bar.
 *
 * Replaces GlassStatusCap, which was a blurred slab at 45–55% fill with a hard
 * bottom edge — a white container above the feed. This is a gradient that reaches
 * full transparency, so there is no edge to notice; its entire job is keeping the
 * clock legible when a photo scrolls underneath.
 *
 * HEIGHT
 *
 * Safe-area top plus a short fade. The inset covers the bar itself; the fade is
 * what makes it invisible — a gradient that stops exactly at the inset would
 * still show a line where it ends.
 *
 * OPACITY
 *
 * Nearly nothing at the top of a screen, where the surface behind is the app's own
 * background and the icons are already legible. It comes up over the first 120px
 * of scrolling, by which point arbitrary content — someone's photo, a dark video
 * thumbnail — is passing under the bar. Interpolated on the UI thread from the
 * shared scroll value, so this costs no React renders while scrolling.
 *
 * pointerEvents none, always: this is decoration over the top of the screen, and a
 * transparent view that eats taps at the top of a feed would be maddening.
 */
import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/providers/theme-provider";
import { useSystemUI } from "@/providers/system-ui-provider";

/** Extra fade below the inset. Enough to hide the gradient's own end. */
const FADE = 24;

/** How far the user scrolls before the scrim reaches full strength. */
const RAMP = 120;

/** Resting opacity — present, but not something you would notice. */
const AT_REST = 0.35;

export function StatusBarOverlay() {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const { scrollY } = useSystemUI();

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [0, RAMP],
      [AT_REST, 1],
      Extrapolation.CLAMP,
    ),
  }));

  // Landscape on a device with no top inset has nothing to protect.
  if (insets.top <= 0) return null;

  /**
   * Soft black or soft white, never fully opaque at the top.
   *
   * 0.55 rather than 1 at the top edge because even directly behind the clock the
   * content should remain visible — that is what makes it read as content passing
   * under glass rather than as a bar sitting on top of it.
   */
  const colors = isDark
    ? (["rgba(0,0,0,0.55)", "rgba(0,0,0,0.28)", "rgba(0,0,0,0)"] as const)
    : (["rgba(255,255,255,0.72)", "rgba(255,255,255,0.36)", "rgba(255,255,255,0)"] as const);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.wrap, { height: insets.top + FADE }, style]}
    >
      <LinearGradient
        colors={colors}
        // Weighted towards the top so the fade happens across the lower half —
        // an even gradient still reads as a band.
        locations={[0, 0.6, 1]}
        style={StyleSheet.absoluteFill}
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
    // Above every screen header (40) and the old cap (30), because the status bar
    // is the last thing that should ever be covered.
    zIndex: 60,
  },
});
