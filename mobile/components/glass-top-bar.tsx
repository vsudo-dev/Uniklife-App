/**
 * Sticky top chrome — X-style iOS frosted glass (stable).
 */
import type { ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/providers/theme-provider";
import { glassChrome } from "@/components/glass-chrome";

type Props = {
  children: ReactNode;
  scrollY?: SharedValue<number>;
  barHeight?: number;
  dark?: boolean;
};

export function GlassTopBar({ children, scrollY, barHeight = 52, dark }: Props) {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const chromeDark = dark ?? isDark;
  const g = glassChrome(chromeDark);
  const topPad = Math.max(insets.top, 0);
  const totalH = topPad + barHeight;

  // Never use optional chaining on SharedValue inside worklets — crashes Reanimated.
  const veilStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 16, 48, 96], [0.18, 0.42, 0.7, 0.88], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  const borderStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 8, 36], [0.4, 0.7, 1], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { height: totalH }]}>
      {/* Solid fallback (Android + iOS under-blur) */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: g.solid }]} />

      {/* Frosted glass */}
      <BlurView
        intensity={g.intensity}
        tint={g.tint}
        style={StyleSheet.absoluteFill}
      />

      {/* Extra translucent fill for X density */}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: g.fill }]}
      />

      {/* Scroll densifies chrome */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: chromeDark
              ? "rgba(0,0,0,0.5)"
              : "rgba(255,255,255,0.65)",
          },
          veilStyle,
        ]}
      />

      <Animated.View
        pointerEvents="none"
        style={[styles.border, { backgroundColor: g.edge }, borderStyle]}
      />

      <View style={[styles.row, { paddingTop: topPad, height: totalH }]}>
        {children}
      </View>
    </View>
  );
}

export function glassTopBarHeight(insetsTop: number, barHeight = 52) {
  return Math.max(insetsTop, 0) + barHeight;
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
  row: {
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  border: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
});
