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
import { colors } from "@/lib/theme";

type Props = {
  children: ReactNode;
  scrollY?: SharedValue<number>;
  barHeight?: number;
  dark?: boolean;
};

/**
 * Sticky top chrome over the status bar. Uses solid frost on Android (stable);
 * BlurView on iOS. Never crashes the tree if blur is unavailable.
 */
export function GlassTopBar({ children, scrollY, barHeight = 52, dark }: Props) {
  const insets = useSafeAreaInsets();
  const topPad = Math.max(insets.top, 0);
  const totalH = topPad + barHeight;

  const veilStyle = useAnimatedStyle(() => {
    const y = scrollY?.value ?? 0;
    const opacity = interpolate(y, [0, 24, 72], [0.12, 0.4, 0.62], Extrapolation.CLAMP);
    return { opacity };
  });

  const borderStyle = useAnimatedStyle(() => {
    const y = scrollY?.value ?? 0;
    const opacity = interpolate(y, [0, 16, 48], [0, 0.25, 0.55], Extrapolation.CLAMP);
    return { opacity };
  });

  const solid = dark ? "rgba(7,11,20,0.92)" : "rgba(247,249,252,0.94)";

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { height: totalH }]}>
      {/* Always paint a solid base so content never flashes white-through */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: solid }]} />

      {Platform.OS === "ios" ? (
        <BlurView
          intensity={48}
          tint={dark ? "systemChromeMaterialDark" : "systemChromeMaterial"}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: dark ? "rgba(7,11,20,0.55)" : "rgba(247,249,252,0.55)" },
          veilStyle,
        ]}
      />

      <Animated.View
        pointerEvents="none"
        style={[
          styles.border,
          { backgroundColor: dark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.1)" },
          borderStyle,
        ]}
      />

      <View style={[styles.row, { paddingTop: topPad, height: totalH }]}>{children}</View>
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
    paddingHorizontal: 16,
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
