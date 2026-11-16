/**
 * Full-screen viewer for chat attachments — zoom, pan, and download.
 *
 * WHAT WAS WRONG
 *
 * The previous viewer was a Pressable wrapping an Image styled
 * `width: "100%", height: "82%"`. A PERCENTAGE height only resolves if the parent has a
 * definite height, and inside a transparent Modal it did not reliably get one — so the
 * image computed to zero height and opened blank. The URLs were never the problem: both
 * stored attachments return 200 with the right MIME type and real bytes.
 *
 * It also had no zoom and no download, and files could not be opened at all.
 *
 * This version lays out with absoluteFill and flex instead of percentages, so there is
 * no dependency on an ancestor's measured height.
 *
 * GESTURES
 *
 * Pinch to zoom, pan while zoomed, double-tap to toggle. The same composition the feed's
 * viewer uses (Simultaneous(pinch, pan) with an Exclusive double/single tap), because it
 * is already proven on this codebase rather than newly invented here.
 *
 * Tap-to-dismiss is disabled while zoomed: at 2.5x every pan ends in a tap-like release
 * and the viewer would close under you mid-inspection.
 */

import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { sheet } from "@/lib/sheet";
import { Image } from "expo-image";
import { ImageIcon, FileText, X, Download, ExternalLink } from "@/components/ui/app-icon";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Touchable } from "@/components/ui/press";
import { haptic } from "@/lib/haptics";
import { saveMediaToLibrary } from "@/lib/media-save";
import { toastError, toastSuccess } from "@/lib/feedback";

export type ChatMediaItem = {
  url: string;
  /** Photos open inline and save to the gallery; files open in the system handler. */
  isImage: boolean;
  name?: string;
  mime?: string;
};

