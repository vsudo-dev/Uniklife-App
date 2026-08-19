/**
 * A club's pane switch — the Home capsule, widened to five.
 *
 * Home answers one question with two segments (browse or read). A club answers
 * five: Overview, Chat, Ask, Events, People. The interaction is deliberately
 * identical to Home's — the thumb tracks `progress` 1:1 while the finger is
 * down, so the control is never lagging behind the page it describes — because
 * a second, different way to change panes is a second thing to learn.
 *
 * WHAT CHANGED FOR FIVE, AND WHY
 *
 * The thumb is the brand blue, the same fill Home's capsule uses. An earlier cut
 * of this filled it with the CLUB's own accent instead, on the reasoning that
 * clubs are places and the chrome may as well say which one. In the app that
 * read as wrong: community accents are seeded per club across the whole hue
 * circle, so the one piece of chrome a member navigates by changed colour on
 * every club they opened, and half of those colours belong to no palette this
 * app uses. Chrome is the platform's, not the content's — the club's identity is
 * carried by its cover and avatar, which are actually its own.
 *
 * Labels drop from Home's 13.5 to 12: five segments share the width two used to
 * have, and 12 is the size at which "Overview" still clears its 65dp segment on
 * the narrowest phone this app ships to. Below that it would need truncating,
 * which is the point where a segmented control stops being readable at a glance.
 *
 * Counts on Events and People mirror the web club page, which badges exactly
 * those two. They are the panes whose value is "is there anything in here" —
 * a count answers that without a tap. Overview, Chat and Ask are never badged:
 * chat unread is a different idea and would need to mean something live.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { sheet } from "@/lib/sheet";
import { Touchable } from "@/components/ui/press";
import { onColor } from "@/lib/color";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";

export type ClubTabId = "overview" | "chat" | "ask" | "events" | "people";

export const CLUB_TABS: readonly { id: ClubTabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask" },
  { id: "events", label: "Events" },
  { id: "people", label: "People" },
] as const;

/** Row height including its padding — the club header reserves exactly this. */
export const CLUB_SEGMENT_HEIGHT = 50;

const TRACK_H = 38;
const PAD = 3;
const SPRING = { damping: 22, stiffness: 300, mass: 0.6 };

export function CommunitySegment({
  active,
  onChange,
  progress,
  counts,
  translate,
}: {
  active: ClubTabId;
  onChange: (id: ClubTabId) => void;
  /**
   * 0…4, fractional while the finger is down. When set, the thumb tracks the
   * pager instead of jumping once the page has already changed.
   */
  progress?: SharedValue<number>;
  /** Per-pane counts. Only Events and People render one, and only when > 0. */
  counts?: Partial<Record<ClubTabId, number>>;
  /** The screen's `t`. Labels live here, so translation has to reach them. */
  translate?: (s: string) => string;
}) {
  const { colors } = useTheme();
  const [trackW, setTrackW] = useState(0);
  const count = CLUB_TABS.length;
  const segW = trackW > 0 ? (trackW - PAD * 2) / count : 0;

  const fill = colors.blue;
  const ink = onColor(fill);
  const activeIndex = Math.max(
    0,
    CLUB_TABS.findIndex((t) => t.id === active),
  );

  // Measured, not assumed: the capsule is width-100% of a padded row, so a
  // fifth of it is only knowable after layout.
  const thumb = useAnimatedStyle(() => {
    const x = progress
      ? interpolate(
          progress.value,
          [0, count - 1],
          [0, segW * (count - 1)],
          "clamp",
        )
      : withSpring(activeIndex * segW, SPRING);
    return { width: segW, transform: [{ translateX: x }] };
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
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            { backgroundColor: fill, boxShadow: shadow(0, 2, 8, fill, 0.3) },
            thumb,
          ]}
        />

        {CLUB_TABS.map((tab) => {
          const on = tab.id === active;
          const n = counts?.[tab.id] ?? 0;
          const showCount = n > 0 && (tab.id === "events" || tab.id === "people");
          const label = translate ? translate(tab.label) : tab.label;
          return (
            <Touchable
              key={tab.id}
              onPress={() => onChange(tab.id)}
              scaleTo={1}
              dimTo={on ? 1 : 0.7}
              haptics={on ? null : "segment"}
              style={styles.seg}
              accessibilityRole="tab"
              selected={on}
              accessibilityLabel={showCount ? `${label}, ${n}` : label}
            >
              <Text
                style={[styles.label, { color: on ? ink : colors.muted }]}
                numberOfLines={1}
              >
                {label}
              </Text>
              {showCount ? (
                <Text
                  style={[
                    styles.count,
                    {
                      color: on ? ink : colors.muted3,
                      /* On the filled thumb the count needs its own ground to
                         stay legible; off it, the muted tone is enough. */
                      backgroundColor: on ? ink + "26" : "transparent",
                    },
                  ]}
                  numberOfLines={1}
                >
                  {n > 99 ? "99+" : n}
                </Text>
              ) : null}
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

const styles = sheet({
  wrap: {
    height: CLUB_SEGMENT_HEIGHT,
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
    gap: 3,
    height: TRACK_H - PAD * 2,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  count: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    minWidth: 14,
    textAlign: "center",
    paddingHorizontal: 3,
    borderRadius: 7,
    overflow: "hidden",
  },
});
