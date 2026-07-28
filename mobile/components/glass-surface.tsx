/**
 * GlassSurface — the backdrop behind every sticky top bar.
 *
 * WHAT WAS WRONG
 *
 * This stacked four layers to imitate glass:
 *
 *   1. backgroundColor: rgba(255,255,255,0.97)   ← opaque white base
 *   2. BlurView                                   ← on top of that
 *   3. backgroundColor: rgba(255,255,255,0.55)    ← more white
 *   4. veil rgba(255,255,255,0.65) @ 0.18 → 0.88  ← more white again, on scroll
 *
 * Composited, that is an opaque white toolbar — and the BlurView in the middle was
 * doing nothing at all, because an opaque layer sat beneath it and there was
 * nothing to sample. It looked like a translucent white bar because it WAS a white
 * bar; the blur was decoration on top of paint.
 *
 * `solid` exists as the fallback for when blur is unavailable. Painting it
 * underneath the blur turned the fallback into the actual appearance on every
 * device.
 *
 * WHAT IT IS NOW
 *
 * One material — Apple's Liquid Glass on iOS 26+, a real backdrop blur elsewhere —
 * with a single thin tint and nothing opaque anywhere. Content behind the bar stays
 * visible, which is the only condition under which glass reads as glass.
 *
 * The scroll response is a small increase in tint rather than a veil accumulating
 * toward opaque, and the hairline starts at zero: a line beneath a clear bar is the
 * outline of a toolbar, which is the thing being removed.
 */
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { SystemGlass } from "@/components/system/system-glass";
import { glassChrome } from "@/components/glass-chrome";
import { useTheme } from "@/providers/theme-provider";

export function GlassSurface({
  children,
  scrollY,
  /** Extra style for the outer absolute wrapper (e.g. slide transforms). */
  style,
  dark,
}: {
  children: ReactNode;
  scrollY?: SharedValue<number>;
  style?: Parameters<typeof Animated.View>[0]["style"];
  dark?: boolean;
}) {
  const { isDark } = useTheme();
  const chromeDark = dark ?? isDark;
  const g = glassChrome(chromeDark);

  /**
   * A second, very thin tint that arrives as content passes behind the bar.
   *
   * Tops out at 0.16. The old veil went to 0.88, which is what made the bar
   * solidify into a toolbar the moment you scrolled. Never optional-chain a
   * SharedValue inside a worklet — it crashes Reanimated.
   */
  const veilStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 48, 120], [0, 0.09, 0.16], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  const borderStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 24, 72], [0, 0.5, 1], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  return (
    <Animated.View style={[styles.wrap, style]} pointerEvents="box-none">
      {/* One material. No opaque base underneath — that was the bug. */}
      <SystemGlass style={StyleSheet.absoluteFill as never} strength={0.85} />
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: chromeDark ? "rgb(0,0,0)" : "rgb(255,255,255)" },
          veilStyle,
        ]}
      />
      {children}
      <Animated.View
        pointerEvents="none"
        style={[styles.edge, { backgroundColor: g.edge }, borderStyle]}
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
    zIndex: 40,
    overflow: "hidden",
  },
  edge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
});
