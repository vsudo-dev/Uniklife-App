import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { ShareIcon } from "@/components/ui/share-icon";
import { Touchable } from "@/components/ui/press";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { dialog, toastError, toastInfo } from "@/lib/feedback";
import { sharePayload } from "@/lib/share-links";
import { haptic } from "@/lib/haptics";
import { shadow } from "@/lib/shadow";
import { gradientFor, onColor } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";
import {
  interactiveLearningEmbed,
  learningEmbedDocument,
  type InteractiveLearningEmbed,
} from "@/lib/learning-embed";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as ScreenOrientation from "expo-screen-orientation";
import {
  isPictureInPictureSupported,
  useVideoPlayer,
  VideoView,
  type VideoPlayer,
} from "expo-video";
import { WebView } from "react-native-webview";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from "react-native-reanimated";
import {
  AppIcon,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  RefreshCw,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronDown,
  X,
  CheckCircle2,
  Rewind,
  FastForward,
  Subtitles,
  Layers,
} from "@/components/ui/app-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  detectVideoProvider,
  resolvePlayback,
  type VideoProvider,
} from "@/lib/lms";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const SKIP = 10;
const HIDE_MS = 4000;

/** Full view = landscape cinema (YouTube / Netflix style). */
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
  provider?: VideoProvider | null;
  title?: string;
  subtitle?: string;
  posterUrl?: string;
  /** Next lesson title for end card */
  nextTitle?: string;
  onEnded?: () => void;
  onNext?: () => void;
  onProgress?: (p: { currentTime: number; duration: number; ratio: number; playing: boolean }) => void;
  startAt?: number;
  autoplay?: boolean;
  /**
   * Public page URL for the Share action.
   *
   * Without it, Share sent the raw video file URL — a media file serves no Open
   * Graph metadata, so it could never render a preview card.
   */
  shareUrl?: string;
};

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Cinema-grade lesson player — Netflix / YouTube density. */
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
    return (
      <CinemaShell {...props} mode="native" src={resolved.src} />
    );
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
  const [fullscreen, setFullscreen] = useState(false);
  const { width, height } = useWindowDimensions();
  const embedResume = useRef<EmbedResumeState>({
    time: props.startAt || 0,
    rate: 1,
    muted: false,
    playing: props.autoplay !== false,
  });
  // After landscape lock, the long edge is width
  const landscape = width > height;

  // ── Persistent native player ────────────────────────────────────────────
  // Created HERE (CinemaShell never unmounts) rather than inside NativeCinema,
  // which moves between the inline stage and the fullscreen <Modal> and would
  // otherwise remount — recreating the player and restarting from 0 on every
  // small↔full toggle. With one persistent player, the VideoView simply
  // re-attaches and playback continues seamlessly (PiP included).
  const mediaSource = useMemo(
    () => ({
      uri: props.src,
      metadata: {
        title: props.title || "Unikbiz Learning",
        artist: props.subtitle || "Unikbiz",
        artwork: props.posterUrl,
      },
    }),
    [props.src, props.title, props.subtitle, props.posterUrl],
  );
  const nativePlayer = useVideoPlayer(
    props.mode === "native" ? mediaSource : null,
    (p) => {
      p.loop = false;
      p.timeUpdateEventInterval = 0.25;
      p.preservesPitch = true;
      p.staysActiveInBackground = true;
      p.showNowPlayingNotification = true;
      p.audioMixingMode = "doNotMix";
      if (props.mode === "native") {
        if (props.startAt && props.startAt > 0) p.currentTime = props.startAt;
        if (props.autoplay !== false) p.play();
      }
    },
  );

  const openFullscreen = useCallback(() => {
    setFullscreen(true);
    void enterLandscapeFullscreen();
  }, []);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    void exitLandscapeFullscreen();
  }, []);

  // Lock landscape while FS is open; always restore portrait on unmount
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

  const player =
    props.mode === "native" ? (
      <NativeCinema
        {...props}
        player={nativePlayer}
        fullscreen={fullscreen}
        onToggleFullscreen={fullscreen ? closeFullscreen : openFullscreen}
      />
    ) : (
      <EmbedCinema
        {...props}
        resumeRef={embedResume}
        fullscreen={fullscreen}
        onToggleFullscreen={fullscreen ? closeFullscreen : openFullscreen}
      />
    );

  return (
    <>
      {/* Keep stage height in portrait so the feed layout doesn't jump */}
      <View style={[styles.stage, fullscreen && styles.stageHidden]} pointerEvents={fullscreen ? "none" : "auto"}>
        {!fullscreen ? player : <View style={styles.stagePlaceholder} />}
      </View>

      <Modal
        visible={fullscreen}
        animationType="fade"
        presentationStyle="fullScreen"
        supportedOrientations={["landscape", "landscape-left", "landscape-right"]}
        statusBarTranslucent
        onRequestClose={closeFullscreen}
      >
        <StatusBar hidden />
        <View
          style={[
            styles.fsRoot,
            landscape
              ? { width, height }
              : { width: Math.max(width, height), height: Math.min(width, height) },
          ]}
        >
          {player}
        </View>
      </Modal>
    </>
  );
}

/* ───────────────────────── Native MP4 / HLS ───────────────────────── */

