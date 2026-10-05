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
import { Image } from "expo-image";
import { sheet } from "@/lib/sheet";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Menu,
  Bell,
  ChatRoundDots,
  Plus,
} from "@/components/ui/app-icon";
import {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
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

const WORDMARK_LIGHT = require("../assets/uniklife-wordmark-light.png");
const WORDMARK_DARK = require("../assets/uniklife-wordmark-dark.png");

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
  const { colors, isDark } = useTheme();
  const topPad = Math.max(insets.top, 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const { unread } = useNotifications();

  const reduceMotion = useReducedMotion();
  const slideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        // Slide fully away, safe-area included — leaves no chrome behind.
        // Decelerating curve both ways: leaves briskly, settles softly — the
        // Threads/IG feel. Reduce-motion snaps instead of sliding.
        translateY: withTiming(hidden.value ? -(topPad + X_BAR_ROW1 + HOME_SEGMENT_HEIGHT) : 0, {
          duration: reduceMotion ? 0 : hidden.value ? 240 : 280,
          easing: Easing.bezier(0.2, 0.8, 0.2, 1),
        }),
      },
    ],
  }));

  return (
    <GlassSurface scrollY={scrollY} style={slideStyle}>
      {/* Row 1 — menu & logo on left · create (+) + messages + notifications on right (Facebook style) */}
      <View style={[styles.row1, { marginTop: topPad }]}>
        <View style={styles.leftGroup}>
          <Touchable
            onPress={() => setMenuOpen(true)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={[styles.iconBtn, { backgroundColor: colors.card2 }]}
            accessibilityLabel="Account and settings menu"
          >
            <Menu size={22} color={colors.text as string} strokeWidth={2.2} />
          </Touchable>

          <Image
            source={isDark ? WORDMARK_DARK : WORDMARK_LIGHT}
            style={styles.logo}
            contentFit="contain"
            accessible
            accessibilityLabel="Uniklife"
          />
        </View>

        <View style={styles.actions}>
          {/* Create / post button before messages — Facebook style */}
          <Touchable
            onPress={() => router.push("/create/post" as never)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={[styles.iconBtn, { backgroundColor: colors.card2 }]}
            accessibilityLabel="Create post"
          >
            <Plus size={21} color={colors.text as string} strokeWidth={2.4} />
          </Touchable>

          {/* Messages */}
          <Touchable
            onPress={() => router.push("/messages" as never)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={[styles.iconBtn, { backgroundColor: colors.card2 }]}
            accessibilityLabel="Messages"
          >
            <ChatRoundDots size={21} weight="Outline" color={colors.text as string} />
          </Touchable>

          {/* Notifications */}
          <Touchable
            onPress={() => router.push("/notifications" as never)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={[styles.iconBtn, { backgroundColor: colors.card2 }]}
            accessibilityLabel={
              unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
            }
          >
            <Bell size={21} weight="Outline" color={colors.text as string} />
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
  leftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 1,
  },
  logo: {
    width: 120,
    height: 28,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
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
    top: -2,
    right: -2,
    minWidth: 17,
    minHeight: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
});
