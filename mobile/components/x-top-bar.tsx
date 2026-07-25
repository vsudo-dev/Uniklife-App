/**
 * X-style collapsing home header.
 *
 * Row 1 — avatar (profile) · centered wordmark · bell · Upgrade pill.
 * Row 2 — feed tabs with the shared sliding underline.
 * The whole header slides away on scroll-down and returns on scroll-up, over
 * the shared GlassSurface — content stays visible, blurred, behind the safe area.
 */
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import VerifiedCheck from "reicon-react-native/icons/CheckCircle";
import Bell from "reicon-react-native/icons/Bell";
import Animated, {
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Avatar } from "@/components/avatar";
import { GlassSurface } from "@/components/glass-surface";
import { GlassTabs, GLASS_TABS_HEIGHT, type GlassTab } from "@/components/glass-tabs";
import { Touchable, slopFor } from "@/components/ui/press";
import { alpha } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";

export const X_BAR_ROW1 = 52;

export function xTopBarHeight(topInset: number) {
  return Math.max(topInset, 0) + X_BAR_ROW1 + GLASS_TABS_HEIGHT;
}

export function XTopBar<Id extends string>({
  meName,
  meAvatarUrl,
  tabs,
  active,
  onChange,
  hidden,
  scrollY,
}: {
  meName: string;
  meAvatarUrl?: string;
  tabs: readonly GlassTab<Id>[];
  active: Id;
  onChange: (id: Id) => void;
  /** 1 → header slides off-screen (scroll down), 0 → visible. */
  hidden: SharedValue<number>;
  scrollY?: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const topPad = Math.max(insets.top, 0);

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
      {/* Row 1 — avatar · wordmark · actions */}
      <View style={[styles.row1, { marginTop: topPad }]}>
        <Touchable
          onPress={() => router.navigate("/(tabs)/profile" as never)}
          haptics="selection"
          hitSlop={slopFor(32)}
          scaleTo={0.9}
          accessibilityLabel="Your profile"
        >
          <Avatar name={meName} uri={meAvatarUrl} size={32} />
        </Touchable>

        <View pointerEvents="none" style={styles.logoWrap}>
          <Text style={[styles.logo, { color: colors.text }]}>
            unik<Text style={{ color: colors.blue }}>biz</Text>
          </Text>
        </View>

        <View style={styles.actions}>
          <Touchable
            onPress={() => router.push("/notifications" as never)}
            haptics="selection"
            hitSlop={10}
            scaleTo={0.88}
            style={styles.iconBtn}
            accessibilityLabel="Notifications"
          >
            <Bell size={22} weight="Outline" color={colors.text as string} />
          </Touchable>
          <Touchable
            onPress={() => router.push("/settings?tab=billing" as never)}
            haptics="selection"
            scaleTo={0.94}
            style={[
              styles.upgrade,
              { backgroundColor: isDark ? alpha(colors.text, 0.12) : colors.card2 },
            ]}
            accessibilityLabel="Upgrade"
          >
            <VerifiedCheck size={15} weight="Filled" color={colors.blue as string} />
            <Text style={[styles.upgradeText, { color: colors.text }]}>Upgrade</Text>
          </Touchable>
        </View>
      </View>

      <GlassTabs tabs={tabs} active={active} onChange={onChange} />
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  row1: {
    height: X_BAR_ROW1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  logoWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    fontSize: 19,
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
  upgrade: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    borderCurve: "continuous",
    marginLeft: 2,
  },
  upgradeText: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
});