function NativeCinema({
  src,
  title,
  subtitle,
  nextTitle,
  onEnded,
  onNext,
  onProgress,
  fullscreen,
  onToggleFullscreen,
  player,
  posterUrl,
  shareUrl,
}: ShellProps & {
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Owned by CinemaShell so it survives the inline↔fullscreen remount. */
  player: VideoPlayer;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const videoRef = useRef<VideoView>(null);
  const accent = colors.learn;
  const accentInk = onColor(accent);
  const accentGradient = gradientFor(accent);

  // Seed from the persistent player so a fullscreen remount resumes mid-video
  // instead of flashing 0:00 / a spinner.
  const [playing, setPlaying] = useState(() => player.playing);
  const [muted, setMuted] = useState(() => player.muted);
  const [time, setTime] = useState(() => player.currentTime || 0);
  const [duration, setDuration] = useState(() => player.duration || 0);
  const [rate, setRate] = useState(() => player.playbackRate || 1);
  const [buffering, setBuffering] = useState(() => player.status === "loading");
  const [chromeOn, setChromeOn] = useState(true);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [pipSupported] = useState(() => {
    try {
      return Platform.OS !== "web" && isPictureInPictureSupported();
    } catch {
      return false;
    }
  });
  const [ended, setEnded] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubT, setScrubT] = useState(0);
  const [trackW, setTrackW] = useState(0);
  const [seekFlash, setSeekFlash] = useState<"left" | "right" | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef<{ side: "left" | "right"; at: number } | null>(null);
  const playScale = useSharedValue(1);

  const playStyle = useAnimatedStyle(() => ({
    transform: [{ scale: playScale.value }],
  }));

  const bumpPlay = useCallback(() => {
    playScale.value = withSequence(
      withSpring(0.88, { damping: 14 }),
      withSpring(1, { damping: 12 }),
    );
  }, [playScale]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (playing && !scrubbing && !speedOpen) setChromeOn(false);
    }, HIDE_MS);
  }, [playing, scrubbing, speedOpen]);

  const showChrome = useCallback(() => {
    setChromeOn(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    const subs = [
      player.addListener("playingChange", ({ isPlaying }) => {
        setPlaying(isPlaying);
        setBuffering(false);
      }),
      player.addListener("timeUpdate", ({ currentTime }) => {
        if (!scrubbing) setTime(currentTime);
        const d = player.duration || 0;
        if (d > 0) setDuration(d);
        onProgress?.({
          currentTime,
          duration: d,
          ratio: d > 0 ? currentTime / d : 0,
          playing: player.playing,
        });
      }),
      player.addListener("statusChange", ({ status }) => {
        setBuffering(status === "loading");
        if (status === "readyToPlay") setBuffering(false);
      }),
      player.addListener("playToEnd", () => {
        setEnded(true);
        setPlaying(false);
        setChromeOn(true);
        onEnded?.();
      }),
    ];
    return () => {
      for (const s of subs) s.remove();
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (seekFlashTimer.current) clearTimeout(seekFlashTimer.current);
    };
  }, [player, scrubbing, onEnded, onProgress]);

  useEffect(() => {
    // A new lesson gives CinemaShell a fresh player (currentTime 0), so we don't
    // zero time/duration here — that would also fire on the harmless fullscreen
    // remount and flash 0:00. State is seeded from the player instead.
    setEnded(false);
    showChrome();
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (playing && !scrubbing && !speedOpen) scheduleHide();
    else {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setChromeOn(true);
    }
  }, [playing, scrubbing, speedOpen, scheduleHide]);

  function togglePlay() {
    bumpPlay();
    if (ended) {
      player.currentTime = 0;
      setEnded(false);
      player.play();
      return;
    }
    if (player.playing) player.pause();
    else player.play();
    showChrome();
  }

  function skip(dir: -1 | 1) {
    haptic("light");
    const d = player.duration || duration;
    const next = Math.max(0, Math.min(d || Number.MAX_SAFE_INTEGER, player.currentTime + dir * SKIP));
    player.currentTime = next;
    setTime(next);
    setSeekFlash(dir < 0 ? "left" : "right");
    if (seekFlashTimer.current) clearTimeout(seekFlashTimer.current);
    seekFlashTimer.current = setTimeout(() => setSeekFlash(null), 560);
    showChrome();
  }

  function selectSpeed(sp: (typeof SPEEDS)[number]) {
    haptic("selection");
    player.playbackRate = sp;
    setRate(sp);
    setSpeedOpen(false);
    showChrome();
  }

  async function togglePictureInPicture() {
    if (!pipSupported) {
      await dialog({
        title: "Picture in Picture unavailable",
        message:
          "PiP needs Android 8 or newer, or a supported iPhone/iPad, and must be tested in the newly rebuilt app rather than Expo Go.",
        tone: "info",
      });
      return;
    }
    if (!videoRef.current) {
      toastInfo("Player not ready", "Start the video, then try PiP again.");
      return;
    }
    try {
      if (pipActive) await videoRef.current.stopPictureInPicture();
      else await videoRef.current.startPictureInPicture();
    } catch (error) {
      toastError(
        "Couldn’t start Picture in Picture",
        error instanceof Error
          ? error.message
          : "Check that PiP is allowed for Unikbiz in system settings.",
      );
    }
    showChrome();
  }

  function shareLesson() {
    // Prefer the course page — it serves Open Graph metadata. The raw media URL
    // (the previous behaviour) is a video file and can never render a card.
    void Share.share(
      sharePayload({
        title: title || "Unikbiz Learning",
        lines: [title || "Unikbiz Learning", subtitle || null],
        url: shareUrl || src,
      }),
    );
    showChrome();
  }

  function toggleCaptions() {
    const tracks = player.availableSubtitleTracks;
    if (captionsOn) {
      player.subtitleTrack = null;
      setCaptionsOn(false);
    } else if (tracks.length > 0) {
      player.subtitleTrack = tracks.find((track) => track.isDefault) ?? tracks[0];
      setCaptionsOn(true);
    }
    showChrome();
  }

  function onZoneTap(side: "left" | "right") {
    const now = Date.now();
    const prev = lastTap.current;
    if (prev && prev.side === side && now - prev.at < 280) {
      skip(side === "left" ? -1 : 1);
      lastTap.current = null;
      return;
    }
    lastTap.current = { side, at: now };
    // single tap toggles chrome / play on center handled separately
    if (chromeOn && playing) setChromeOn(false);
    else showChrome();
  }

  function seekToRatio(r: number) {
    const d = player.duration || duration;
    if (d <= 0) return;
    const t = Math.max(0, Math.min(d, r * d));
    player.currentTime = t;
    setTime(t);
  }

  function onTrackLayout(e: LayoutChangeEvent) {
    setTrackW(e.nativeEvent.layout.width);
  }

  function onTrackPress(x: number) {
    if (trackW <= 0) return;
    seekToRatio(Math.max(0, Math.min(1, x / trackW)));
    showChrome();
  }

  const displayT = scrubbing ? scrubT : time;
  const progress = duration > 0 ? Math.max(0, Math.min(1, displayT / duration)) : 0;

  const padTop = fullscreen ? Math.max(insets.top, 12) : 10;
  const padBottom = fullscreen ? Math.max(insets.bottom, 16) : 12;

  return (
    <View style={[styles.fill, fullscreen && styles.fsFill]}>
      {/* Video surface */}
      <VideoView
        ref={videoRef}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit={fullscreen ? "contain" : "cover"}
        nativeControls={false}
        fullscreenOptions={{ enable: false }}
        allowsPictureInPicture
        startsPictureInPictureAutomatically
        onPictureInPictureStart={() => setPipActive(true)}
        onPictureInPictureStop={() => setPipActive(false)}
      />

      {/* Poster while buffering at start */}
      {buffering && posterUrl && time < 0.5 ? (
        <Image
          source={{ uri: posterUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      ) : null}

      {/* Dim scrim when chrome on */}
      {chromeOn && (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(180)}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <LinearGradient
            colors={["rgba(0,0,0,0.72)", "transparent", "transparent", "rgba(0,0,0,0.78)"]}
            locations={[0, 0.28, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}

      {/* Tap zones — double-tap seek like YouTube */}
      <View style={styles.zones} pointerEvents="box-none">
        <Pressable style={styles.zone} onPress={() => onZoneTap("left")} />
        <Pressable style={styles.zoneCenter} onPress={togglePlay} />
        <Pressable style={styles.zone} onPress={() => onZoneTap("right")} />
      </View>

      {/* Seek flash */}
      {seekFlash && (
        <Animated.View
          entering={FadeIn.duration(80)}
          exiting={FadeOut.duration(200)}
          style={[
            styles.seekFlash,
            { borderColor: accent },
            seekFlash === "left" ? styles.seekLeft : styles.seekRight,
          ]}
          pointerEvents="none"
        >
          {seekFlash === "left" ? (
            <Rewind size={28} color="#fff" fill="#fff" />
          ) : (
            <FastForward size={28} color="#fff" fill="#fff" />
          )}
          <Text style={styles.seekFlashText}>{SKIP}s</Text>
        </Animated.View>
      )}

      {/* Buffering */}
      {buffering && (
        <View style={styles.centerAbs} pointerEvents="none">
          <ActivityIndicator size="large" color={accent} />
        </View>
      )}

      {/* End card — Netflix up next */}
      {ended && (
        <Animated.View entering={FadeIn.duration(220)} style={styles.endCard}>
          <LinearGradient
            colors={["rgba(0,0,0,0.2)", "rgba(0,0,0,0.88)"]}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.endKicker}>Lesson complete</Text>
          <Text style={styles.endTitle} numberOfLines={2}>
            {title || "Great work"}
          </Text>
          <View style={styles.endActions}>
            <Touchable
              style={styles.endSecondary}
              onPress={() => {
                player.currentTime = 0;
                setEnded(false);
                player.play();
              }}
            >
              <RefreshCw size={18} color="#fff" strokeWidth={2.2} />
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
                <Text
                  style={[styles.endPrimaryText, { color: accentInk }]}
                  numberOfLines={1}
                >
                  Next · {nextTitle}
                </Text>
              </Touchable>
            ) : null}
          </View>
        </Animated.View>
      )}

      {/* Chrome overlay */}
      {chromeOn && !ended && (
        <Animated.View
          entering={FadeIn.duration(140)}
          exiting={FadeOut.duration(160)}
          style={[styles.chrome, { paddingTop: padTop, paddingBottom: padBottom }]}
          pointerEvents="box-none"
        >
          {/* Top bar */}
          <View style={styles.topChrome} pointerEvents="box-none">
            {fullscreen ? (
              <Touchable onPress={onToggleFullscreen} style={styles.brandMark} hitSlop={12} scaleTo={0.86} accessibilityLabel="Toggle full screen">
                <ChevronLeft size={23} color="#fff" strokeWidth={2.4} />
              </Touchable>
            ) : (
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>U</Text>
              </View>
            )}
            <View style={styles.topMeta}>
              {title ? (
                <Text style={styles.chromeTitle} numberOfLines={1}>
                  {title}
                </Text>
              ) : null}
              {subtitle ? (
                <Text style={styles.chromeSub} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <View style={styles.statusPill}>
              <View
                style={[
                  styles.statusDot,
                  playing ? { backgroundColor: accent } : styles.statusDotPaused,
                ]}
              />
              <Text style={styles.statusText}>{playing ? "Playing" : "Paused"}</Text>
            </View>
          </View>

          {/* Center transport */}
          <View style={styles.centerRow} pointerEvents="box-none">
            <Touchable
              onPress={() => skip(-1)}
              style={styles.seekControl}
              scaleTo={0.88}
              accessibilityLabel="Go back 10 seconds"
            >
              <View style={styles.seekGlyph}>
                <RotateCcw size={36} color="#fff" strokeWidth={1.8} />
                <Text style={styles.seekNumber}>{SKIP}</Text>
              </View>
              <Text style={styles.seekCaption}>Back</Text>
            </Touchable>

            <Touchable onPress={togglePlay} scaleTo={0.9} haptics="medium" accessibilityLabel="Play or pause">
              <Animated.View style={[styles.playOrb, playStyle]}>
                <LinearGradient
                  colors={accentGradient}
                  start={{ x: 0.15, y: 0 }}
                  end={{ x: 0.9, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                {playing ? (
                  <Pause size={31} color={accentInk} fill={accentInk} />
                ) : (
                  <Play size={31} color={accentInk} fill={accentInk} style={{ marginLeft: 3 }} />
                )}
              </Animated.View>
            </Touchable>

            <Touchable
              onPress={() => skip(1)}
              style={styles.seekControl}
              scaleTo={0.88}
              accessibilityLabel="Go forward 10 seconds"
            >
              <View style={styles.seekGlyph}>
                <RotateCw size={36} color="#fff" strokeWidth={1.8} />
                <Text style={styles.seekNumber}>{SKIP}</Text>
              </View>
              <Text style={styles.seekCaption}>Forward</Text>
            </Touchable>
          </View>

          {/* Bottom: scrubber + tools */}
          <View style={styles.bottomChrome} pointerEvents="box-none">
            <View style={styles.timeRow}>
              <Text style={styles.timeText}>{fmt(displayT)}</Text>
              <Text style={styles.timeSep}>/</Text>
              <Text style={styles.timeTextMuted}>{fmt(duration)}</Text>
              <View style={styles.timeSpacer} />
              {rate !== 1 ? (
                <Text style={[styles.activeRate, { color: accent }]}>
                  {rate}x speed
                </Text>
              ) : null}
            </View>

            <Pressable
              style={styles.scrubWrap}
              onLayout={onTrackLayout}
              onPress={(e) => onTrackPress(e.nativeEvent.locationX)}
            >
              <View style={styles.scrubTrack}>
                <View
                  style={[
                    styles.scrubFill,
                    { width: `${progress * 100}%`, backgroundColor: accent },
                  ]}
                />
                <View
                  style={[
                    styles.scrubThumb,
                    { left: `${progress * 100}%`, backgroundColor: accent },
                  ]}
                />
              </View>
              {/* Drag overlay — horizontal pan via move */}
              <View
                style={StyleSheet.absoluteFill}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  setScrubbing(true);
                  const x = e.nativeEvent.locationX;
                  const r = trackW > 0 ? Math.max(0, Math.min(1, x / trackW)) : 0;
                  setScrubT(r * (duration || 0));
                }}
                onResponderMove={(e) => {
                  const x = e.nativeEvent.locationX;
                  const r = trackW > 0 ? Math.max(0, Math.min(1, x / trackW)) : 0;
                  setScrubT(r * (duration || 0));
                }}
                onResponderRelease={(e) => {
                  const x = e.nativeEvent.locationX;
                  const r = trackW > 0 ? Math.max(0, Math.min(1, x / trackW)) : 0;
                  seekToRatio(r);
                  setScrubbing(false);
                  showChrome();
                }}
              />
            </Pressable>

            <View style={styles.controlDock}>
              <View style={styles.transportDock}>
                <Touchable
                  onPress={() => {
                    player.muted = !player.muted;
                    setMuted(player.muted);
                    showChrome();
                  }}
                  style={styles.dockButton}
                  hitSlop={8}
                >
                  {muted ? (
                    <VolumeX size={21} color="#fff" strokeWidth={2} />
                  ) : (
                    <Volume2 size={21} color="#fff" strokeWidth={2} />
                  )}
                </Touchable>
                <View style={styles.remainingPill}>
                  <Text style={styles.remainingText}>-{fmt(Math.max(0, duration - displayT))}</Text>
                </View>
              </View>

              <View style={styles.toolRow}>
                <Touchable onPress={shareLesson} style={styles.toolBtn} hitSlop={10} scaleTo={0.86} accessibilityLabel="Share lesson">
                  <ShareIcon kind="media" size={21} color="#fff" />
                </Touchable>

                <Touchable
                  onPress={() => {
                    setSpeedOpen((v) => !v);
                    showChrome();
                  }}
                  style={[
                    styles.speedButton,
                    speedOpen && { backgroundColor: accent, borderColor: accent },
                  ]}
                  accessibilityLabel={`Playback speed ${rate}x`}
                >
                  <Text
                    style={[
                      styles.speedButtonText,
                      speedOpen && { color: accentInk },
                    ]}
                  >
                    {rate}x
                  </Text>
                </Touchable>

              {player.availableSubtitleTracks.length > 0 ? (
                <Touchable
                  onPress={toggleCaptions}
                  style={[styles.toolBtn, captionsOn && styles.toolBtnOn]}
                  haptics="selection"
                  selected={captionsOn}
                  scaleTo={0.86}
                  accessibilityRole="button"
                  accessibilityLabel={captionsOn ? "Turn captions off" : "Turn captions on"}
                >
                  <Subtitles size={20} color="#fff" strokeWidth={2} />
                </Touchable>
              ) : null}

              {Platform.OS !== "web" ? (
                <Touchable
                  onPress={() => void togglePictureInPicture()}
                  style={[styles.toolBtn, pipActive && styles.toolBtnOn, !pipSupported && styles.toolBtnDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel="Picture in Picture"
                >
                  <Layers size={20} color="#fff" strokeWidth={2} />
                </Touchable>
              ) : null}

              <Touchable onPress={onToggleFullscreen} style={styles.toolBtn} hitSlop={10} scaleTo={0.86} accessibilityLabel="Toggle full screen">
                {fullscreen ? (
                  <Minimize2 size={20} color="#fff" strokeWidth={2} />
                ) : (
                  <Maximize2 size={20} color="#fff" strokeWidth={2} />
                )}
              </Touchable>
              </View>
            </View>

          </View>
        </Animated.View>
      )}

      {/* Playback speed sheet */}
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
            style={[styles.speedPanel, { bottom: padBottom + 4 }]}
          >
            <View style={styles.speedPanelHeader}>
              <View style={styles.speedPanelHeading}>
                <Text style={styles.speedPanelTitle}>Playback speed</Text>
                <Text style={styles.speedPanelSub}>
                  Choose how quickly this lesson plays
                </Text>
              </View>
              <Touchable
                onPress={() => setSpeedOpen(false)}
                style={styles.speedPanelClose}
                accessibilityLabel="Close playback speed menu"
              >
                <X size={20} color="#fff" strokeWidth={2.4} />
              </Touchable>
            </View>
            <View style={styles.speedGrid}>
              {SPEEDS.map((sp) => {
                const selected = rate === sp;
                return (
                  <Touchable
                    key={sp}
                    onPress={() => selectSpeed(sp)}
                    style={[
                      styles.speedChoice,
                      selected && {
                        backgroundColor: accent,
                        borderColor: accent,
                      },
                    ]}
                    accessibilityRole="radio"
                    selected={selected}
                    accessibilityLabel={`${sp} times playback speed${sp === 1 ? ", normal" : ""}`}
                  >
                    <Text
                      style={[
                        styles.speedChoiceText,
                        selected && { color: accentInk },
                      ]}
                    >
                      {sp}x
                    </Text>
                    {sp === 1 ? (
                      <Text
                        style={[
                          styles.speedChoiceHint,
                          selected && { color: accentInk },
                        ]}
                      >
                        Normal
                      </Text>
                    ) : null}
                  </Touchable>
                );
              })}
            </View>
          </Animated.View>
        </View>
      ) : null}

      {/* Thin progress when chrome is hidden */}
      {!chromeOn && !ended && duration > 0 && (
        <View style={styles.miniBar} pointerEvents="none">
          <View
            style={[
              styles.miniFill,
              { width: `${progress * 100}%`, backgroundColor: accent },
            ]}
          />
        </View>
      )}
    </View>
  );
}

/* ───────────────────────── Embed (YT / Vimeo / Drive) ───────────────────────── */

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
  const accent = colors.learn;
  const accentInk = onColor(accent);
  const accentGradient = gradientFor(accent);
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
    [embed.kind, embed.id],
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
      withSpring(0.88, { damping: 14 }),
      withSpring(1, { damping: 12 }),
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
    const clamped = Math.max(
      0,
      Math.min(duration || Number.MAX_SAFE_INTEGER, next),
    );
    command("seek", clamped);
    setTime(clamped);
    resumeRef.current.time = clamped;
  }

  function skip(dir: -1 | 1) {
    haptic("light");
    seekTo(time + dir * SKIP);
    setSeekFlash(dir < 0 ? "left" : "right");
    if (seekFlashTimer.current) clearTimeout(seekFlashTimer.current);
    seekFlashTimer.current = setTimeout(() => setSeekFlash(null), 560);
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
        title: title || "Unikbiz Learning",
        lines: [title || "Unikbiz Learning", subtitle || null],
        url: shareUrl || src,
      }),
    );
    showChrome();
  }

  const progress =
    duration > 0 ? Math.max(0, Math.min(1, time / duration)) : 0;
  const padTop = fullscreen ? Math.max(insets.top, 12) : 10;
  const padBottom = fullscreen ? Math.max(insets.bottom, 16) : 12;

  return (
    <View style={[styles.fill, fullscreen && styles.fsFill]}>
      <WebView
        ref={webRef}
        source={{ html, baseUrl: "https://unikbiz.com" }}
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
            // Ignore messages outside the Unikbiz playback bridge.
          }
        }}
        onError={() => setBuffering(false)}
      />

      {posterUrl && buffering && time < 0.5 ? (
        <Image
          source={{ uri: posterUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      ) : null}

      {chromeOn ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(180)}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <LinearGradient
            colors={[
              "rgba(0,0,0,0.72)",
              "transparent",
              "transparent",
              "rgba(0,0,0,0.82)",
            ]}
            locations={[0, 0.28, 0.55, 1]}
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
            { borderColor: accent },
            seekFlash === "left" ? styles.seekLeft : styles.seekRight,
          ]}
          pointerEvents="none"
        >
          {seekFlash === "left" ? (
            <Rewind size={28} color="#fff" fill="#fff" />
          ) : (
            <FastForward size={28} color="#fff" fill="#fff" />
          )}
          <Text style={styles.seekFlashText}>{SKIP}s</Text>
        </Animated.View>
      ) : null}

      {buffering ? (
        <View style={styles.centerAbs} pointerEvents="none">
          <ActivityIndicator size="large" color={accent} />
          <Text style={styles.loadingLabel}>Loading player...</Text>
        </View>
      ) : null}

      {ended ? (
        <Animated.View entering={FadeIn.duration(220)} style={styles.endCard}>
          <LinearGradient
            colors={["rgba(0,0,0,0.2)", "rgba(0,0,0,0.9)"]}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.endKicker}>Lesson complete</Text>
          <Text style={styles.endTitle} numberOfLines={2}>
            {title || "Great work"}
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
              <RefreshCw size={18} color="#fff" strokeWidth={2.2} />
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
                <Text
                  style={[styles.endPrimaryText, { color: accentInk }]}
                  numberOfLines={1}
                >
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
          style={[
            styles.chrome,
            { paddingTop: padTop, paddingBottom: padBottom },
          ]}
          pointerEvents="box-none"
        >
          <View style={styles.topChrome}>
            {fullscreen ? (
              <Touchable
                onPress={onToggleFullscreen}
                style={styles.brandMark}
                hitSlop={12}
                accessibilityLabel="Exit full screen"
              >
                <ChevronLeft size={23} color="#fff" strokeWidth={2.4} />
              </Touchable>
            ) : (
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>U</Text>
              </View>
            )}
            <View style={styles.topMeta}>
              {title ? (
                <Text style={styles.chromeTitle} numberOfLines={1}>
                  {title}
                </Text>
              ) : null}
              {subtitle ? (
                <Text style={styles.chromeSub} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <View style={styles.statusPill}>
              <View
                style={[
                  styles.statusDot,
                  playing ? { backgroundColor: accent } : styles.statusDotPaused,
                ]}
              />
              <Text style={styles.statusText}>
                {playing ? "Playing" : "Paused"}
              </Text>
            </View>
          </View>

          <View style={styles.centerRow}>
            <Touchable
              onPress={() => skip(-1)}
              style={styles.seekControl}
              scaleTo={0.88}
              accessibilityLabel="Go back 10 seconds"
            >
              <View style={styles.seekGlyph}>
                <RotateCcw size={36} color="#fff" strokeWidth={1.8} />
                <Text style={styles.seekNumber}>{SKIP}</Text>
              </View>
              <Text style={styles.seekCaption}>Back</Text>
            </Touchable>
            <Touchable
              onPress={togglePlay}
              scaleTo={0.9}
              haptics="medium"
              accessibilityLabel="Play or pause"
            >
              <Animated.View style={[styles.playOrb, playStyle]}>
                <LinearGradient
                  colors={accentGradient}
                  start={{ x: 0.15, y: 0 }}
                  end={{ x: 0.9, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                {playing ? (
                  <Pause size={31} color={accentInk} fill={accentInk} />
                ) : (
                  <Play size={31} color={accentInk} fill={accentInk} style={{ marginLeft: 3 }} />
                )}
              </Animated.View>
            </Touchable>
            <Touchable
              onPress={() => skip(1)}
              style={styles.seekControl}
              scaleTo={0.88}
              accessibilityLabel="Go forward 10 seconds"
            >
              <View style={styles.seekGlyph}>
                <RotateCw size={36} color="#fff" strokeWidth={1.8} />
                <Text style={styles.seekNumber}>{SKIP}</Text>
              </View>
              <Text style={styles.seekCaption}>Forward</Text>
            </Touchable>
          </View>

          <View style={styles.bottomChrome}>
            <View style={styles.timeRow}>
              <Text style={styles.timeText}>{fmt(time)}</Text>
              <Text style={styles.timeSep}>/</Text>
              <Text style={styles.timeTextMuted}>{fmt(duration)}</Text>
              <View style={styles.timeSpacer} />
              {rate !== 1 ? (
                <Text style={[styles.activeRate, { color: accent }]}>
                  {rate}x speed
                </Text>
              ) : null}
            </View>
            <Pressable
              style={styles.scrubWrap}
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
              <View style={styles.scrubTrack}>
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
            <View style={styles.controlDock}>
              <View style={styles.transportDock}>
                <Touchable
                  onPress={() => {
                    const next = !muted;
                    command("mute", next);
                    setMuted(next);
                    resumeRef.current.muted = next;
                    showChrome();
                  }}
                  style={styles.dockButton}
                  hitSlop={8}
                  accessibilityLabel={muted ? "Unmute" : "Mute"}
                >
                  {muted ? (
                    <VolumeX size={21} color="#fff" strokeWidth={2} />
                  ) : (
                    <Volume2 size={21} color="#fff" strokeWidth={2} />
                  )}
                </Touchable>
                <View style={styles.remainingPill}>
                  <Text style={styles.remainingText}>
                    -{fmt(Math.max(0, duration - time))}
                  </Text>
                </View>
              </View>
              <View style={styles.toolRow}>
                <Touchable
                  onPress={shareLesson}
                  style={styles.toolBtn}
                  hitSlop={10}
                  accessibilityLabel="Share lesson"
                >
                  <ShareIcon kind="media" size={21} color="#fff" />
                </Touchable>
                <Touchable
                  onPress={() => {
                    setSpeedOpen(true);
                    showChrome();
                  }}
                  style={styles.speedButton}
                  accessibilityLabel={`Playback speed ${rate}x`}
                >
                  <Text style={styles.speedButtonText}>{rate}x</Text>
                </Touchable>
                <Touchable
                  onPress={onToggleFullscreen}
                  style={styles.toolBtn}
                  hitSlop={10}
                  accessibilityLabel="Toggle full screen"
                >
                  {fullscreen ? (
                    <Minimize2 size={20} color="#fff" strokeWidth={2} />
                  ) : (
                    <Maximize2 size={20} color="#fff" strokeWidth={2} />
                  )}
                </Touchable>
              </View>
            </View>
          </View>
        </Animated.View>
      ) : null}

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
            style={[styles.speedPanel, { bottom: padBottom + 4 }]}
          >
            <View style={styles.speedPanelHeader}>
              <View style={styles.speedPanelHeading}>
                <Text style={styles.speedPanelTitle}>Playback speed</Text>
                <Text style={styles.speedPanelSub}>
                  Choose how quickly this lesson plays
                </Text>
              </View>
              <Touchable
                onPress={() => setSpeedOpen(false)}
                style={styles.speedPanelClose}
                accessibilityLabel="Close playback speed menu"
              >
                <X size={20} color="#fff" strokeWidth={2.4} />
              </Touchable>
            </View>
            <View style={styles.speedGrid}>
              {SPEEDS.map((sp) => {
                const selected = rate === sp;
                return (
                  <Touchable
                    key={sp}
                    onPress={() => selectSpeed(sp)}
                    style={[
                      styles.speedChoice,
                      selected && {
                        backgroundColor: accent,
                        borderColor: accent,
                      },
                    ]}
                    accessibilityRole="radio"
                    selected={selected}
                    accessibilityLabel={`${sp} times playback speed${sp === 1 ? ", normal" : ""}`}
                  >
                    <Text
                      style={[
                        styles.speedChoiceText,
                        selected && { color: accentInk },
                      ]}
                    >
                      {sp}x
                    </Text>
                    {sp === 1 ? (
                      <Text
                        style={[
                          styles.speedChoiceHint,
                          selected && { color: accentInk },
                        ]}
                      >
                        Normal
                      </Text>
                    ) : null}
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
  posterUrl,
  nextTitle,
  onEnded,
  onNext,
  fullscreen,
  onToggleFullscreen,
}: ShellProps & { fullscreen: boolean; onToggleFullscreen: () => void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const accent = colors.learn;
  const accentInk = onColor(accent);
  const [loading, setLoading] = useState(true);
  const [chromeOn, setChromeOn] = useState(true);
  const [ended, setEnded] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showChrome = useCallback(() => {
    setChromeOn(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setChromeOn(false), HIDE_MS);
  }, []);

  useEffect(() => {
    setLoading(true);
    setEnded(false);
    showChrome();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const padTop = fullscreen ? Math.max(insets.top, 12) : 10;
  const padBottom = fullscreen ? Math.max(insets.bottom, 12) : 10;

  // Autoplay + modest branding strip for YouTube embeds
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
        // Dark page so letterbox matches cinema stage
        injectedJavaScriptBeforeContentLoaded={`
          document.documentElement.style.background='#000';
          document.body && (document.body.style.background='#000');
          true;
        `}
      />

      {loading && (
        <View style={styles.centerAbs} pointerEvents="none">
          <ActivityIndicator size="large" color={accent} />
          <Text style={styles.loadingLabel}>Loading player…</Text>
        </View>
      )}

      {/* Edge chrome for embed — tap top band to reveal */}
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
              <Touchable onPress={onToggleFullscreen} style={styles.chromeIcon} hitSlop={12} scaleTo={0.86} accessibilityLabel="Toggle full screen">
                <ChevronDown size={26} color="#fff" strokeWidth={2.4} />
              </Touchable>
            ) : (
              <View style={styles.livePill}>
                <View style={[styles.liveDot, { backgroundColor: accent }]} />
                <Text style={styles.liveText}>LEARNING</Text>
              </View>
            )}
            <View style={styles.topMeta}>
              {title ? (
                <Text style={styles.chromeTitle} numberOfLines={1}>
                  {title}
                </Text>
              ) : null}
              {subtitle ? (
                <Text style={styles.chromeSub} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Touchable onPress={onToggleFullscreen} style={styles.chromeIcon} hitSlop={12} scaleTo={0.86} accessibilityLabel="Toggle full screen">
              {fullscreen ? (
                <Minimize2 size={22} color="#fff" strokeWidth={2} />
              ) : (
                <Maximize2 size={22} color="#fff" strokeWidth={2} />
              )}
            </Touchable>
          </View>
        </Animated.View>
      )}

      {/* Bottom tools for embed */}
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
            <Text style={styles.embedHint}>Use player controls · double-tap FS</Text>
            <Touchable
              style={[styles.fsPill, { backgroundColor: accent }]}
              onPress={onToggleFullscreen}
            >
              {fullscreen ? (
                <Minimize2 size={16} color={accentInk} strokeWidth={2.2} />
              ) : (
                <Maximize2 size={16} color={accentInk} strokeWidth={2.2} />
              )}
              <Text style={[styles.fsPillText, { color: accentInk }]}>
                {fullscreen ? "Exit full" : "Full view"}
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

      {/* Mark complete affordance for embeds (native uses playToEnd) */}
      {fullscreen && onEnded && (
        <View style={[styles.markDoneFsWrap, { bottom: padBottom + 52 }]} pointerEvents="box-none">
          <Touchable
            style={styles.markDoneFs}
            onPress={() => {
              setEnded(true);
              onEnded();
            }}
          >
            <CheckCircle2 size={18} color="#fff" strokeWidth={2.2} />
            <Text style={styles.markDoneFsText}>Mark complete</Text>
          </Touchable>
        </View>
      )}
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
        <AppIcon name={icon} size={30} color="rgba(255,255,255,0.85)" strokeWidth={1.8} />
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
    borderRadius: 18,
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
  fsRoot: {
    flex: 1,
    backgroundColor: "#000",
  },
  /** Fullscreen landscape fills the rotated window */
  fsFill: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  web: {
    flex: 1,
    backgroundColor: "#000",
  },

  zones: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
  },
  zone: { flex: 1 },
  zoneCenter: { flex: 1.15 },

  seekFlash: {
    position: "absolute",
    top: "38%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    width: 72,
    height: 72,
    borderRadius: 36,
    gap: 2,
    borderWidth: 2,
  },
  seekLeft: { left: "12%" },
  seekRight: { right: "12%" },
  seekFlashText: { color: "#fff", fontSize: 11, fontWeight: "800" },

  centerAbs: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingLabel: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 14,
    fontWeight: "700",
  },

  chrome: {
    ...StyleSheet.absoluteFill,
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  topChrome: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topMeta: { flex: 1, minWidth: 0 },
  chromeTitle: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  chromeSub: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  chromeIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  brandMarkText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    minHeight: 36,
    borderRadius: 18,
    backgroundColor: "rgba(18,18,20,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FF3040",
  },
  statusDotPaused: { backgroundColor: "rgba(255,255,255,0.5)" },
  statusText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#EF4444",
  },
  liveText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  centerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
  },
  seekControl: {
    minWidth: 58,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  seekGlyph: {
    width: 42,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  seekNumber: {
    position: "absolute",
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  seekCaption: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 11,
    fontWeight: "800",
  },
  playOrb: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    boxShadow: shadow(0, 8, 18, "#000", 0.35),
  },
  playOrbBg: { backgroundColor: "rgba(12,12,14,0.58)" },

  bottomChrome: { gap: 4 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  timeSpacer: { flex: 1 },
  timeText: { color: "#fff", fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  timeSep: { color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: "600" },
  timeTextMuted: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  activeRate: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.15,
  },
  scrubWrap: {
    height: 18,
    justifyContent: "center",
  },
  scrubTrack: {
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "rgba(255,255,255,0.32)",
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
    top: -4.5,
    marginLeft: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#fff",
    boxShadow: shadow(0, 2, 4, "#000", 0.35),
  },
  toolRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 1,
  },
  controlDock: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  transportDock: { flexDirection: "row", alignItems: "center", gap: 1 },
  dockButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  remainingPill: {
    minWidth: 52,
    minHeight: 30,
    paddingHorizontal: 8,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  remainingText: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  toolBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "transparent",
  },
  toolBtnOn: { backgroundColor: "rgba(255,255,255,0.18)" },
  toolBtnDisabled: { opacity: 0.42 },
  toolLabel: { color: "#fff", fontSize: 12, fontWeight: "700" },
  rateLabel: { color: "#fff", fontSize: 12, fontWeight: "800" },
  speedButton: {
    minWidth: 48,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  speedButtonText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  optionsLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 30,
    backgroundColor: "rgba(0,0,0,0.38)",
  },
  speedPanel: {
    position: "absolute",
    left: 10,
    right: 10,
    padding: 12,
    borderRadius: 20,
    backgroundColor: "rgba(12,12,16,0.96)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.17)",
    boxShadow: shadow(0, 12, 30, "#000", 0.48),
    gap: 10,
  },
  speedPanelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  speedPanelHeading: { flex: 1, minWidth: 0 },
  speedPanelTitle: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  speedPanelSub: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 1,
  },
  speedPanelClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  speedGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  speedChoice: {
    flexGrow: 1,
    flexBasis: "20%",
    minWidth: 58,
    minHeight: 42,
    paddingHorizontal: 8,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  speedChoiceText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  speedChoiceHint: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 8,
    fontWeight: "800",
    marginTop: -1,
  },

  miniBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: "rgba(255,255,255,0.15)",
  },
  miniFill: {
    height: "100%",
  },

  endCard: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },
  endKicker: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  endTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: -0.4,
    maxWidth: 320,
  },
  endActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 16,
    justifyContent: "center",
  },
  endPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    maxWidth: 260,
  },
  endPrimaryText: { color: "#0F172A", fontWeight: "900", fontSize: 14 },
  endSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
  },
  endSecondaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },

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
    paddingVertical: 10,
    borderRadius: 999,
  },
  fsPillText: { color: "#0F172A", fontWeight: "900", fontSize: 12 },
  markDoneFsWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  markDoneFs: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(13,148,136,0.92)",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  markDoneFsText: { color: "#fff", fontWeight: "800", fontSize: 14 },

  emptyInner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
  },
  emptyOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyText: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  openBtn: {
    marginTop: 6,
    backgroundColor: "#fff",
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  openBtnText: { color: "#0F172A", fontWeight: "900", fontSize: 14 },
});
