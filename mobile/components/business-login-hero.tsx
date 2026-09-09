import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Sparkles } from "@/components/ui/app-icon";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { sheet } from "@/lib/sheet";
import { shadow } from "@/lib/shadow";

const COLLAGE = require("../assets/business-login-collage.webp");
const GAP = 8;

type Direction = "left" | "right";

export function BusinessLoginHero({ safeTop }: { safeTop: number }) {
  const { width } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState(false);
  const tileWidth = Math.max(132, Math.min(172, Math.round(width * 0.41)));
  const tileHeight = Math.round(tileWidth * 0.7);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (alive) setReduceMotion(enabled);
    });
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return (
    <View style={styles.hero}>
      <LinearGradient
        colors={["#08152B", "#0A1D3E", "#07111F"]}
        style={styles.heroFill}
      />

      <View style={[styles.brandRow, { paddingTop: Math.max(safeTop + 8, 18) }]}>
        <View style={styles.wordmark}>
          <LinearGradient
            colors={["#3B82F6", "#4F46E5"]}
            style={styles.brandMark}
          >
            <Text style={styles.brandMarkText}>U</Text>
          </LinearGradient>
          <Text style={styles.brandText}>
            Unik<Text style={styles.brandAccent}>life</Text>
          </Text>
        </View>
        <View style={styles.businessPill}>
          <Sparkles size={12} color="#93C5FD" strokeWidth={2.4} />
          <Text style={styles.businessPillText}>INDIA&apos;S BUSINESS OS</Text>
        </View>
      </View>

      <View style={styles.rails} accessibilityLabel="Businesses growing with Uniklife">
        <MarqueeRail
          row={0}
          direction="right"
          tileWidth={tileWidth}
          tileHeight={tileHeight}
          reduceMotion={reduceMotion}
        />
        <MarqueeRail
          row={1}
          direction="left"
          tileWidth={tileWidth}
          tileHeight={tileHeight}
          reduceMotion={reduceMotion}
        />
      </View>

      <LinearGradient
        pointerEvents="none"
        colors={["#07111F", "rgba(7,17,31,0)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.edgeFade, styles.edgeFadeLeft]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(7,17,31,0)", "#07111F"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.edgeFade, styles.edgeFadeRight]}
      />

      <LinearGradient
        pointerEvents="none"
        colors={["rgba(7,17,31,0)", "#07111F"]}
        style={styles.bottomFade}
      />
    </View>
  );
}

function MarqueeRail({
  row,
  direction,
  tileWidth,
  tileHeight,
  reduceMotion,
}: {
  row: 0 | 1;
  direction: Direction;
  tileWidth: number;
  tileHeight: number;
  reduceMotion: boolean;
}) {
  const translate = useSharedValue(0);
  const setWidth = (tileWidth + GAP) * 4;
  // The generated source is a true 4×2 contact sheet (1714×918). Scale it
  // proportionally, then centre-crop each portrait cell into our landscape rail.
  const sourceRowHeight = tileWidth * (918 / 1714) * 2;
  const verticalCrop = Math.max(0, (sourceRowHeight - tileHeight) / 2);

  useEffect(() => {
    cancelAnimation(translate);
    if (reduceMotion) {
      translate.value = direction === "right" ? -setWidth * 0.38 : -setWidth * 0.1;
      return;
    }

    const start = direction === "right" ? -setWidth : 0;
    const end = direction === "right" ? 0 : -setWidth;
    translate.value = start;
    translate.value = withRepeat(
      withTiming(end, {
        duration: row === 0 ? 24_000 : 27_000,
        easing: Easing.linear,
      }),
      -1,
      false,
    );
    return () => cancelAnimation(translate);
  }, [direction, reduceMotion, row, setWidth, translate]);

  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: translate.value }],
  }));

  const items = [0, 1, 2, 3, 0, 1, 2, 3];

  return (
    <View style={[styles.railWindow, { height: tileHeight }]}>
      <Animated.View style={[styles.track, motion]}>
        {items.map((column, index) => (
          <View
            key={`${row}-${index}`}
            accessible={false}
            style={[
              styles.tile,
              {
                width: tileWidth,
                height: tileHeight,
              },
            ]}
          >
            <Image
              source={COLLAGE}
              contentFit="fill"
              accessible={false}
              style={{
                position: "absolute",
                width: tileWidth * 4,
                height: sourceRowHeight * 2,
                left: -column * tileWidth,
                top: -row * sourceRowHeight - verticalCrop,
              }}
            />
            <LinearGradient
              pointerEvents="none"
              colors={["rgba(255,255,255,0.08)", "rgba(3,8,18,0.18)"]}
              style={styles.tileTone}
            />
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = sheet({
  hero: {
    overflow: "hidden",
    backgroundColor: "#07111F",
    paddingBottom: 30,
  },
  heroFill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  brandRow: {
    zIndex: 4,
    minHeight: 66,
    paddingHorizontal: 20,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  wordmark: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: shadow(0, 7, 18, "#2563EB", 0.38),
  },
  brandMarkText: { color: "#FFFFFF", fontSize: 17, fontWeight: "900" },
  brandText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.8,
  },
  brandAccent: { color: "#60A5FA" },
  businessPill: {
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.22)",
    backgroundColor: "rgba(29,78,216,0.16)",
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  businessPillText: {
    color: "#DBEAFE",
    fontSize: 8.5,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  rails: { gap: GAP, zIndex: 1 },
  railWindow: { overflow: "hidden" },
  track: {
    flexDirection: "row",
    gap: GAP,
  },
  tile: {
    overflow: "hidden",
    borderRadius: 18,
    borderCurve: "continuous",
    backgroundColor: "#10213B",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  tileTone: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  edgeFade: {
    zIndex: 3,
    position: "absolute",
    top: 58,
    bottom: 18,
    width: 46,
  },
  edgeFadeLeft: { left: 0 },
  edgeFadeRight: { right: 0 },
  bottomFade: {
    zIndex: 2,
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: 54,
  },
});
