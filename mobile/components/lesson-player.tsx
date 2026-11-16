import { StreamLimitOverlay } from "@/components/stream-limit-overlay";
import { consumePlayerBack } from "@/lib/player-back";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as ScreenOrientation from "expo-screen-orientation";
import { type VideoContentFit, type VideoPlayer } from "expo-video";
import { usePlayer } from "@/providers/player-provider";
import { useSession } from "@/providers/session-provider";
import { WebView } from "react-native-webview";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GestureHandlerRootView } from "react-native-gesture-handler";

import { NativeCinema } from "@/components/player/native-cinema";
import { ShareIcon } from "@/components/ui/share-icon";
import { Touchable } from "@/components/ui/press";
import { sharePayload } from "@/lib/share-links";
import { haptic } from "@/lib/haptics";
import { shadow } from "@/lib/shadow";
import { onColor } from "@/lib/color";
import { sheet } from "@/lib/sheet";
import { useTheme } from "@/providers/theme-provider";
import {
  interactiveLearningEmbed,
  learningEmbedDocument,
  type InteractiveLearningEmbed,
} from "@/lib/learning-embed";
import {
  detectVideoProvider,
  resolvePlayback,
  type VideoProvider,
} from "@/lib/lms";
import {
  AppIcon,
  Play,
  RefreshCw,
  ChevronLeft,
  ChevronDown,
  X,
  Check,
} from "@/components/ui/app-icon";
import {
  FullscreenEnter,
  FullscreenExit,
  PauseSolid,
  PlaySolid,
  SkipBack10,
  SkipForward10,
  VolumeHigh,
  VolumeOff,
} from "@/components/player/player-icons";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const SKIP = 10;
const HIDE_MS = 3600;

const SLEEP_OPTIONS = [
  { label: "Off", minutes: 0 },
  { label: "10 mins", minutes: 10 },
  { label: "15 mins", minutes: 15 },
  { label: "30 mins", minutes: 30 },
  { label: "45 mins", minutes: 45 },
  { label: "End of Lesson", minutes: -1 },
] as const;

/** Landscape cinema full view (YouTube / Netflix / Hotstar style). */
async function enterLandscapeFullscreen() {
  try {
    await ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.LANDSCAPE,
    );
  } catch {
    try {
      await ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT,
      );
    } catch {
      /* web / unsupported */
    }
  }
}

async function exitLandscapeFullscreen() {
  try {
    await ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP,
    );
  } catch {
    try {
      await ScreenOrientation.unlockAsync();
    } catch {
      /* web / unsupported */
    }
  }
}

export type LessonPlayerProps = {
  url: string;
  /** Chevron in the player chrome collapses to the mini player. */
  onMinimize?: () => void;
  provider?: VideoProvider | null;
  title?: string;
  subtitle?: string;
  courseTitle?: string;
  lessonIndex?: number;
  totalLessons?: number;
  posterUrl?: string;
  /** Next lesson title for end card & transport next */
  nextTitle?: string;
  /** Previous lesson title for transport prev */
  prevTitle?: string;
  onEnded?: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  onProgress?: (p: { currentTime: number; duration: number; ratio: number; playing: boolean }) => void;
  startAt?: number;
  autoplay?: boolean;
  shareUrl?: string;
  player?: VideoPlayer | null;
};

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Prime Video / YouTube / Netflix / Hotstar tier video player.
 * Engineered with clean visual hierarchy, double-tap seek with ripple wave,
 * long-press 2X preview, vertical swipe brightness/volume gestures,
 * screen lock mode, floating scrubber timestamp bubble, and unified settings sheet.
 */
export function LessonPlayer(props: LessonPlayerProps) {
  const resolved = useMemo(
    () => resolvePlayback(props.url, props.provider ?? detectVideoProvider(props.url)),
    [props.url, props.provider],
  );

  if (!props.url) {
    return (
      <View style={styles.stage}>
        <EmptyStage message="No media for this lesson yet" icon="videocam-off-outline" />
      </View>
    );
  }

  if (resolved.mode === "video") {
    return <CinemaShell {...props} mode="native" src={resolved.src} />;
  }

  if (resolved.mode === "iframe" && resolved.src) {
    return <CinemaShell {...props} mode="embed" src={resolved.src} />;
  }

  return (
    <View style={styles.stage}>
      <EmptyStage
        message={props.title || "Open lesson media"}
        icon="link-outline"
        actionLabel="Open link"
        onAction={() => void Linking.openURL(props.url)}
      />
    </View>
  );
}

type ShellProps = LessonPlayerProps & {
  mode: "native" | "embed";
  src: string;
};

type EmbedResumeState = {
  time: number;
  rate: number;
  muted: boolean;
  playing: boolean;
};

function CinemaShell(props: ShellProps) {
  if (props.mode === "native") {
    return <CinemaWithPlayer {...props} />;
  }
  return <CinemaWithEmbed {...props} />;
}

