import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  type LayoutChangeEvent,
  Linking,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewToken,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { Touchable } from "@/components/ui/press";
import { FileText, Play, Volume2, VolumeX, Maximize2, X, Download, Flag, ExternalLink } from "@/components/ui/app-icon";
import * as WebBrowser from "expo-web-browser";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  Extrapolation,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVideoAspect } from "@/lib/video-aspect";
import { useVideoPoster } from "@/lib/video-poster";
import { saveMediaToLibrary } from "@/lib/media-save";
import { haptic } from "@/lib/haptics";
import { toastError, toastSuccess } from "@/lib/feedback";
import type { PostMedia } from "@/lib/types";

const MIN_FEED_ASPECT = 4 / 5;
/** Vertical videos may run taller than images — reel-style 9:16 frame. */
const MIN_VIDEO_FEED_ASPECT = 9 / 16;
const MAX_FEED_ASPECT = 1.91;
const VIDEO_UPDATE_INTERVAL = 0.25;

type Props = {
  items: PostMedia[];
  fullBleed?: boolean;
  /** Only the post owned by the feed viewport may autoplay. */
  active?: boolean;
  /**
   * Actions overlaid on the fullscreen viewer (react / comment / share / save),
   * so opening an image behaves like X — same actions on the same screen.
   */
  viewerOverlay?: ReactNode;
  /** Report the post from the fullscreen viewer's top-right. */
  onReport?: () => void;
  /** Open the full reel-style player for videos instead of the image viewer. */
  onOpenVideo?: () => void;
};

/**
 * Feed-native media system:
 * - one viewport-owned, muted autoplay video at a time
 * - mixed image/video page snapping
 * - Instagram-style count and page dots
 * - fullscreen swipe gallery with pinch and double-tap zoom
 */
export function PostMediaCarousel({
  items,
  fullBleed = true,
  active = false,
  viewerOverlay,
  onReport,
  onOpenVideo,
}: Props) {
  const { width: screenW } = useWindowDimensions();
  const fallbackW = fullBleed ? screenW : Math.max(240, screenW - 24);
  const [viewportW, setViewportW] = useState(fallbackW);
  const [sourceAspect, setSourceAspect] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);

  const data = useMemo(
    () => [...items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [items],
  );
  const firstIsVideo = data[0]?.kind === "video";
  const slideW = Math.max(1, viewportW);
  // Frame follows the lead item's real shape: vertical videos get a tall
  // reel-like frame (up to 9:16), landscape stays natural — nothing is forced
  // into a 16:9 crop any more.
  const frameAspect = firstIsVideo
    ? Math.min(MAX_FEED_ASPECT, Math.max(MIN_VIDEO_FEED_ASPECT, sourceAspect ?? 16 / 9))
    : Math.min(MAX_FEED_ASPECT, Math.max(MIN_FEED_ASPECT, sourceAspect ?? 1));
  const frameH = Math.round(slideW / frameAspect);

  useEffect(() => {
    const first = data[0];
    setIndex(0);
    if (!first) {
      setSourceAspect(null);
      return;
    }
    if (first.kind === "video") {
      // Real aspect arrives from the player via onAspect once the track loads.
      setSourceAspect(null);
      return;
    }

    let live = true;
    setSourceAspect(null);
    Image.getSize(
      first.url,
      (width, height) => {
        if (live && width > 0 && height > 0) setSourceAspect(width / height);
      },
      () => {
        if (live) setSourceAspect(1);
      },
    );
    return () => {
      live = false;
    };
  }, [data]);

  const measureViewport = useCallback((event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0) setViewportW((current) => (current === next ? current : next));
  }, []);

  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const next = viewableItems.find((token) => token.isViewable)?.index;
    if (typeof next === "number" && next >= 0) setIndex(next);
  }).current;
  const viewConfig = useRef({ viewAreaCoveragePercentThreshold: 65 }).current;

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / slideW);
      if (next >= 0 && next < data.length) setIndex(next);
    },
    [data.length, slideW],
  );

  if (!data.length) return null;

  return (
    <View
      style={[styles.wrap, !fullBleed && styles.wrapCard]}
      onLayout={measureViewport}
    >
      <FlatList
        data={data}
        keyExtractor={(media, mediaIndex) => media.id || `media-${mediaIndex}`}
        horizontal
        pagingEnabled
        bounces={false}
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={slideW}
        snapToAlignment="start"
        disableIntervalMomentum
        removeClippedSubviews={false}
        getItemLayout={(_, mediaIndex) => ({
          length: slideW,
          offset: slideW * mediaIndex,
          index: mediaIndex,
        })}
        onMomentumScrollEnd={onScrollEnd}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={viewConfig}
        style={{ width: slideW, height: frameH }}
        renderItem={({ item, index: mediaIndex }) => (
          <View style={[styles.slide, { width: slideW, height: frameH }]}>
            {item.kind === "video" ? (
              <FeedVideo
                uri={item.url}
                active={active && index === mediaIndex && viewer == null}
                onOpen={() => (onOpenVideo ? onOpenVideo() : setViewer(mediaIndex))}
                onAspect={mediaIndex === 0 ? setSourceAspect : undefined}
              />
            ) : item.kind === "doc" ? (
              <DocCard uri={item.url} label={item.label} />
            ) : (
              <FeedZoomImage
                uri={item.url}
                label={item.label}
                onOpen={() => setViewer(mediaIndex)}
              />
            )}
          </View>
        )}
      />

      {data.length > 1 ? (
        <View style={styles.countPill} pointerEvents="none">
          <Text style={styles.countText}>{index + 1}/{data.length}</Text>
        </View>
      ) : null}

      {data.length > 1 ? <PageDots count={data.length} index={index} /> : null}

      <MediaViewer
        items={data}
        initialIndex={viewer}
        onClose={() => setViewer(null)}
        overlay={viewerOverlay}
        onReport={
          onReport
            ? () => {
                setViewer(null);
                onReport();
              }
            : undefined
        }
      />
    </View>
  );
}

