/**
 * GlassTabs — X-style segment row with one sliding underline.
 *
 * The underline is measured from real tab layouts and sprung between them,
 * so it tracks label widths instead of assuming equal segments.
 */
import type { ComponentType } from "react";
import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { Touchable } from "@/components/ui/press";
import type { ReiconProps } from "@/components/ui/tint-icon";
import { useTheme } from "@/providers/theme-provider";

export const GLASS_TABS_HEIGHT = 44;

const SPRING = { damping: 26, stiffness: 320 };

export type GlassTab<Id extends string> = {
  id: Id;
  label: string;
  icon?: ComponentType<ReiconProps>;
};

export function GlassTabs<Id extends string>({
  tabs,
  active,
  onChange,
  /** Spread evenly across the width (home feed) vs. left-aligned scroll row. */
  fill = true,
}: {
  tabs: readonly GlassTab<Id>[];
  active: Id;
  onChange: (id: Id) => void;
  fill?: boolean;
}) {
  const { colors } = useTheme();
  const lineX = useSharedValue(0);
  const lineW = useSharedValue(0);
  const layouts = useRef<Record<string, { x: number; w: number }>>({});

  const place = (id: Id, animate: boolean) => {
    const l = layouts.current[id];
    if (!l) return;
    // Underline hugs the label, not the touch target.
    const w = Math.max(28, l.w - 24);
    const x = l.x + (l.w - w) / 2;
    if (animate) {
      lineX.value = withSpring(x, SPRING);
      lineW.value = withSpring(w, SPRING);
    } else {
      lineX.value = x;
      lineW.value = w;
    }
  };

  // Follow external active changes (e.g. swipe-paging the feed tabs), not just taps.
  useEffect(() => {
    place(active, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const lineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lineX.value }],
    width: lineW.value,
  }));

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[
        styles.row,
        fill && { minWidth: "100%", justifyContent: "space-around" },
      ]}
    >
      {tabs.map((t) => {
        const on = t.id === active;
        const Icon = t.icon;
        const tint = on ? colors.text : colors.muted;
        return (
          <Touchable
            key={t.id}
            onPress={() => {
              if (t.id === active) return;
              onChange(t.id);
              place(t.id, true);
            }}
            // Re-tapping the active tab is a no-op, so it must not tick.
            haptics={on ? null : "segment"}
            scaleTo={1}
            dimTo={on ? 1 : 0.6}
            onLayout={(e) => {
              layouts.current[t.id] = {
                x: e.nativeEvent.layout.x,
                w: e.nativeEvent.layout.width,
              };
              // Seed position once, without animating in from x=0.
              if (on && lineW.value === 0) place(t.id, false);
            }}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            selected={on}
          >
            <View style={styles.tabInner}>
              {Icon ? (
                <Icon size={15} weight={on ? "Filled" : "Outline"} color={tint} />
              ) : null}
              <Text
                style={[styles.text, { color: tint }, on && styles.textOn]}
                numberOfLines={1}
              >
                {t.label}
              </Text>
            </View>
          </Touchable>
        );
      })}
      <Animated.View style={[styles.underline, { backgroundColor: colors.blue }, lineStyle]} />
    </ScrollView>
  );
}

const styles = sheet({
  row: {
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 2,
  },
  tab: {
    paddingHorizontal: 14,
    height: GLASS_TABS_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  tabInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  text: {
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  textOn: {
    fontWeight: "800",
  },
  underline: {
    position: "absolute",
    bottom: 0,
    left: 0,
    height: 3.5,
    borderRadius: 4,
  },
});
