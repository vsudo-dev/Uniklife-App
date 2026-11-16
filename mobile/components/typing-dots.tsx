/**
 * Three dots, breathing out of phase — "someone is writing".
 *
 * Lived inside the Unik AI screen until the named agents also became
 * conversations in Messages. Two copies of an animation drift apart, and this
 * one carries meaning: it is the signal every messenger uses, so it has to look
 * the same wherever a reply is being composed.
 */
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";

export function TypingDots({ color, size = 7 }: { color: string; size?: number }) {
  return (
    <View
      style={{ flexDirection: "row", gap: 5, alignItems: "center", height: size * 2 }}
      accessibilityRole="text"
      accessibilityLabel="Typing"
    >
      {[0, 1, 2].map((i) => (
        <TypingDot key={i} delay={i * 160} color={color} size={size} />
      ))}
    </View>
  );
}

function TypingDot({
  delay,
  color,
  size,
}: {
  delay: number;
  color: string;
  size: number;
}) {
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 480, easing: Easing.inOut(Easing.quad) }), -1, true),
    );
    return () => cancelAnimation(v);
  }, [v, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [{ scale: 0.7 + v.value * 0.5 }],
  }));
  return (
    <Animated.View
      style={[
        { width: size, height: size, borderRadius: size, backgroundColor: color },
        style,
      ]}
    />
  );
}
