import { useEffect, useMemo } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  useReducedMotion,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const COLORS = ["#F59E0B", "#10B981", "#38BDF8", "#8B5CF6", "#F97316", "#EC4899", "#EAB308"];

function Piece({ x, color, delay, burst }: { x: number; color: string; delay: number; burst: number }) {
  const y = useSharedValue(-8);
  const rot = useSharedValue(0);
  const op = useSharedValue(0);

  useEffect(() => {
    y.value = -8;
    rot.value = 0;
    op.value = 0;
    op.value = withDelay(delay, withSequence(withTiming(1, { duration: 80 }), withDelay(520, withTiming(0, { duration: 280 }))));
    y.value = withDelay(delay, withTiming(160 + Math.abs(x) * 0.15, { duration: 900, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
    rot.value = withDelay(delay, withTiming(x > 0 ? 220 : -220, { duration: 900 }));
  }, [burst, delay, x, y, rot, op]);

  const style = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateX: x }, { translateY: y.value }, { rotate: `${rot.value}deg` }],
  }));

  return <Animated.View style={[{ position: "absolute", width: 8, height: 14, borderRadius: 2, backgroundColor: color }, style]} />;
}

export function Confetti({ burst }: { burst: number }) {
  const reduced = useReducedMotion();
  const pieces = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        x: (i % 2 === 0 ? 1 : -1) * (12 + (i * 17) % 130),
        color: COLORS[i % COLORS.length],
        delay: (i * 18) % 160,
      })),
    // burst is the identity of this explosion; pieces stay stable for a given burst
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [burst],
  );
  if (!burst || reduced) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 48, height: 220, alignItems: "center", zIndex: 20 }}>
      {pieces.map((p, i) => (
        <Piece key={`${burst}-${i}`} {...p} burst={burst} />
      ))}
    </View>
  );
}

export function XpPop({ points, show }: { points: number; show: boolean }) {
  if (!show) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(220)}
      pointerEvents="none"
      style={{ position: "absolute", top: 12, alignSelf: "center", zIndex: 21, backgroundColor: "#111827", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 }}
    >
      <Text style={{ color: "#FDE68A", fontWeight: "800", fontSize: 16 }}>+{points} XP</Text>
    </Animated.View>
  );
}
