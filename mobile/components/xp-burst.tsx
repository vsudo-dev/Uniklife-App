/**
 * Duolingo-style XP celebration — fire + floating +XP.
 * Same copy and timing as the web overlay.
 */
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { haptic } from "@/lib/haptics";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import type { XpBurst } from "@/lib/lms-xp";

export function XpBurstOverlay({
  burst,
  onDone,
}: {
  burst: XpBurst | null;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const flicker = useSharedValue(0);

  useEffect(() => {
    if (!burst) return;
    haptic("success");
    flicker.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 320, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 320, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    const t = setTimeout(onDone, 1700);
    return () => clearTimeout(t);
  }, [burst, flicker, onDone]);

  const flameMotion = useAnimatedStyle(() => ({
    transform: [
      { translateY: -3 * flicker.value },
      { rotate: `${-6 + 12 * flicker.value}deg` },
      { scale: 1 + 0.06 * flicker.value },
    ],
  }));

  if (!burst) return null;

  return (
    <View
      pointerEvents="none"
      style={[s.wrap, { paddingBottom: Math.max(insets.bottom, 16) + 72 }]}
    >
      <Animated.View
        entering={FadeInDown.springify().damping(16).stiffness(280)}
        exiting={FadeOutUp.duration(220)}
        style={s.card}
      >
        <Animated.View style={[s.flame, flameMotion]}>
          <FlameMark />
        </Animated.View>
        <View style={{ flexShrink: 1 }}>
          <Text style={[s.xp, { color: colors.gold }]}>+{burst.xp} XP</Text>
          <Text style={s.title}>{burst.title}</Text>
          <Text style={s.detail}>{burst.detail}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

function FlameMark() {
  return (
    <Svg width={36} height={36} viewBox="0 0 36 36" fill="none">
      <Path
        d="M18 3.2c1.4 4.2-.2 7.2-2.6 9.8-2.8 3-4.6 5.6-4.6 9.1 0 4.6 3.4 8.3 7.2 8.3 3.9 0 7.2-3.7 7.2-8.3 0-2.8-1-5.1-2.4-7.2 1.6 1.4 3.6 3.8 3.6 7.2 0 6.1-4.6 10.7-8.4 10.7S9.6 28.2 9.6 22.1c0-5.2 2.8-8.6 6.2-12.2C17.4 8.2 18.4 6.2 18 3.2Z"
        fill="#F59E0B"
      />
      <Path
        d="M18.2 14.4c.6 2.2-.2 3.8-1.4 5.2-1.4 1.6-2.3 3-2.3 4.8 0 2.4 1.7 4.3 3.6 4.3 2 0 3.6-1.9 3.6-4.3 0-1.5-.6-2.8-1.4-4 1 .9 2.1 2.3 2.1 4 0 3.3-2.4 5.7-4.3 5.7s-4.3-2.4-4.3-5.7c0-2.7 1.5-4.6 3.4-6.6.9-.9 1.5-2 1-3.4Z"
        fill="#FDE68A"
      />
    </Svg>
  );
}

const useStyles = createThemedStyles((c) => ({
  wrap: {
    // Written out rather than spread from StyleSheet. absoluteFillObject is
    // not in this RN version’s typings, and absoluteFill can be a registered
    // style ID rather than an object - spreading that yields nothing and the
    // overlay would silently lose its positioning.
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 80,
    justifyContent: "flex-end" as const,
    alignItems: "center" as const,
    paddingHorizontal: 20,
  },
  card: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.gold,
    boxShadow: shadow(0, 12, 28, "#000", 0.22),
    maxWidth: 340,
  },
  flame: {
    width: 44,
    height: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  xp: {
    fontSize: 22,
    fontWeight: "800" as const,
    letterSpacing: -0.4,
  },
  title: {
    marginTop: 3,
    color: c.text,
    fontSize: 14,
    fontWeight: "700" as const,
  },
  detail: {
    marginTop: 1,
    color: c.muted,
    fontSize: 12,
  },
}));
