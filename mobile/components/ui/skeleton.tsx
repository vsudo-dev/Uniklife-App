/**
 * Shimmer placeholders.
 *
 * The app previously showed a centered `ActivityIndicator` for every load, so
 * screens collapsed to a blank page and then snapped to full content — a
 * layout jump on every navigation. A skeleton that matches the eventual shape
 * keeps the page height stable and reads as faster even at equal latency.
 *
 * Respects the OS "reduce motion" setting: the shimmer holds at a static tint
 * rather than animating.
 */
import { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { mix } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (alive) setReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (on) =>
      setReduce(on),
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

export function Skeleton({
  width,
  height = 12,
  radius = 8,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduce) {
      pulse.value = 0.5;
      return;
    }
    pulse.value = 0;
    pulse.value = withRepeat(
      withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reduce]);

  const base = colors.card2;
  const high = mix(colors.card2, colors.text, 0.07);

  const anim = useAnimatedStyle(() => ({
    backgroundColor: pulse.value > 0.5 ? high : base,
    opacity: 0.65 + pulse.value * 0.35,
  }));

  return (
    <Animated.View
      accessible={false}
      style={[
        { width, height, borderRadius: radius, borderCurve: "continuous" },
        anim,
        style,
      ]}
    />
  );
}

/** Text block placeholder — `lines` rows, last one short like real prose. */
export function SkeletonText({
  lines = 3,
  height = 11,
  gap = 8,
  style,
}: {
  lines?: number;
  height?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap }, style]}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          height={height}
          radius={height / 2}
          width={i === lines - 1 ? "55%" : i % 2 === 0 ? "100%" : "88%"}
        />
      ))}
    </View>
  );
}

/** Feed / list card placeholder — avatar + heading + body + media block. */
export function SkeletonCard({
  media = false,
  style,
}: {
  media?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.card,
        { backgroundColor: colors.bg, borderColor: colors.hairline },
        style,
      ]}
    >
      <View style={styles.head}>
        <Skeleton width={40} height={40} radius={20} />
        <View style={styles.headText}>
          <Skeleton width="45%" height={11} radius={6} />
          <Skeleton width="28%" height={9} radius={5} />
        </View>
      </View>
      <SkeletonText lines={2} />
      {media ? <Skeleton height={180} radius={14} /> : null}
    </View>
  );
}

/** Drop-in list placeholder — `count` cards with consistent spacing. */
export function SkeletonList({
  count = 4,
  media = false,
  style,
}: {
  count?: number;
  media?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: 10 }, style]}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} media={media && i % 2 === 0} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  headText: { flex: 1, gap: 7 },
});
