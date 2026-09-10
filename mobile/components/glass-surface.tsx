/**
 * GlassSurface — the one frosted backdrop behind every sticky top bar.
 *
 * Content scrolls *underneath* it (the bar is absolutely positioned and the
 * screen pads its scroller by the bar height), so the safe area shows a live
 * blurred slice of the feed — the X material language.
 *
 * Layers, bottom-up: solid fallback (Android / under-blur) → BlurView →
 * translucent fill → scroll-driven densify veil → hairline edge.
 */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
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

  // Never optional-chain a SharedValue inside a worklet — crashes Reanimated.
  const veilStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 16, 48, 96], [0.18, 0.42, 0.7, 0.88], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  const borderStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 8, 36], [0.35, 0.7, 1], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  const blurOff = g.intensity === 0;

  return (
    <Animated.View style={[styles.wrap, style]} pointerEvents="box-none">
      {blurOff ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: g.solid }]} />
      ) : (
        <BlurView intensity={g.intensity} tint={g.tint} style={StyleSheet.absoluteFill} />
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: g.fill }]} />
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: chromeDark ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.65)" },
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
