/**
 * The player's controls — the parts you look at.
 *
 * THE SHAPE, AND WHY
 *
 * The previous chrome put eight icon buttons in the top-right corner: lock,
 * fit, captions, speed, PiP, settings, share, fullscreen. Every one of them
 * was one tap away, which sounds generous and reads as a toolbar. YouTube,
 * Netflix and Hotstar all do the opposite — three regions, a handful of
 * controls, everything else behind one gear:
 *
 *   top     back · title · captions · settings
 *   centre  prev · −10 · PLAY · +10 · next
 *   bottom  elapsed · scrubber · duration · PiP · fullscreen
 *
 * Inline (not fullscreen) it thins further, the way YouTube's embedded player
 * does: no lesson metadata, no prev/next, no PiP — a play control, a scrubber
 * and the button that makes it big. A 200pt-tall video cannot carry a toolbar.
 *
 * Everything removed from the top row is in the settings sheet, which is one
 * tap from where it always was.
 */
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Touchable } from "@/components/ui/press";
import { sheet } from "@/lib/sheet";
import {
  ChevronDown,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Subtitles,
  Layers,
  Lock,
} from "@/components/ui/app-icon";
import { formatTime, SKIP } from "@/components/player/player-core";

export type ChromeProps = {
  visible: boolean;
  fullscreen: boolean;
  /** Inline players get the reduced control set. */
  compact: boolean;
  playing: boolean;
  buffering: boolean;
  time: number;
  duration: number;
  /** 0–1, how much is buffered ahead — drawn behind the played track. */
  buffered: number;
  rate: number;
  captionsOn: boolean;
  captionsAvailable: boolean;
  pipSupported: boolean;
  title?: string;
  courseTitle?: string;
  lessonIndex?: number;
  totalLessons?: number;
  accent: string;
  accentInk: string;
  padTop: number;
  padBottom: number;
  onTogglePlay: () => void;
  onSkip: (delta: number) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToggleFullscreen: () => void;
  onOpenSettings: () => void;
  onToggleCaptions: () => void;
  onPip: () => void;
  onLock: () => void;
  /** Live scrub position while dragging, else null. */
  scrubTime: number | null;
  trackWidth: number;
  onTrackLayout: (w: number) => void;
  /** Set by the scrub gesture on the UI thread. */
  scrubActive: SharedValue<number>;
};

const TOP_FADE = ["rgba(0,0,0,0.72)", "rgba(0,0,0,0.28)", "transparent"] as const;
const BOTTOM_FADE = ["transparent", "rgba(0,0,0,0.42)", "rgba(0,0,0,0.85)"] as const;