/**
 * The one native video surface, however its player arrives.
 *
 * THE BUG THIS REPLACED
 *
 * The previous version had two components for this: one that stood up its
 * own throwaway `useVideoPlayer` for the instant before the shared player
 * from `PlayerProvider` was ready, and a second that took over once it was.
 * `PlayerProvider.openLesson` runs in an effect, so it fires a tick *after*
 * this first render — every single lesson open rendered the throwaway
 * component first, then swapped to a different function component the
 * moment the real one arrived. A component-type swap is a full unmount and
 * remount: the `VideoView` tore down and rebuilt, the decoder restarted, and
 * any local state (fullscreen, the settings sheet) reset with it. That was
 * the visible "jump" right as a lesson opened, and worse, briefly spun up a
 * second decoder that was immediately discarded.
 *
 * Now there is one component for the whole lifetime of a lesson. While the
 * shared player is not yet ready it shows the poster in the same frame the
 * video will occupy — no swap, nothing to unmount.
 */
function CinemaWithPlayer(props: ShellProps) {
  const { player: contextPlayer, playbackError, activeLesson } = usePlayer();
  const { session } = useSession();
  // Encrypted lessons carry the viewer's email over the video.
  const watermark = activeLesson?.secure ? session?.user?.email || session?.user?.id || "Uniklife member" : undefined;
  const player = props.player ?? contextPlayer;

  const [fullscreen, setFullscreen] = useState(false);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;

  const openFullscreen = useCallback(() => {
    setFullscreen(true);
    void enterLandscapeFullscreen();
  }, []);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    void exitLandscapeFullscreen();
  }, []);

  useEffect(() => {
    if (fullscreen) {
      void enterLandscapeFullscreen();
      return;
    }
    void exitLandscapeFullscreen();
  }, [fullscreen]);

  useEffect(() => {
    return () => {
      void exitLandscapeFullscreen();
    };
  }, []);

  // An encrypted lesson the server refused (not enrolled, not released yet, …):
  // say why instead of leaving a spinner or a stale frame.
  if (playbackError) {
    return (
      <View style={styles.stage}>
        {props.posterUrl ? (
          <Image source={{ uri: props.posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={18} />
        ) : null}
        <View style={styles.secureErrorScrim} />
        <View style={styles.centerAbs} pointerEvents="none">
          <Text style={styles.secureErrorText}>{playbackError}</Text>
        </View>
      </View>
    );
  }

  if (!player) {
    return (
      <View style={styles.stage}>
        {props.posterUrl ? (
          <Image source={{ uri: props.posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : null}
        <View style={styles.centerAbs} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      </View>
    );
  }

  const playerComponent = (
    <NativeCinema
      player={player}
      watermark={watermark}
      title={props.title}
      courseTitle={props.courseTitle}
      lessonIndex={props.lessonIndex}
      totalLessons={props.totalLessons}
      posterUrl={props.posterUrl}
      nextTitle={props.nextTitle}
      onEnded={props.onEnded}
      onNext={props.onNext}
      onPrev={props.onPrev}
      onProgress={props.onProgress}
      onShare={() =>
        void Share.share(
          sharePayload({
            title: props.title || "Uniklife Learning",
            lines: [props.title || "Uniklife Learning", props.subtitle || null],
            url: props.shareUrl || props.src,
          }),
        )
      }
      fullscreen={fullscreen}
      onToggleFullscreen={fullscreen ? closeFullscreen : openFullscreen}
      onMinimize={props.onMinimize}
    />
  );

  return (
    <>
      <View style={[styles.stage, fullscreen && styles.stageHidden]} pointerEvents={fullscreen ? "none" : "auto"}>
        {!fullscreen ? playerComponent : <View style={styles.stagePlaceholder} />}
        {!fullscreen ? <StreamLimitOverlay /> : null}
      </View>

      <Modal
        visible={fullscreen}
        animationType="fade"
        presentationStyle="fullScreen"
        supportedOrientations={["landscape", "landscape-left", "landscape-right"]}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          if (!consumePlayerBack()) closeFullscreen();
        }}
      >
        <StatusBar hidden />
        <GestureHandlerRootView style={styles.fsRootFill}>
          <View
            style={[
              styles.fsRoot,
              landscape
                ? { width, height }
                : { width: Math.max(width, height), height: Math.min(width, height) },
            ]}
          >
            {playerComponent}
            <StreamLimitOverlay />
          </View>
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

function CinemaWithEmbed(props: ShellProps) {
  const [fullscreen, setFullscreen] = useState(false);
  const { width, height } = useWindowDimensions();
  const embedResume = useRef<EmbedResumeState>({
    time: props.startAt || 0,
    rate: 1,
    muted: false,
    playing: props.autoplay !== false,
  });
  const landscape = width > height;

  const openFullscreen = useCallback(() => {
    setFullscreen(true);
    void enterLandscapeFullscreen();
  }, []);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    void exitLandscapeFullscreen();
  }, []);

  useEffect(() => {
    if (fullscreen) {
      void enterLandscapeFullscreen();
      return;
    }
    void exitLandscapeFullscreen();
  }, [fullscreen]);

  useEffect(() => {
    return () => {
      void exitLandscapeFullscreen();
    };
  }, []);

  const playerComponent = (
    <EmbedCinema
      {...props}
      resumeRef={embedResume}
      fullscreen={fullscreen}
      onToggleFullscreen={fullscreen ? closeFullscreen : openFullscreen}
    />
  );

  return (
    <>
      <View style={[styles.stage, fullscreen && styles.stageHidden]} pointerEvents={fullscreen ? "none" : "auto"}>
        {!fullscreen ? playerComponent : <View style={styles.stagePlaceholder} />}
        {!fullscreen ? <StreamLimitOverlay /> : null}
      </View>

      <Modal
        visible={fullscreen}
        animationType="fade"
        presentationStyle="fullScreen"
        supportedOrientations={["landscape", "landscape-left", "landscape-right"]}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          if (!consumePlayerBack()) closeFullscreen();
        }}
      >
        <StatusBar hidden />
        <GestureHandlerRootView style={styles.fsRootFill}>
          <View
            style={[
              styles.fsRoot,
              landscape
                ? { width, height }
                : { width: Math.max(width, height), height: Math.min(width, height) },
            ]}
          >
            {playerComponent}
            <StreamLimitOverlay />
          </View>
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

/* ───────────────────────── Web / Embed Player ───────────────────────── */

type EmbedCinemaProps = ShellProps & {
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  resumeRef: MutableRefObject<EmbedResumeState>;
};

function EmbedCinema(props: EmbedCinemaProps) {
  const interactive = interactiveLearningEmbed(props.src);
  if (interactive) {
    return <InteractiveEmbedCinema {...props} embed={interactive} />;
  }
  return <ProviderEmbedCinema {...props} />;
}

type EmbedMessage = {
  type?: "ready" | "state" | "ended" | "error";
  time?: number;
  duration?: number;
  playing?: boolean;
  buffering?: boolean;
  rate?: number;
  muted?: boolean;
};

function InteractiveEmbedCinema({
  src,
  title,
  subtitle,
  courseTitle,
  lessonIndex,
  totalLessons,
  posterUrl,
  nextTitle,
  onEnded,
  onNext,
  onProgress,
  shareUrl,
  fullscreen,
  onToggleFullscreen,
  resumeRef,
  embed,
}: EmbedCinemaProps & { embed: InteractiveLearningEmbed }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const webRef = useRef<WebView>(null);
  const accent = colors.learn || "#14406E";
  const accentInk = onColor(accent);
  const initial = resumeRef.current;

  const [playing, setPlaying] = useState(initial.playing);
  const [muted, setMuted] = useState(initial.muted);
  const [time, setTime] = useState(initial.time);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(initial.rate);
  const [buffering, setBuffering] = useState(true);
  const [chromeOn, setChromeOn] = useState(true);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [ended, setEnded] = useState(false);
  const [trackW, setTrackW] = useState(0);
  const [seekFlash, setSeekFlash] = useState<"left" | "right" | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyApplied = useRef(false);
  const playScale = useSharedValue(1);

  const html = useMemo(
    () => learningEmbedDocument(embed),
    [embed],
  );

  const playStyle = useAnimatedStyle(() => ({
    transform: [{ scale: playScale.value }],
  }));

  const command = useCallback((name: string, value?: number | boolean) => {
    const arg = value === undefined ? "undefined" : JSON.stringify(value);
    webRef.current?.injectJavaScript(
      `window.__ubCommand && window.__ubCommand(${JSON.stringify(name)}, ${arg}); true;`,
    );
  }, []);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (playing && !speedOpen) setChromeOn(false);
    }, HIDE_MS);
  }, [playing, speedOpen]);

  const showChrome = useCallback(() => {
    setChromeOn(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    if (playing && !speedOpen) scheduleHide();
    else {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setChromeOn(true);
    }
  }, [playing, speedOpen, scheduleHide]);

  useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (seekFlashTimer.current) clearTimeout(seekFlashTimer.current);
    };
  }, []);

  function applyMessage(message: EmbedMessage) {
    if (message.type === "error") {
      setBuffering(false);
      return;
    }
    if (message.type === "ended") {
      setEnded(true);
      setPlaying(false);
      setChromeOn(true);
      resumeRef.current = {
        ...resumeRef.current,
        time: duration,
        playing: false,
      };
      onEnded?.();
      return;
    }

    const nextTime = Number(message.time) || 0;
    const nextDuration = Number(message.duration) || duration;
    const nextPlaying = !!message.playing;
    const nextRate = Number(message.rate) || rate;
    const nextMuted = !!message.muted;

    setBuffering(!!message.buffering);
    setTime(nextTime);
    if (nextDuration > 0) setDuration(nextDuration);
    setPlaying(nextPlaying);
    setRate(nextRate);
    setMuted(nextMuted);

    if (message.type === "ready" && !readyApplied.current) {
      const resume = { ...resumeRef.current };
      readyApplied.current = true;
      if (resume.time > 0.5) command("seek", resume.time);
      if (resume.rate !== 1) command("speed", resume.rate);
      if (resume.muted) command("mute", true);
      command(resume.playing ? "play" : "pause");
      setBuffering(false);
      return;
    }

    if (readyApplied.current) {
      resumeRef.current = {
        time: nextTime,
        rate: nextRate,
        muted: nextMuted,
        playing: nextPlaying,
      };
    }
    onProgress?.({
      currentTime: nextTime,
      duration: nextDuration,
      ratio: nextDuration > 0 ? nextTime / nextDuration : 0,
      playing: nextPlaying,
    });
  }

  function togglePlay() {
    playScale.value = withSequence(
      withSpring(0.85, { damping: 12 }),
      withSpring(1, { damping: 10 }),
    );
    if (ended) {
      setEnded(false);
      setTime(0);
      command("seek", 0);
      command("play");
      setPlaying(true);
    } else {
      command(playing ? "pause" : "play");
      setPlaying((value) => !value);
    }
    showChrome();
  }

  function seekTo(next: number) {
    const clamped = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, next));
    command("seek", clamped);
    setTime(clamped);
    resumeRef.current.time = clamped;
  }

  function skip(dir: -1 | 1) {
    // The skip buttons are Touchables and already buzz once; no second haptic.
    seekTo(time + dir * SKIP);
    setSeekFlash(dir < 0 ? "left" : "right");
    if (seekFlashTimer.current) clearTimeout(seekFlashTimer.current);
    seekFlashTimer.current = setTimeout(() => setSeekFlash(null), 600);
    showChrome();
  }

  function selectSpeed(sp: (typeof SPEEDS)[number]) {
    haptic("selection");
    command("speed", sp);
    setRate(sp);
    resumeRef.current.rate = sp;
    setSpeedOpen(false);
    showChrome();
  }

  function shareLesson() {
    void Share.share(
      sharePayload({
        title: title || "Uniklife Learning",
        lines: [title || "Uniklife Learning", subtitle || null],
        url: shareUrl || src,
      }),
    );
    showChrome();
  }

  /*
   * The mini player's play/pause and seek need to reach this WebView the
   * same way they reach the native player: through the provider. There is
   * no persistent decoder for an embed — the bridge only exists while this
   * component is mounted — so this is real only for as long as the course
   * screen stays mounted underneath the mini player (tab-switching away,
   * not navigating back). Unregistering on unmount stops a stale controller
   * from answering for a video that is no longer there.
   */
  const { registerController, unregisterController } = usePlayer();
  useEffect(() => {
    registerController({
      play: () => {
        if (ended) {
          setEnded(false);
          setTime(0);
          command("seek", 0);
        }
        command("play");
        setPlaying(true);
      },
      pause: () => {
        command("pause");
        setPlaying(false);
      },
      togglePlay,
      seekTo,
    });
    return unregisterController;
    // togglePlay/seekTo close over `ended`/`playing`/`duration` and are
    // redefined each render — re-registering is cheap and keeps the
    // controller answering with the current state instead of a stale one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registerController, unregisterController, ended, playing, duration]);

  const progress = duration > 0 ? Math.max(0, Math.min(1, time / duration)) : 0;
  const padTop = fullscreen ? Math.max(insets.top, 14) : 12;
  const padBottom = fullscreen ? Math.max(insets.bottom, 16) : 10;

  return (
    <View style={[styles.fill, fullscreen && styles.fsFill]}>
      <WebView
        ref={webRef}
        source={{ html, baseUrl: "https://app.uniklife.com" }}
        style={styles.web}
        originWhitelist={["*"]}
        allowsFullscreenVideo={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        onMessage={(event) => {
          try {
            applyMessage(JSON.parse(event.nativeEvent.data) as EmbedMessage);
          } catch {
            // Ignore
          }
        }}
        onError={() => setBuffering(false)}
      />

      {posterUrl && buffering && time < 0.5 ? (
        <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}

      {chromeOn ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(180)}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <LinearGradient
            colors={["rgba(0,0,0,0.82)", "rgba(0,0,0,0.12)", "rgba(0,0,0,0.12)", "rgba(0,0,0,0.85)"]}
            locations={[0, 0.25, 0.65, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (chromeOn && playing) setChromeOn(false);
          else showChrome();
        }}
      />

      {seekFlash ? (
        <Animated.View
          entering={FadeIn.duration(80)}
          exiting={FadeOut.duration(200)}
          style={[
            styles.seekFlash,
            seekFlash === "left" ? styles.seekLeft : styles.seekRight,
          ]}
          pointerEvents="none"
        >
          {seekFlash === "left" ? (
            <SkipBack10 size={28} color="#fff" />
          ) : (
            <SkipForward10 size={28} color="#fff" />
          )}
          <Text style={styles.seekFlashText}>{seekFlash === "left" ? `-${SKIP}s` : `+${SKIP}s`}</Text>
        </Animated.View>
      ) : null}

      {buffering ? (
        <View style={styles.centerAbs} pointerEvents="none">
          <ActivityIndicator size="large" color={accent} />
        </View>
      ) : null}

      {ended ? (
        <Animated.View entering={FadeIn.duration(220)} style={styles.endCard}>
          <LinearGradient
            colors={["rgba(0,0,0,0.4)", "rgba(0,0,0,0.92)"]}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.endKicker}>Lesson Complete</Text>
          <Text style={styles.endTitle} numberOfLines={2}>
            {title || "Great job"}
          </Text>
          <View style={styles.endActions}>
            <Touchable
              style={styles.endSecondary}
              onPress={() => {
                setEnded(false);
                seekTo(0);
                command("play");
              }}
            >
              <RefreshCw size={17} color="#fff" strokeWidth={2.2} />
              <Text style={styles.endSecondaryText}>Replay</Text>
            </Touchable>
            {onNext && nextTitle ? (
              <Touchable
                style={[styles.endPrimary, { backgroundColor: accent }]}
                onPress={onNext}
                scaleTo={0.96}
                haptics="medium"
                accessibilityLabel="Play next lesson"
              >
                <Play size={16} color={accentInk} fill={accentInk} />
                <Text style={[styles.endPrimaryText, { color: accentInk }]} numberOfLines={1}>
                  Next · {nextTitle}
                </Text>
              </Touchable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      {chromeOn && !ended ? (
        <Animated.View
          entering={FadeIn.duration(140)}
          exiting={FadeOut.duration(160)}
          style={[styles.chrome, { paddingTop: padTop, paddingBottom: padBottom }]}
          pointerEvents="box-none"
        >
          {/* Top Bar */}
          <View style={styles.topChrome} pointerEvents="box-none">
            {fullscreen ? (
              <Touchable
                onPress={onToggleFullscreen}
                style={styles.frostedIconBtn}
                hitSlop={12}
                accessibilityLabel="Exit full screen"
              >
                <ChevronLeft size={22} color="#fff" strokeWidth={2.4} />
              </Touchable>
            ) : null}

            <View style={styles.topMeta}>
              {courseTitle ? (
                <Text style={styles.chromeCourse} numberOfLines={1}>
                  {courseTitle}
                </Text>
              ) : null}
              <View style={styles.chromeTitleRow}>
                {lessonIndex && totalLessons ? (
                  <View style={styles.lessonNumPill}>
                    <Text style={styles.lessonNumText}>
                      {lessonIndex}/{totalLessons}
                    </Text>
                  </View>
                ) : null}
                <Text style={styles.chromeTitle} numberOfLines={1}>
                  {title || "Lesson Video"}
                </Text>
              </View>
            </View>

            <View style={styles.topActionGroup}>
              <Touchable
                onPress={() => {
                  setSpeedOpen(true);
                  showChrome();
                }}
                style={[
                  styles.speedPill,
                  rate !== 1 && { backgroundColor: accent, borderColor: accent },
                ]}
                accessibilityLabel={`Speed ${rate}x`}
              >
                <Text style={[styles.speedPillText, rate !== 1 && { color: accentInk }]}>
                  {rate}x
                </Text>
              </Touchable>

              <Touchable
                onPress={shareLesson}
                style={styles.frostedIconBtn}
                hitSlop={8}
                accessibilityLabel="Share lesson"
              >
                <ShareIcon kind="media" size={17} color="#fff" />
              </Touchable>

              <Touchable
                onPress={onToggleFullscreen}
                style={styles.frostedIconBtn}
                hitSlop={8}
                accessibilityLabel={fullscreen ? "Exit full screen" : "Full screen"}
              >
                {fullscreen ? (
                  <FullscreenExit size={18} color="#fff" />
                ) : (
                  <FullscreenEnter size={18} color="#fff" />
                )}
              </Touchable>
            </View>
          </View>

          {/* Center Transport */}
          <View style={styles.centerRow} pointerEvents="box-none">
            <Touchable
              onPress={() => skip(-1)}
              style={styles.transportCircleBtn}
              scaleTo={0.88}
              accessibilityLabel="Rewind 10 seconds"
            >
              <SkipBack10 size={32} color="#fff" />
            </Touchable>

            <Touchable
              onPress={togglePlay}
              scaleTo={0.9}
              haptics="medium"
              accessibilityLabel={playing ? "Pause" : "Play"}
            >
              <Animated.View style={[styles.mainPlayOrb, playStyle]}>
                {playing ? (
                  <PauseSolid size={28} color="#fff" />
                ) : (
                  <View style={{ marginLeft: 2 }}>
                    <PlaySolid size={28} color="#fff" />
                  </View>
                )}
              </Animated.View>
            </Touchable>

            <Touchable
              onPress={() => skip(1)}
              style={styles.transportCircleBtn}
              scaleTo={0.88}
              accessibilityLabel="Fast forward 10 seconds"
            >
              <SkipForward10 size={32} color="#fff" />
            </Touchable>
          </View>

          {/* Bottom Bar */}
          <View style={styles.bottomChrome} pointerEvents="box-none">
            <Pressable
              style={styles.scrubContainer}
              onLayout={(event) => setTrackW(event.nativeEvent.layout.width)}
              onPress={(event) => {
                if (trackW > 0 && duration > 0) {
                  seekTo(
                    (Math.max(
                      0,
                      Math.min(1, event.nativeEvent.locationX / trackW),
                    ) || 0) * duration,
                  );
                }
                showChrome();
              }}
            >
              <View style={styles.scrubTrackBg}>
                <View
                  style={[
                    styles.scrubFill,
                    { width: `${progress * 100}%`, backgroundColor: accent },
                  ]}
                />
                <View
                  style={[
                    styles.scrubThumb,
                    {
                      left: `${progress * 100}%`,
                      backgroundColor: accent,
                    },
                  ]}
                />
              </View>
            </Pressable>

            <View style={styles.bottomBarRow} pointerEvents="box-none">
              <View style={styles.timeGroup}>
                <Touchable
                  onPress={() => {
                    const next = !muted;
                    command("mute", next);
                    setMuted(next);
                    resumeRef.current.muted = next;
                    showChrome();
                  }}
                  style={styles.muteBtn}
                  hitSlop={8}
                  accessibilityLabel={muted ? "Unmute" : "Mute"}
                >
                  {muted ? (
                    <VolumeOff size={19} color="#fff" />
                  ) : (
                    <VolumeHigh size={19} color="#fff" />
                  )}
                </Touchable>

                <Text style={styles.timeCurrent}>{fmt(time)}</Text>
                <Text style={styles.timeDivider}>/</Text>
                <Text style={styles.timeTotal}>{fmt(duration)}</Text>
              </View>

              <View style={styles.bottomRightGroup}>
                <View style={styles.qualityIndicator}>
                  <View style={[styles.liveDot, { backgroundColor: playing ? "#14406E" : "rgba(255,255,255,0.4)" }]} />
                  <Text style={styles.qualityLabel}>{playing ? "EMBED" : "PAUSED"}</Text>
                </View>
              </View>
            </View>
          </View>
        </Animated.View>
      ) : null}

      {/* Speed Sheet */}
      {speedOpen && !ended ? (
        <View style={styles.optionsLayer}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSpeedOpen(false)}
            accessibilityLabel="Close playback speed menu"
          />
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(140)}
            style={[styles.settingsPanel, { bottom: padBottom + 6 }]}
          >
            <View style={styles.settingsPanelHeader}>
              <Text style={styles.settingsPanelTitle}>Playback Speed</Text>
              <Touchable
                onPress={() => setSpeedOpen(false)}
                style={styles.settingsPanelClose}
                accessibilityLabel="Close"
              >
                <X size={18} color="#fff" strokeWidth={2.4} />
              </Touchable>
            </View>
            <View style={styles.settingsList}>
              {SPEEDS.map((sp) => {
                const selected = rate === sp;
                return (
                  <Touchable
                    key={sp}
                    onPress={() => selectSpeed(sp)}
                    style={[styles.settingsRow, selected && { backgroundColor: "rgba(255,255,255,0.12)" }]}
                    accessibilityRole="radio"
                    selected={selected}
                  >
                    <Text style={[styles.settingsRowText, selected && { color: accent, fontWeight: "800" }]}>
                      {sp === 1 ? "Normal (1.0x)" : `${sp}x`}
                    </Text>
                    {selected ? <Check size={18} color={accent} strokeWidth={2.6} /> : null}
                  </Touchable>
                );
              })}
            </View>
          </Animated.View>
        </View>
      ) : null}

      {!chromeOn && !ended && duration > 0 ? (
        <View style={styles.miniBar} pointerEvents="none">
          <View
            style={[
              styles.miniFill,
              { width: `${progress * 100}%`, backgroundColor: accent },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

function ProviderEmbedCinema({
  src,
  title,
  subtitle,
  courseTitle,
  lessonIndex,
  totalLessons,
  posterUrl,
  nextTitle,
  onEnded,
  onNext,
  fullscreen,
  onToggleFullscreen,
}: ShellProps & { fullscreen: boolean; onToggleFullscreen: () => void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const accent = colors.learn || "#14406E";
  const accentInk = onColor(accent);
  const [loading, setLoading] = useState(true);
  const [chromeOn, setChromeOn] = useState(true);
  const [ended, setEnded] = useState(false);
  // No load within 8s (Drive throttling a busy file, bad network) -> "Video is busy" + Retry, never a blank frame.
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showChrome = useCallback(() => {
    setChromeOn(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setChromeOn(false), HIDE_MS);
  }, []);

  useEffect(() => {
    setBusy(false);
    if (!loading) return;
    const t = setTimeout(() => setBusy(true), 8000);
    return () => clearTimeout(t);
  }, [src, attempt, loading]);

  useEffect(() => {
    setLoading(true);
    setEnded(false);
    showChrome();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const padTop = fullscreen ? Math.max(insets.top, 14) : 12;
  const padBottom = fullscreen ? Math.max(insets.bottom, 14) : 10;

  const embedSrc = useMemo(() => {
    try {
      const u = new URL(src);
      if (u.hostname.includes("youtube") || u.hostname.includes("youtu.be")) {
        u.searchParams.set("playsinline", "1");
        u.searchParams.set("rel", "0");
        u.searchParams.set("modestbranding", "1");
        u.searchParams.set("autoplay", "1");
      }
      return u.toString();
    } catch {
      return src;
    }
  }, [src]);

  return (
    <View style={[styles.fill, fullscreen && styles.fsFill]}>
      {posterUrl && loading ? (
        <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}

      <WebView
        key={`${embedSrc}#${attempt}`}
        source={{ uri: embedSrc }}
        style={styles.web}
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState={false}
        onLoadEnd={() => setLoading(false)}
        onError={() => setLoading(false)}
        injectedJavaScriptBeforeContentLoaded={`
          document.documentElement.style.background='#000';
          document.body && (document.body.style.background='#000');
          true;
        `}
      />

      {loading && !busy && (
        <View style={styles.centerAbs} pointerEvents="none">
          <ActivityIndicator size="large" color={accent} />
        </View>
      )}

      {loading && busy && (
        <View style={[styles.centerAbs, { backgroundColor: "rgba(0,0,0,0.78)" }]}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>Video is busy</Text>
          <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, marginTop: 4 }}>It is taking longer than usual to start.</Text>
          <Pressable
            onPress={() => {
              setBusy(false);
              setLoading(true);
              setAttempt((a) => a + 1);
            }}
            style={{ marginTop: 12, backgroundColor: "#fff", paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999 }}
          >
            <Text style={{ color: "#000", fontWeight: "800", fontSize: 12 }}>Retry</Text>
          </Pressable>
        </View>
      )}

      <Pressable style={styles.embedTapTop} onPress={showChrome} />

      {chromeOn && (
        <Animated.View
          entering={FadeIn.duration(140)}
          exiting={FadeOut.duration(160)}
          style={[styles.embedChrome, { paddingTop: padTop }]}
          pointerEvents="box-none"
        >
          <LinearGradient
            colors={["rgba(0,0,0,0.85)", "rgba(0,0,0,0)"]}
            style={styles.embedGrad}
            pointerEvents="none"
          />
          <View style={styles.topChrome}>
            {fullscreen ? (
              <Touchable
                onPress={onToggleFullscreen}
                style={styles.frostedIconBtn}
                hitSlop={12}
                scaleTo={0.88}
                accessibilityLabel="Exit full screen"
              >
                <ChevronDown size={22} color="#fff" strokeWidth={2.4} />
              </Touchable>
            ) : null}
            <View style={styles.topMeta}>
              {courseTitle ? (
                <Text style={styles.chromeCourse} numberOfLines={1}>
                  {courseTitle}
                </Text>
              ) : null}
              <View style={styles.chromeTitleRow}>
                {lessonIndex && totalLessons ? (
                  <View style={styles.lessonNumPill}>
                    <Text style={styles.lessonNumText}>
                      {lessonIndex}/{totalLessons}
                    </Text>
                  </View>
                ) : null}
                <Text style={styles.chromeTitle} numberOfLines={1}>
                  {title || "Lesson Video"}
                </Text>
              </View>
            </View>
            <Touchable
              onPress={onToggleFullscreen}
              style={styles.frostedIconBtn}
              hitSlop={12}
              scaleTo={0.88}
              accessibilityLabel="Toggle full screen"
            >
              {fullscreen ? (
                <FullscreenExit size={18} color="#fff" />
              ) : (
                <FullscreenEnter size={18} color="#fff" />
              )}
            </Touchable>
          </View>
        </Animated.View>
      )}

      {chromeOn && (
        <Animated.View
          entering={FadeIn.duration(140)}
          exiting={FadeOut.duration(160)}
          style={[styles.embedBottom, { paddingBottom: padBottom }]}
          pointerEvents="box-none"
        >
          <LinearGradient
            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.8)"]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={styles.embedBottomRow}>
            <Text style={styles.embedHint}>Tap video for full controls</Text>
            <Touchable
              style={[styles.fsPill, { backgroundColor: accent }]}
              onPress={onToggleFullscreen}
            >
              {fullscreen ? (
                <FullscreenExit size={16} color={accentInk} />
              ) : (
                <FullscreenEnter size={16} color={accentInk} />
              )}
              <Text style={[styles.fsPillText, { color: accentInk }]}>
                {fullscreen ? "Exit Full" : "Full View"}
              </Text>
            </Touchable>
          </View>
        </Animated.View>
      )}

      {ended && nextTitle && onNext ? (
        <View style={styles.endCard}>
          <Text style={styles.endKicker}>Up next</Text>
          <Text style={styles.endTitle}>{nextTitle}</Text>
          <Touchable
            style={[styles.endPrimary, { backgroundColor: accent }]}
            onPress={onNext}
            scaleTo={0.96}
            haptics="medium"
            accessibilityLabel="Play next lesson"
          >
            <Play size={16} color={accentInk} fill={accentInk} />
            <Text style={[styles.endPrimaryText, { color: accentInk }]}>
              Play next
            </Text>
          </Touchable>
        </View>
      ) : null}
    </View>
  );
}

function EmptyStage({
  message,
  icon,
  actionLabel,
  onAction,
}: {
  message: string;
  icon: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.emptyInner}>
      <View style={styles.emptyOrb}>
        <AppIcon name={icon} size={28} color="rgba(255,255,255,0.85)" strokeWidth={1.8} />
      </View>
      <Text style={styles.emptyText}>{message}</Text>
      {actionLabel && onAction ? (
        <Touchable style={styles.openBtn} onPress={onAction} scaleTo={0.95} haptics="medium" accessibilityLabel={actionLabel}>
          <Text style={styles.openBtnText}>{actionLabel}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = sheet({
  stage: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#000",
    overflow: "hidden",
    borderRadius: 16,
  },
  stageHidden: {
    opacity: 0,
  },
  stagePlaceholder: {
    flex: 1,
    backgroundColor: "#000",
  },
  fill: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "#000",
  },
  fsRootFill: { flex: 1, backgroundColor: "#000" },
  fsRoot: {
    flex: 1,
    backgroundColor: "#000",
  },
  fsFill: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  web: {
    flex: 1,
    backgroundColor: "#000",
  },


  seekFlash: {
    position: "absolute",
    top: "38%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.72)",
    width: 72,
    height: 72,
    borderRadius: 36,
    gap: 2,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.35)",
    boxShadow: shadow(0, 8, 20, "#000", 0.5),
  },
  seekLeft: { left: "14%" },
  seekRight: { right: "14%" },
  seekFlashText: { color: "#fff", fontSize: 11.5, fontWeight: "900", letterSpacing: -0.2 },





  centerAbs: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  secureErrorScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  secureErrorText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
    paddingHorizontal: 28,
    lineHeight: 21,
  },

  chrome: {
    ...StyleSheet.absoluteFill,
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  topChrome: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  topMeta: { flex: 1, minWidth: 0 },
  chromeCourse: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  chromeTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  lessonNumPill: {
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  lessonNumText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  chromeTitle: {
    flex: 1,
    color: "#fff",
    fontSize: 13.5,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  topActionGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  frostedIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  speedPill: {
    paddingHorizontal: 8,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  speedPillText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },

  centerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
  },
  transportCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  transportNumber: {
    position: "absolute",
    color: "#fff",
    fontSize: 9,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  mainPlayOrb: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.32)",
  },

  bottomChrome: {
    gap: 1,
  },
  scrubContainer: {
    height: 30,
    justifyContent: "center",
    position: "relative",
  },
  scrubTrackBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.25)",
    overflow: "visible",
  },
  scrubFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
  },
  scrubThumb: {
    position: "absolute",
    top: -5,
    marginLeft: -7,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#fff",
    boxShadow: shadow(0, 2, 6, "#000", 0.6),
  },

  bottomBarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 1,
  },
  timeGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  muteBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  timeCurrent: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  timeDivider: {
    color: "rgba(255,255,255,0.4)",
    fontSize: 12,
    fontWeight: "600",
  },
  timeTotal: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  bottomRightGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  qualityIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  qualityLabel: {
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },

  optionsLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  settingsPanel: {
    position: "absolute",
    left: 12,
    right: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    boxShadow: shadow(0, 16, 36, "#000", 0.65),
    gap: 12,
  },
  settingsPanelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  settingsPanelTitle: {
    color: "#fff",
    fontSize: 14.5,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  settingsPanelClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  settingsList: {
    gap: 3,
  },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  settingsRowText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },

  miniBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  miniFill: {
    height: "100%",
  },

  endCard: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
    zIndex: 40,
  },
  endKicker: {
    color: "#14406E",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  endTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: -0.4,
    maxWidth: 320,
  },
  endActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  endPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
  },
  endPrimaryText: { color: "#0F172A", fontWeight: "800", fontSize: 13.5 },
  endSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
  },
  endSecondaryText: { color: "#fff", fontWeight: "700", fontSize: 13.5 },

  embedTapTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 48,
  },
  embedChrome: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingBottom: 28,
  },
  embedGrad: {
    ...StyleSheet.absoluteFill,
  },
  embedBottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingTop: 28,
  },
  embedBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  embedHint: {
    flex: 1,
    color: "rgba(255,255,255,0.65)",
    fontSize: 11,
    fontWeight: "600",
  },
  fsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  fsPillText: { color: "#0F172A", fontWeight: "800", fontSize: 12 },

  emptyInner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
  },
  emptyOrb: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyText: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 13.5,
    fontWeight: "700",
    textAlign: "center",
  },
  openBtn: {
    marginTop: 6,
    backgroundColor: "#fff",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  openBtnText: { color: "#0F172A", fontWeight: "800", fontSize: 13.5 },
});
