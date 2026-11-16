/**
 * Duolingo-style XP celebration — fire + floating +XP.
 * Same copy and timing as the web overlay.
 */
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { haptic } from "@/lib/haptics";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import type { XpBurst } from "@/lib/lms-xp";

/** Completion kinds get the bigger moment: ring, sparks, a longer hold. */
function isCelebration(b: XpBurst) {
  return b.kind === "lesson_complete" || b.kind === "course_complete";
}

const SPARKS = 10;

/**
 * HAPTIC CONTRACT: exactly one haptic per burst object.
 *
 * The overlay used to fire `haptic("success")` in an effect keyed on
 * `[burst, flicker, onDone]`. Both call sites pass `onDone` as an inline
 * arrow, so every re-render of the course screen — and while a video plays
 * it re-renders on every progress tick (setWatchMax) — re-ran the effect:
 * another success buzz, a restarted 1.7s timer (so the card never left while
 * watching) and a fresh infinite flicker that was never cancelled. The
 * effect now keys on the burst only, reads `onDone` through a ref, and
 * cancels its animations on cleanup.
 */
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
  const reduceMotion = useReducedMotion();
  const flicker = useSharedValue(0);
  const rise = useSharedValue(0);
  const ring = useSharedValue(0);
  const cardPop = useSharedValue(1);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const buzzed = useRef<XpBurst | null>(null);

  useEffect(() => {
    if (!burst) return;
    const big = isCelebration(burst);
    if (buzzed.current !== burst) {
      buzzed.current = burst;
      // Milestones mid-video get a soft tick so they don't jolt the viewer;
      // finishing a lesson/course gets the full success pattern.
      haptic(big ? "success" : "soft");
    }
    if (!reduceMotion) {
      flicker.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 320, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 320, easing: Easing.inOut(Easing.quad) }),
        ),
        big ? 4 : 3,
        false,
      );
      rise.value = 0;
      rise.value = withDelay(120, withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }));
      if (big) {
        ring.value = 0;
        ring.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) });
        cardPop.value = withSequence(withTiming(1.06, { duration: 140 }), withSpring(1, { damping: 12, stiffness: 220 }));
      }
    }
    const t = setTimeout(() => onDoneRef.current(), big ? 2400 : 1700);
    return () => {
      clearTimeout(t);
      cancelAnimation(flicker);
      cancelAnimation(rise);
      cancelAnimation(ring);
      cancelAnimation(cardPop);
      flicker.value = 0;
    };
  }, [burst, reduceMotion, flicker, rise, ring, cardPop]);

  const flameMotion = useAnimatedStyle(() => ({
    transform: [
      { translateY: -3 * flicker.value },
      { rotate: `${-6 + 12 * flicker.value}deg` },
      { scale: 1 + 0.06 * flicker.value },
    ],
  }));
  const floatXp = useAnimatedStyle(() => ({
    opacity: rise.value < 0.7 ? Math.min(1, rise.value * 4) : (1 - rise.value) / 0.3,
    transform: [{ translateY: -56 * rise.value }, { scale: 0.85 + 0.25 * rise.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - ring.value),
    transform: [{ scale: 0.6 + 1.1 * ring.value }],
  }));
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ scale: cardPop.value }] }));

  if (!burst) return null;
  const big = isCelebration(burst);

  return (
    <View
      pointerEvents="none"
      style={[s.wrap, { paddingBottom: Math.max(insets.bottom, 16) + 72 }]}
    >
      <Animated.View
        key={`${burst.kind}:${burst.xp}:${burst.detail}`}
        entering={reduceMotion ? FadeIn.duration(160) : FadeInDown.springify().damping(16).stiffness(280)}
        exiting={reduceMotion ? FadeOut.duration(160) : FadeOutUp.duration(220)}
        style={{ alignItems: "center" }}
      >
        {!reduceMotion && (
          <Animated.Text style={[s.float, { color: colors.vividAmber }, floatXp]}>
            +{burst.xp} XP
          </Animated.Text>
        )}
        <Animated.View style={[s.card, big && { borderColor: colors.vividAmberEnd }, cardStyle]}>
          <View style={s.flame}>
            {big && !reduceMotion && (
              <>
                <Animated.View style={[s.ring, { borderColor: colors.vividAmberEnd }, ringStyle]} />
                {Array.from({ length: SPARKS }, (_, i) => (
                  <Spark
                    key={i}
                    index={i}
                    progress={ring}
                    color={i % 2 ? colors.vividAmberEnd : colors.vividCoral}
                  />
                ))}
              </>
            )}
            <Animated.View style={flameMotion}>
              <FlameMark />
            </Animated.View>
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text style={[s.xp, { color: colors.gold }]}>+{burst.xp} XP</Text>
            <Text style={s.title}>{burst.title}</Text>
            <Text style={s.detail}>{burst.detail}</Text>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** One radial spark; position derived on the UI thread from the shared ring. */
function Spark({ index, progress, color }: { index: number; progress: SharedValue<number>; color: string }) {
  const angle = (index / SPARKS) * Math.PI * 2;
  const style = useAnimatedStyle(() => {
    const d = 10 + 34 * progress.value;
    return {
      opacity: progress.value < 0.15 ? progress.value / 0.15 : 1 - progress.value,
      transform: [
        { translateX: Math.cos(angle) * d },
        { translateY: Math.sin(angle) * d },
        { scale: 1 - 0.5 * progress.value },
      ],
    };
  });
  return <Animated.View style={[sparkStyle.dot, { backgroundColor: color }, style]} />;
}

const sparkStyle = StyleSheet.create({
  dot: { position: "absolute", width: 6, height: 6, borderRadius: 3 },
});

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
  float: {
    position: "absolute" as const,
    top: -6,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.3,
  },
  ring: {
    position: "absolute" as const,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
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