/**
 * Feed video: a still POSTER frame sits behind every card, and the live player
 * mounts on top only while the card is the focused item. This mirrors the
 * Videos-tab reel's look (you always see the video) while sidestepping the
 * Android limit — only one live ExoPlayer surface renders reliably at a time;
 * extra simultaneous surfaces go black. The poster (generated cheaply, off the
 * playback decoder — see lib/video-poster) means a card is NEVER black: the
 * focused card just plays over its own poster, with no load flash.
 */
function FeedVideo({
  uri,
  active,
  onOpen,
  onAspect,
}: {
  uri: string;
  active: boolean;
  onOpen: () => void;
  /** Reports the video's natural aspect so the carousel frame can adapt. */
  onAspect?: (aspect: number) => void;
}) {
  // Live source only while focused → a single decoder in the whole feed.
  const player = useVideoPlayer(active ? uri : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.timeUpdateEventInterval = VIDEO_UPDATE_INTERVAL;
  });
  const poster = useVideoPoster(uri);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(true);
  // `revealed` = the live surface has produced its first frame, so it's safe to
  // lift the poster off the top. On Android the VideoView is a SurfaceView that
  // punches a hole, so the poster must cover it UNTIL playback actually starts
  // (otherwise the hole shows black while loading).
  const [revealed, setRevealed] = useState(false);
  const [trackW, setTrackW] = useState(0);
  const playerAspect = useVideoAspect(player);

  // Aspect comes from the poster first (available even before playback), so
  // the frame is correctly shaped for dormant cards too.
  const posterAspect =
    poster && poster.width > 0 && poster.height > 0 ? poster.width / poster.height : null;
  const aspect = posterAspect ?? playerAspect;
  useEffect(() => {
    if (aspect != null && onAspect) onAspect(aspect);
  }, [aspect, onAspect]);

  useEffect(() => {
    const subscriptions = [
      player.addListener("playingChange", ({ isPlaying }) => {
        setPlaying(isPlaying);
        if (isPlaying) setRevealed(true);
      }),
      player.addListener("timeUpdate", ({ currentTime }) => {
        setTime(currentTime);
        if (currentTime > 0) setRevealed(true);
        if (player.duration > 0) setDuration(player.duration);
      }),
      player.addListener("statusChange", ({ status }) => {
        setBuffering(status === "loading");
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [player]);

  useEffect(() => {
    if (active) {
      player.play();
    } else {
      player.pause();
      setRevealed(false); // dormant again → poster returns for next focus
    }
  }, [active, player]);

  const progress = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;
  const showPoster = !active || !revealed;
  const showBadge = showPoster || (!playing && !buffering);
  const showSpinner = active && buffering && !showPoster;

  function toggleMute() {
    player.muted = !player.muted;
    setMuted(player.muted);
  }

  return (
    <View style={styles.videoBox}>
      {/* Live player at the bottom (only while focused). */}
      {active ? (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
          fullscreenOptions={{ enable: false }}
        />
      ) : null}

      {/* Poster ON TOP until the video's first frame lands — so a card is never
          black (dormant cards show it permanently; the focused card plays
          under it and it lifts once playback starts). cover matches the frame:
          landscape full-width, vertical reel-tall. */}
      {showPoster ? (
        poster ? (
          <ExpoImage source={poster} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.posterFallback]} />
        )
      ) : null}

      {/* Reel gradient — top + bottom scrims for control legibility. */}
      <LinearGradient
        colors={["rgba(0,0,0,0.34)", "transparent", "transparent", "rgba(0,0,0,0.55)"]}
        locations={[0, 0.22, 0.6, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/*
        Tap the frame to open the full-screen reel.

        This used to pause the video when it was the active/autoplaying card, so
        tapping the one video actually playing never opened the reel — only the
        small expand button did. Tap-to-open matches the Reels/Shorts model this
        component is built around (muted autoplay in the feed, sound and paging
        full-screen). Inline playback is still controllable via the scrubber, and
        playback pauses on its own once the card scrolls out of the viewport.
      */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel="Open video full screen"
      />

      {/* Center play (reel style) when paused. */}
      {showBadge ? (
        <Animated.View
          entering={FadeIn.duration(120)}
          exiting={FadeOut.duration(100)}
          style={styles.centerPlay}
          pointerEvents="none"
        >
          <Play size={34} color="#fff" fill="#fff" style={{ marginLeft: 4 }} />
        </Animated.View>
      ) : null}

      {showSpinner ? (
        <View style={styles.centerLoading} pointerEvents="none">
          <ActivityIndicator color="#fff" size="large" />
        </View>
      ) : null}

      {/* Top-right: mute + fullscreen (reel/shorts controls). */}
      <View style={styles.videoActions}>
        {active ? (
          <Touchable onPress={toggleMute} style={styles.videoAction} accessibilityLabel={muted ? "Unmute video" : "Mute video"}>
            {muted ? (
              <VolumeX size={18} color="#fff" strokeWidth={2} />
            ) : (
              <Volume2 size={18} color="#fff" strokeWidth={2} />
            )}
          </Touchable>
        ) : null}
        <Touchable onPress={onOpen} style={styles.videoAction} accessibilityLabel="Open video fullscreen">
          <Maximize2 size={17} color="#fff" strokeWidth={2} />
        </Touchable>
      </View>

      {/* Scrubbable timeline — tap anywhere to seek (like Reels/Shorts). */}
      {active ? (
        <View style={styles.videoTimeRow} pointerEvents="box-none">
          <Text style={styles.videoTime}>
            {fmtClock(time)} / {fmtClock(duration)}
          </Text>
          <Pressable
            style={styles.timeline}
            onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
            onPress={(e) => {
              if (duration <= 0 || trackW <= 0) return;
              player.currentTime = Math.max(
                0,
                Math.min(duration, (e.nativeEvent.locationX / trackW) * duration),
              );
            }}
          >
            <View style={styles.timelineTrack}>
              <View style={[styles.timelineFill, { width: `${progress * 100}%` }]} />
            </View>
            <View style={[styles.timelineKnob, { left: `${progress * 100}%` }]} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Feed image with inline pinch-to-zoom (Instagram-style peek): pinch to zoom in
 * place, release springs back. A tap opens the fullscreen viewer for persistent
 * zoom + pan. Two-finger pinch never conflicts with the feed's vertical scroll.
 */
function FeedZoomImage({
  uri,
  label,
  onOpen,
}: {
  uri: string;
  label?: string;
  onOpen: () => void;
}) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(3.5, e.scale));
    })
    .onEnd(() => {
      scale.value = withSpring(1, { damping: 18, stiffness: 200 });
      tx.value = withSpring(0);
      ty.value = withSpring(0);
    });

  // Pan the zoomed image while pinching (two-finger drag).
  const pan = Gesture.Pan()
    .minPointers(2)
    .onUpdate((e) => {
      if (scale.value <= 1) return;
      tx.value = e.translationX;
      ty.value = e.translationY;
    })
    .onEnd(() => {
      tx.value = withSpring(0);
      ty.value = withSpring(0);
    });

  const imgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onOpen}>
        <Animated.Image
          source={{ uri }}
          style={[styles.media, imgStyle]}
          resizeMode="cover"
          accessibilityLabel={label || "Post image"}
        />
      </Pressable>
    </GestureDetector>
  );
}

/**
 * A document attachment (PDF, sheet...). It is not an image, so drawing it with
 * <Image> painted a black tile and opened a black full-screen viewer (B-18).
 * It renders as a card and opens the file in the in-app browser.
 */
async function openDoc(uri: string) {
  if (!uri) return;
  try {
    await WebBrowser.openBrowserAsync(uri);
  } catch {
    try {
      await Linking.openURL(uri);
    } catch {
      toastError("Couldn’t open document", "Try again in a moment.");
    }
  }
}

function docNameOf(uri: string, label?: string): string {
  if (label && label.trim()) return label.trim();
  try {
    const last = decodeURIComponent(uri.split("?")[0].split("/").pop() || "");
    return last || "Document";
  } catch {
    return "Document";
  }
}

function DocCard({ uri, label }: { uri: string; label?: string }) {
  const name = docNameOf(uri, label);
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toUpperCase() : "";
  return (
    <Pressable
      style={styles.docCard}
      onPress={() => void openDoc(uri)}
      accessibilityRole="button"
      accessibilityLabel={"Open document " + name}
    >
      <View style={styles.docIcon}>
        <FileText size={30} color="#fff" strokeWidth={1.8} />
      </View>
      <Text style={styles.docName} numberOfLines={2}>
        {name}
      </Text>
      {ext && ext.length <= 5 ? <Text style={styles.docExt}>{ext}</Text> : null}
      <View style={styles.docOpen}>
        <ExternalLink size={14} color="#fff" strokeWidth={2} />
        <Text style={styles.docOpenText}>Open</Text>
      </View>
    </Pressable>
  );
}

function PageDots({ count, index }: { count: number; index: number }) {
  const visibleCount = Math.min(count, 8);
  const start = Math.min(
    Math.max(0, index - Math.floor(visibleCount / 2)),
    Math.max(0, count - visibleCount),
  );
  return (
    <View style={styles.dots} pointerEvents="none">
      {Array.from({ length: visibleCount }, (_, offset) => start + offset).map((dotIndex) => (
        <View key={dotIndex} style={[styles.dot, dotIndex === index && styles.dotOn]} />
      ))}
    </View>
  );
}

function MediaViewer({
  items,
  initialIndex,
  onClose,
  overlay,
  onReport,
}: {
  items: PostMedia[];
  initialIndex: number | null;
  onClose: () => void;
  overlay?: ReactNode;
  onReport?: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(initialIndex ?? 0);
  const [zoomed, setZoomed] = useState(false);
  const [saving, setSaving] = useState(false);
  const listRef = useRef<FlatList<PostMedia>>(null);
  /** Vertical drag of the current image: swipe down (or up) to dismiss. */
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (initialIndex != null) {
      setCurrent(initialIndex);
      dragY.value = 0;
    }
  }, [initialIndex, dragY]);

  // Backdrop fades as the image is dragged away; the chrome fades faster.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, height * 0.5], [1, 0.1], Extrapolation.CLAMP),
  }));
  const chromeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, 90], [1, 0], Extrapolation.CLAMP),
  }));

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width));
      setCurrent(Math.max(0, Math.min(items.length - 1, next)));
    },
    [items.length, width],
  );

  const item = items[current];

  async function download() {
    if (saving || !item?.url) return;
    // Press tick is owned by the Touchable that invoked this.
    setSaving(true);
    const res = await saveMediaToLibrary(item.url, item.kind === "video" ? "video" : "image");
    setSaving(false);
    if (res.ok) {
      haptic("success");
      toastSuccess("Saved", "Added to your photos.");
    } else {
      toastError("Couldn’t save", res.error);
    }
  }

  return (
    <Modal
      visible={initialIndex != null}
      animationType="fade"
      // Transparent so the screen behind shows through as the image is swiped away.
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      {/* Gesture-handler gestures (pinch/pan/double-tap) do NOT work inside a
          RN Modal unless the modal's tree has its own root — without this the
          fullscreen image simply wouldn't zoom. */}
      <GestureHandlerRootView style={styles.modal}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.viewerBackdrop, backdropStyle]}
          pointerEvents="none"
        />
        <FlatList
          ref={listRef}
          data={items}
          key={`${initialIndex ?? 0}-${Math.round(width)}`}
          keyExtractor={(m, itemIndex) => m.id || `viewer-${itemIndex}`}
          horizontal
          pagingEnabled
          bounces={false}
          directionalLockEnabled
          // Lock horizontal paging while an image is pinched-zoomed so the pan
          // gesture can move around inside it (Instagram behaviour).
          scrollEnabled={!zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex ?? 0}
          getItemLayout={(_, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
          onMomentumScrollEnd={onScrollEnd}
          renderItem={({ item: m, index: itemIndex }) => (
            <View style={{ width, height }}>
              {m.kind === "video" ? (
                <ViewerVideo uri={m.url} active={current === itemIndex} />
              ) : m.kind === "doc" ? (
                <View style={styles.viewerDoc}>
                  <DocCard uri={m.url} label={m.label} />
                </View>
              ) : (
                <ZoomableImage
                  uri={m.url}
                  label={m.label}
                  onZoomChange={setZoomed}
                  onDismiss={onClose}
                  dragY={current === itemIndex ? dragY : undefined}
                />
              )}
            </View>
          )}
        />

        <Animated.View
          style={[styles.viewerTop, { paddingTop: Math.max(insets.top, 12) }, chromeStyle]}
          pointerEvents="box-none"
        >
          <Touchable
            style={styles.viewerClose}
            onPress={onClose}
            hitSlop={8}
            accessibilityLabel="Close media viewer"
          >
            <X size={24} color="#fff" strokeWidth={2.4} />
          </Touchable>
          <Text style={styles.viewerCount}>{current + 1} / {items.length}</Text>
          {/* Top-right controls: download + report */}
          <View style={styles.viewerActionsTop}>
            {item?.kind === "doc" ? null : (
              <Touchable
                style={styles.viewerClose}
                onPress={() => void download()}
                disabled={saving}
                hitSlop={8}
                accessibilityLabel="Download"
              >
                {saving ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Download size={21} color="#fff" strokeWidth={2} />
                )}
              </Touchable>
            )}
            {onReport ? (
              <Touchable
                style={styles.viewerClose}
                onPress={onReport}
                haptics="warning"
                scaleTo={0.88}
                hitSlop={8}
                accessibilityLabel="Report post"
              >
                <Flag size={19} color="#fff" strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>
        </Animated.View>

        {items.length > 1 ? (
          <Animated.View style={[StyleSheet.absoluteFill, chromeStyle]} pointerEvents="none">
            <PageDots count={items.length} index={current} />
          </Animated.View>
        ) : null}

        {overlay ? (
          <Animated.View
            style={[styles.viewerOverlay, { paddingBottom: Math.max(insets.bottom, 14) }, chromeStyle]}
            pointerEvents="box-none"
          >
            {overlay}
          </Animated.View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * Pinch-to-zoom with pan-while-zoomed and double-tap. Reports its zoom state up
 * so the pager can lock horizontal scroll while you explore a zoomed image.
 */
function ZoomableImage({
  uri,
  label,
  onZoomChange,
  onDismiss,
  dragY,
}: {
  uri: string;
  label?: string;
  onZoomChange?: (zoomed: boolean) => void;
  /** Tap on the letterbox beside the image, or a swipe down/up. */
  onDismiss?: () => void;
  /** Shared vertical drag (owned by the viewer, which fades its backdrop). */
  dragY?: SharedValue<number>;
}) {
  const { width, height } = useWindowDimensions();
  const [zoomed, setZoomed] = useState(false);
  // B-19: a real loading / failed state instead of a silent black screen.
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const stx = useSharedValue(0);
  const sty = useSharedValue(0);
  /**
   * Natural pixel size, needed to know where the image actually ends.
   *
   * The image node is width:100%/height:100% with resizeMode "contain", so it
   * covers the whole screen and the letterbox bars are painted INSIDE it. Unlike
   * the web viewer — where the img box shrinks to the picture and a tap on the
   * black hits the wrapper instead — hit-testing tells us nothing here, so the
   * visible rect has to be computed. Shared values rather than a ref because the
   * tap callback is a worklet on the UI thread.
   */
  const natW = useSharedValue(0);
  const natH = useSharedValue(0);

  const reset = useCallback(() => {
    scale.value = 1;
    savedScale.value = 1;
    tx.value = 0;
    ty.value = 0;
    stx.value = 0;
    sty.value = 0;
    natW.value = 0;
    natH.value = 0;
    setZoomed(false);
    onZoomChange?.(false);
  }, [scale, savedScale, tx, ty, stx, sty, natW, natH, onZoomChange]);

  useEffect(() => {
    reset();
    setStatus("loading");
    setAttempt(0);
  }, [uri, reset]);

  const flagZoom = useCallback(
    (v: boolean) => {
      setZoomed(v);
      onZoomChange?.(v);
    },
    [onZoomChange],
  );

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(4, Math.max(1, savedScale.value * e.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value <= 1.02) {
        scale.value = withSpring(1);
        tx.value = withSpring(0);
        ty.value = withSpring(0);
        savedScale.value = 1;
        runOnJS(flagZoom)(false);
      } else {
        runOnJS(flagZoom)(true);
      }
    });

  const pan = Gesture.Pan()
    .enabled(zoomed)
    .onBegin(() => {
      stx.value = tx.value;
      sty.value = ty.value;
    })
    .onUpdate((e) => {
      const maxX = (width * (scale.value - 1)) / 2;
      const maxY = (height * (scale.value - 1)) / 2;
      tx.value = Math.min(maxX, Math.max(-maxX, stx.value + e.translationX));
      ty.value = Math.min(maxY, Math.max(-maxY, sty.value + e.translationY));
    });

  /**
   * Swipe down (or up) to dismiss, Instagram / X style. Only when not zoomed:
   * zoomed, a vertical drag pans the picture. failOffsetX hands horizontal
   * swipes to the pager.
   */
  const dismissPan = Gesture.Pan()
    .enabled(!zoomed && !!dragY)
    .activeOffsetY([-14, 14])
    .failOffsetX([-18, 18])
    .onUpdate((e) => {
      if (dragY) dragY.value = e.translationY;
    })
    .onEnd((e) => {
      if (!dragY) return;
      const far = Math.abs(e.translationY) > 120 || Math.abs(e.velocityY) > 900;
      if (far && onDismiss) {
        const dir = (e.translationY || e.velocityY) < 0 ? -1 : 1;
        dragY.value = withTiming(dir * height, { duration: 170 }, (finished) => {
          if (finished) runOnJS(onDismiss)();
        });
      } else {
        dragY.value = withSpring(0, { damping: 20, stiffness: 220 });
      }
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(260)
    .onEnd(() => {
      if (scale.value > 1.05) {
        scale.value = withSpring(1);
        tx.value = withSpring(0);
        ty.value = withSpring(0);
        savedScale.value = 1;
        runOnJS(flagZoom)(false);
      } else {
        scale.value = withSpring(2.5);
        savedScale.value = 2.5;
        runOnJS(flagZoom)(true);
      }
    });

  /**
   * Single tap on the black beside the picture closes the viewer.
   *
   * Only outside the picture: a tap ON it must not dismiss, or every attempt to
   * look closely at a photo shuts the viewer. When zoomed the bars are pan
   * headroom rather than dead space, so the whole gesture is off.
   */
  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .maxDuration(260)
    .onEnd((e, success) => {
      if (!success || !onDismiss) return;
      if (scale.value > 1.02) return;
      const iw = natW.value;
      const ih = natH.value;
      // Size not known yet — fail closed rather than guess and dismiss wrongly.
      if (iw <= 0 || ih <= 0) return;
      const fit = Math.min(width / iw, height / ih);
      const insetX = (width - iw * fit) / 2;
      const insetY = (height - ih * fit) / 2;
      // Give the seam a couple of px to the picture, so a tap aimed at its very
      // edge reads as "on the photo".
      const EDGE = 2;
      const outside =
        e.x < insetX - EDGE ||
        e.x > width - insetX + EDGE ||
        e.y < insetY - EDGE ||
        e.y > height - insetY + EDGE;
      if (outside) runOnJS(onDismiss)();
    });

  const imageStyle = useAnimatedStyle(() => {
    const drag = dragY ? dragY.value : 0;
    // Shrinks a little as it is dragged away, like the native photo viewers.
    const shrink = 1 - Math.min(1, Math.abs(drag) / height) * 0.18;
    return {
      transform: [
        { translateX: tx.value },
        { translateY: ty.value + drag },
        { scale: scale.value * shrink },
      ],
    };
  });

  return (
    <View style={styles.viewerPage}>
      <GestureDetector
        // Exclusive so a double-tap zoom does not also fire the single tap and
        // close the viewer mid-zoom.
        gesture={Gesture.Simultaneous(
          pinch,
          pan,
          dismissPan,
          Gesture.Exclusive(doubleTap, singleTap),
        )}
      >
        <Animated.Image
          key={attempt}
          source={{ uri }}
          style={[styles.viewerMedia, imageStyle]}
          resizeMode="contain"
          accessibilityLabel={label || "Post image"}
          onLoad={(e) => {
            const s = e.nativeEvent.source;
            if (s?.width && s?.height) {
              natW.value = s.width;
              natH.value = s.height;
            }
            setStatus("ready");
          }}
          onError={() => setStatus("error")}
        />
      </GestureDetector>

      {status === "loading" ? (
        <View style={styles.viewerState} pointerEvents="none">
          <ActivityIndicator color="#fff" size="large" />
        </View>
      ) : null}

      {status === "error" ? (
        <View style={styles.viewerState} pointerEvents="box-none">
          <Text style={styles.viewerStateText}>Couldn’t load this image</Text>
          <Touchable
            style={styles.viewerRetry}
            hitSlop={8}
            onPress={() => {
              setStatus("loading");
              setAttempt((n) => n + 1);
            }}
            accessibilityLabel="Retry loading image"
          >
            <Text style={styles.viewerRetryText}>Retry</Text>
          </Touchable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Full-screen viewer video. B-20: a live player exists ONLY for the page on
 * screen (useVideoPlayer(null) elsewhere); every page holding its own decoder
 * hits Android's MediaCodec limit and renders black. Other pages, and the
 * current one until its first frame lands, show the still poster (same
 * pattern as FeedVideo; see lib/video-poster).
 */
function ViewerVideo({ uri, active }: { uri: string; active: boolean }) {
  const player = useVideoPlayer(active ? uri : null);
  const poster = useVideoPoster(uri);
  const [revealed, setRevealed] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const subscriptions = [
      player.addListener("playingChange", ({ isPlaying }) => {
        if (isPlaying) setRevealed(true);
      }),
      player.addListener("statusChange", ({ status }) => {
        if (status === "error") setFailed(true);
        else if (status === "readyToPlay") setFailed(false);
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [player]);

  useEffect(() => {
    if (active) {
      player.play();
    } else {
      player.pause();
      setRevealed(false);
    }
  }, [active, player]);

  const showPoster = !active || !revealed;

  return (
    <View style={styles.viewerMedia}>
      {active ? (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls
          allowsPictureInPicture
          fullscreenOptions={{ enable: false }}
        />
      ) : null}
      {showPoster && poster ? (
        <ExpoImage
          source={poster}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          pointerEvents="none"
        />
      ) : null}
      {active && !revealed && !failed ? (
        <View style={styles.viewerState} pointerEvents="none">
          <ActivityIndicator color="#fff" size="large" />
        </View>
      ) : null}
      {failed ? (
        <View style={styles.viewerState} pointerEvents="none">
          <Text style={styles.viewerStateText}>Couldn’t play this video</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = sheet({
  wrap: {
    width: "100%",
    alignSelf: "center",
    backgroundColor: "#08090A",
  },
  wrapCard: {
    borderRadius: 6,
    overflow: "hidden",
  },
  slide: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#08090A",
  },
  media: { width: "100%", height: "100%" },
  videoBox: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  posterFallback: { backgroundColor: "#0A0A0B" },
  playBadge: {
    position: "absolute",
    height: 58,
    width: 58,
    borderRadius: 29,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  buffering: {
    position: "absolute",
    top: 12,
    left: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.42)",
  },
  centerPlay: {
    position: "absolute",
    alignSelf: "center",
    top: "42%",
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: "rgba(0,0,0,0.42)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.28)",
  },
  centerLoading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  videoActions: {
    position: "absolute",
    right: 10,
    top: 12,
    flexDirection: "row",
    gap: 7,
  },
  videoAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  videoTimeRow: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 10,
  },
  videoTime: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 11,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
    marginBottom: 6,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 4,
  },
  // Tall transparent hit-area so the thin bar is easy to scrub.
  timeline: { height: 20, justifyContent: "center" },
  timelineTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.3)",
    overflow: "hidden",
  },
  timelineFill: { height: "100%", backgroundColor: "#fff" },
  timelineKnob: {
    position: "absolute",
    marginLeft: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#fff",
    top: 4,
  },
  docCard: {
    width: "100%",
    height: "100%",
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 24,
    backgroundColor: "#16181C",
  },
  docIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  docName: { color: "#fff", fontWeight: "700", fontSize: 15, textAlign: "center" },
  docExt: { color: "rgba(255,255,255,0.6)", fontWeight: "700", fontSize: 11, letterSpacing: 0.6 },
  docOpen: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  docOpenText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  viewerDoc: { flex: 1, justifyContent: "center", paddingVertical: 120 },
  countPill: {
    position: "absolute",
    top: 10,
    right: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  countText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  dots: {
    position: "absolute",
    bottom: 10,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.42)",
  },
  dotOn: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#fff",
  },
  modal: { flex: 1 },
  viewerBackdrop: { backgroundColor: "#000" },
  viewerPage: { flex: 1 },
  viewerMedia: { width: "100%", height: "100%" },
  viewerState: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  viewerStateText: { color: "rgba(255,255,255,0.85)", fontSize: 14, fontWeight: "600" },
  viewerRetry: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  viewerRetryText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  viewerOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  viewerTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    minHeight: 62,
    paddingHorizontal: 14,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(0,0,0,0.34)",
  },
  viewerClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  viewerClosePlaceholder: { width: 40, height: 40 },
  viewerActionsTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  viewerCount: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
