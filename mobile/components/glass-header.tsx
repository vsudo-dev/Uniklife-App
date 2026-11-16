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
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sheet } from "@/lib/sheet";
import { useGoBack } from "@/providers/back-provider";
import {
  AppIcon,
  ChevronLeft,
} from "@/components/ui/app-icon";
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
import { Touchable } from "@/components/ui/press";
import { useTheme } from "@/providers/theme-provider";
import { useSystemUI } from "@/providers/system-ui-provider";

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
  const goBack = useGoBack();
  const topPad = Math.max(insets.top, 0);
  // Full sticky height — how far the bar slides up when hidden.
  const fullHeight = topPad + GLASS_HEADER_ROW + (tabs ? GLASS_TABS_HEIGHT : 0);

  /**
   * Publish this screen's scroll to the shared system value, so the status-bar
   * glass firms up as content passes under the clock here exactly as it does on
   * Home. Home writes that value from its own handler; every other screen goes
   * through this header, which already has the number.
   *
   * Clamped at zero: iOS rubber-banding reports negative offsets at the top,
   * which would drive the scrim backwards past its resting point.
   */
  const { scrollY: sysScrollY } = useSystemUI();
  useAnimatedReaction(
    () => (scrollY ? scrollY.value : 0),
    (y) => {
      sysScrollY.value = Math.max(0, y);
    },
    [scrollY, sysScrollY],
  );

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
    /* Slide away everything EXCEPT the status-bar band. Sliding the full height
       left only the translucent status-bar overlay behind the clock, so a cover
       image scrolling there ghosted through as a pale strip. Keeping the top
       inset of this surface means the clock always sits on header material
       (opaque on Android, frosted on iOS). */
    transform: [{ translateY: withTiming(hidden.value ? -(fullHeight - topPad) : 0, { duration: 220 }) }],
  }));
  // The row slides up into the kept band, so fade it out while hidden.
  const rowStyle = useAnimatedStyle(() => ({
    opacity: withTiming(hidden.value ? 0 : 1, { duration: 160 }),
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
      <Animated.View style={[styles.row, { paddingTop: topPad }, rowStyle]}>
        {back ? (
          <Touchable
            onPress={() => {
              // useGoBack never no-ops: with history it pops, without it (every
              // deep link and cold start) it goes to the route's declared parent.
              // The old `else if (canGoBack()) back()` left this chevron dead on
              // exactly those entries.
              if (onBack) onBack();
              else goBack();
            }}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.86}
            style={styles.backBtn}
            accessibilityLabel="Go back"
          >
            <ChevronLeft size={24} color={colors.text as string} weight="Outline" />
          </Touchable>
        ) : null}

        {icon ? (
          <IconChip icon={icon} tint={tint} size={36} isDark={isDark} glow={false} />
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
      </Animated.View>

      {tabs && activeTab && onTabChange ? (
        <GlassTabs tabs={tabs} active={activeTab} onChange={onTabChange} fill={false} />
      ) : null}
    </GlassSurface>
  );
}

/**
 * Circular glass action button for the header's `actions` slot.
 * Accepts modern Reicon component or icon string.
 */
export function GlassHeaderAction({
  name,
  icon: Icon,
  onPress,
  label,
  color,
}: {
  name?: string;
  icon?: ComponentType<ReiconProps>;
  onPress: () => void;
  label: string;
  color?: string;
}) {
  const { colors } = useTheme();
  const tint = (color ?? colors.text) as string;
  return (
    <Touchable
      onPress={onPress}
      haptics="selection"
      hitSlop={10}
      scaleTo={0.86}
      style={styles.actionBtn}
      accessibilityLabel={label}
    >
      {Icon ? (
        <Icon size={22} color={tint} weight="Outline" />
      ) : (
        <AppIcon name={name ?? "ellipsis-horizontal"} size={21} color={tint} />
      )}
    </Touchable>
  );
}

const styles = sheet({
  row: {
    height: undefined,
    minHeight: GLASS_HEADER_ROW,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -2,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    gap: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: -0.1,
    marginTop: 1,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  actionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
});
