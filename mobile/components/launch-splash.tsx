import { useEffect, useRef, useState } from "react";
import { AppState, Platform, StatusBar as NativeStatusBar, Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { BookOpen, Users, Video, CalendarDays, ArrowRight } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withRepeat, withTiming } from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { useLaunchSound } from "@/lib/launch-sound";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/**
 * One motion system, not four.
 *
 * Every entrance on this screen uses ENTER_CURVE — cubic-bezier(0.2, 0, 0, 1),
 * Material 3's emphasised-decelerate and the same family as iOS's default
 * ease-out. The cards are the one exception: they fan outward, and a spring is
 * what makes a fan feel physical rather than mechanical.
 *
 * Timings are deliberately short. This screen sits on top of the native splash,
 * so its budget is what the user will tolerate AFTER already waiting — the
 * button is pressable at ~900ms rather than the 1500ms it used to take.
 */
export const INTRO_MOTION = {
  /** Beat before anything moves, so the first frame is seen, not skipped. */
  HOLD_MS: 120,
  /** Collage: 1.04 → 1.00 and a 14px rise. A settle, not a camera move. */
  STAGE_MS: 560,
  /** Between cards as they fan out. Long enough to read as a sequence. */
  STAGGER_MS: 55,
  /** Copy begins while the collage is still settling — overlap is what makes a
      sequence feel composed instead of queued. */
  COPY_START_MS: 380,
  /** Between copy lines: eyebrow → headline → description → chips → CTA. */
  COPY_STAGGER_MS: 60,
  COPY_MS: 420,
  /** When the CTA becomes pressable: last copy line in, plus its duration. */
  SETTLE_MS: 380 + 4 * 60 + 420,
  /** Emphasised decelerate. Fast out of the gate, long gentle landing. */
  ENTER_CURVE: [0.2, 0, 0, 1] as const,
  /** One spring for the fan. Slightly under-damped so it arrives with weight. */
  CARD_SPRING: { duration: 620, dampingRatio: 0.82 },
} as const;
const ART = require("../assets/venu-learning-sheet.png");
const MARK = require("../assets/brand-mark.png");
// Boot UI uses a native face: its metrics are available before Expo loads fonts.
const LAUNCH_FONT = Platform.OS === "ios" ? "System" : "sans-serif";
// Keep labels complete; spacing belongs to their containers, not Text.
const FEATURES = [
  { name: "Courses", Icon: BookOpen },
  { name: "Live sessions", Icon: Video },
  { name: "Community", Icon: Users },
  { name: "Events", Icon: CalendarDays },
];
const CARDS = [
  { label: "Live masterclasses", Icon: BookOpen, x: -0.23, y: -0.26, r: -9 },
  { label: "Online learning", Icon: Video, x: 0.25, y: -0.19, r: 8 },
  { label: "Business workshops", Icon: Users, x: -0.24, y: 0.28, r: -5 },
  { label: "Personal guidance", Icon: BookOpen, x: 0.24, y: 0.34, r: 7 },
];