export const PlayerChrome = memo(function PlayerChrome(p: ChromeProps) {
  const s = styles;
  const shown = p.scrubTime ?? p.time;
  const progress = p.duration > 0 ? Math.max(0, Math.min(1, shown / p.duration)) : 0;
  const bufferedPct = Math.max(progress, Math.min(1, p.buffered)) * 100;

  /* The thumb grows while dragging — the one affordance that says the finger
     is in contact with the track rather than the screen.

     The shared value is pulled out of props first: a worklet captures every
     variable it references, and referencing `p` would drag the whole props
     object — callbacks included — onto the UI thread, where a plain function
     cannot be called. */
  const scrubActive = p.scrubActive;
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + scrubActive.value * 0.6 }],
  }));

  if (!p.visible) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(140)}
      exiting={FadeOut.duration(180)}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
    >
      {/* Legibility gradients, not panels: the video stays visible under them. */}
      <LinearGradient colors={TOP_FADE} style={[s.fadeTop, { height: p.padTop + 78 }]} pointerEvents="none" />
      <LinearGradient colors={BOTTOM_FADE} style={[s.fadeBottom, { height: p.padBottom + 104 }]} pointerEvents="none" />

      {/* ── Top: identity and the two controls that belong up here ── */}
      <View style={[s.top, { paddingTop: p.padTop }]} pointerEvents="box-none">
        <Touchable
          onPress={p.onToggleFullscreen}
          style={s.iconBtn}
          hitSlop={12}
          scaleTo={0.88}
          accessibilityLabel={p.fullscreen ? "Exit full screen" : "Full screen"}
        >
          <ChevronDown size={22} color="#fff" strokeWidth={2.3} />
        </Touchable>

        {!p.compact ? (
          <View style={s.titleWrap} pointerEvents="none">
            {p.courseTitle ? (
              <Text style={s.course} numberOfLines={1}>
                {p.courseTitle}
              </Text>
            ) : null}
            <Text style={s.title} numberOfLines={1}>
              {p.lessonIndex && p.totalLessons ? `${p.lessonIndex}. ` : ""}
              {p.title || "Lesson"}
            </Text>
          </View>
        ) : (
          <View style={s.titleWrap} />
        )}

        <View style={s.topActions} pointerEvents="box-none">
          {p.captionsAvailable ? (
            <Touchable
              onPress={p.onToggleCaptions}
              style={[s.iconBtn, p.captionsOn && { backgroundColor: p.accent }]}
              hitSlop={10}
              scaleTo={0.88}
              selected={p.captionsOn}
              accessibilityLabel={p.captionsOn ? "Captions on" : "Captions off"}
            >
              <Subtitles size={17} color={p.captionsOn ? p.accentInk : "#fff"} strokeWidth={2} />
            </Touchable>
          ) : null}
          {p.fullscreen ? (
            <Touchable
              onPress={p.onLock}
              style={s.iconBtn}
              hitSlop={10}
              scaleTo={0.88}
              accessibilityLabel="Lock controls"
            >
              <Lock size={16} color="#fff" strokeWidth={2} />
            </Touchable>
          ) : null}
          <Touchable
            onPress={p.onOpenSettings}
            style={s.iconBtn}
            hitSlop={10}
            scaleTo={0.88}
            accessibilityLabel="Playback settings"
          >
            <Settings size={17} color="#fff" strokeWidth={2} />
          </Touchable>
        </View>
      </View>

      {/* ── Centre: transport. The one thing a player must never bury. ── */}
      <View style={s.centre} pointerEvents="box-none">
        {!p.compact && p.onPrev ? (
          <Touchable onPress={p.onPrev} style={s.sideBtn} scaleTo={0.86} haptics="medium" accessibilityLabel="Previous lesson">
            <SkipBack size={20} color="#fff" strokeWidth={2.2} />
          </Touchable>
        ) : (
          <View style={s.sideSpacer} />
        )}

        <Touchable onPress={() => p.onSkip(-SKIP)} style={s.skipBtn} scaleTo={0.86} accessibilityLabel={`Back ${SKIP} seconds`}>
          <RotateCcw size={26} color="#fff" strokeWidth={1.9} />
          <Text style={s.skipNum}>{SKIP}</Text>
        </Touchable>

        <Touchable
          onPress={p.onTogglePlay}
          style={[s.playOrb, { backgroundColor: p.accent }]}
          scaleTo={0.9}
          haptics="medium"
          accessibilityLabel={p.playing ? "Pause" : "Play"}
        >
          {p.buffering ? null : p.playing ? (
            <Pause size={26} color={p.accentInk} fill={p.accentInk} />
          ) : (
            <Play size={26} color={p.accentInk} fill={p.accentInk} style={{ marginLeft: 3 }} />
          )}
        </Touchable>

        <Touchable onPress={() => p.onSkip(SKIP)} style={s.skipBtn} scaleTo={0.86} accessibilityLabel={`Forward ${SKIP} seconds`}>
          <RotateCw size={26} color="#fff" strokeWidth={1.9} />
          <Text style={s.skipNum}>{SKIP}</Text>
        </Touchable>

        {!p.compact && p.onNext ? (
          <Touchable onPress={p.onNext} style={s.sideBtn} scaleTo={0.86} haptics="medium" accessibilityLabel="Next lesson">
            <SkipForward size={20} color="#fff" strokeWidth={2.2} />
          </Touchable>
        ) : (
          <View style={s.sideSpacer} />
        )}
      </View>

      {/* ── Bottom: time, track, and the size controls ── */}
      <View style={[s.bottom, { paddingBottom: p.padBottom }]} pointerEvents="box-none">
        <View style={s.bottomRow} pointerEvents="box-none">
          <Text style={s.time}>{formatTime(shown)}</Text>

          <View
            style={s.trackArea}
            onLayout={(e) => p.onTrackLayout(e.nativeEvent.layout.width)}
            pointerEvents="none"
          >
            <View style={s.trackBg}>
              <View style={[s.trackBuffered, { width: `${bufferedPct}%` }]} />
              <View style={[s.trackPlayed, { width: `${progress * 100}%`, backgroundColor: p.accent }]} />
            </View>
            <Animated.View
              style={[
                s.thumb,
                { left: `${progress * 100}%`, backgroundColor: p.accent },
                thumbStyle,
              ]}
            />
          </View>

          <Text style={s.time}>{formatTime(p.duration)}</Text>

          {!p.compact && p.pipSupported ? (
            <Touchable onPress={p.onPip} style={s.smallBtn} hitSlop={10} scaleTo={0.88} accessibilityLabel="Picture in picture">
              <Layers size={16} color="#fff" strokeWidth={2} />
            </Touchable>
          ) : null}

          <Touchable
            onPress={p.onToggleFullscreen}
            style={s.smallBtn}
            hitSlop={10}
            scaleTo={0.88}
            accessibilityLabel={p.fullscreen ? "Exit full screen" : "Full screen"}
          >
            {p.fullscreen ? (
              <Minimize2 size={18} color="#fff" strokeWidth={2.2} />
            ) : (
              <Maximize2 size={18} color="#fff" strokeWidth={2.2} />
            )}
          </Touchable>
        </View>
      </View>
    </Animated.View>
  );
});

const styles = sheet({
  fadeTop: { position: "absolute", top: 0, left: 0, right: 0 },
  fadeBottom: { position: "absolute", bottom: 0, left: 0, right: 0 },

  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
  },
  titleWrap: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
  course: { color: "rgba(255,255,255,0.62)", fontSize: 11, fontWeight: "700" },
  title: { color: "#fff", fontSize: 14, fontWeight: "800", letterSpacing: -0.2 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 4 },

  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.28)",
  },

  centre: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
  },
  sideBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  sideSpacer: { width: 0 },
  skipBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  /* The number sits inside the circular arrow, as it does on YouTube. */
  skipNum: {
    position: "absolute",
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "800",
    marginTop: 1,
  },
  playOrb: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: "center",
    justifyContent: "center",
  },

  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 10 },
  bottomRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  time: {
    color: "#fff",
    fontSize: 11.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    minWidth: 40,
    textAlign: "center",
  },
  trackArea: { flex: 1, height: 26, justifyContent: "center" },
  trackBg: {
    height: 3.5,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.28)",
    overflow: "hidden",
  },
  trackBuffered: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  trackPlayed: { height: "100%", borderRadius: 2 },
  thumb: {
    position: "absolute",
    width: 13,
    height: 13,
    borderRadius: 7,
    marginLeft: -6.5,
  },
  smallBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
});
