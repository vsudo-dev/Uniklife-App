import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as ImageManipulator from "expo-image-manipulator";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureRef } from "react-native-view-shot";
import { Ionicons } from "@expo/vector-icons";
import {
  CROP_ASPECTS,
  FRAME_STYLES,
  MEDIA_FILTERS,
  type CropAspect,
  type FrameStyleId,
  type MediaFilterId,
} from "@/lib/composer";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");
const STAGE_H = Math.min(SCREEN_H * 0.52, 420);

type Tab = "crop" | "zoom" | "filters" | "style";

type Props = {
  visible: boolean;
  uri: string;
  onClose: () => void;
  onDone: (result: {
    uri: string;
    filter: MediaFilterId;
    style: FrameStyleId;
    width?: number;
    height?: number;
  }) => void;
};

function FilterOverlay({ filterId }: { filterId: MediaFilterId }) {
  const f = MEDIA_FILTERS.find((x) => x.id === filterId) ?? MEDIA_FILTERS[0];
  if (f.id === "normal") return null;
  if (f.mono) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.monoOverlay]} />;
  }
  if (!f.tint) return null;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: f.tint, opacity: f.opacity ?? 0.15 },
      ]}
    />
  );
}

export function MediaEditor({ visible, uri, onClose, onDone }: Props) {
  const insets = useSafeAreaInsets();
  const captureNode = useRef<View>(null);
  const [tab, setTab] = useState<Tab>("filters");
  const [aspect, setAspect] = useState<CropAspect>("free");
  const [filter, setFilter] = useState<MediaFilterId>("normal");
  const [frame, setFrame] = useState<FrameStyleId>("soft");
  const [busy, setBusy] = useState(false);
  const [stageW, setStageW] = useState(SCREEN_W - 32);
  const [zoomLevel, setZoomLevel] = useState(1);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const syncZoomLabel = (v: number) => {
    const snapped = [1, 1.5, 2, 2.5, 3].reduce((best, n) =>
      Math.abs(n - v) < Math.abs(best - v) ? n : best,
    );
    setZoomLevel(snapped);
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(3.2, Math.max(1, savedScale.value * e.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      runOnJS(syncZoomLabel)(scale.value);
    });

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      tx.value = savedTx.value + e.translationX;
      ty.value = savedTy.value + e.translationY;
    })
    .onEnd(() => {
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    });

  const composed = Gesture.Simultaneous(pinch, pan);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  const aspectRatio = useMemo(() => {
    const a = CROP_ASPECTS.find((x) => x.id === aspect);
    return a?.ratio;
  }, [aspect]);

  const frameMeta = FRAME_STYLES.find((f) => f.id === frame) ?? FRAME_STYLES[0];

  const cropBox = useMemo(() => {
    const maxW = stageW;
    const maxH = STAGE_H - 24;
    if (!aspectRatio) {
      return { width: maxW, height: maxH };
    }
    let w = maxW;
    let h = w / aspectRatio;
    if (h > maxH) {
      h = maxH;
      w = h * aspectRatio;
    }
    return { width: w, height: h };
  }, [aspectRatio, stageW]);

  function resetTransform() {
    scale.value = withSpring(1);
    savedScale.value = 1;
    setZoomLevel(1);
    tx.value = withSpring(0);
    ty.value = withSpring(0);
    savedTx.value = 0;
    savedTy.value = 0;
  }

  function setZoom(v: number) {
    scale.value = withSpring(v);
    savedScale.value = v;
    setZoomLevel(v);
  }

  async function handleDone() {
    if (busy) return;
    setBusy(true);
    try {
      // 1) Base crop/zoom from current transform approximation
      let outUri = uri;
      let outW: number | undefined;
      let outH: number | undefined;

      try {
        const info = await ImageManipulator.manipulateAsync(uri, [], {
          compress: 1,
          format: ImageManipulator.SaveFormat.JPEG,
        });
        const iw = info.width;
        const ih = info.height;
        const s = Math.max(1, savedScale.value);
        const ratio = aspectRatio ?? iw / ih;

        // Center crop window scaled by zoom
        let cropW = iw / s;
        let cropH = cropW / ratio;
        if (cropH > ih / s) {
          cropH = ih / s;
          cropW = cropH * ratio;
        }
        // Map pan from stage pixels roughly into image pixels
        const panScale = Math.max(iw, ih) / Math.max(cropBox.width, cropBox.height);
        const originX = Math.max(
          0,
          Math.min(iw - cropW, (iw - cropW) / 2 - (savedTx.value * panScale) / s),
        );
        const originY = Math.max(
          0,
          Math.min(ih - cropH, (ih - cropH) / 2 - (savedTy.value * panScale) / s),
        );

        const cropped = await ImageManipulator.manipulateAsync(
          uri,
          [
            {
              crop: {
                originX: Math.round(originX),
                originY: Math.round(originY),
                width: Math.round(cropW),
                height: Math.round(cropH),
              },
            },
            { resize: { width: Math.min(1600, Math.round(cropW)) } },
          ],
          { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG },
        );
        outUri = cropped.uri;
        outW = cropped.width;
        outH = cropped.height;
      } catch {
        // keep original if crop fails
      }

      // 2) Bake filter overlay via view-shot when non-normal
      if (filter !== "normal" && captureNode.current) {
        try {
          const shot = await captureRef(captureNode, {
            format: "jpg",
            quality: 0.92,
            result: "tmpfile",
          });
          if (shot) outUri = shot;
        } catch {
          // keep cropped without filter bake
        }
      }

      onDone({ uri: outUri, filter, style: frame, width: outW, height: outH });
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: "crop", label: "Crop", icon: "crop-outline" },
    { id: "zoom", label: "Zoom", icon: "search-outline" },
    { id: "filters", label: "Filters", icon: "color-filter-outline" },
    { id: "style", label: "Style", icon: "color-palette-outline" },
  ];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <LinearGradient colors={["#070B14", "#0B1220", "#111827"]} style={StyleSheet.absoluteFill} />

        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn} hitSlop={10}>
            <Ionicons name="close" size={22} color="#F8FAFC" />
          </Pressable>
          <Text style={styles.headerTitle}>Edit photo</Text>
          <Pressable
            onPress={() => void handleDone()}
            disabled={busy}
            style={[styles.doneBtn, busy && { opacity: 0.6 }]}
          >
            {busy ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.doneText}>Done</Text>
            )}
          </Pressable>
        </View>

        {/* Stage */}
        <View
          style={styles.stage}
          onLayout={(e) => setStageW(e.nativeEvent.layout.width)}
        >
          <View
            style={[
              styles.cropFrame,
              {
                width: cropBox.width,
                height: cropBox.height,
                borderRadius: frameMeta.radius,
                padding: frameMeta.padding,
                backgroundColor: frameMeta.bg ?? "#000",
                borderWidth: frameMeta.border ? 1.5 : 0,
                borderColor: "rgba(255,255,255,0.35)",
              },
              frameMeta.shadow && styles.frameShadow,
            ]}
          >
            <GestureDetector gesture={composed}>
              <Animated.View style={[styles.imageWrap, imageStyle]}>
                <Image
                  source={{ uri }}
                  style={styles.image}
                  contentFit="cover"
                  transition={120}
                />
                <FilterOverlay filterId={filter} />
              </Animated.View>
            </GestureDetector>
          </View>

          {/* Hidden capture target at final crop size for baking filter */}
          <View style={styles.captureOff} pointerEvents="none">
            <View
              ref={captureNode}
              collapsable={false}
              style={{ width: 720, height: Math.round(720 / (aspectRatio || 1)), overflow: "hidden" }}
            >
              <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <FilterOverlay filterId={filter} />
            </View>
          </View>
        </View>

        {/* Tabs */}
        <View style={styles.tabRow}>
          {tabs.map((t) => {
            const on = tab === t.id;
            return (
              <Pressable key={t.id} onPress={() => setTab(t.id)} style={[styles.tab, on && styles.tabOn]}>
                <Ionicons name={t.icon} size={18} color={on ? "#fff" : "#94A3B8"} />
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Controls */}
        <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {tab === "crop" && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {CROP_ASPECTS.map((a) => {
                const on = aspect === a.id;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => {
                      setAspect(a.id);
                      resetTransform();
                    }}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{a.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {tab === "zoom" && (
            <View style={styles.zoomBlock}>
              <Text style={styles.hint}>Pinch the photo or use the slider</Text>
              <View style={styles.sliderRow}>
                <Ionicons name="remove" size={18} color="#94A3B8" />
                <View style={styles.sliderTrack}>
                  {[1, 1.5, 2, 2.5, 3].map((v) => (
                    <Pressable
                      key={v}
                      onPress={() => setZoom(v)}
                      style={[styles.zoomDot, zoomLevel === v && styles.zoomDotOn]}
                    >
                      <Text style={styles.zoomDotText}>{v}×</Text>
                    </Pressable>
                  ))}
                </View>
                <Ionicons name="add" size={18} color="#94A3B8" />
              </View>
              <Pressable onPress={resetTransform} style={styles.resetBtn}>
                <Ionicons name="refresh-outline" size={16} color="#E2E8F0" />
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
            </View>
          )}

          {tab === "filters" && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {MEDIA_FILTERS.map((f) => {
                const on = filter === f.id;
                return (
                  <Pressable key={f.id} onPress={() => setFilter(f.id)} style={styles.filterItem}>
                    <View style={[styles.filterThumb, on && styles.filterThumbOn]}>
                      <Image source={{ uri }} style={styles.filterImg} contentFit="cover" />
                      <FilterOverlay filterId={f.id} />
                    </View>
                    <Text style={[styles.filterLabel, on && styles.filterLabelOn]}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {tab === "style" && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {FRAME_STYLES.map((f) => {
                const on = frame === f.id;
                return (
                  <Pressable key={f.id} onPress={() => setFrame(f.id)} style={styles.filterItem}>
                    <View
                      style={[
                        styles.styleThumb,
                        {
                          borderRadius: Math.min(f.radius, 16),
                          borderWidth: f.border ? 1.5 : on ? 2 : 0,
                          borderColor: on ? "#60A5FA" : "rgba(255,255,255,0.25)",
                          padding: f.padding ? 4 : 0,
                          backgroundColor: f.bg ?? "#1E293B",
                        },
                      ]}
                    >
                      <Image
                        source={{ uri }}
                        style={{
                          width: "100%",
                          height: "100%",
                          borderRadius: Math.max(0, Math.min(f.radius, 12) - 2),
                        }}
                        contentFit="cover"
                      />
                    </View>
                    <Text style={[styles.filterLabel, on && styles.filterLabelOn]}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#070B14" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  doneBtn: {
    minWidth: 72,
    height: 36,
    borderRadius: 999,
    backgroundColor: "#2563EB",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  doneText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  stage: {
    height: STAGE_H,
    marginHorizontal: 16,
    borderRadius: 24,
    backgroundColor: "rgba(15,23,42,0.8)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  cropFrame: {
    overflow: "hidden",
    maxWidth: "100%",
  },
  frameShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#60A5FA",
        shadowOpacity: 0.25,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
      },
      android: { elevation: 10 },
    }),
  },
  imageWrap: { width: "100%", height: "100%" },
  image: { width: "100%", height: "100%" },
  monoOverlay: {
    backgroundColor: "#94A3B8",
    opacity: 0.55,
  },
  captureOff: {
    position: "absolute",
    left: -4000,
    top: 0,
    opacity: 0,
  },
  tabRow: {
    flexDirection: "row",
    marginTop: 14,
    marginHorizontal: 16,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 16,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
    gap: 3,
  },
  tabOn: { backgroundColor: "rgba(37,99,235,0.9)" },
  tabText: { color: "#94A3B8", fontSize: 11, fontWeight: "700" },
  tabTextOn: { color: "#fff" },
  controls: {
    flex: 1,
    paddingTop: 16,
    paddingHorizontal: 12,
  },
  chipRow: { gap: 8, paddingHorizontal: 4, alignItems: "center" },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  chipOn: { backgroundColor: "#fff", borderColor: "#fff" },
  chipText: { color: "#CBD5E1", fontWeight: "800", fontSize: 13 },
  chipTextOn: { color: "#0F172A" },
  zoomBlock: { alignItems: "center", gap: 14, paddingTop: 4 },
  hint: { color: "#94A3B8", fontSize: 12, fontWeight: "600" },
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    width: "100%",
    paddingHorizontal: 8,
  },
  sliderTrack: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 14,
    padding: 6,
  },
  zoomDot: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  zoomDotOn: { backgroundColor: "#2563EB" },
  zoomDotText: { color: "#E2E8F0", fontWeight: "800", fontSize: 12 },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  resetText: { color: "#E2E8F0", fontWeight: "700", fontSize: 12 },
  filterRow: { gap: 12, paddingHorizontal: 4 },
  filterItem: { alignItems: "center", width: 78 },
  filterThumb: {
    width: 72,
    height: 72,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: "#1E293B",
  },
  filterThumbOn: { borderColor: "#60A5FA" },
  filterImg: { width: "100%", height: "100%" },
  filterLabel: {
    marginTop: 6,
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "700",
  },
  filterLabelOn: { color: "#F8FAFC" },
  styleThumb: {
    width: 72,
    height: 72,
    overflow: "hidden",
  },
});
