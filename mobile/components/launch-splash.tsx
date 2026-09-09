import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { getRandomGreeting, type LaunchGreeting } from "@/lib/launch-greetings";
import { useLaunchSound } from "@/lib/launch-sound";
import { shadow } from "@/lib/shadow";
import { sheet } from "@/lib/sheet";

const AnimatedView = Animated.createAnimatedComponent(View);

type LaunchSplashProps = {
  ready: boolean;
  userName?: string | null;
  onComplete: () => void;
};

/**
 * Top-tier minimalist launch splash for Uniklife:
 * - Fluid, weightless entrance and exit transitions.
 * - Deep luxury midnight canvas with a soft ambient breathing backlight.
 * - Precision squircle monogram emblem with subtle specular rim reflection.
 * - Crisp, perfectly balanced typography with Android font-padding protection.
 * - Understated micro-pulse activity indicator.
 * - Studio-grade fail-silent chime & tactile haptics.
 */
export function LaunchSplash({ ready, userName, onComplete }: LaunchSplashProps) {
  const { playLaunchChime } = useLaunchSound();

  const greeting: LaunchGreeting = useMemo(
    () => getRandomGreeting(userName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Animation values
  const screenOpacity = useSharedValue(1);
  const screenScale = useSharedValue(1);
  const emblemScale = useSharedValue(0.85);
  const emblemOpacity = useSharedValue(0);
  const ambientPulse = useSharedValue(0);
  const textFade = useSharedValue(0);
  const textTranslate = useSharedValue(10);
  const dotPulse1 = useSharedValue(0.3);
  const dotPulse2 = useSharedValue(0.3);
  const dotPulse3 = useSharedValue(0.3);

  const [minElapsed, setMinElapsed] = useState(false);
  const finishedRef = useRef(false);

  const finishOnce = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    // Play startup chime & soft opening haptic
    playLaunchChime();
    haptic("soft");

    // 1. Emblem smooth spring entrance
    emblemOpacity.value = withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) });
    emblemScale.value = withSpring(1, {
      damping: 15,
      stiffness: 140,
      mass: 0.8,
    });

    // 2. Soft ambient backlight breathing
    ambientPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );

    // 3. Staggered typography entrance
    textFade.value = withDelay(
      120,
      withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) }),
    );
    textTranslate.value = withDelay(
      120,
      withTiming(0, { duration: 400, easing: Easing.out(Easing.cubic) }),
    );

    // 4. Subtle activity indicator pulse dots
    dotPulse1.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 450, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.3, { duration: 450, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    dotPulse2.value = withDelay(
      150,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 450, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.3, { duration: 450, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
    dotPulse3.value = withDelay(
      300,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 450, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.3, { duration: 450, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );

    // Subtle tactile tick when badge settles
    const hapticTimer = setTimeout(() => {
      haptic("light");
    }, 380);

    // Snappy minimum presentation floor (500ms)
    const minTimer = setTimeout(() => setMinElapsed(true), 500);

    // Failsafe timeout to prevent any stranded state
    const failsafe = setTimeout(() => finishOnce(), 3500);

    return () => {
      clearTimeout(hapticTimer);
      clearTimeout(minTimer);
      clearTimeout(failsafe);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismissSplash = useCallback(() => {
    screenScale.value = withTiming(1.03, {
      duration: 220,
      easing: Easing.out(Easing.quad),
    });
    screenOpacity.value = withTiming(
      0,
      { duration: 200, easing: Easing.inOut(Easing.cubic) },
      (finished) => {
        void finished;
        runOnJS(finishOnce)();
      },
    );
  }, [finishOnce]);

  useEffect(() => {
    if (ready && minElapsed) dismissSplash();
  }, [ready, minElapsed, dismissSplash]);

  // Animated styles
  const screenStyle = useAnimatedStyle(() => ({
    opacity: screenOpacity.value,
    transform: [{ scale: screenScale.value }],
  }));

  const ambientStyle = useAnimatedStyle(() => {
    const scale = interpolate(ambientPulse.value, [0, 1], [0.94, 1.08]);
    const opacity = interpolate(ambientPulse.value, [0, 1], [0.18, 0.32]);
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const emblemAnimatedStyle = useAnimatedStyle(() => ({
    opacity: emblemOpacity.value,
    transform: [{ scale: emblemScale.value }],
  }));

  const textAnimatedStyle = useAnimatedStyle(() => ({
    opacity: textFade.value,
    transform: [{ translateY: textTranslate.value }],
  }));

  const dot1Style = useAnimatedStyle(() => ({
    opacity: dotPulse1.value,
    transform: [{ scale: interpolate(dotPulse1.value, [0.3, 1], [0.85, 1.15]) }],
  }));

  const dot2Style = useAnimatedStyle(() => ({
    opacity: dotPulse2.value,
    transform: [{ scale: interpolate(dotPulse2.value, [0.3, 1], [0.85, 1.15]) }],
  }));

  const dot3Style = useAnimatedStyle(() => ({
    opacity: dotPulse3.value,
    transform: [{ scale: interpolate(dotPulse3.value, [0.3, 1], [0.85, 1.15]) }],
  }));

  return (
    <AnimatedView
      accessibilityLabel="Loading Uniklife"
      style={[styles.root, screenStyle]}
    >
      {/* Deep luxury midnight background */}
      <LinearGradient
        colors={["#040814", "#081226", "#03060D"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Subtle soft ambient glow backlight */}
      <AnimatedView style={[styles.ambientHalo, ambientStyle]} />

      {/* Center Stage */}
      <View style={styles.centerStage}>
        {/* Modern Emblem */}
        <AnimatedView style={[styles.emblemWrapper, emblemAnimatedStyle]}>
          <LinearGradient
            colors={["#2563EB", "#1D4ED8", "#1E3A8A"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.emblemBadge}
          >
            {/* Top specular reflection rim */}
            <View style={styles.emblemRim} />
            {/* Center Monogram */}
            <Text style={styles.emblemLetter} allowFontScaling={false}>
              U
            </Text>
          </LinearGradient>
        </AnimatedView>

        {/* Wordmark & Clean Subtitle */}
        <AnimatedView style={[styles.infoSection, textAnimatedStyle]}>
          <View style={styles.brandRow}>
            <Text style={styles.brandTitle} allowFontScaling={false}>
              Unik
            </Text>
            <Text
              style={[styles.brandTitle, styles.brandAccent]}
              allowFontScaling={false}
            >
              life
            </Text>
          </View>

          <Text style={styles.tagline} allowFontScaling={false}>
            {userName ? `Welcome back, ${userName.trim().split(/\s+/)[0]}` : greeting.title}
          </Text>

          {/* Understated Minimal 3-Dot Pulse Loader */}
          <View style={styles.loaderRow}>
            <AnimatedView style={[styles.dot, dot1Style]} />
            <AnimatedView style={[styles.dot, dot2Style]} />
            <AnimatedView style={[styles.dot, dot3Style]} />
          </View>
        </AnimatedView>
      </View>
    </AnimatedView>
  );
}

const styles = sheet({
  root: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 999,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#040814",
  },
  ambientHalo: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(37, 99, 235, 0.45)",
    boxShadow: shadow(0, 0, 80, "#2563EB", 0.6),
  },
  centerStage: {
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingHorizontal: 24,
    zIndex: 10,
  },
  emblemWrapper: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emblemBadge: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1.2,
    borderColor: "rgba(255, 255, 255, 0.24)",
    boxShadow: shadow(0, 8, 24, "#1D4ED8", 0.45),
  },
  emblemRim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "44%",
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  emblemLetter: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: -0.8,
    textShadowColor: "rgba(0, 0, 0, 0.3)",
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 4,
    includeFontPadding: false,
  },
  infoSection: {
    alignItems: "center",
    width: "100%",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
  },
  brandTitle: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.8,
    paddingRight: 2,
    includeFontPadding: false,
  },
  brandAccent: {
    color: "#60A5FA",
  },
  tagline: {
    marginTop: 6,
    color: "rgba(203, 213, 225, 0.65)",
    fontSize: 12.5,
    fontWeight: "500",
    letterSpacing: 0.2,
    textAlign: "center",
  },
  loaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 28,
    height: 12,
  },
  dot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: "#60A5FA",
  },
});
