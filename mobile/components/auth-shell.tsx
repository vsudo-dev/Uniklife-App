import { type ReactNode, useEffect } from "react";
import { gradientFor } from "@/lib/color";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { Sparkles, ShieldCheck } from "@/components/ui/app-icon";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";

const AnimatedView = Animated.createAnimatedComponent(View);

type Props = {
  eyebrow: string;
  title: string;
  subtitle: string;
  busy?: boolean;
  busyLabel?: string;
  children: ReactNode;
};

export function AuthShell({
  eyebrow,
  title,
  subtitle,
  busy = false,
  busyLabel,
  children,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const orbit = useSharedValue(0);
  const breathe = useSharedValue(1);
  const progress = useSharedValue(0);

  useEffect(() => {
    orbit.value = withRepeat(
      withTiming(1, { duration: 7200, easing: Easing.linear }),
      -1,
      false,
    );
    breathe.value = withRepeat(
      withSequence(
        withSpring(1.035, { damping: 24, stiffness: 80 }),
        withSpring(1, { damping: 24, stiffness: 80 }),
      ),
      -1,
      true,
    );
    return () => {
      cancelAnimation(orbit);
      cancelAnimation(breathe);
    };
  }, [breathe, orbit]);

  useEffect(() => {
    progress.value = 0;
    if (busy) {
      progress.value = withRepeat(
        withTiming(1, { duration: 1150, easing: Easing.inOut(Easing.cubic) }),
        -1,
        false,
      );
    }
    return () => cancelAnimation(progress);
  }, [busy, progress]);

  const orbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbit.value * 360}deg` }],
  }));
  const reverseStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-orbit.value * 360}deg` }],
  }));
  const brandStyle = useAnimatedStyle(() => ({
    transform: [{ scale: breathe.value }],
  }));
  const progressStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [-118, 230]) },
    ],
  }));

  return (
    <KeyboardAvoidingView
      style={[styles.page, { backgroundColor: colors.bg }]}
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
    >
      <LinearGradient
        colors={[colors.softBlue, colors.bg, colors.bg]}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[styles.glow, { backgroundColor: colors.blueSoft }]}
      />
      <AnimatedView
        pointerEvents="none"
        style={[styles.orbit, orbitStyle, { borderColor: colors.blue + "22" }]}
      >
        <View style={[styles.node, { backgroundColor: colors.blue }]} />
      </AnimatedView>
      <AnimatedView
        pointerEvents="none"
        style={[
          styles.orbitSmall,
          reverseStyle,
          { borderColor: colors.ai + "20" },
        ]}
      >
        <View style={[styles.node, styles.nodeSmall, { backgroundColor: colors.ai }]} />
      </AnimatedView>

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Math.max(insets.top + 18, 34),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
      >
        <Animated.View
          entering={FadeInDown.springify().damping(20).stiffness(180)}
          style={styles.hero}
        >
          <AnimatedView style={[styles.brandMotion, brandStyle]}>
            <LinearGradient
              colors={gradientFor(colors.blue)}
              style={styles.brandMark}
            >
              <Text style={styles.brandMarkText}>U</Text>
              <View style={styles.brandSignal}>
                <Sparkles color="#FFFFFF" size={9} strokeWidth={2.4} />
              </View>
            </LinearGradient>
          </AnimatedView>
          <Text style={[styles.brand, { color: colors.text }]}>
            Unik<Text style={{ color: colors.blue }}>life</Text>
          </Text>
          <View style={[styles.eyebrowPill, { backgroundColor: colors.blueSoft }]}>
            <ShieldCheck size={12} color={colors.blue} strokeWidth={2.2} />
            <Text style={[styles.eyebrow, { color: colors.blue }]}>{eyebrow}</Text>
          </View>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>{subtitle}</Text>
        </Animated.View>

        <Animated.View
          entering={FadeInDown.delay(80).springify().damping(21).stiffness(170)}
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {children}
        </Animated.View>
      </ScrollView>

      {busy ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          style={[styles.busy, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.busyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <LinearGradient
              colors={[colors.blueSoft, colors.softPurple]}
              style={styles.busyIcon}
            >
              <ActivityIndicator color={colors.blue} />
            </LinearGradient>
            <View style={styles.busyCopyWrap}>
              <Text style={[styles.busyTitle, { color: colors.text }]}>
                {busyLabel || "Securing your account"}
              </Text>
              <Text style={[styles.busyCopy, { color: colors.muted }]}>
                Encrypting and preparing your workspace…
              </Text>
            </View>
            <View style={[styles.busyRail, { backgroundColor: colors.card2 }]}>
              <AnimatedView
                style={[
                  styles.busyFill,
                  progressStyle,
                  { backgroundColor: colors.blue },
                ]}
              />
            </View>
          </View>
        </Animated.View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = sheet({
  page: { flex: 1, overflow: "hidden" },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    justifyContent: "center",
  },
  glow: {
    position: "absolute",
    top: -180,
    right: -130,
    width: 390,
    height: 390,
    borderRadius: 999,
  },
  orbit: {
    position: "absolute",
    width: 330,
    height: 330,
    borderRadius: 165,
    borderWidth: 1,
    top: 22,
    left: -100,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  orbitSmall: {
    position: "absolute",
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 1,
    top: 130,
    right: -72,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  node: {
    width: 8,
    height: 8,
    borderRadius: 8,
    boxShadow: shadow(0, 0, 10, "#14406E", 0.5),
  },
  nodeSmall: { width: 6, height: 6 },
  hero: { alignItems: "center", marginBottom: 20 },
  brandMotion: { borderRadius: 18 },
  brandMark: {
    width: 52,
    height: 52,
    borderRadius: 17,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: shadow(0, 8, 20, "#14406E", 0.32),
  },
  brandMarkText: { color: "#FFFFFF", fontWeight: "900", fontSize: 23 },
  brandSignal: {
    position: "absolute",
    right: -4,
    top: -4,
    width: 21,
    height: 21,
    borderRadius: 8,
    backgroundColor: "#14406E",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -1,
    marginTop: 10,
  },
  eyebrowPill: {
    marginTop: 20,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.75,
    textTransform: "uppercase",
  },
  title: {
    fontSize: 29,
    fontWeight: "900",
    letterSpacing: -0.9,
    marginTop: 9,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    maxWidth: 320,
    marginTop: 7,
  },
  card: {
    borderRadius: 26,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    boxShadow: shadow(0, 10, 26, "#0F172A", 0.1),
  },
  busy: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 26,
  },
  busyCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 22,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    overflow: "hidden",
    boxShadow: shadow(0, 16, 36, "#000000", 0.18),
  },
  busyIcon: {
    height: 44,
    width: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  busyCopyWrap: { flex: 1 },
  busyTitle: { fontSize: 14, fontWeight: "900" },
  busyCopy: { fontSize: 12, marginTop: 3, lineHeight: 16 },
  busyRail: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    overflow: "hidden",
  },
  busyFill: { width: 118, height: "100%", borderRadius: 3 },
});
