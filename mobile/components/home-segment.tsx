/**
 * Home's pane switch — a two-segment capsule: the feed · Explore.
 *
 * Home used to carry a four-chip filter row (For You / Following / Trending /
 * Latest) with a sliding underline, and Explore was a bottom tab. Both now live
 * in this one capsule, so the top of Home answers one question — read or browse
 * — instead of four.
 *
 * The feed comes FIRST and opens first: Home is the feed, and Explore is where
 * you go from it. Putting discovery in front of the thing people opened the app
 * for made the feed feel like a second screen.
 *
 * The feed segment is labelled with the ACTIVE mode, not the word "Feed": a
 * picker whose trigger doesn't say what is selected forces you to open it to
 * find out where you are.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import Animated, { interpolate, useAnimatedStyle, withSpring, type SharedValue } from "react-native-reanimated";
import {
  ChevronDown,
  Compass,
} from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { onColor } from "@/lib/color";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";
import type { ReiconProps } from "@/components/ui/tint-icon";

export type HomePane = "explore" | "feed";

/** Row height including its padding — Home pads its scrollers by this. */
export const HOME_SEGMENT_HEIGHT = 52;

const TRACK_H = 40;
const PAD = 3;
const SPRING = { damping: 22, stiffness: 300, mass: 0.6 };

export function HomeSegment({
  pane,
  onPane,
  feedLabel,
  feedIcon,
  onOpenFilters,
  progress,
}: {
  pane: HomePane;
  onPane: (pane: HomePane) => void;
  /** Label of the active feed mode, e.g. "For You" / "Trending". */
  feedLabel: string;
  feedIcon: React.ComponentType<ReiconProps>;
  onOpenFilters: () => void;
  /**
   * 0 = feed, 1 = Explore. When set, the capsule thumb tracks the pager
   * instead of jumping after the page has already changed.
   */
  progress?: SharedValue<number>;
}) {
  const { colors } = useTheme();
  const [trackW, setTrackW] = useState(0);
  const segW = trackW > 0 ? (trackW - PAD * 2) / 2 : 0;

  const onFeed = pane === "feed";
  const ink = onColor(colors.blue);
  const FeedIcon = feedIcon;

  // The thumb is measured, not assumed: the capsule is width-100% of a padded
  // row, so half of it is only knowable after layout.
  const thumb = useAnimatedStyle(() => {
    const x = progress
      ? interpolate(progress.value, [0, 1], [0, segW], "clamp")
      : withSpring(onFeed ? 0 : segW, SPRING);
    return {
      width: segW,
      transform: [{ translateX: x }],
    };
  });

  return (
    <View style={styles.wrap}>
      <View
        onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
        style={[
          styles.track,
          { backgroundColor: colors.card2, borderColor: colors.border },
        ]}
      >
        {/* Brand-filled thumb, seeded without animating in from x=0 on first
            layout (segW is 0 until then, so the spring has nowhere to travel). */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              backgroundColor: colors.blue,
              boxShadow: shadow(0, 2, 8, colors.blue, 0.3),
            },
            thumb,
          ]}
        />

        <Touchable
          /* Tapping the inactive half switches to it; tapping the active half
             opens the mode picker. One control, two jobs, in the order people
             expect — the same behaviour as the chevron on X's "For you". */
          onPress={() => (onFeed ? onOpenFilters() : onPane("feed"))}
          scaleTo={1}
          dimTo={onFeed ? 1 : 0.7}
          haptics={onFeed ? "selection" : "segment"}
          style={styles.seg}
          accessibilityRole="tab"
          selected={onFeed}
          accessibilityLabel={
            onFeed ? `Feed: ${feedLabel}. Change feed` : `Feed: ${feedLabel}`
          }
        >
          <FeedIcon
            size={15}
            weight={onFeed ? "Filled" : "Outline"}
            color={onFeed ? ink : colors.muted}
          />
          <Text
            style={[styles.label, { color: onFeed ? ink : colors.muted }]}
            numberOfLines={1}
          >
            {feedLabel}
          </Text>
          <ChevronDown
            size={13}
            color={onFeed ? ink : colors.muted}
            strokeWidth={2.4}
            style={styles.chevron}
          />
        </Touchable>

        <Touchable
          onPress={() => onPane("explore")}
          scaleTo={1}
          dimTo={onFeed ? 1 : 0.7}
          haptics={onFeed ? "segment" : null}
          style={styles.seg}
          accessibilityRole="tab"
          selected={!onFeed}
          accessibilityLabel="Explore"
        >
          <Compass
            size={15}
            weight={onFeed ? "Outline" : "Filled"}
            color={onFeed ? colors.muted : ink}
          />
          <Text
            style={[styles.label, { color: onFeed ? colors.muted : ink }]}
            numberOfLines={1}
          >
            Explore
          </Text>
        </Touchable>
      </View>
    </View>
  );
}

const styles = sheet({
  wrap: {
    height: HOME_SEGMENT_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  track: {
    flexDirection: "row",
    alignItems: "center",
    height: TRACK_H,
    padding: PAD,
    borderRadius: 999,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    position: "absolute",
    left: PAD,
    top: PAD,
    bottom: PAD,
    borderRadius: 999,
    borderCurve: "continuous",
  },
  seg: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: TRACK_H - PAD * 2,
  },
  label: {
    fontSize: 13.5,
    fontWeight: "800",
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  // Nudged in so the label stays optically centred in its half.
  chevron: { marginLeft: -2 },
});
