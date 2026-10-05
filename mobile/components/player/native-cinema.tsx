/**
 * The lesson video player.
 *
 * Three files, three jobs: `player-core` owns playback, `player-gestures` owns
 * touch, `player-chrome` owns what is drawn. This one holds them together and
 * owns the things that are genuinely about the whole player — fullscreen,
 * picture-in-picture, brightness, the settings sheet, keeping the screen awake.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackHandler,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeOut, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Brightness from "expo-brightness";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  isPictureInPictureSupported,
  VideoView,
  type VideoContentFit,
  type VideoPlayer,
} from "expo-video";

import { Touchable } from "@/components/ui/press";
import { ShareIcon } from "@/components/ui/share-icon";
import { haptic } from "@/lib/haptics";
import { sheet } from "@/lib/sheet";
import { onColor } from "@/lib/color";
import { toastInfo } from "@/lib/feedback";
import { consumePlayerBack, pushPlayerBack } from "@/lib/player-back";
import { useTheme } from "@/providers/theme-provider";
import {
  CheckCircle2,
  Check,
  FastForward,
  Lock,
  RefreshCw,
  SkipForward,
  Sun,
} from "@/components/ui/app-icon";
import { PlayerChrome } from "@/components/player/player-chrome";
import { SecureWatermark } from "@/components/player/secure-watermark";
import {
  SkipBack10,
  SkipForward10,
  VolumeHigh,
  VolumeOff,
} from "@/components/player/player-icons";
import { usePlayerGestures } from "@/components/player/player-gestures";
import { formatTime, HIDE_MS, SKIP, SPEEDS, usePlayback } from "@/components/player/player-core";

const KEEP_AWAKE_TAG = "lesson-player";

const FIT_MODES: { mode: VideoContentFit; label: string }[] = [
  { mode: "contain", label: "Fit" },
  { mode: "cover", label: "Zoom" },
  { mode: "fill", label: "Stretch" },
];

const SLEEP_OPTIONS = [
  { label: "Off", minutes: 0 },
  { label: "15 min", minutes: 15 },
  { label: "30 min", minutes: 30 },
  { label: "45 min", minutes: 45 },
  { label: "End of lesson", minutes: -1 },
] as const;

export type NativeCinemaProps = {
  title?: string;
  courseTitle?: string;
  lessonIndex?: number;
  totalLessons?: number;
  posterUrl?: string;
  nextTitle?: string;
  onEnded?: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  onProgress?: (p: { currentTime: number; duration: number; ratio: number; playing: boolean }) => void;
  onShare?: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onMinimize?: () => void;
  player: VideoPlayer;
  /** Encrypted lesson: draws this text (the viewer's email) over the video and turns off picture-in-picture. */
  watermark?: string;
};

