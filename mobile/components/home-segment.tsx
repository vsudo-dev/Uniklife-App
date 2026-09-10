/**
 * Home's pane switch — X-style tabs: the feed · Explore.
 *
 * A sliding blue underline, white/grey labels, no filled pill. Same interaction
 * as X's For you / Following: tap the inactive half to switch, tap the active
 * half (or its chevron) to open the feed-mode picker.
 *
 * The feed comes FIRST and opens first: Home is the feed, and Explore is where
 * you go from it.
 */
import { useState } from "react";
import { Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import Animated, { interpolate, useAnimatedStyle, withSpring, type SharedValue } from "react-native-reanimated";
import {
  ChevronDown,
  Compass,
} from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { useTheme } from "@/providers/theme-provider";
import type { ReiconProps } from "@/components/ui/tint-icon";

export type HomePane = "explore" | "feed";

/** Row height including its padding — Home pads its scrollers by this. */
export const HOME_SEGMENT_HEIGHT = 52;

const TRACK_H = 44;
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
   * 0 = feed, 1 = Explore. When set, the underline tracks the pager
   * instead of jumping after the page has already changed.
   */
  progress?: SharedValue<number>;
}) {
  const { colors } = useTheme();
  const [trackW, setTrackW] = useState(0);
  /* Half the track. The pill this used to draw had an inner PAD, and the
     rewrite to X’s underline dropped both the pill and the constant but left
     this line reading it — a ReferenceError on the home screen. With no pill,
     each half is simply half the track. */
  const segW = trackW > 0 ? trackW / 2 : 0;

  const onFeed = pane === "feed";
  const FeedIcon = feedIcon;

  // Underline is measured, not assumed: the row is width-100%, so half of it
  // is only knowable after layout. Tracks the pager so the line moves with
  // the finger, the way X's For you / Following underline does.
  const underline = useAnimatedStyle(() => {
    const x = progress
      ? interpolate(progress.value, [0, 1], [0, segW], "clamp")
      : withSpring(onFeed ? 0 : segW, SPRING);
    return {
      width: Math.max(0, segW),
      transform: [{ translateX: x }],
    };
  });

  return (
    <View style={styles.wrap}>
      <View
        onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
        style={styles.track}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.underline,
            { backgroundColor: colors.blue },
            underline,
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
            size={16}
            weight={onFeed ? "Filled" : "Outline"}
            color={onFeed ? colors.text : colors.muted}
          />
          <Text
            style={[
              styles.label,
              { color: onFeed ? colors.text : colors.muted },
              onFeed && styles.labelOn,
            ]}
            numberOfLines={1}
          >
            {feedLabel}
          </Text>
          <ChevronDown
            size={13}
            color={onFeed ? colors.text : colors.muted}
            strokeWidth={2.4}
            style={styles.chevron}
          />
        </Touchable>

        <Touchable
          onPress={() => onPane("explore")}
          scaleTo={1}
          dimTo={!onFeed ? 1 : 0.7}
          haptics={onFeed ? "segment" : null}
          style={styles.seg}
          accessibilityRole="tab"
          selected={!onFeed}
          accessibilityLabel="Explore"
        >
          <Compass
            size={16}
            weight={onFeed ? "Outline" : "Filled"}
            color={onFeed ? colors.muted : colors.text}
          />
          <Text
            style={[
              styles.label,
              { color: onFeed ? colors.muted : colors.text },
              !onFeed && styles.labelOn,
            ]}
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
    justifyContent: "flex-end",
  },
  track: {
    flexDirection: "row",
    alignItems: "center",
    height: TRACK_H,
  },
  underline: {
    position: "absolute",
    left: 0,
    bottom: 0,
    height: 3.5,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  seg: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: TRACK_H,
  },
  label: {
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  labelOn: {
    fontWeight: "800",
  },
  chevron: { marginLeft: -2 },
});
