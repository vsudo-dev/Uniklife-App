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
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { usePathname } from "expo-router";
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

/**
 * Screens that paint their own status bar area.
 *
 * The glass band is right on a normal screen — it keeps the clock legible over
 * scrolling white content. Over the sign-in hero it is wrong: that screen is a
 * full-bleed navy photo wall, and a frosted grey strip across the top of it reads as a
 * seam rather than a surface. Those screens own those pixels instead.
 */
const OWN_STATUS_BAR = ["/login", "/signup", "/forgot-password"];

export function StatusBarOverlay() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { scrollY } = useSystemUI();

  /**
   * Back to rest whenever the route changes.
   *
   * The scroll value is shared by every screen but only SOME screens write to
   * it. Leaving Home scrolled and opening Clubs meant this glass stayed at full
   * strength over a page at its top — a grey band across the top of Clubs with
   * nothing on that screen able to clear it, because nothing there writes the
   * value. Resting on navigation makes the arriving screen responsible for its
   * own scrim and nothing else.
   */
  useEffect(() => {
    scrollY.value = 0;
  }, [pathname, scrollY]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, RAMP], [AT_REST, 1], Extrapolation.CLAMP),
  }));

  // No inset (landscape on some devices) means nothing to cover.
  if (insets.top <= 0) return null;
  // Let a screen that dresses its own status bar do so, undisturbed.
  if (pathname === "/") return null;
  if (OWN_STATUS_BAR.some((route) => pathname.startsWith(route))) return null;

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
