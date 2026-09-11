import { useEffect, type ReactNode } from "react";
import { View, Text } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";

const ACircle = Animated.createAnimatedComponent(Circle);

export function ProgressRing({
  ratio,
  size = 112,
  stroke = 10,
  color,
  track,
  children,
}: {
  ratio: number;
  size?: number;
  stroke?: number;
  color: string;
  track: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio));
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(v, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [v, progress]);

  const props = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - progress.value),
  }));

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <ACircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          animatedProps={props}
        />
      </Svg>
      <View style={{ position: "absolute", alignItems: "center", justifyContent: "center" }}>{children}</View>
    </View>
  );
}

export function RingLabel({ value, unit, color }: { value: string; unit?: string; color: string }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={{ color, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{value}</Text>
      {unit ? <Text style={{ color, fontSize: 11, fontWeight: "600", opacity: 0.8 }}>{unit}</Text> : null}
    </View>
  );
}
