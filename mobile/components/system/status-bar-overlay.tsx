/**
 * Glass over the safe area, and nothing else.
 *
 * SCOPE
 *
 * Exactly the status-bar inset — the same region GlassStatusCap covered, which was
 * the right scope. What was wrong with it was the material: a flat
 * rgba(255,255,255,0.55) fill, which is paint, not glass. And what was wrong with
 * the gradient that replaced it is that it was a white wash spilling 24px past the
 * inset into the content.
 *
 * So: the old scope, the real material, nothing extra.
 *
 * NO FADE, ON PURPOSE
 *
 * A gradient would be needed if this sat directly over feed content, because its
 * bottom edge would show. It does not — the top bar's own chrome runs from y=0 down
 * past the inset, so this layer sits ON that bar and its lower edge lands in the
 * middle of it. There is nothing for a fade to hide, and adding one only lightens
 * the material where the clock actually is.
 *
 * STRENGTH
 *
 * A little at rest, more once content is moving behind the bar. Interpolated on the
 * UI thread from the shared scroll value, so scrolling costs no React renders.
 * pointerEvents none always: decoration must never eat a tap.
 */
import { StyleSheet } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SystemGlass } from "@/components/system/system-glass";
import { useSystemUI } from "@/providers/system-ui-provider";

/** Scroll distance over which the glass reaches full strength. */
const RAMP = 110;

/**
 * Resting opacity.
 *
 * The chrome beneath already carries the bar's density, so at the top of a screen
 * this only needs to add a touch of depth behind the clock — not build a second
 * surface on top of the first.
 */
const AT_REST = 0.45;

export function StatusBarOverlay() {
  const insets = useSafeAreaInsets();
  const { scrollY } = useSystemUI();

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, RAMP], [AT_REST, 1], Extrapolation.CLAMP),
  }));

  // No inset (landscape on some devices) means nothing to cover.
  if (insets.top <= 0) return null;

  return (
    <Animated.View
      pointerEvents="none"
      // The safe area exactly — no fade, no overhang into content.
      style={[styles.wrap, { height: insets.top }, style]}
    >
      <SystemGlass style={StyleSheet.absoluteFill as never} strength={0.9} />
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
    overflow: "hidden",
  },
});
