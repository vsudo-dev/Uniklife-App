import { useState } from "react";
import {
  Image,
  useWindowDimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import type { PostMedia } from "@/lib/types";
import { colors } from "@/lib/theme";

const HEIGHT = 220;

export function PostMediaCarousel({ items }: { items: PostMedia[] }) {
  // Card: marginHorizontal 12 + padding 14 on each side
  const slideW = useWindowDimensions().width - 12 * 2 - 14 * 2;
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  if (!items.length) return null;

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / (slideW + 8));
          setIndex(i);
        }}
        contentContainerStyle={styles.row}
      >
        {items.map((m, i) => (
          <Pressable key={m.id || i} onPress={() => setViewer(i)} style={[styles.slide, { width: slideW }]}>
            {m.kind === "video" ? (
              <VideoThumb uri={m.url} />
            ) : (
              <Image source={{ uri: m.url }} style={styles.media} resizeMode="cover" />
            )}
            {m.kind === "doc" && (
              <View style={styles.docBadge}>
                <Ionicons name="document-text" size={16} color="#fff" />
                <Text style={styles.docText}>{m.label || "Document"}</Text>
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>
      {items.length > 1 && (
        <View style={styles.dots}>
          {items.map((_, i) => (
            <View key={i} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      )}

      <Modal visible={viewer != null} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.modal}>
          <Pressable style={styles.close} onPress={() => setViewer(null)}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
          {viewer != null && items[viewer] && (
            <MediaFull item={items[viewer]!} />
          )}
          {items.length > 1 && viewer != null && (
            <View style={styles.modalNav}>
              <Pressable
                disabled={viewer <= 0}
                onPress={() => setViewer((v) => Math.max(0, (v ?? 0) - 1))}
                style={styles.navBtn}
              >
                <Ionicons name="chevron-back" size={28} color="#fff" />
              </Pressable>
              <Text style={styles.modalCount}>
                {viewer + 1} / {items.length}
              </Text>
              <Pressable
                disabled={viewer >= items.length - 1}
                onPress={() => setViewer((v) => Math.min(items.length - 1, (v ?? 0) + 1))}
                style={styles.navBtn}
              >
                <Ionicons name="chevron-forward" size={28} color="#fff" />
              </Pressable>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

/* expo-video is hook-based (useVideoPlayer), so each video lives in its own
   component — a hook can't be called inside the carousel's map(). */

/** Carousel tile: muted, paused, no controls — tap opens the full viewer. */
function VideoThumb({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.muted = true;
    p.pause();
  });
  return (
    <View style={styles.videoBox}>
      <VideoView
        player={player}
        style={styles.media}
        contentFit="cover"
        nativeControls={false}
      />
      <View style={styles.playBadge} pointerEvents="none">
        <Ionicons name="play" size={22} color="#fff" />
      </View>
    </View>
  );
}

/** Full-screen video: autoplays with native controls. */
function VideoFull({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={styles.full}
      contentFit="contain"
      nativeControls
      fullscreenOptions={{ enable: true }}
    />
  );
}

function MediaFull({ item }: { item: PostMedia }) {
  if (item.kind === "video") {
    return <VideoFull uri={item.url} />;
  }
  return <Image source={{ uri: item.url }} style={styles.full} resizeMode="contain" />;
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  row: { gap: 8 },
  slide: {
    height: HEIGHT,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: colors.border,
  },
  media: { width: "100%", height: "100%" },
  videoBox: { flex: 1 },
  playBadge: {
    position: "absolute",
    alignSelf: "center",
    top: "40%",
    height: 48,
    width: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  docBadge: {
    position: "absolute",
    left: 10,
    bottom: 10,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  docText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 5, marginTop: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { backgroundColor: colors.blue, width: 14 },
  modal: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.94)",
    justifyContent: "center",
  },
  close: { position: "absolute", top: 52, right: 18, zIndex: 2, padding: 8 },
  full: { width: "100%", height: "70%" },
  modalNav: {
    position: "absolute",
    bottom: 48,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  navBtn: { padding: 12 },
  modalCount: { color: "#fff", fontWeight: "700" },
});