export function ChatMediaViewer({
  item,
  onClose,
}: {
  item: ChatMediaItem | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const stx = useSharedValue(0);
  const sty = useSharedValue(0);
  /** Vertical drag at fit size: swipe down (or up) to dismiss, as in post-media. */
  const dragY = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  const reset = useCallback(() => {
    scale.value = 1;
    saved.value = 1;
    tx.value = 0;
    ty.value = 0;
    stx.value = 0;
    sty.value = 0;
    dragY.value = 0;
    setZoomed(false);
  }, [scale, saved, tx, ty, stx, sty, dragY]);

  // A new attachment starts fresh: reopening must not inherit the last one's zoom.
  useEffect(() => {
    reset();
    setLoading(!!item?.isImage);
    setFailed(false);
  }, [item?.url, item?.isImage, reset]);

  const flagZoom = useCallback((v: boolean) => setZoomed(v), []);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(5, Math.max(1, saved.value * e.scale));
    })
    .onEnd(() => {
      saved.value = scale.value;
      if (scale.value <= 1.02) {
        scale.value = withSpring(1);
        tx.value = withSpring(0);
        ty.value = withSpring(0);
        saved.value = 1;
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
      tx.value = stx.value + e.translationX;
      ty.value = sty.value + e.translationY;
    });

  /**
   * Swipe down (or up) to dismiss, mirroring the post-media viewer. Only when not
   * zoomed: zoomed, a vertical drag pans the picture instead.
   */
  const dismissPan = Gesture.Pan()
    .enabled(!zoomed)
    .activeOffsetY([-14, 14])
    .failOffsetX([-18, 18])
    .onUpdate((e) => {
      dragY.value = e.translationY;
    })
    .onEnd((e) => {
      const far = Math.abs(e.translationY) > 120 || Math.abs(e.velocityY) > 900;
      if (far) {
        const dir = (e.translationY || e.velocityY) < 0 ? -1 : 1;
        dragY.value = withTiming(dir * height, { duration: 170 }, (finished) => {
          if (finished) runOnJS(onClose)();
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
        saved.value = 1;
        runOnJS(flagZoom)(false);
      } else {
        scale.value = withSpring(2.5);
        saved.value = 2.5;
        runOnJS(flagZoom)(true);
      }
    });

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .maxDuration(260)
    .onEnd((_e, ok) => {
      // Never while zoomed — a pan release reads as a tap and would close the viewer
      // in the middle of inspecting the image.
      if (ok && scale.value <= 1.02) runOnJS(onClose)();
    });

  const imgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value + dragY.value }, { scale: scale.value }],
  }));
  // Backdrop fades as the image is dragged away; the chrome fades faster.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, height * 0.5], [1, 0.1], Extrapolation.CLAMP),
  }));
  const chromeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, 90], [1, 0], Extrapolation.CLAMP),
  }));

  const download = useCallback(async () => {
    if (!item || saving) return;
    setSaving(true);
    haptic("selection");
    if (item.isImage) {
      const res = await saveMediaToLibrary(item.url, "image");
      setSaving(false);
      if (res.ok) toastSuccess("Saved", "Added to your photos.");
      else toastError("Could not save", res.error);
      return;
    }
    // Files go to the system handler rather than the photo library: a PDF is not a
    // photo, and MediaLibrary rejects it. This keeps documents working without adding
    // a native sharing module.
    setSaving(false);
    try {
      await Linking.openURL(item.url);
    } catch {
      toastError("Could not open", "No app on this device can open that file.");
    }
  }, [item, saving]);

  if (!item) return null;

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      {/* Own gesture root: gesture-handler gestures do not fire inside an RN Modal
          unless the modal's tree has one. */}
      <GestureHandlerRootView style={styles.root}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
        <GestureDetector
          gesture={Gesture.Simultaneous(pinch, pan, dismissPan, Gesture.Exclusive(doubleTap, singleTap))}
        >
          <View style={styles.stage}>
            {item.isImage ? (
              <>
                <Animated.View style={[styles.fill, imgStyle]}>
                  <Image
                    source={item.url}
                    style={styles.fill}
                    contentFit="contain"
                    transition={120}
                    onLoadEnd={() => setLoading(false)}
                    onError={() => {
                      setLoading(false);
                      setFailed(true);
                    }}
                    accessibilityLabel={item.name || "Photo"}
                  />
                </Animated.View>
                {loading ? <ActivityIndicator color="#fff" style={styles.spinner} /> : null}
                {failed ? (
                  <View style={styles.failed}>
                    <ImageIcon size={34} color="rgba(255,255,255,0.5)" strokeWidth={1.8} />
                    <Text style={styles.failedText}>This photo could not be loaded.</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.fileCard}>
                <FileText size={44} color="#fff" strokeWidth={1.8} />
                <Text style={styles.fileName} numberOfLines={2}>
                  {item.name || "File"}
                </Text>
                <Text style={styles.fileHint}>Open to view or save it</Text>
              </View>
            )}
          </View>
        </GestureDetector>

        <Animated.View style={[styles.bar, { paddingTop: Math.max(insets.top, 10) }, chromeStyle]}>
          <Touchable onPress={onClose} style={styles.btn} hitSlop={10} accessibilityLabel="Close">
            <X size={24} color="#fff" strokeWidth={2.4} />
          </Touchable>
          <View style={{ flex: 1 }} />
          <Touchable
            onPress={() => void download()}
            style={styles.btn}
            hitSlop={10}
            disabled={saving}
            accessibilityLabel={item.isImage ? "Save photo" : "Open file"}
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : item.isImage ? (
              <Download size={22} color="#fff" strokeWidth={2} />
            ) : (
              <ExternalLink size={22} color="#fff" strokeWidth={2} />
            )}
          </Touchable>
        </Animated.View>

        {zoomed ? (
          <View style={[styles.hint, { bottom: Math.max(insets.bottom, 16) }]}>
            <Text style={styles.hintText}>Double-tap to fit</Text>
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = sheet({
  root: { flex: 1 },
  // Separate layer so it can fade during swipe-to-dismiss.
  backdrop: { backgroundColor: "rgba(0,0,0,0.96)" },
  // flex + absoluteFill rather than a percentage height. The old viewer used
  // height: "82%", which resolves to zero when no ancestor has a definite height —
  // that is why attachments opened blank.
  stage: { flex: 1, alignItems: "center", justifyContent: "center" },
  fill: { width: "100%", height: "100%" },
  spinner: { position: "absolute" },
  failed: { position: "absolute", alignItems: "center", gap: 10, paddingHorizontal: 30 },
  failedText: { color: "rgba(255,255,255,0.72)", fontSize: 14, textAlign: "center" },
  fileCard: { alignItems: "center", gap: 10, paddingHorizontal: 34 },
  fileName: { color: "#fff", fontSize: 16, fontWeight: "800", textAlign: "center" },
  fileHint: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  btn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  hint: { position: "absolute", alignSelf: "center" },
  hintText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 12,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: "hidden",
  },
});
