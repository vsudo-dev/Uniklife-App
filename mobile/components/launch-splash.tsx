import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Sparkles } from "@/components/ui/app-icon";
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
 * Ultra-premium opening splash screen for Unikbiz:
 * - Dynamic time-aware & randomized inspiring greeting.
 * - Studio-grade launch chime sound with expo-audio.
 * - Layered cosmic glowing aura and orbital particle rings.
 * - Glassmorphic metallic brand emblem with spring bounce & shimmer.
 * - Glowing energetic laser progress track.
 * - Synchronized tactile haptics.
 */
export function LaunchSplash({ ready, userName, onComplete }: LaunchSplashProps) {
  const { playLaunchChime } = useLaunchSound();

  // Pick randomized greeting once per launch
  const greeting: LaunchGreeting = useMemo(
    () => getRandomGreeting(userName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Animation shared values
  const screenOpacity = useSharedValue(1);
  const screenScale = useSharedValue(1);
  const auraPulse = useSharedValue(0);
  const orbitAngle = useSharedValue(0);
  const emblemScale = useSharedValue(0.4);
  const emblemFloat = useSharedValue(0);
  const shimmerPos = useSharedValue(-100);
  const contentFade = useSharedValue(0);
  const contentTranslate = useSharedValue(16);
  const progressValue = useSharedValue(0);

  /* Minimum-presentation floor. State rather than a ref so the dismissal effect
     re-evaluates the moment it flips — a ref would change silently and the
     effect would never re-run. */
  const [minElapsed, setMinElapsed] = useState(false);
  /* Dismissal is one-way. Both the ready/floor path and the failsafe can reach
     it, and running the exit animation twice would restart the fade. */
  const finishedRef = useRef(false);

  const finishOnce = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    // 1. Play startup chime & subtle opening haptic
    playLaunchChime();
    haptic("soft");

    // 2. Entrance sequence
    emblemScale.value = withSpring(1, {
      damping: 12,
      stiffness: 120,
      mass: 0.9,
    });

    // Emblem floating idle motion
    emblemFloat.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
        withTiming(5, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    // Shimmer sweep across the emblem
    shimmerPos.value = withRepeat(
      withDelay(
        600,
        withTiming(140, { duration: 1400, easing: Easing.inOut(Easing.cubic) }),
      ),
      -1,
      false,
    );

    // Background aura breathing
    auraPulse.value = withRepeat(
      withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );

    // Orbit rings rotation
    orbitAngle.value = withRepeat(
      withTiming(1, { duration: 12000, easing: Easing.linear }),
      -1,
      false,
    );

    // Typography & greeting entrance
    contentFade.value = withDelay(
      180,
      withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) }),
    );
    contentTranslate.value = withDelay(
      180,
      withTiming(0, { duration: 500, easing: Easing.out(Easing.cubic) }),
    );

    // Energy track animation
    progressValue.value = withRepeat(
      withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
      -1,
      false,
    );

    // Give haptic confirmation once emblem is fully settled
    const hapticTimer = setTimeout(() => {
      haptic("light");
    }, 450);

    /* Guarantee a minimum presentation so the animation feels deliberate.
     *
     * This only records that the floor has passed — it must NOT decide whether
     * to dismiss. This effect runs once on mount, so anything it reads about
     * `ready` is frozen at first render, when auth is still restoring and
     * `ready` is false. Acting on that frozen value is what stranded the splash.
     * State, not a ref, so the effect below re-runs when it flips. */
    const minTimer = setTimeout(() => setMinElapsed(true), 900);

    /* Failsafe. A splash that never leaves is the worst possible failure — the
       app is simply unusable — so nothing here is allowed to trap the user.
       If the animation callback never lands, this hands control back anyway. */
    const failsafe = setTimeout(() => finishOnce(), 6000);

    return () => {
      clearTimeout(hapticTimer);
      clearTimeout(minTimer);
      clearTimeout(failsafe);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismissSplash = useCallback(() => {
    screenScale.value = withTiming(1.03, {
      duration: 260,
      easing: Easing.out(Easing.quad),
    });
    screenOpacity.value = withTiming(
      0,
      { duration: 240, easing: Easing.inOut(Easing.cubic) },
      (finished) => {
        /* Hand over even when the animation was interrupted. `finished` is
           false if the fade is cancelled — by a re-render or a backgrounded
           app — and gating on it meant an interrupted exit left the splash up
           permanently. The visual polish is not worth stranding the app. */
        void finished;
        runOnJS(finishOnce)();
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishOnce]);

  /**
   * The only place that decides to leave.
   *
   * Both conditions are reactive values, so this re-runs when either changes.
   * The previous version split the decision in two — a mount-only timer that
   * tested `ready`, and a `[ready]` effect that tested a ref — and neither could
   * see the other's update. When auth restored in under 900ms, which is the
   * normal path with a cached session, the timer read the frozen `ready: false`
   * from first render and the ready-effect found the floor not yet passed. So
   * nothing dismissed and the splash sat there forever: the animation looked
   * perfect, and the app never opened.
   */
  useEffect(() => {
    if (ready && minElapsed) dismissSplash();
  }, [ready, minElapsed, dismissSplash]);

  // Animated styles
  const screenStyle = useAnimatedStyle(() => ({
    opacity: screenOpacity.value,
    transform: [{ scale: screenScale.value }],
  }));

  const auraPrimaryStyle = useAnimatedStyle(() => {
    const scale = interpolate(auraPulse.value, [0, 1], [0.95, 1.15]);
    const opacity = interpolate(auraPulse.value, [0, 1], [0.35, 0.55]);
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const auraSecondaryStyle = useAnimatedStyle(() => {
    const scale = interpolate(auraPulse.value, [0, 1], [1.1, 0.9]);
    const opacity = interpolate(auraPulse.value, [0, 1], [0.25, 0.45]);
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const orbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitAngle.value * 360}deg` }],
  }));

  const reverseOrbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-orbitAngle.value * 270}deg` }],
  }));

  const emblemAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: emblemScale.value },
      { translateY: emblemFloat.value },
    ],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerPos.value }],
  }));

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: contentFade.value,
    transform: [{ translateY: contentTranslate.value }],
  }));

  const trackFillStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progressValue.value, [0, 1], [-130, 180]) },
    ],
  }));

  return (
    <AnimatedView
      accessibilityLabel="Loading Unikbiz"
      style={[styles.root, screenStyle]}
    >
      {/* Background Cyber-Midnight Gradient */}
      <LinearGradient
        colors={["#040914", "#08142B", "#03070F"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Atmospheric Glowing Orbs */}
      <AnimatedView style={[styles.auraOrb, styles.auraBlue, auraPrimaryStyle]} />
      <AnimatedView style={[styles.auraOrb, styles.auraIndigo, auraSecondaryStyle]} />
      <AnimatedView style={[styles.auraOrb, styles.auraCyan, auraPrimaryStyle]} />

      {/* 3D Geometric Orbital Rings */}
      <AnimatedView style={[styles.ring, styles.ringOuter, orbitStyle]}>
        <View style={[styles.node, styles.cyanNode, styles.nodeTop]} />
        <View style={[styles.node, styles.violetNode, styles.nodeBottom]} />
      </AnimatedView>

      <AnimatedView style={[styles.ring, styles.ringMid, reverseOrbitStyle]}>
        <View style={[styles.node, styles.blueNode, styles.nodeLeft]} />
        <View style={[styles.node, styles.mintNode, styles.nodeRight]} />
      </AnimatedView>

      <AnimatedView style={[styles.ring, styles.ringInner, orbitStyle]} />

      {/* Center Content */}
      <View style={styles.centerStage}>
        {/* Emblem Hero Container */}
        <AnimatedView style={[styles.emblemContainer, emblemAnimatedStyle]}>
          {/* Emblem Glowing Outer Halo */}
          <View style={styles.emblemHalo} />

          {/* Glassmorphic Gradient Badge */}
          <LinearGradient
            colors={["#2563EB", "#1D4ED8", "#1E3A8A"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.emblemBadge}
          >
            {/* Inner Highlight Rim */}
            <View style={styles.emblemInnerRim} />

            {/* Shimmer Light Sweep */}
            <AnimatedView style={[styles.shimmerLine, shimmerStyle]} />

            {/* Monogram "U" */}
            <Text style={styles.emblemLetter}>U</Text>
          </LinearGradient>
        </AnimatedView>

        {/* Brand & Greeting Reveal */}
        <AnimatedView style={[styles.infoSection, contentAnimatedStyle]}>
          {/*
            Wordmark as two SIBLING Texts, not a nested span.

            It read "Unikbi" on device — the trailing "z" was clipped, not
            missing. Android measures a nested <Text> inside a parent carrying
            negative `letterSpacing` (-1.2) without allowing for the tracking on
            the final glyph, so the last character is cut off. Siblings in a row
            each measure themselves, and the small paddingRight absorbs the
            negative tracking on the last letter.
          */}
          <View style={styles.brandRow}>
            <Text style={styles.brandTitle} allowFontScaling={false}>
              Unik
            </Text>
            <Text
              style={[styles.brandTitle, styles.brandAccent]}
              allowFontScaling={false}
            >
              biz
            </Text>
          </View>

          {/* Micro Pill Badge */}
          <View style={styles.badgePill}>
            <Sparkles size={10} color="#60A5FA" strokeWidth={2.4} />
            <Text style={styles.badgeText}>{greeting.badge}</Text>
          </View>

          {/* Greeting Box */}
          <View style={styles.greetingContainer}>
            <Text style={styles.greetingTitle} numberOfLines={1}>
              {greeting.title}
            </Text>
            <Text style={styles.greetingSubtitle} numberOfLines={2}>
              {ready ? "Connecting your business workspace..." : greeting.subtitle}
            </Text>
          </View>

          {/* Energetic Progress Bar */}
          <View style={styles.progressTrack}>
            <AnimatedView style={[styles.progressFill, trackFillStyle]} />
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
    backgroundColor: "#040914",
  },
  auraOrb: {
    position: "absolute",
    borderRadius: 9999,
  },
  auraBlue: {
    width: 380,
    height: 380,
    backgroundColor: "rgba(37, 99, 235, 0.32)",
    top: "18%",
  },
  auraIndigo: {
    width: 440,
    height: 440,
    backgroundColor: "rgba(99, 102, 241, 0.22)",
    bottom: "12%",
  },
  auraCyan: {
    width: 240,
    height: 240,
    backgroundColor: "rgba(6, 182, 212, 0.18)",
    top: "35%",
  },
  ring: {
    position: "absolute",
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  ringOuter: {
    width: 330,
    height: 330,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  ringMid: {
    width: 240,
    height: 240,
    borderColor: "rgba(147, 197, 253, 0.14)",
  },
  ringInner: {
    width: 170,
    height: 170,
    borderColor: "rgba(255, 255, 255, 0.06)",
    borderStyle: "dashed",
  },
  node: {
    position: "absolute",
    width: 6,
    height: 6,
    borderRadius: 6,
  },
  nodeTop: {
    top: -3,
    alignSelf: "center",
  },
  nodeBottom: {
    bottom: -3,
    alignSelf: "center",
  },
  nodeLeft: {
    left: -3,
    top: "50%",
  },
  nodeRight: {
    right: -3,
    top: "50%",
  },
  cyanNode: {
    backgroundColor: "#67E8F9",
    boxShadow: shadow(0, 0, 10, "#67E8F9", 0.9),
  },
  violetNode: {
    backgroundColor: "#C4B5FD",
    boxShadow: shadow(0, 0, 10, "#C4B5FD", 0.9),
  },
  blueNode: {
    backgroundColor: "#93C5FD",
    boxShadow: shadow(0, 0, 10, "#93C5FD", 0.9),
  },
  mintNode: {
    backgroundColor: "#A7F3D0",
    boxShadow: shadow(0, 0, 10, "#A7F3D0", 0.9),
  },
  centerStage: {
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingHorizontal: 28,
    zIndex: 10,
  },
  emblemContainer: {
    width: 76,
    height: 76,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  emblemHalo: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 30,
    backgroundColor: "rgba(37, 99, 235, 0.35)",
    boxShadow: shadow(0, 0, 36, "#3B82F6", 0.8),
  },
  emblemBadge: {
    width: 72,
    height: 72,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.35)",
    boxShadow: shadow(0, 10, 25, "#1D4ED8", 0.6),
  },
  emblemInnerRim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "45%",
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  shimmerLine: {
    position: "absolute",
    width: 32,
    height: 120,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
    transform: [{ rotate: "25deg" }],
  },
  emblemLetter: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: -1,
    textShadowColor: "rgba(0, 0, 0, 0.35)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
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
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: -1.2,
    /* Negative tracking eats into the glyph's advance width, and Android clips
       what falls outside it. A couple of points of padding gives the final
       letter room without visibly changing the spacing. */
    paddingRight: 2,
    /* Android adds asymmetric font padding that shifts baselines between two
       sibling Texts; off, the two halves of the wordmark sit level. */
    includeFontPadding: false,
  },
  brandAccent: {
    color: "#60A5FA",
  },
  badgePill: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(59, 130, 246, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.22)",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  badgeText: {
    color: "#93C5FD",
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  greetingContainer: {
    marginTop: 22,
    alignItems: "center",
    paddingHorizontal: 20,
    minHeight: 52,
  },
  greetingTitle: {
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.3,
    textAlign: "center",
  },
  greetingSubtitle: {
    marginTop: 5,
    color: "rgba(203, 213, 225, 0.72)",
    fontSize: 12.5,
    fontWeight: "500",
    textAlign: "center",
    letterSpacing: 0.1,
  },
  progressTrack: {
    marginTop: 26,
    width: 140,
    height: 3.5,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    overflow: "hidden",
  },
  progressFill: {
    width: 70,
    height: "100%",
    borderRadius: 4,
    backgroundColor: "#60A5FA",
    boxShadow: shadow(0, 0, 10, "#60A5FA", 0.9),
  },
});
