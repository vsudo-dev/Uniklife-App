import { useEffect, useRef, useState } from "react";
import { AppState, Platform, StatusBar as NativeStatusBar, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { BlurTargetView, BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { BookOpen, Users, Video, ArrowRight } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { useLaunchSound } from "@/lib/launch-sound";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export const INTRO_MOTION = {
  HOLD_MS: 200, FLASH_DURATION: 200, FLASH_ATTACK_MS: 60,
  ZOOM_MS: 650, ZOOM_CURVE: [0.16, 1, 0.3, 1] as const,
  STAGGER_MS: 30, SETTLE_MS: 1100, CTA_MS: 400, DRIFT_MS: 4000,
};
const ART = require("../assets/venu-learning-sheet.png");
const MARK = require("../assets/brand-mark.png");
/** The three chips under the description. */
/* The trailing space is deliberate — see the note at the top of this file.
   These pills are sized by their own text on the one screen that paints before
   the font finishes loading, so the label carries a character of slack that the
   measurement can eat instead of the last letter. `name` is what is announced. */
const FEATURES = [
  { name: "Courses", label: "Courses ", Icon: BookOpen },
  { name: "Live sessions", label: "Live sessions ", Icon: Video },
  { name: "Community", label: "Community ", Icon: Users },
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
    spread.value = reduced ? 1 : withDelay(INTRO_MOTION.HOLD_MS + index * INTRO_MOTION.STAGGER_MS, withSpring(1, { duration: 650, dampingRatio: 0.8 }));
    return () => cancelAnimation(spread);
  }, [index, reduced, spread]);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: card.x * size * spread.value }, { translateY: card.y * size * spread.value }, { rotateZ: `${card.r * spread.value}deg` }] }));
  const width = size * 0.44, height = size * 0.56;
  return <Animated.View style={[styles.cardShadow, { width, height, zIndex: index === 0 ? 4 : 3 - index }, motion]}>
    <View style={styles.card}>
      <LearningPhoto index={index} width={width} height={height} />
      <LinearGradient colors={["transparent", alpha(colors.launch, 0.88)]} style={StyleSheet.absoluteFill} />
      <View style={styles.cardLabel}><card.Icon color={colors.launchAccent} size={15} /><Text style={styles.cardText}>{card.label}</Text></View>
    </View>
  </Animated.View>;
}
export function LaunchSplash({ ready, userName, onComplete }: { ready: boolean; userName?: string | null; onComplete: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const blurTarget = useRef<View>(null);
  const { playLaunchChime } = useLaunchSound();
  const cuePlayed = useRef(false);
  const safeTop = Math.max(insets.top, Platform.OS === "android" ? NativeStatusBar.currentHeight ?? 0 : 0);
  const reduced = useReducedMotion();
  const [settled, setSettled] = useState(reduced);
  const zoom = useSharedValue(reduced ? 1 : 0);
  const flash = useSharedValue(0);
  const drift = useSharedValue(1);
  const ui = useSharedValue(reduced ? 1 : 0);
  const size = Math.max(180, Math.min(width - 56, 360, (height - safeTop - insets.bottom) * 0.39));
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
    const ease = Easing.bezier(...INTRO_MOTION.ZOOM_CURVE);
    if (!reduced) {
      flash.value = withDelay(INTRO_MOTION.HOLD_MS, withSequence(withTiming(0.85, { duration: INTRO_MOTION.FLASH_ATTACK_MS }), withTiming(0, { duration: INTRO_MOTION.FLASH_DURATION - INTRO_MOTION.FLASH_ATTACK_MS })));
      zoom.value = withDelay(INTRO_MOTION.HOLD_MS, withTiming(1, { duration: INTRO_MOTION.ZOOM_MS, easing: ease }));
      drift.value = withDelay(INTRO_MOTION.SETTLE_MS, withRepeat(withTiming(1.03, { duration: INTRO_MOTION.DRIFT_MS, easing: Easing.inOut(Easing.quad) }), -1, true));
      ui.value = withDelay(INTRO_MOTION.SETTLE_MS, withTiming(1, { duration: INTRO_MOTION.CTA_MS }));
    }
    // JS only enables interaction; every animation is scheduled on the UI thread.
    const timer = setTimeout(() => setSettled(true), reduced ? 0 : INTRO_MOTION.SETTLE_MS + INTRO_MOTION.CTA_MS);
    return () => { clearTimeout(timer); [zoom, flash, drift, ui].forEach(cancelAnimation); };
  }, [reduced, zoom, flash, drift, ui]);
  const canvas = useAnimatedStyle(() => ({ transform: [{ translateX: 26 * (1 - zoom.value) }, { translateY: 38 * (1 - zoom.value) }, { scale: (2.2 - 1.2 * zoom.value) * drift.value }, { rotateZ: `${-4 * (1 - zoom.value)}deg` }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const uiStyle = useAnimatedStyle(() => ({ opacity: ui.value, transform: [{ translateY: 18 * (1 - ui.value) }] }));
  return <View style={styles.root}>
    <StatusBar style="light" />
    <BlurTargetView ref={blurTarget} style={StyleSheet.absoluteFill}><LinearGradient colors={[colors.launch, colors.launchMid, colors.launch]} style={StyleSheet.absoluteFill} /></BlurTargetView>
    <ScrollView contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={[styles.content, { paddingTop: safeTop + 16, paddingBottom: insets.bottom + 24, minHeight: height }]}>
      <View style={styles.brand}>
        <View style={styles.brandLeft}>
          <Image source={MARK} style={styles.mark} contentFit="cover" accessible={false} />
          <View style={styles.brandTextWrap}>
            <Text style={styles.brandText} accessibilityLabel="Uniklife">Uniklife</Text>
          </View>
        </View>
        <View style={styles.memberBadge}>
          <Text style={styles.member} accessibilityLabel="Member space">
            {"MEMBER SPACE "}
          </Text>
        </View>
      </View>
      <View accessible accessibilityLabel="Learn with courses, workshops and your community" style={[styles.stage, { height: size * 1.34 }]}>
        <Animated.View style={[styles.canvas, { width: size, height: size }, canvas]}>{CARDS.map((_, index) => <CollageCard key={index} index={index} size={size} reduced={reduced} />)}</Animated.View>
      </View>
      <Animated.View style={[styles.copy, uiStyle]} pointerEvents={settled ? "auto" : "none"} accessibilityElementsHidden={!settled} importantForAccessibility={settled ? "auto" : "no-hide-descendants"}>
        <Text style={styles.eyebrow}>YOUR SPACE TO KEEP GROWING</Text>
        <Text style={styles.title}>Learn with guidance.{"\n"}Grow with community.</Text>
        <Text style={styles.description}>{userName ? `Welcome back, ${userName.split(" ")[0]}. ` : ""}Your courses, live sessions and community conversations, together in one place.</Text>
        <View style={styles.features}>
          {FEATURES.map((f) => (
            <View key={f.name} style={styles.feature}>
              <f.Icon size={12} color={colors.launchAccent} style={{ marginRight: 6 }} />
              <Text style={styles.featureText} accessibilityLabel={f.name}>
                {f.label}
              </Text>
            </View>
          ))}
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready || !settled }} disabled={!ready || !settled} onPress={() => { haptic("selection"); onComplete(); }} style={({ pressed }) => [styles.button, { opacity: !ready ? 0.55 : pressed ? 0.8 : 1 }]}>
          <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" tint="light" intensity={18} style={StyleSheet.absoluteFill} />
          <Text style={styles.buttonText}>{ready ? "Continue" : "Preparing your space…"}</Text><ArrowRight size={20} color={colors.white} />
        </Pressable>
        <Text style={styles.footnote}>Your learning and community space</Text>
      </Animated.View>
    </ScrollView>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, flashStyle]} />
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
  /* Not space-between. Under minHeight: height that splits every spare pixel
     into two bands, stranding the brand row at the top of a tall phone with an
     empty field beneath it. Blocks flow from the top; the copy block alone is pushed
     down (marginTop: "auto"), so the slack collects in one place and the CTA
     still sits near the bottom. */
  content: { paddingHorizontal: 24, justifyContent: "flex-start" },
  brand: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%" },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { width: 38, height: 38, borderRadius: 11 },
  brandTextWrap: { paddingRight: 6 },
  brandText: {
    color: colors.white,
    fontSize: 22,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    includeFontPadding: false,
    flexShrink: 0,
  },
  memberBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  member: {
    color: alpha(colors.white, 0.72),
    fontSize: 9,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.8,
    includeFontPadding: false,
  },
  stage: { alignItems: "center", justifyContent: "center", marginTop: 8, marginBottom: 4 },
  canvas: { alignItems: "center", justifyContent: "center" },
  cardShadow: { position: "absolute", borderRadius: 16, shadowColor: colors.launch, shadowOpacity: 0.5, shadowRadius: 18, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  card: { flex: 1, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: alpha(colors.white, 0.22), backgroundColor: colors.launchMid },
  cardLabel: { position: "absolute", bottom: 12, left: 10, right: 8, gap: 6 },
  cardText: { color: colors.white, fontSize: 11, fontWeight: "600", fontFamily: "Inter_600SemiBold", includeFontPadding: false },
  copy: { width: "100%", maxWidth: 480, alignSelf: "center", marginTop: "auto" },
  eyebrow: { color: colors.launchAccent, fontSize: 9.5, letterSpacing: 1.2, fontWeight: "600", fontFamily: "Inter_600SemiBold", includeFontPadding: false, marginBottom: 12 },
  title: { color: colors.white, fontSize: 29, lineHeight: 35, fontWeight: "700", fontFamily: "Inter_700Bold", letterSpacing: -0.5, includeFontPadding: false },
  description: { color: alpha(colors.white, 0.75), fontSize: 14, lineHeight: 22, marginTop: 12, fontFamily: "Inter_400Regular", includeFontPadding: false },
  features: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 16 },
  feature: {
    flexDirection: "row",
    alignItems: "center",
    // 14 put all three pills within a few points of wrapping, so any
    // measurement slip landed on the screen edge. 12 leaves visible slack.
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: alpha(colors.white, 0.2),
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 999,
    flexShrink: 0,
  },
  featureText: {
    color: alpha(colors.white, 0.9),
    fontSize: 12,
    fontWeight: "500",
    fontFamily: "Inter_500Medium",
    includeFontPadding: false,
  },
  button: { minHeight: 58, borderRadius: 18, borderWidth: 1, borderColor: alpha(colors.launchAccent, 0.42), backgroundColor: alpha(colors.launchAccent, 0.18), overflow: "hidden", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: "600", fontFamily: "Inter_600SemiBold", includeFontPadding: false },
  footnote: { color: alpha(colors.white, 0.55), textAlign: "center", fontSize: 11, marginTop: 14, fontFamily: "Inter_400Regular", includeFontPadding: false },
  flash: { backgroundColor: colors.white, zIndex: 99 },
}));
