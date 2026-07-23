/**
 * GlassHeader — the one sticky top bar for every non-home screen.
 *
 * Same material as the home X bar: content scrolls *under* a frosted safe
 * area, the chrome densifies as you scroll, and an optional tab row carries
 * the sliding underline. Pages pad their scroller by `glassHeaderHeight(...)`
 * instead of padding the page by `insets.top` — that's what puts live,
 * blurred content behind the status bar.
 *
 *   const H = glassHeaderHeight(insets.top, { tabs: true });
 *   <Animated.FlatList contentContainerStyle={{ paddingTop: H }} onScroll={onScroll} … />
 *   <GlassHeader title="Events" back icon={CalendarDays} tint="emerald" scrollY={scrollY} … />
 */
import type { ComponentType, ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { GlassSurface } from "@/components/glass-surface";
import { GlassTabs, GLASS_TABS_HEIGHT } from "@/components/glass-tabs";
import { IconChip, type ReiconProps, type TintName } from "@/components/ui/tint-icon";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";

export const GLASS_HEADER_ROW = 54;

/** Total sticky height — pad the screen's scroller by exactly this. */
export function glassHeaderHeight(topInset: number, opts?: { tabs?: boolean }) {
  return Math.max(topInset, 0) + GLASS_HEADER_ROW + (opts?.tabs ? GLASS_TABS_HEIGHT : 0);
}

export function GlassHeader<Id extends string>({
  title,
  subtitle,
  back = true,
  onBack,
  icon,
  tint = "blue",
  actions,
  scrollY,
  tabs,
  activeTab,
  onTabChange,
}: {
  title: string;
  /** Fades out as you scroll — X keeps only the title once you're in content. */
  subtitle?: string;
  back?: boolean;
  onBack?: () => void;
  /** Colorful reicon chip beside the title. */
  icon?: ComponentType<ReiconProps>;
  tint?: TintName;
  actions?: ReactNode;
  scrollY?: SharedValue<number>;
  tabs?: readonly { id: Id; label: string }[];
  activeTab?: Id;
  onTabChange?: (id: Id) => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const topPad = Math.max(insets.top, 0);
  // Full sticky height — how far the bar slides up when hidden.
  const fullHeight = topPad + GLASS_HEADER_ROW + (tabs ? GLASS_TABS_HEIGHT : 0);

  // Hide the whole bar on scroll-down, reveal on any scroll-up (like Home).
  const hidden = useSharedValue(0);
  useAnimatedReaction(
    () => (scrollY ? scrollY.value : 0),
    (y, prev) => {
      if (prev == null) return;
      const dy = y - prev;
      if (y > 60 && dy > 3) hidden.value = 1;
      else if (dy < -3 || y <= 60) hidden.value = 0;
    },
    [scrollY],
  );
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: withTiming(hidden.value ? -fullHeight : 0, { duration: 220 }) }],
  }));

  // Subtitle dissolves into the title as content rises behind the glass.
  const subStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    return {
      opacity: interpolate(y, [0, 28], [1, 0], Extrapolation.CLAMP),
      height: interpolate(y, [0, 28], [15, 0], Extrapolation.CLAMP),
    };
  }, [scrollY]);

  return (
    <GlassSurface scrollY={scrollY} style={slideStyle}>
      <View style={[styles.row, { paddingTop: topPad }]}>
        {back ? (
          <Pressable
            onPress={() => {
              haptic("selection");
              if (onBack) onBack();
              else if (router.canGoBack()) router.back();
            }}
            hitSlop={10}
            style={styles.backBtn}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={25} color={colors.text} />
          </Pressable>
        ) : null}

        {icon ? (
          <IconChip icon={icon} tint={tint} size={34} isDark={isDark} glow={false} />
        ) : null}

        <View style={styles.titleCol}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Animated.Text
              style={[styles.subtitle, { color: colors.muted }, subStyle]}
              numberOfLines={1}
            >
              {subtitle}
            </Animated.Text>
          ) : null}
        </View>

        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>

      {tabs && activeTab && onTabChange ? (
        <GlassTabs tabs={tabs} active={activeTab} onChange={onTabChange} fill={false} />
      ) : null}
    </GlassSurface>
  );
}

/** Circular glass action button for the header's `actions` slot. */
export function GlassHeaderAction({
  name,
  onPress,
  label,
  color,
}: {
  name: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptic("selection");
        onPress();
      }}
      hitSlop={8}
      style={styles.actionBtn}
      accessibilityLabel={label}
    >
      <Ionicons name={name} size={21} color={color ?? colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    height: undefined,
    minHeight: GLASS_HEADER_ROW,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  backBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -2,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 11.5,
    fontWeight: "600",
    letterSpacing: -0.1,
    marginTop: 1,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
