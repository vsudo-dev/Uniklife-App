/**
 * X-style collapsing home header.
 *
 * Row 1 — account menu · centered wordmark · messages + notifications.
 * Row 2 — the Explore / feed capsule.
 * The whole header slides away on scroll-down and returns on scroll-up, over
 * the shared GlassSurface — content stays visible, blurred, behind the safe area.
 *
 * Row 2 used to be four underlined tabs for the feed's ranking modes. Home has
 * two panes now — browse and read — so the row is a two-segment capsule and the
 * ranking modes moved into a picker behind it. See components/home-segment.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { LinearGradient } from "expo-linear-gradient";
import { useMyTier } from "@/lib/tier-tag";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Menu,
  Bell,
  ChatRoundDots,
} from "@/components/ui/app-icon";
import {
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { GlassSurface } from "@/components/glass-surface";
import { HomeMenuSheet } from "@/components/home-menu-sheet";
import {
  HomeSegment,
  HOME_SEGMENT_HEIGHT,
  type HomePane,
} from "@/components/home-segment";
import { Touchable } from "@/components/ui/press";
import { onColor } from "@/lib/color";
import { useNotifications } from "@/providers/notifications-provider";
import { useTheme } from "@/providers/theme-provider";
import type { ReiconProps } from "@/components/ui/tint-icon";

export const X_BAR_ROW1 = 52;

export function xTopBarHeight(topInset: number) {
  return Math.max(topInset, 0) + X_BAR_ROW1 + HOME_SEGMENT_HEIGHT;
}

export function XTopBar({
  meName,
  meHandle,
  meAvatarUrl,
  pane,
  onPane,
  feedLabel,
  feedIcon,
  onOpenFilters,
  hidden,
  scrollY,
  paneProgress,
}: {
  meName: string;
  /** Shown under the name in the account menu. */
  meHandle?: string;
  meAvatarUrl?: string;
  pane: HomePane;
  onPane: (pane: HomePane) => void;
  /** Label + glyph of the active feed mode, shown on the capsule's right half. */
  feedLabel: string;
  feedIcon: React.ComponentType<ReiconProps>;
  onOpenFilters: () => void;
  /** 1 → header slides off-screen (scroll down), 0 → visible. */
  hidden: SharedValue<number>;
  scrollY?: SharedValue<number>;
  /** Explore→feed pager progress (0–1), drives the capsule thumb with the finger. */
  paneProgress?: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const tier = useMyTier();
  const topPad = Math.max(insets.top, 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const { unread } = useNotifications();

  const slideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        // Slide fully away, safe-area included — X leaves no chrome behind.
        translateY: withTiming(hidden.value ? -(topPad + X_BAR_ROW1 + HOME_SEGMENT_HEIGHT) : 0, {
          duration: 220,
        }),
      },
    ],
  }));

  return (
    <GlassSurface scrollY={scrollY} style={slideStyle}>
      {/* Row 1 — menu · wordmark · notifications */}
      <View style={[styles.row1, { marginTop: topPad }]}>
        <Touchable
          onPress={() => setMenuOpen(true)}
          haptics="selection"
          hitSlop={10}
          scaleTo={0.88}
          style={styles.iconBtn}
          accessibilityLabel="Account and settings menu"
        >
          {/* Modern 2026 stroke hamburger */}
          <Menu size={24} color={colors.text} strokeWidth={2.2} />
        </Touchable>

        <View pointerEvents="none" style={styles.logoWrap}>
          <Text style={[styles.logo, { color: colors.text }]}>
            unik<Text style={{ color: colors.blue }}>life</Text>
            <Text style={{ color: colors.blue }}>.</Text>
          </Text>
          {/* Subscriber badge, locked to the wordmark like Amazon Prime or
              Flipkart Plus. A pill rather than coloured text because the wordmark
              already carries a brand colour, and two coloured words side by side
              read as one wordmark instead of brand + status. Colours arrive from
              the plan row, so they cannot be theme tokens. */}
          {tier?.tag ? (
            <LinearGradient
              colors={[tier.from || "#2563EB", tier.to || "#7C3AED"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.tierPill}
            >
              <Text style={styles.tierText}>{tier.tag}</Text>
            </LinearGradient>
          ) : null}
        </View>

        {/* Messages and notifications — the two things you check.
            Search lives on Explore, which has a field of its own; two entry
            points opening two different result surfaces is a choice nobody
            wants to make. */}
        <View style={styles.actions}>
          {/* Messages, where Instagram keeps it: the two things you CHECK sit
              together up here, and the bottom bar is for the places you GO. */}
          <Touchable
            onPress={() => router.push("/messages" as never)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={styles.iconBtn}
            accessibilityLabel="Messages"
          >
            <ChatRoundDots size={22} weight="Outline" color={colors.text as string} />
          </Touchable>
          <Touchable
            onPress={() => router.push("/notifications" as never)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={styles.iconBtn}
            accessibilityLabel={
              unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
            }
          >
            <Bell size={22} weight="Outline" color={colors.text as string} />
            {/* There was no unread indicator anywhere, so the only way to find
                out about a notification was to open the screen. */}
            {unread > 0 ? (
              <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                <Text style={[styles.badgeText, { color: onColor(colors.danger) }]}>
                  {unread > 99 ? "99+" : unread}
                </Text>
              </View>
            ) : null}
          </Touchable>
        </View>
      </View>

      <HomeSegment
        pane={pane}
        onPane={onPane}
        feedLabel={feedLabel}
        feedIcon={feedIcon}
        onOpenFilters={onOpenFilters}
        progress={paneProgress}
      />

      <HomeMenuSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        meName={meName}
        meHandle={meHandle}
        meAvatarUrl={meAvatarUrl}
      />
    </GlassSurface>
  );
}

const styles = sheet({
  row1: {
    height: X_BAR_ROW1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  logoWrap: {
    flexDirection: "row",
    gap: 7,
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  tierPill: {
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderCurve: "continuous",
  },
  tierText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  logo: {
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.7,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 3,
    right: 2,
    minWidth: 17,
    minHeight: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
});