/** One local contact sheet, cropped in layout: no network requests during boot. */
export function LearningPhoto({ index, width, height }: { index: number; width: number; height: number }) {
  const cell = Math.max(width, height);
  return <Image source={ART} contentFit="fill" accessible={false} style={{ position: "absolute", width: cell * 2, height: cell * 2, left: -(index % 2) * cell - (cell - width) / 2, top: -Math.floor(index / 2) * cell - (cell - height) / 2 }} />;
}
function CollageCard({ index, size, reduced }: { index: number; size: number; reduced: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const spread = useSharedValue(reduced ? 1 : 0);
  const card = CARDS[index];
  useEffect(() => {
    spread.value = reduced
      ? 1
      : withDelay(
          INTRO_MOTION.HOLD_MS + index * INTRO_MOTION.STAGGER_MS,
          withSpring(1, INTRO_MOTION.CARD_SPRING),
        );
    return () => cancelAnimation(spread);
  }, [index, reduced, spread]);
  /* Opacity is tied to the same value as the travel, so a card cannot be seen
     sitting at the centre before it moves — which is what made the old fan look
     like a deck being dealt twice. */
  const motion = useAnimatedStyle(() => ({
    opacity: Math.min(1, spread.value * 1.6),
    transform: [
      { translateX: card.x * size * spread.value },
      { translateY: card.y * size * spread.value },
      { rotateZ: `${card.r * spread.value}deg` },
      { scale: 0.96 + 0.04 * spread.value },
    ],
  }));
  const width = size * 0.44, height = size * 0.56;
  return <Animated.View style={[styles.cardShadow, { width, height, zIndex: index === 0 ? 4 : 3 - index }, motion]}>
    <View style={styles.card}>
      <LearningPhoto index={index} width={width} height={height} />
      <LinearGradient colors={["transparent", alpha(colors.launch, 0.25)]} style={StyleSheet.absoluteFill} />

    </View>
  </Animated.View>;
}
// Labels float independently of the photography and stay level for readability.
function FloatingLabel({ index, reduced }: { index: number; reduced: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const offset = useSharedValue(0);
  const feature = FEATURES[index];
  useEffect(() => {
    if (reduced) { offset.value = 0; return; }
    offset.value = withDelay(index * 180, withRepeat(withTiming(-5, { duration: 2300, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(offset);
  }, [index, reduced, offset]);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  /* Below the faces.

     These were pinned at top 24% for the upper pair. The photography is
     portrait, so a face takes roughly the top 40% of each frame and a label at
     24% lands on it. The lower half of a card is body and background, which is
     where a label belongs. */
  const place =
    index === 0 ? { left: 0, top: "44%" as const }
    : index === 1 ? { right: 0, top: "50%" as const }
    : index === 2 ? { left: 0, bottom: "9%" as const }
    : { right: 0, bottom: "3%" as const };

  return <Animated.View style={[styles.floatingLabel, place, motion]}>
    <feature.Icon size={16} color={colors.launchAccent} />
    <Text allowFontScaling={false} style={styles.floatingText}>{feature.name}</Text>
  </Animated.View>;
}
/**
 * One line of the cascade.
 *
 * `step` is its position in the sequence, not a duration — the timing lives in
 * INTRO_MOTION so the whole screen can be retimed from one place. Rises 16
 * points, which is enough to read as arriving and little enough that five of
 * them in sequence do not look like a list scrolling past.
 */
function Rise({
  step,
  delayMs,
  reduced,
  children,
  style,
}: {
  /** Position in the copy cascade. Ignored when delayMs is given. */
  step?: number;
  /** An explicit delay, for anything outside the cascade — the brand row leads
      the whole screen and does not belong in a sequence that starts at 380ms. */
  delayMs?: number;
  reduced: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    v.value = withDelay(
      delayMs ?? INTRO_MOTION.COPY_START_MS + (step ?? 0) * INTRO_MOTION.COPY_STAGGER_MS,
      withTiming(1, {
        duration: INTRO_MOTION.COPY_MS,
        easing: Easing.bezier(...INTRO_MOTION.ENTER_CURVE),
      }),
    );
    return () => cancelAnimation(v);
  }, [reduced, step, delayMs, v]);

  const motion = useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [{ translateY: 16 * (1 - v.value) }],
  }));

  return <Animated.View style={[style, motion]}>{children}</Animated.View>;
}

export function LaunchSplash({ ready, onComplete }: { ready: boolean; userName?: string | null; onComplete: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { playLaunchChime } = useLaunchSound();
  const cuePlayed = useRef(false);
  const safeTop = Math.max(insets.top, Platform.OS === "android" ? NativeStatusBar.currentHeight ?? 0 : 0);
  const reduced = useReducedMotion();
  const [settled, setSettled] = useState(reduced);
  const stage = useSharedValue(reduced ? 1 : 0);
  /* The ambient light. Starts mid-travel so the first frame is not the extreme
     of the drift, which would look like the animation beginning rather than
     continuing. */
  const glow = useSharedValue(0.5);
  const [stageHeight, setStageHeight] = useState(0);
  const compact = height - safeTop - insets.bottom < 650;
  const size = Math.max(0, Math.min(width - 64, 360, stageHeight / 1.34));
  useEffect(() => {
    if (reduced) return;
    const cue = setTimeout(() => {
      if (cuePlayed.current || AppState.currentState !== "active") return;
      cuePlayed.current = true;
      playLaunchChime();
      haptic("soft");
    }, INTRO_MOTION.HOLD_MS);
    return () => clearTimeout(cue);
  }, [reduced, playLaunchChime]);
  useEffect(() => {
    if (!reduced) {
      stage.value = withDelay(
        INTRO_MOTION.HOLD_MS,
        withTiming(1, {
          duration: INTRO_MOTION.STAGE_MS,
          easing: Easing.bezier(...INTRO_MOTION.ENTER_CURVE),
        }),
      );
    }
    if (!reduced) {
      /* Sine easing, not quad: at the turn of a loop, sine has zero acceleration,
         so the drift reverses without the faint "tick" a quad curve gives at the
         extremes. On a loop that never stops, that tick is what the eye catches. */
      glow.value = withRepeat(
        withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    }
    // JS only enables interaction; every animation runs on the UI thread.
    const timer = setTimeout(() => setSettled(true), reduced ? 0 : INTRO_MOTION.SETTLE_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimation(stage);
      cancelAnimation(glow);
    };
  }, [reduced, stage, glow]);
  /* A settle, not a camera move: 4% of scale and 14 points of travel.
     The old one started at 2.2× scale, −4° of rotation and a 26/38 offset, which
     is a lens change — it drew attention to the animation rather than to what
     had arrived. */
  const glowStyle = useAnimatedStyle(() => ({
    // Travels a third of the screen. Far enough to read as movement, short
    // enough that the light never fully leaves.
    transform: [{ translateY: -height * 0.42 + height * 0.34 * glow.value }],
  }));

  const canvas = useAnimatedStyle(() => ({
    opacity: stage.value,
    transform: [
      { translateY: 14 * (1 - stage.value) },
      { scale: 1.04 - 0.04 * stage.value },
    ],
  }));
  return <View style={styles.root}>
    <StatusBar style="light" />
    {/* The ground, and a light that moves across it.

        The base gradient is static. Over it sits one oversized soft glow that
        drifts slowly up and down — the way a music player breathes light behind
        its artwork. It is deliberately the only thing on this screen that keeps
        moving: everything else settles, so this reads as atmosphere rather than
        as something that has not finished loading.

        Transform-only on the UI thread. No colour is interpolated per frame,
        which is what makes an ambient gradient expensive when it is done badly. */}
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={[colors.launch, colors.launchMid, colors.launch]} style={StyleSheet.absoluteFill} />
      <Animated.View style={[styles.glow, { height: height * 1.5 }, glowStyle]} pointerEvents="none">
        <LinearGradient
          colors={[
            "transparent",
            alpha(colors.launchAccent, 0.16),
            alpha(colors.launchAccent, 0.06),
            "transparent",
          ]}
          locations={[0, 0.42, 0.62, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
    <View style={[styles.content, { paddingTop: safeTop + 8, paddingBottom: Math.max(insets.bottom, 12) }]}>
      {/* The brand row had no entrance at all — it simply existed, while
          everything under it animated. After the native splash hands over, that
          reads as a jump rather than a continuation. Step -1: it arrives first,
          just ahead of the collage. */}
      <Rise delayMs={INTRO_MOTION.HOLD_MS} reduced={reduced} style={styles.brand}>
        <View style={styles.brandLeft}>
          <Image source={MARK} style={styles.mark} contentFit="contain" accessible accessibilityLabel="Uniklife logo" />
          <Text
            style={styles.brandText}
            accessibilityLabel="Uniklife"
            allowFontScaling={false}
          >
            Uniklife
          </Text>
        </View>
      </Rise>
      <View style={styles.stage} onLayout={(event) => setStageHeight(event.nativeEvent.layout.height)}>
        <Animated.View style={[styles.canvas, { width: size, height: size }, canvas]}>{CARDS.map((_, index) => <CollageCard key={index} index={index} size={size} reduced={reduced} />)}</Animated.View>
        {FEATURES.map((f, index) => <FloatingLabel key={f.name} index={index} reduced={reduced} />)}
      </View>
      <View style={styles.copy} pointerEvents={settled ? "auto" : "none"} accessibilityElementsHidden={!settled} importantForAccessibility={settled ? "auto" : "no-hide-descendants"}>
        <Rise step={0} reduced={reduced}>
          <Text style={styles.eyebrow} allowFontScaling={false}>
            YOUR SPACE FOR FULFILMENT
          </Text>
        </Rise>
        <Rise step={1} reduced={reduced}>
          <Text allowFontScaling={false} style={[styles.title, compact && { fontSize: 30, lineHeight: 35 }]}>Learn. Grow.{"\n"}<Text style={styles.titleAccent}>Live fulfilled.</Text></Text>
        </Rise>
        <Rise step={2} reduced={reduced}>
          <Text allowFontScaling={false} style={styles.description}>Live guidance from Venu Kalyan. A community to grow with.</Text>
        </Rise>
        <Rise step={4} reduced={reduced}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready || !settled }} disabled={!ready || !settled} onPress={() => { haptic("selection"); onComplete(); }} style={({ pressed }) => [styles.button, { opacity: !ready ? 0.55 : pressed ? 0.8 : 1 }]}>
          <View style={styles.buttonInner}>
            <Text
              style={styles.buttonText}
              allowFontScaling={false}
            >
              {ready ? "Continue" : "Preparing your space"}
            </Text>
            <ArrowRight size={20} color={colors.white} />
          </View>
        </Pressable>
        <Text allowFontScaling={false} style={styles.footnote}>A little progress. Every day.</Text>
        </Rise>
      </View>
    </View>
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: safeTop, backgroundColor: colors.launch, zIndex: 100 }} />
  </View>;
}
/**
 * The launch palette.
 *
 * Three tokens carry the blue — `launch`, `launchMid`, `launchAccent` — all
 * derived from the brand blue in `lib/theme.ts`. Everything else is white at an
 * alpha, which is what keeps a screen that sits over photography legible without
 * inventing a second set of greys.
 *
 * The values are identical in light and dark by design: this is one fixed
 * composition, and `launch` must equal `expo.splash.backgroundColor` in
 * app.json or the native splash hands over to a different colour and the seam
 * shows.
 */
const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.launch, overflow: "hidden" },
  content: { flex: 1, paddingHorizontal: 24, gap: 12, width: "100%", maxWidth: 528, alignSelf: "center" },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    flexWrap: "wrap",
    gap: 4,
  },
  brandLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    width: "100%",
  },
  mark: { width: 48, height: 48 },
  brandText: {
    color: colors.white,
    fontFamily: LAUNCH_FONT,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    flex: 1,
  },
  stage: { flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" },
  canvas: { alignItems: "center", justifyContent: "center" },
  cardShadow: { position: "absolute", borderRadius: 16, shadowColor: colors.launch, shadowOpacity: 0.5, shadowRadius: 18, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  card: { flex: 1, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: alpha(colors.white, 0.22), backgroundColor: colors.launchMid },
  copy: { width: "100%", gap: 10 },
  eyebrow: {
    color: colors.launchAccent,
    fontFamily: LAUNCH_FONT,
    fontSize: 9.5,
    lineHeight: 13,
    letterSpacing: 1.2,
    fontWeight: "600",
    marginBottom: 0,
  },
  /* The drifting ambient light. Oversized and absolutely placed so it can
     travel without ever revealing an edge. */
  glow: { position: "absolute" as const, left: 0, right: 0, top: 0 },
  floatingLabel: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, backgroundColor: colors.launchMid, borderWidth: 1, borderColor: alpha(colors.launchAccent, 0.35), shadowColor: colors.launch, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  floatingText: { fontFamily: LAUNCH_FONT, fontSize: 12, lineHeight: 17, fontWeight: "600", color: colors.white },
  titleAccent: { color: colors.launchAccent },
  title: {
    color: colors.white,
    fontFamily: LAUNCH_FONT,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  description: {
    color: alpha(colors.white, 0.75),
    fontFamily: LAUNCH_FONT,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 0,
    fontWeight: "400",
  },
  button: {
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: alpha(colors.launchAccent, 0.42),
    backgroundColor: alpha(colors.launchAccent, 0.18),
    overflow: "hidden",
  },
  buttonInner: {
    minHeight: 58,
    paddingHorizontal: 22,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  buttonText: {
    color: colors.white,
    fontFamily: LAUNCH_FONT,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    flex: 1,
    textAlign: "center",
  },
  footnote: {
    color: alpha(colors.white, 0.55),
    textAlign: "center",
    fontFamily: LAUNCH_FONT,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 14,
    fontWeight: "400",
  },
}));
