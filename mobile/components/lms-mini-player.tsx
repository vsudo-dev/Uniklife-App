/**
 * The Instagram-Reels-style mini player — background playback made visible.
 *
 * WHAT WAS WRONG WITH THE FIRST CUT
 *
 * Three things made it feel cheap instead of premium:
 *
 *  1. The dock's `bottom` offset (different above a tab bar than above a
 *     plain screen) was a raw number in a plain style. Reanimated animates
 *     `entering`/`exiting`, but a later re-render with a different `bottom`
 *     just snaps — so navigating from a tab screen to a pushed one while a
 *     lesson kept playing made the whole card jump to a new position with
 *     no transition. That is the "jumping animation" this fixes: the offset
 *     is now a shared value eased with `withTiming`, so it glides instead.
 *  2. The entrance was a spring (`SlideInDown.springify()`) but the exit was
 *     a flat 180ms linear slide — an asymmetric motion that reads as the
 *     card being yanked away rather than settling out. Both directions are
 *     springs now.
 *  3. Flat grey icon buttons, a static dot, an instant icon swap on
 *     play/pause. None of that reads as "alive." The play control is now a
 *     filled accent circle with a real shadow, the icons cross-fade instead
 *     of popping, and the live indicator pulses.
 *
 * On top of the polish, the card is now genuinely draggable — swipe it down
 * past a threshold (or flick it) to dismiss, the way Reels' mini player
 * does. A tap still expands, because the pan only activates once the finger
 * has actually moved downward; a plain tap never crosses that threshold.
 */
import { useEffect } from "react";
import { StyleSheet, Text, View, Platform } from "react-native";
import { Image } from "expo-image";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  runOnJS,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePathname } from "expo-router";
import { Touchable } from "@/components/ui/press";
import { PlaySolid, PauseSolid } from "@/components/player/player-icons";
import { X, GraduationCap } from "@/components/ui/app-icon";
import { usePlayer } from "@/providers/player-provider";
import { useTheme } from "@/providers/theme-provider";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { shadow } from "@/lib/shadow";
import { haptic } from "@/lib/haptics";

const TAB_ROUTES = ["/home", "/learning", "/clubs", "/profile", "/"];

/** How far down the card must travel — by drag or by flick — to dismiss. */
const DISMISS_DISTANCE = 64;
const DISMISS_VELOCITY = 900;
const DRAG_CLEARANCE = 160;

