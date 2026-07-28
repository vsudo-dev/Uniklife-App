/**
 * X-style collapsing home header.
 *
 * Row 1 — account menu · centered wordmark · notifications.
 * Row 2 — feed tabs with the shared sliding underline.
 * The whole header slides away on scroll-down and returns on scroll-up, over
 * the shared GlassSurface — content stays visible, blurred, behind the safe area.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { LinearGradient } from "expo-linear-gradient";
import { useMyTier } from "@/lib/tier-tag";
import { useSearchOverlay } from "@/providers/search-provider";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Bell from "reicon-react-native/icons/Bell";
import {
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { GlassSurface } from "@/components/glass-surface";
import { GlassTabs, GLASS_TABS_HEIGHT, type GlassTab } from "@/components/glass-tabs";
import { HomeMenuSheet } from "@/components/home-menu-sheet";
import { Touchable } from "@/components/ui/press";
import { onColor } from "@/lib/color";
import { useNotifications } from "@/providers/notifications-provider";
import { useTheme } from "@/providers/theme-provider";

export const X_BAR_ROW1 = 52;

export function xTopBarHeight(topInset: number) {
  return Math.max(topInset, 0) + X_BAR_ROW1 + GLASS_TABS_HEIGHT;
}

export function XTopBar<Id extends string>({
  meName,
  meHandle,
  meAvatarUrl,
  tabs,
  active,
  onChange,
  hidden,
  scrollY,
}: {
  meName: string;
  /** Shown under the name in the account menu. */
  meHandle?: string;
  meAvatarUrl?: string;
  tabs: readonly GlassTab<Id>[];
  active: Id;
  onChange: (id: Id) => void;
  /** 1 → header slides off-screen (scroll down), 0 → visible. */
  hidden: SharedValue<number>;
  scrollY?: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { openSearch } = useSearchOverlay();
  const tier = useMyTier();
  const topPad = Math.max(insets.top, 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const { unread } = useNotifications();

  const slideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        // Slide fully away, safe-area included — X leaves no chrome behind.
        translateY: withTiming(hidden.value ? -(topPad + X_BAR_ROW1 + GLASS_TABS_HEIGHT) : 0, {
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
          {/* Three-line hamburger. Ionicons rather than reicon — the reicon set has no
              hamburger glyph, only list/align variants that read as content. */}
          <Ionicons name="menu" size={26} color={colors.text} />
        </Touchable>

        <View pointerEvents="none" style={styles.logoWrap}>
          <Text style={[styles.logo, { color: colors.text }]}>
            unik<Text style={{ color: colors.blue }}>biz</Text>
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

        {/* Search + notifications. Search was reachable only by going to Explore,
            so from the screen people spend most of their time on there was no way
            to look anything up — the reach gap that made mobile search feel worse
            than web despite searching more tables. It opens the overlay in place
            rather than navigating, so a lookup does not cost you your feed
            position. */}
        <View style={styles.actions}>
          <Touchable
            onPress={() => openSearch()}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={styles.iconBtn}
            accessibilityLabel="Search"
          >
            <Ionicons name="search" size={22} color={colors.text} />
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

      <GlassTabs tabs={tabs} active={active} onChange={onChange} />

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
    // Row + gap so the wordmark and its subscriber badge sit side by side; the
    // absolute fill below keeps the pair optically centred in the bar.
    flexDirection: "row",
    gap: 6,
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  tierPill: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    borderCurve: "continuous",
  },
  tierText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 0.6,
  },
  logo: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.8,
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
