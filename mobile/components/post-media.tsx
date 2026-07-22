import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  type LayoutChangeEvent,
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
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVideoAspect } from "@/lib/video-aspect";
import { useVideoPoster } from "@/lib/video-poster";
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
                onOpen={() => setViewer(mediaIndex)}
                onAspect={mediaIndex === 0 ? setSourceAspect : undefined}
              />
            ) : (
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setViewer(mediaIndex)}>
                <Image
                  source={{ uri: item.url }}
                  style={styles.media}
                  resizeMode="cover"
                  accessibilityLabel={item.label || "Post image"}
                />
              </Pressable>
            )}

            {item.kind === "doc" ? (
              <View style={styles.docBadge} pointerEvents="none">
                <Ionicons name="document-text" size={15} color="#fff" />
                <Text style={styles.docText}>{item.label || "Document"}</Text>
              </View>
            ) : null}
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

  function togglePlayback() {
    if (player.playing) player.pause();
    else player.play();
  }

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

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={active ? togglePlayback : onOpen}
        accessibilityRole="button"
        accessibilityLabel={active ? (playing ? "Pause video" : "Play video") : "Play video"}
      />

      {showBadge ? (
        <Animated.View
          entering={FadeIn.duration(120)}
          exiting={FadeOut.duration(100)}
          style={styles.playBadge}
          pointerEvents="none"
        >
          <Ionicons name="play" size={28} color="#fff" style={{ marginLeft: 3 }} />
        </Animated.View>
      ) : null}

      {showSpinner ? (
        <View style={styles.buffering} pointerEvents="none">
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}

      <View style={styles.videoActions}>
        <Pressable onPress={onOpen} style={styles.videoAction} accessibilityLabel="Open video fullscreen">
          <Ionicons name="expand-outline" size={18} color="#fff" />
        </Pressable>
        {active ? (
          <Pressable onPress={toggleMute} style={styles.videoAction} accessibilityLabel={muted ? "Unmute video" : "Mute video"}>
            <Ionicons name={muted ? "volume-mute" : "volume-high"} size={18} color="#fff" />
          </Pressable>
        ) : null}
      </View>

      {active ? (
        <View style={styles.videoProgress} pointerEvents="none">
          <View style={[styles.videoProgressFill, { width: `${progress * 100}%` }]} />
        </View>
      ) : null}
    </View>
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
}: {
  items: PostMedia[];
  initialIndex: number | null;
  onClose: () => void;
  overlay?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(initialIndex ?? 0);
  const listRef = useRef<FlatList<PostMedia>>(null);

  useEffect(() => {
    if (initialIndex != null) setCurrent(initialIndex);
  }, [initialIndex]);

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width));
      setCurrent(Math.max(0, Math.min(items.length - 1, next)));
    },
    [items.length, width],
  );

  return (
    <Modal
      visible={initialIndex != null}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.modal}>
        <FlatList
          ref={listRef}
          data={items}
          key={`${initialIndex ?? 0}-${Math.round(width)}`}
          keyExtractor={(item, itemIndex) => item.id || `viewer-${itemIndex}`}
          horizontal
          pagingEnabled
          bounces={false}
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex ?? 0}
          getItemLayout={(_, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
          onMomentumScrollEnd={onScrollEnd}
          renderItem={({ item, index: itemIndex }) => (
            <View style={{ width, height }}>
              {item.kind === "video" ? (
                <ViewerVideo uri={item.url} active={current === itemIndex} />
              ) : (
                <ZoomableImage uri={item.url} label={item.label} />
              )}
            </View>
          )}
        />

        <View style={[styles.viewerTop, { paddingTop: Math.max(insets.top, 12) }]} pointerEvents="box-none">
          <Pressable style={styles.viewerClose} onPress={onClose} accessibilityLabel="Close media viewer">
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          <Text style={styles.viewerCount}>{current + 1} / {items.length}</Text>
          <View style={styles.viewerClosePlaceholder} />
        </View>

        {items.length > 1 ? <PageDots count={items.length} index={current} /> : null}

        {overlay ? (
          <View
            style={[styles.viewerOverlay, { paddingBottom: Math.max(insets.bottom, 14) }]}
            pointerEvents="box-none"
          >
            {overlay}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function ZoomableImage({ uri, label }: { uri: string; label?: string }) {
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);

  useEffect(() => {
    scale.value = 1;
    startScale.value = 1;
  }, [uri, scale, startScale]);

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      startScale.value = scale.value;
    })
    .onUpdate((event) => {
      scale.value = Math.min(4, Math.max(1, startScale.value * event.scale));
    })
    .onEnd(() => {
      scale.value = withSpring(Math.min(4, Math.max(1, scale.value)), {
        damping: 20,
        stiffness: 220,
      });
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(260)
    .onEnd(() => {
      scale.value = withSpring(scale.value > 1.05 ? 1 : 2.5, {
        damping: 18,
        stiffness: 220,
      });
    });

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, doubleTap)}>
      <Animated.Image
        source={{ uri }}
        style={[styles.viewerMedia, imageStyle]}
        resizeMode="contain"
        accessibilityLabel={label || "Post image"}
      />
    </GestureDetector>
  );
}

function ViewerVideo({ uri, active }: { uri: string; active: boolean }) {
  const player = useVideoPlayer(uri);
  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);
  return (
    <VideoView
      player={player}
      style={styles.viewerMedia}
      contentFit="contain"
      nativeControls
      allowsPictureInPicture
      fullscreenOptions={{ enable: false }}
    />
  );
}

const styles = StyleSheet.create({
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
  videoActions: {
    position: "absolute",
    right: 10,
    bottom: 12,
    flexDirection: "row",
    gap: 7,
  },
  videoAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.58)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  videoProgress: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: "rgba(255,255,255,0.24)",
  },
  videoProgressFill: { height: "100%", backgroundColor: "#fff" },
  docBadge: {
    position: "absolute",
    left: 12,
    bottom: 12,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.62)",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
  },
  docText: { color: "#fff", fontWeight: "700", fontSize: 12 },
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
    fontSize: 11.5,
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
  modal: { flex: 1, backgroundColor: "#000" },
  viewerMedia: { width: "100%", height: "100%" },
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
  viewerCount: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
