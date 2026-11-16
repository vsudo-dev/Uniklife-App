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
 *
 * SECOND PASS (2026-09-26) — lag, and the card sitting on the tab bar
 *
 *  - Swiping DOWN to dismiss dragged the card over the tab bar, and the drag
 *    offset / "dismissing" flag were never reset: the component stays mounted
 *    (it only returns null), so the next lesson's mini player came back 160px
 *    low and half transparent — on top of the tab bar. Dismiss is now a
 *    sideways swipe (YouTube / Spotify), swipe UP expands, and the shared
 *    values reset every time the card appears.
 *  - "Is this a tab screen" was a pathname string match, which misfired on
 *    nested routes and put the card at the wrong height. It now reads the
 *    router segments: inside (tabs) it sits above the bar, never over it.
 *  - Lag: position ticks moved to their own context (see player-provider),
 *    only <Progress/> subscribes to them, and the gesture is memoised instead
 *    of rebuilt every render. The Android BlurView at intensity 0 was pure
 *    cost and is gone.
 */
import { useCallback, useEffect, useMemo } from "react";
import { gradientFor } from "@/lib/color";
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
  FadeInDown,
  FadeOutDown,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Touchable } from "@/components/ui/press";
import { PlaySolid, PauseSolid } from "@/components/player/player-icons";
import { X, GraduationCap } from "@/components/ui/app-icon";
import { usePlayer, usePlayerProgress } from "@/providers/player-provider";
import { useTheme } from "@/providers/theme-provider";
import { glassTabBarHeight, useGlassTabBarState } from "@/components/glass-tab-bar";
import { shadow } from "@/lib/shadow";
import { haptic } from "@/lib/haptics";

/** Sideways travel (or flick speed) that dismisses; upward travel that expands. */
const DISMISS_DISTANCE = 96;
const DISMISS_VELOCITY = 900;
const EXPAND_DISTANCE = 36;
const OFFSCREEN_X = 480;
/** Gap between the card and whatever is under it. */
const GAP = 8;

/** Card height (row 62 + progress track) plus the gap above what is under it. */
const CARD_HEIGHT = 62 + 3;

/**
 * Extra bottom padding a scrolling screen needs while the mini player is
 * docked, so its last rows can scroll clear of the card instead of hiding
 * behind it. Zero when no lesson is minimised.
 */
export function useMiniPlayerInset(): number {
  const { activeLesson, isMinimized } = usePlayer();
  return activeLesson && isMinimized ? CARD_HEIGHT + GAP + 4 : 0;
}

