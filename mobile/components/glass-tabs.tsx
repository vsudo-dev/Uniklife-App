/**
 * GlassTabs — X-style segment row with one sliding underline.
 *
 * The underline is measured from real tab layouts and sprung between them,
 * so it tracks label widths instead of assuming equal segments.
 */
import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";

export const GLASS_TABS_HEIGHT = 44;

const SPRING = { damping: 26, stiffness: 320 };

export function GlassTabs<Id extends string>({
  tabs,
  active,
  onChange,
  /** Spread evenly across the width (home feed) vs. left-aligned scroll row. */
  fill = true,
}: {
  tabs: readonly { id: Id; label: string }[];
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
        return (
          <Pressable
            key={t.id}
            onPress={() => {
              haptic("selection");
              onChange(t.id);
              place(t.id, true);
            }}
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
            accessibilityState={{ selected: on }}
          >
            <Text
              style={[
                styles.text,
                { color: on ? colors.text : colors.muted },
                on && styles.textOn,
              ]}
              numberOfLines={1}
            >
              {t.label}
            </Text>
          </Pressable>
        );
      })}
      <Animated.View style={[styles.underline, { backgroundColor: colors.blue }, lineStyle]} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 6,
    alignItems: "center",
  },
  tab: {
    paddingHorizontal: 14,
    height: GLASS_TABS_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    fontSize: 14.5,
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