export function LmsMiniPlayer() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { activeLesson, isPlaying, isMinimized, progressPct, togglePlay, expand, close } = usePlayer();

  const isTabScreen = TAB_ROUTES.some((r) => pathname === r || pathname.endsWith(r));
  const bottomTarget = isTabScreen ? glassTabBarHeight(insets.bottom) + 8 : insets.bottom + 12;

  // Eased, not snapped — see the file doc for why this shared value exists.
  const bottomSV = useSharedValue(bottomTarget);
  useEffect(() => {
    bottomSV.value = withTiming(bottomTarget, { duration: 260 });
  }, [bottomTarget, bottomSV]);

  const dragY = useSharedValue(0);
  const dismissing = useSharedValue(false);

  const onDismiss = () => {
    haptic("light");
    close();
  };

  const pan = Gesture.Pan()
    .activeOffsetY([12, 1000])
    .failOffsetX([-16, 16])
    .onUpdate((e) => {
      if (e.translationY <= 0) {
        // A slight rubber-band upward, never past 0 — this card lives at
        // the bottom of the stack and has nowhere real to go but down.
        dragY.value = e.translationY * 0.25;
        return;
      }
      dragY.value = e.translationY;
    })
    .onEnd((e) => {
      const shouldDismiss = e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY;
      if (shouldDismiss) {
        dismissing.value = true;
        dragY.value = withTiming(DRAG_CLEARANCE, { duration: 180 }, (finished) => {
          if (finished) runOnJS(onDismiss)();
        });
      } else {
        dragY.value = withSpring(0, { damping: 20, stiffness: 260 });
      }
    });

  const dockStyle = useAnimatedStyle(() => ({
    bottom: bottomSV.value,
    transform: [{ translateY: dragY.value }],
    opacity: dismissing.value
      ? interpolate(dragY.value, [0, DRAG_CLEARANCE], [1, 0], Extrapolation.CLAMP)
      : 1,
  }));

  // Don't show if no active lesson or if player is not minimized
  if (!activeLesson || !isMinimized) {
    return null;
  }

  return (
    <Animated.View
      entering={SlideInDown.springify().damping(20).stiffness(240).mass(0.7)}
      exiting={SlideOutDown.springify().damping(22).stiffness(260).mass(0.6)}
      style={[styles.dock, dockStyle]}
      pointerEvents="box-none"
    >
      <GestureDetector gesture={pan}>
        <Touchable
          onPress={expand}
          scaleTo={0.98}
          dimTo={0.97}
          haptics="selection"
          style={[
            styles.container,
            {
              backgroundColor: isDark ? "rgba(20, 28, 44, 0.9)" : "rgba(255, 255, 255, 0.92)",
              borderColor: isDark ? "rgba(255,255,255,0.10)" : "rgba(20,28,44,0.06)",
            },
          ]}
          accessibilityLabel={`Now playing: ${activeLesson.lessonTitle}. Tap to expand, swipe down to dismiss.`}
        >
          <BlurView
            intensity={Platform.OS === "ios" ? 60 : 0}
            tint={isDark ? "dark" : "light"}
            style={StyleSheet.absoluteFill}
          />
          {/* A hairline top highlight is what makes a translucent card read
              as glass instead of as a flat grey rectangle. */}
          <LinearGradient
            colors={isDark ? ["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"] : ["rgba(255,255,255,0.9)", "rgba(255,255,255,0)"]}
            style={styles.topHighlight}
            pointerEvents="none"
          />

          <View style={styles.grabber} pointerEvents="none">
            <View style={[styles.grabberBar, { backgroundColor: isDark ? "rgba(255,255,255,0.22)" : "rgba(20,28,44,0.14)" }]} />
          </View>

          <View style={styles.row}>
            {/* 16:9 video thumbnail preview */}
            <View style={[styles.thumbWrap, { boxShadow: shadow(0, 3, 8, "#000", 0.22) }]}>
              {activeLesson.posterUrl ? (
                <Image source={{ uri: activeLesson.posterUrl }} style={styles.thumb} contentFit="cover" />
              ) : (
                <LinearGradient colors={[colors.launch, colors.blue]} style={styles.thumbFallback}>
                  <GraduationCap size={16} color="#fff" strokeWidth={2} />
                </LinearGradient>
              )}
              {isPlaying ? <LiveDot color={colors.blue} /> : null}
            </View>

            {/* Lesson metadata */}
            <View style={styles.info}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {activeLesson.lessonTitle}
              </Text>
              <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
                {activeLesson.mentorName ? `${activeLesson.mentorName} · ` : ""}
                {activeLesson.courseTitle}
              </Text>
            </View>

            {/* Player actions */}
            <View style={styles.actions}>
              <Touchable
                onPress={() => {
                  haptic("selection");
                  togglePlay();
                }}
                hitSlop={8}
                scaleTo={0.86}
                style={[styles.playBtn, { backgroundColor: colors.blue, boxShadow: shadow(0, 3, 10, colors.blue, 0.4) }]}
                accessibilityLabel={isPlaying ? "Pause" : "Play"}
              >
                <PlayPauseGlyph playing={isPlaying} />
              </Touchable>

              <Touchable
                onPress={() => {
                  haptic("light");
                  close();
                }}
                hitSlop={8}
                scaleTo={0.86}
                style={styles.closeBtn}
                accessibilityLabel="Dismiss player"
              >
                <X size={16} color={colors.muted as string} strokeWidth={2.4} />
              </Touchable>
            </View>
          </View>

          {/* Micro progress bar along the bottom edge */}
          <View style={[styles.track, { backgroundColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(20,28,44,0.08)" }]}>
            <View style={[styles.fill, { width: `${progressPct}%`, backgroundColor: colors.blue }]} />
          </View>
        </Touchable>
      </GestureDetector>
    </Animated.View>
  );
}

/** A soft, continuous pulse — the one thing that told the old dot apart from a static badge. */
function LiveDot({ color }: { color: string }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })),
      -1,
      true,
    );
  }, [pulse]);
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pulse.value * 0.9 }],
    opacity: interpolate(pulse.value, [0, 1], [0.5, 0]),
  }));
  return (
    <View style={styles.liveDotWrap} pointerEvents="none">
      <Animated.View style={[styles.liveDotRing, { backgroundColor: color }, ringStyle]} />
      <View style={[styles.liveDot, { backgroundColor: color }]} />
    </View>
  );
}

/** Cross-fades between play and pause instead of popping between them. */
function PlayPauseGlyph({ playing }: { playing: boolean }) {
  return playing ? (
    <Animated.View key="pause" entering={FadeIn.duration(120)} exiting={FadeOut.duration(90)}>
      <PauseSolid size={16} color="#fff" />
    </Animated.View>
  ) : (
    <Animated.View key="play" entering={FadeIn.duration(120)} exiting={FadeOut.duration(90)}>
      <View style={{ marginLeft: 1 }}>
        <PlaySolid size={16} color="#fff" />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 9999,
  },
  container: {
    borderRadius: 20,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    boxShadow: shadow(0, 10, 28, "#000", 0.22),
  },
  topHighlight: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
  grabber: {
    alignItems: "center",
    paddingTop: 6,
  },
  grabberBar: {
    width: 30,
    height: 3,
    borderRadius: 2,
  },
  row: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 11,
  },
  thumbWrap: {
    width: 64,
    height: 40,
    borderRadius: 11,
    borderCurve: "continuous",
    overflow: "hidden",
    position: "relative",
  },
  thumb: {
    width: "100%",
    height: "100%",
  },
  thumbFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  liveDotWrap: {
    position: "absolute",
    top: 4,
    left: 4,
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  liveDotRing: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
  },
  info: {
    flex: 1,
    justifyContent: "center",
    gap: 2,
    minWidth: 0,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    fontWeight: "500",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    height: 2.5,
    width: "100%",
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  fill: {
    height: "100%",
  },
});