export function NativeCinema({
  title,
  courseTitle,
  lessonIndex,
  totalLessons,
  posterUrl,
  nextTitle,
  onEnded,
  onNext,
  onPrev,
  onProgress,
  onShare,
  fullscreen,
  onToggleFullscreen,
  onMinimize,
  player,
  watermark,
}: NativeCinemaProps) {
  const protectedVideo = !!watermark;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const videoRef = useRef<VideoView>(null);
  const accent = (colors.learn as string) || "#14406E";
  const accentInk = onColor(accent);

  const sleepAtEndRef = useRef(false);
  const pb = usePlayback(player, {
    onProgress,
    onEnded: () => {
      if (sleepAtEndRef.current) {
        // The sleep timer asked to stop here: finish the lesson, don't advance.
        sleepAtEndRef.current = false;
        setSleepMinutes(0);
        toastInfo("Sleep timer", "Stopped at the end of the lesson.");
        return;
      }
      onEnded?.();
    },
  });

  /**
   * A lesson is watched, not read: the screen must not dim out mid-sentence.
   *
   * Held only while something is actually playing. A paused player keeping the
   * display awake is a flat battery by lunchtime, and the lock is released on
   * unmount either way so leaving the screen can never strand it.
   */
  useEffect(() => {
    if (!pb.playing) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      // Returns a promise: a throw here would be an unhandled rejection, not a
      // catchable error, and releasing a lock nobody holds is not worth a crash.
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [pb.playing]);

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [chromeOn, setChromeOn] = useState(true);
  const [locked, setLocked] = useState(false);
  const [lockPill, setLockPill] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /* Android back closes the settings panel instead of leaving the lesson. */
  useEffect(() => {
    if (!settingsOpen) return;
    const pop = pushPlayerBack(() => setSettingsOpen(false));
    const sub = BackHandler.addEventListener("hardwareBackPress", consumePlayerBack);
    return () => {
      sub.remove();
      pop();
    };
  }, [settingsOpen]);
  const [contentFit, setContentFit] = useState<VideoContentFit>("contain");
  const [captionsOn, setCaptionsOn] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState(0);

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const scrubActive = useSharedValue(0);

  const [seekFlash, setSeekFlash] = useState<{ side: "left" | "right"; seconds: number } | null>(null);
  const [holding2x, setHolding2x] = useState(false);
  const holding2xRef = useRef(false);
  const [gauge, setGauge] = useState<{ kind: "brightness" | "volume"; value: number } | null>(null);

  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gaugeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapRun = useRef<{ side: "left" | "right"; count: number; at: number } | null>(null);
  const rateBefore2x = useRef(1);
  const brightnessRef = useRef(1);
  const systemBrightness = useRef<number | null>(null);

  const pipSupported = useMemo(() => {
    try {
      return Platform.OS !== "web" && isPictureInPictureSupported();
    } catch {
      return false;
    }
  }, []);

  /* ── chrome visibility ─────────────────────────────────────────────── */

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      setChromeOn(false);
    }, HIDE_MS);
  }, []);

  const showChrome = useCallback(() => {
    setChromeOn(true);
    scheduleHide();
  }, [scheduleHide]);

  // Anything that must stay on screen cancels the countdown rather than racing it.
  useEffect(() => {
    if (!pb.playing || settingsOpen || scrubTime !== null || pb.ended || locked) {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (!pb.playing || settingsOpen || pb.ended) setChromeOn(true);
      return;
    }
    scheduleHide();
  }, [pb.playing, pb.ended, settingsOpen, scrubTime, locked, scheduleHide]);

  useEffect(
    () => () => {
      for (const t of [hideTimer, flashTimer, gaugeTimer, lockTimer, sleepTimer]) {
        if (t.current) clearTimeout(t.current);
      }
    },
    [],
  );

  /* ── brightness ────────────────────────────────────────────────────── */

  /**
   * The old player faked this with a black overlay at 75% — it dimmed the
   * video but not the screen, so it could not go brighter than the phone
   * already was, and it darkened the controls along with the picture. This
   * moves the actual screen brightness and restores it on the way out, which
   * is what every video app does and what people expect back afterwards.
   */
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const current = await Brightness.getBrightnessAsync();
        if (!alive) return;
        systemBrightness.current = current;
        brightnessRef.current = current;
      } catch {
        /* permission refused or unsupported — the gesture simply does nothing */
      }
    })();
    return () => {
      alive = false;
      const restore = systemBrightness.current;
      if (restore != null) {
        void Brightness.setBrightnessAsync(restore).catch(() => {});
      }
    };
  }, []);

  const nudgeBrightness = useCallback((delta: number) => {
    const next = Math.max(0.02, Math.min(1, brightnessRef.current + delta));
    brightnessRef.current = next;
    void Brightness.setBrightnessAsync(next).catch(() => {});
    setGauge({ kind: "brightness", value: next });
    if (gaugeTimer.current) clearTimeout(gaugeTimer.current);
    gaugeTimer.current = setTimeout(() => setGauge(null), 700);
  }, []);

  const nudgeVolume = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(1, (player.volume ?? 1) + delta));
      pb.setVolume(next);
      setGauge({ kind: "volume", value: next });
      if (gaugeTimer.current) clearTimeout(gaugeTimer.current);
      gaugeTimer.current = setTimeout(() => setGauge(null), 700);
    },
    [player, pb],
  );

  /* ── seeking ───────────────────────────────────────────────────────── */

  const flashSeek = useCallback((side: "left" | "right", seconds: number) => {
    setSeekFlash({ side, seconds });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setSeekFlash(null), 650);
  }, []);

  const skip = useCallback(
    (delta: number) => {
      // No haptic here: the skip buttons are Touchables and already give one.
      pb.skipBy(delta);
      flashSeek(delta < 0 ? "left" : "right", Math.abs(delta));
      showChrome();
    },
    [pb, flashSeek, showChrome],
  );

  /**
   * Double-tap seek that accumulates, like YouTube's.
   *
   * Tapping the same side again inside the window adds another step and shows
   * the running total — tap three times on the right and it says +30s, rather
   * than firing three separate +10s jumps the player has to service one after
   * another.
   */
  const doubleSeek = useCallback(
    (side: "left" | "right", _count?: number) => {
      const now = Date.now();
      const run = tapRun.current;
      const count = run && run.side === side && now - run.at < 900 ? run.count + 1 : 1;
      tapRun.current = { side, count, at: now };
      const seconds = SKIP * count;
      haptic("light");
      pb.skipBy(side === "left" ? -SKIP : SKIP);
      flashSeek(side, seconds);
      showChrome();
    },
    [pb, flashSeek, showChrome],
  );

  /* ── gestures ──────────────────────────────────────────────────────── */

  const bumpLockPill = useCallback(() => {
    setLockPill(true);
    if (lockTimer.current) clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(() => setLockPill(false), 1800);
  }, []);

  const onSingleTap = useCallback(() => {
    if (locked) {
      bumpLockPill();
      return;
    }
    setChromeOn((on) => {
      if (!on) scheduleHide();
      return !on;
    });
  }, [locked, bumpLockPill, scheduleHide]);

  const onLongPressStart = useCallback(() => {
    if (holding2xRef.current) return;
    rateBefore2x.current = player.playbackRate || 1;
    holding2xRef.current = true;
    pb.setRate(2);
    setHolding2x(true);
    haptic("medium");
  }, [player, pb]);

  const onLongPressEnd = useCallback(() => {
    if (!holding2xRef.current) return;
    holding2xRef.current = false;
    pb.setRate(rateBefore2x.current);
    setHolding2x(false);
  }, [pb]);

  const onScrubStart = useCallback(() => {
    haptic("selection");
    setScrubTime(pb.time);
    setChromeOn(true);
  }, [pb.time]);

  const onScrubMove = useCallback(
    (ratio: number) => {
      const d = pb.duration;
      if (d > 0) setScrubTime(ratio * d);
    },
    [pb.duration],
  );

  const onScrubEnd = useCallback(
    (ratio: number) => {
      const d = pb.duration;
      if (d > 0) pb.seekTo(ratio * d);
      setScrubTime(null);
      haptic("light");
      showChrome();
    },
    [pb, showChrome],
  );

  const handlers = useMemo(
    () => ({
      locked,
      onSingleTap,
      onDoubleSeek: doubleSeek,
      onLongPressStart,
      onLongPressEnd,
      onBrightness: nudgeBrightness,
      onVolume: nudgeVolume,
      onScrubStart,
      onScrubMove,
      onScrubEnd,
    }),
    [
      locked, onSingleTap, doubleSeek, onLongPressStart, onLongPressEnd,
      nudgeBrightness, nudgeVolume, onScrubStart, onScrubMove, onScrubEnd,
    ],
  );

  const gesture = usePlayerGestures(handlers, size, scrubActive);

  /* ── picture in picture ────────────────────────────────────────────── */

  const togglePip = useCallback(async () => {
    if (!pipSupported) {
      toastInfo("Not supported", "This device can't do picture-in-picture.");
      return;
    }
    try {
      if (pipActive) await videoRef.current?.stopPictureInPicture();
      else await videoRef.current?.startPictureInPicture();
    } catch {
      toastInfo("Picture-in-picture unavailable", "Start the video, then try again.");
    }
  }, [pipSupported, pipActive]);

  /* ── settings ──────────────────────────────────────────────────────── */

  const toggleCaptions = useCallback(() => {
    const tracks = player.availableSubtitleTracks ?? [];
    if (!tracks.length) return;
    const next = !captionsOn;
    player.subtitleTrack = next ? tracks[0] : null;
    setCaptionsOn(next);
    haptic("selection");
  }, [player, captionsOn]);

  const armSleep = useCallback(
    (minutes: number) => {
      setSleepMinutes(minutes);
      sleepAtEndRef.current = minutes < 0;
      if (sleepTimer.current) clearTimeout(sleepTimer.current);
      if (minutes < 0) {
        /* "End of lesson": nothing to time — the flag is read on playToEnd. */
        return;
      }
      if (minutes > 0) {
        sleepTimer.current = setTimeout(() => {
          player.pause();
          setSleepMinutes(0);
          toastInfo("Sleep timer", "Playback paused.");
        }, minutes * 60_000);
      }
    },
    [player],
  );

  const onTrackLayout = useCallback((w: number) => setTrackWidth(w), []);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
  }, []);

  const padTop = fullscreen ? Math.max(insets.top, 12) : 8;
  const padBottom = fullscreen ? Math.max(insets.bottom, 12) : 6;
  const buffered = pb.duration > 0 ? Math.min(1, (player.bufferedPosition || 0) / pb.duration) : 0;

  /**
   * PICTURE-IN-PICTURE SHOWS THE WHOLE SCREEN, NOT THE VIDEO
   *
   * On Android, PiP shrinks the ACTIVITY — every React view goes into the
   * little window with it. The old player left its controls mounted, so
   * minimising produced a thumbnail with a play orb, a scrubber, a title bar
   * and gradients baked into it, over a video you could then barely see.
   *
   * So in PiP there is one child: the video. No chrome, no gestures, no
   * gradients, no poster. It comes back when PiP ends.
   */
  if (pipActive) {
    return (
      <View style={styles.fill} onLayout={onLayout}>
        <VideoView
          ref={videoRef}
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls={false}
          allowsPictureInPicture={!protectedVideo}
          startsPictureInPictureAutomatically={!protectedVideo}
          onPictureInPictureStart={() => setPipActive(true)}
          onPictureInPictureStop={() => setPipActive(false)}
        />
      </View>
    );
  }

  return (
    <View style={styles.fill} onLayout={onLayout}>
      <VideoView
        ref={videoRef}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit={contentFit}
        nativeControls={false}
        fullscreenOptions={{ enable: false }}
        allowsPictureInPicture={!protectedVideo}
        startsPictureInPictureAutomatically={!protectedVideo}
        onPictureInPictureStart={() => setPipActive(true)}
        onPictureInPictureStop={() => setPipActive(false)}
      />

      {protectedVideo ? <SecureWatermark text={watermark as string} /> : null}

      {/* Poster only until the first frame exists — never over moving video. */}
      {pb.buffering && posterUrl && pb.time < 0.4 ? (
        <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}

      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false} />
      </GestureDetector>

      {pb.buffering ? (
        <View style={styles.centreAbs} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      ) : null}

      {seekFlash ? (
        <Animated.View
          entering={FadeIn.duration(80)}
          exiting={FadeOut.duration(180)}
          style={[styles.seekFlash, seekFlash.side === "left" ? styles.seekLeft : styles.seekRight]}
          pointerEvents="none"
        >
          {seekFlash.side === "left" ? (
            <SkipBack10 size={28} color="#fff" />
          ) : (
            <SkipForward10 size={28} color="#fff" />
          )}
          <Text style={styles.seekFlashText}>
            {seekFlash.side === "left" ? "−" : "+"}
            {seekFlash.seconds}s
          </Text>
        </Animated.View>
      ) : null}

      {holding2x ? (
        <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(140)} style={styles.speedBanner} pointerEvents="none">
          <FastForward size={13} color="#fff" fill="#fff" />
          <Text style={styles.speedBannerText}>2× speed</Text>
        </Animated.View>
      ) : null}

      {gauge ? (
        <Animated.View entering={FadeIn.duration(90)} exiting={FadeOut.duration(140)} style={styles.gauge} pointerEvents="none">
          {gauge.kind === "brightness" ? (
            <Sun size={20} color="#fff" strokeWidth={2.2} />
          ) : gauge.value === 0 ? (
            <VolumeOff size={20} color="#fff" />
          ) : (
            <VolumeHigh size={20} color="#fff" />
          )}
          <View style={styles.gaugeTrack}>
            <View style={[styles.gaugeFill, { height: `${gauge.value * 100}%`, backgroundColor: accent }]} />
          </View>
          <Text style={styles.gaugeText}>{Math.round(gauge.value * 100)}</Text>
        </Animated.View>
      ) : null}

      {/* Scrub read-out: the time you are dragging to, where you can see it. */}
      {scrubTime !== null ? (
        <View style={styles.scrubReadout} pointerEvents="none">
          <Text style={styles.scrubReadoutText}>{formatTime(scrubTime)}</Text>
          <Text style={styles.scrubReadoutTotal}>/ {formatTime(pb.duration)}</Text>
        </View>
      ) : null}

      {locked && lockPill ? (
        <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(140)} style={styles.lockWrap}>
          <Touchable
            style={styles.lockPill}
            onPress={() => {
              setLocked(false);
              setLockPill(false);
              showChrome();
              haptic("medium");
            }}
            scaleTo={0.93}
            accessibilityLabel="Unlock controls"
          >
            <Lock size={15} color="#fff" strokeWidth={2.3} />
            <Text style={styles.lockPillText}>Locked · tap to unlock</Text>
          </Touchable>
        </Animated.View>
      ) : null}

      {!chromeOn && !pb.ended ? (
        <View style={styles.miniBar} pointerEvents="none">
          <View
            style={[
              styles.miniFill,
              {
                width: `${pb.duration > 0 ? Math.min(100, (pb.time / pb.duration) * 100) : 0}%`,
                backgroundColor: accent,
              },
            ]}
          />
        </View>
      ) : null}

      {!locked && !pb.ended ? (
        <PlayerChrome
          visible={chromeOn}
          fullscreen={fullscreen}
          compact={!fullscreen}
          playing={pb.playing}
          buffering={pb.buffering}
          time={pb.time}
          duration={pb.duration}
          buffered={buffered}
          rate={pb.rate}
          captionsOn={captionsOn}
          captionsAvailable={(player.availableSubtitleTracks?.length ?? 0) > 0}
          pipSupported={pipSupported}
          title={title}
          courseTitle={courseTitle}
          lessonIndex={lessonIndex}
          totalLessons={totalLessons}
          accent={accent}
          accentInk={accentInk}
          padTop={padTop}
          padBottom={padBottom}
          onTogglePlay={() => {
            pb.togglePlay();
            showChrome();
          }}
          onSkip={skip}
          onPrev={onPrev}
          onNext={onNext}
          onToggleFullscreen={onToggleFullscreen}
          onMinimize={onMinimize}
          onOpenSettings={() => {
            setSettingsOpen(true);
            setChromeOn(true);
          }}
          onToggleCaptions={toggleCaptions}
          onPip={() => void togglePip()}
          onLock={() => {
            setLocked(true);
            setChromeOn(false);
            bumpLockPill();
            haptic("medium");
          }}
          scrubTime={scrubTime}
          trackWidth={trackWidth}
          onTrackLayout={onTrackLayout}
          scrubActive={scrubActive}
        />
      ) : null}

      {/* End card — replay, or the next lesson. */}
      {pb.ended ? (
        <Animated.View entering={FadeIn.duration(200)} style={styles.endCard}>
          <LinearGradient colors={["rgba(0,0,0,0.55)", "rgba(0,0,0,0.94)"]} style={StyleSheet.absoluteFill} />
          <View style={styles.endBadge}>
            <CheckCircle2 size={15} color="#14406E" strokeWidth={2.4} />
            <Text style={styles.endKicker}>Lesson complete</Text>
          </View>
          <Text style={styles.endTitle} numberOfLines={2}>
            {title || "Nicely done"}
          </Text>
          <View style={styles.endActions}>
            <Touchable style={styles.endGhost} onPress={pb.replay} scaleTo={0.96} accessibilityLabel="Replay lesson">
              <RefreshCw size={15} color="#fff" strokeWidth={2.2} />
              <Text style={styles.endGhostText}>Replay</Text>
            </Touchable>
            {onNext ? (
              <Touchable
                style={[styles.endPrimary, { backgroundColor: accent }]}
                onPress={() => {
                  pb.clearEnded();
                  onNext();
                }}
                scaleTo={0.96}
                haptics="medium"
                accessibilityLabel="Next lesson"
              >
                <SkipForward size={15} color={accentInk} strokeWidth={2.2} />
                <Text style={[styles.endPrimaryText, { color: accentInk }]} numberOfLines={1}>
                  {nextTitle ? `Next · ${nextTitle}` : "Next lesson"}
                </Text>
              </Touchable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      {/* Settings — everything that is not a primary control. */}
      {settingsOpen ? (
        <View style={styles.sheetLayer}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSettingsOpen(false)} accessibilityLabel="Close settings" />
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={[styles.sheet, { paddingBottom: padBottom + 10 }]}>
            <Row label="Speed">
              {SPEEDS.map((r) => (
                <Chip
                  key={r}
                  label={r === 1 ? "Normal" : `${r}×`}
                  on={pb.rate === r}
                  accent={accent}
                  accentInk={accentInk}
                  onPress={() => pb.setRate(r)}
                />
              ))}
            </Row>

            <Row label="Screen fit">
              {FIT_MODES.map((f) => (
                <Chip
                  key={f.mode}
                  label={f.label}
                  on={contentFit === f.mode}
                  accent={accent}
                  accentInk={accentInk}
                  onPress={() => setContentFit(f.mode)}
                />
              ))}
            </Row>

            <Row label="Sleep timer">
              {SLEEP_OPTIONS.map((o) => (
                <Chip
                  key={o.label}
                  label={o.label}
                  on={sleepMinutes === o.minutes}
                  accent={accent}
                  accentInk={accentInk}
                  onPress={() => armSleep(o.minutes)}
                />
              ))}
            </Row>

            {onShare ? (
              <Touchable
                style={styles.sheetAction}
                onPress={() => {
                  setSettingsOpen(false);
                  onShare();
                }}
                scaleTo={0.97}
                accessibilityLabel="Share lesson"
              >
                <ShareIcon kind="media" size={15} color="#fff" />
                <Text style={styles.sheetActionText}>Share this lesson</Text>
              </Touchable>
            ) : null}
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.sheetRow}>
      <Text style={styles.sheetLabel}>{label}</Text>
      <View style={styles.chipRow}>{children}</View>
    </View>
  );
}

function Chip({
  label,
  on,
  accent,
  accentInk,
  onPress,
}: {
  label: string;
  on: boolean;
  accent: string;
  accentInk: string;
  onPress: () => void;
}) {
  return (
    <Touchable haptics="selection"
      onPress={() => {
        onPress();
      }}
      style={[styles.chip, on && { backgroundColor: accent, borderColor: accent }]}
      selected={on}
      scaleTo={0.95}
      accessibilityLabel={label}
    >
      {on ? <Check size={12} color={accentInk} strokeWidth={3} /> : null}
      <Text style={[styles.chipText, on && { color: accentInk }]}>{label}</Text>
    </Touchable>
  );
}

const styles = sheet({
  fill: { flex: 1, backgroundColor: "#000" },
  centreAbs: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  miniBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  miniFill: { height: "100%" },

  seekFlash: {
    position: "absolute",
    top: "50%",
    marginTop: -38,
    width: 96,
    height: 76,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  seekLeft: { left: "12%" },
  seekRight: { right: "12%" },
  seekFlashText: { color: "#fff", fontSize: 13, fontWeight: "800" },

  speedBanner: {
    position: "absolute",
    top: 18,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  speedBannerText: { color: "#fff", fontSize: 12, fontWeight: "800" },

  gauge: {
    position: "absolute",
    alignSelf: "center",
    top: "50%",
    marginTop: -70,
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  gaugeTrack: {
    width: 5,
    height: 74,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.25)",
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  gaugeFill: { width: "100%", borderRadius: 3 },
  gaugeText: { color: "#fff", fontSize: 11, fontWeight: "800" },

  scrubReadout: {
    position: "absolute",
    alignSelf: "center",
    top: "42%",
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  scrubReadoutText: { color: "#fff", fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
  scrubReadoutTotal: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "700" },

  lockWrap: { position: "absolute", bottom: 26, alignSelf: "center" },
  lockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  lockPillText: { color: "#fff", fontSize: 12.5, fontWeight: "700" },

  endCard: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  endBadge: { flexDirection: "row", alignItems: "center", gap: 6 },
  endKicker: { color: "#14406E", fontSize: 11.5, fontWeight: "800", letterSpacing: 0.4, textTransform: "uppercase" },
  endTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  endActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  endGhost: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  endGhostText: { color: "#fff", fontSize: 13.5, fontWeight: "800" },
  endPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    maxWidth: 260,
  },
  endPrimaryText: { fontSize: 13.5, fontWeight: "800", flexShrink: 1 },

  sheetLayer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    paddingTop: 14,
    paddingHorizontal: 16,
    gap: 14,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: "rgba(18,18,20,0.98)",
  },
  sheetRow: { gap: 8 },
  sheetLabel: { color: "rgba(255,255,255,0.6)", fontSize: 11.5, fontWeight: "800", letterSpacing: 0.5, textTransform: "uppercase" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  chipText: { color: "#fff", fontSize: 12.5, fontWeight: "700" },
  sheetAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  sheetActionText: { color: "#fff", fontSize: 13.5, fontWeight: "700" },
});