export function LmsMiniPlayer() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const bar = useGlassTabBarState();
  const { activeLesson, isPlaying, isMinimized, togglePlay, expand, close, stream } = usePlayer();
  /* Stream limit: the full player carries the choices; the card just says why
     it stopped, and play opens the player (blocked) or asks again (ended). */
  const streamNote =
    stream.state === "blocked"
      ? `Watching on ${stream.active.length} other device${stream.active.length === 1 ? "" : "s"} · tap to choose`
      : stream.state === "ended"
        ? "Playback moved to another device"
        : null;
  const onPlayPress = stream.state === "blocked" ? expand : stream.state === "ended" ? stream.watchHere : togglePlay;

  /* Dock on what the tab bar reports — on screen or not, and its measured
     height — never on a route-name guess (that misfired and parked the card
     over the tab buttons). Fallback: the computed height until it's measured. */
  const barH = bar.height > 0 ? bar.height : glassTabBarHeight(insets.bottom);
  const bottomTarget = bar.visible ? barH + GAP : insets.bottom + 12;
  const visible = !!activeLesson && isMinimized;

  // Eased, not snapped — see the file doc for why this shared value exists.
  const bottomSV = useSharedValue(bottomTarget);
  useEffect(() => {
    bottomSV.value = withTiming(bottomTarget, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [bottomTarget, bottomSV]);

  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  // A fresh card every time it appears — never the last one's leftover drag.
  useEffect(() => {
    if (!visible) return;
    dragX.value = 0;
    dragY.value = 0;
  }, [visible, activeLesson?.lessonId, dragX, dragY]);

  const onDismiss = useCallback(() => {
    haptic("light");
    close();
  }, [close]);

  const onExpand = useCallback(() => {
    haptic("selection");
    expand();
  }, [expand]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        // Sideways either way, or upward. A downward drag never activates, so
        // the card cannot be pulled down over the tab bar.
        .activeOffsetX([-12, 12])
        .activeOffsetY([-12, 10_000])
        .onUpdate((e) => {
          if (Math.abs(e.translationX) >= Math.abs(e.translationY)) {
            dragX.value = e.translationX;
            dragY.value = 0;
          } else {
            dragX.value = 0;
            dragY.value = Math.min(0, e.translationY) * 0.35; // rubber-band up
          }
        })
        .onEnd((e) => {
          const sideways = Math.abs(e.translationX) >= Math.abs(e.translationY);
          if (sideways && (Math.abs(e.translationX) > DISMISS_DISTANCE || Math.abs(e.velocityX) > DISMISS_VELOCITY)) {
            const dir = e.translationX + e.velocityX * 0.1 < 0 ? -1 : 1;
            dragX.value = withTiming(dir * OFFSCREEN_X, { duration: 180 }, (finished) => {
              if (finished) runOnJS(onDismiss)();
            });
            return;
          }
          if (!sideways && e.translationY < -EXPAND_DISTANCE) runOnJS(onExpand)();
          // Settle back with an ease, not a spring — no overshoot wobble.
          dragX.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) });
          dragY.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) });
        }),
    [dragX, dragY, onDismiss, onExpand],
  );

  const dockStyle = useAnimatedStyle(() => ({
    bottom: bottomSV.value,
    transform: [{ translateX: dragX.value }, { translateY: dragY.value }],
    opacity: interpolate(Math.abs(dragX.value), [0, OFFSCREEN_X * 0.6], [1, 0], Extrapolation.CLAMP),
  }));

  // Don't show if no active lesson or if player is not minimized
  if (!visible || !activeLesson) {
    return null;
  }

  return (
    <Animated.View
      /* Calm in and out: a short fade with a small rise, no spring. The old
         springy slide overshot and bounced every time a lesson minimised. */
      entering={FadeInDown.duration(220).easing(Easing.out(Easing.cubic))}
      exiting={FadeOutDown.duration(160)}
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
          accessibilityLabel={`Now playing: ${activeLesson.lessonTitle}. Tap to expand, swipe sideways to dismiss.`}
        >
          {Platform.OS === "ios" ? (
            <BlurView intensity={60} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
          ) : null}
          {/* A hairline top highlight is what makes a translucent card read
              as glass instead of as a flat grey rectangle. */}
          <LinearGradient
            colors={isDark ? ["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"] : ["rgba(255,255,255,0.9)", "rgba(255,255,255,0)"]}
            style={styles.topHighlight}
            pointerEvents="none"
          />

          <View style={styles.row}>
            {/* 16:9 video thumbnail preview */}
            <View style={[styles.thumbWrap, { boxShadow: shadow(0, 3, 8, "#000", 0.22) }]}>
              {activeLesson.posterUrl ? (
                <Image source={{ uri: activeLesson.posterUrl }} style={styles.thumb} contentFit="cover" />
              ) : (
                <LinearGradient colors={gradientFor(colors.blue)} style={styles.thumbFallback}>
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
              {streamNote ? (
                <Text style={[styles.subtitle, { color: colors.orange }]} numberOfLines={1}>
                  {streamNote}
                </Text>
              ) : (
                <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
                  {activeLesson.mentorName ? `${activeLesson.mentorName} · ` : ""}
                  {activeLesson.courseTitle}
                </Text>
              )}
            </View>

            {/* Player actions */}
            <View style={styles.actions}>
              <Touchable
                onPress={onPlayPress}
                haptics="selection"
                hitSlop={8}
                scaleTo={0.86}
                style={[styles.playBtn, { backgroundColor: colors.blue, boxShadow: shadow(0, 3, 10, colors.blue, 0.4) }]}
                accessibilityLabel={isPlaying ? "Pause" : "Play"}
              >
                <PlayPauseGlyph playing={isPlaying} />
              </Touchable>

              <Touchable
                onPress={close}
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
          <Progress track={isDark ? "rgba(255,255,255,0.12)" : "rgba(20,28,44,0.08)"} color={colors.blue as string} />
        </Touchable>
      </GestureDetector>
    </Animated.View>
  );
}

/** The only part that re-renders with playback position. */
function Progress({ track, color }: { track: string; color: string }) {
  const { progressPct } = usePlayerProgress();
  return (
    <View style={[styles.track, { backgroundColor: track }]} pointerEvents="none">
      <View style={[styles.fill, { width: `${progressPct}%`, backgroundColor: color }]} />
    </View>
  );
}

/** A soft, continuous pulse — the one thing that told the old dot apart from a static badge. */
function LiveDot({ color }: { color: string }) {
  // Steady, not pulsing: a looping pulse next to moving video read as jitter.
  return (
    <View style={styles.liveDotWrap} pointerEvents="none">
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
    height: 62,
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
