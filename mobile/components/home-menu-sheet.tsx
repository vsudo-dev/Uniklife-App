/**
 * Home account side drawer — opened from the hamburger menu on the X top bar.
 *
 * Slides in from the left like X (Twitter) and LinkedIn drawer navigation,
 * providing instant access to user profile, business settings, settings segments,
 * saved posts, and theme toggle.
 */
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon, X, Building2, ChevronRight, PlusCircle, Sun, Moon } from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { alpha } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import {
  businessSettingsPath,
  getActiveBusinessId,
  listMyBusinesses,
} from "@/lib/business-profiles";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSurfaces, type Surfaces } from "@/lib/surfaces";
import { hasReached } from "@/lib/uniklife";
import { useMemberLevel } from "@/lib/use-member-level";

type NavItem = {
  key: string;
  label: string;
  sub: string;
  icon: string;
  tint: "brand" | "gold" | "green" | "events" | "purple";
  to: string;
  /** Hidden platform-wide when this surface is switched off. Mirrors web nav gates. */
  surface?: keyof Surfaces;
};

/**
 * What the sheet is for: you, your business, and the places that are hard to
 * reach from the five tabs.
 *
 * Saved Posts, General Settings and Security & Access were removed — the first
 * is a filter on the home feed rather than a place, and the two settings rows
 * were a second door onto a screen the profile tab already opens. A menu that
 * repeats the navigation around it is longer without being more useful.
 */
const NAV_ITEMS: NavItem[] = [
  {
    key: "profile",
    label: "Profile",
    sub: "View & edit your presence",
    icon: "person-outline",
    tint: "brand",
    to: "/(tabs)/profile",
  },
  {
    key: "businesses",
    label: "Businesses",
    sub: "Your page and catalogue",
    icon: "business-outline",
    tint: "brand",
    to: "/businesses",
  },
  {
    key: "directory",
    label: "Directory",
    sub: "Find businesses near you",
    icon: "compass-outline",
    tint: "brand",
    to: "/directory",
  },
  {
    key: "channels",
    label: "Channels",
    sub: "Discussions and announcements",
    icon: "megaphone-outline",
    tint: "brand",
    to: "/channels",
  },
  {
    key: "tracker",
    label: "Tracker",
    sub: "VKM habits and coached weeks",
    icon: "checkmark-done-outline",
    tint: "green",
    to: "/tracker",
    surface: "tracker",
  },
  {
    key: "leaderboard",
    label: "Leaderboard",
    sub: "Who is ahead this month",
    icon: "trophy-outline",
    tint: "gold",
    to: "/leaderboard",
  },
  {
    key: "ai",
    label: "Unik AI",
    sub: "Ask, draft and research",
    icon: "sparkles-outline",
    tint: "purple",
    to: "/ai",
  },
  {
    key: "affiliate",
    label: "Affiliate",
    sub: "Refer and earn",
    icon: "gift-outline",
    tint: "green",
    to: "/refer",
  },
];

export function HomeMenuSheet({
  visible,
  onClose,
  meName,
  meHandle,
  meAvatarUrl,
}: {
  visible: boolean;
  onClose: () => void;
  meName: string;
  meHandle?: string;
  meAvatarUrl?: string;
}) {
  const { colors, isDark, toggle } = useTheme();
  const surfaces = useSurfaces();
  const level = useMemberLevel();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(Math.round(width * 0.82), 330);

  const [modalVisible, setModalVisible] = useState(visible);
  const progress = useSharedValue(0);

  const [activeBiz, setActiveBiz] = useState<{ slug: string; name: string } | null>(null);
  const [bizCount, setBizCount] = useState<number | null>(null);

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      progress.value = withTiming(1, {
        duration: 260,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      progress.value = withTiming(
        0,
        {
          duration: 220,
          easing: Easing.in(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(setModalVisible)(false);
          }
        },
      );
    }
  }, [visible, progress]);

  // Read active business only when drawer is active
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    void (async () => {
      const [list, activeId] = await Promise.all([
        listMyBusinesses(),
        getActiveBusinessId(),
      ]);
      if (!alive) return;
      setBizCount(list.length);
      const pick = list.find((b) => b.id === activeId) ?? list[0] ?? null;
      setActiveBiz(pick ? { slug: pick.slug || pick.id, name: pick.name } : null);
    })();
    return () => {
      alive = false;
    };
  }, [visible]);


  function handleClose() {
    progress.value = withTiming(
      0,
      {
        duration: 200,
        easing: Easing.in(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          runOnJS(setModalVisible)(false);
          runOnJS(onClose)();
        }
      },
    );
  }

  function go(to: string) {
    handleClose();
    requestAnimationFrame(() => router.push(to as never));
  }

  const tintFor = (t: NavItem["tint"]) =>
    t === "gold"
      ? colors.gold
      : t === "green"
        ? colors.green
        : t === "events"
          ? colors.events
          : t === "purple"
            ? colors.ai
            : colors.blue;

  const softFor = (t: NavItem["tint"]) =>
    t === "gold"
      ? colors.softGold
      : t === "green"
        ? colors.softMint
        : t === "events"
          ? colors.softTeal
          : t === "purple"
            ? alpha(colors.ai, 0.12)
            : colors.blueSoft;

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const drawerStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: (1 - progress.value) * -drawerWidth,
      },
    ],
  }));

  if (!modalVisible && !visible) {
    return null;
  }

  return (
    <Modal
      visible={modalVisible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={handleClose}
    >
      <View style={s.modalRoot}>
        {/* Animated Dark Backdrop */}
        <Animated.View style={[s.scrim, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleClose}
            accessibilityLabel="Dismiss side menu"
          />
        </Animated.View>

        {/* Side Drawer Panel */}
        <Animated.View
          style={[
            s.drawer,
            { width: drawerWidth, paddingTop: Math.max(insets.top, 16) + 8 },
            drawerStyle,
          ]}
        >
          {/* Header Profile Row */}
          <View style={s.header}>
            <View style={s.headerTop}>
              <Touchable
                onPress={() => go("/(tabs)/profile")}
                scaleTo={0.94}
                accessibilityLabel="View profile"
              >
                <Avatar name={meName} uri={meAvatarUrl} size={54} />
              </Touchable>
              <Touchable
                onPress={handleClose}
                hitSlop={12}
                scaleTo={0.88}
                style={s.closeBtn}
                accessibilityLabel="Close menu"
              >
                <X size={22} color={colors.muted} strokeWidth={2.2} />
              </Touchable>
            </View>

            <Touchable
              onPress={() => go("/(tabs)/profile")}
              style={s.identityBlock}
              scaleTo={0.98}
            >
              <View style={s.nameRow}>
                <Text style={s.name} numberOfLines={1}>
                  {meName}
                </Text>
              </View>
              <Text style={s.handle} numberOfLines={1}>
                {meHandle ? `@${meHandle}` : "Uniklife member"}
              </Text>
            </Touchable>
          </View>

          <View style={s.divider} />

          {/* Scrollable Navigation List */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              s.scroll,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
            bounces={false}
          >
            {/* The business you are currently posting and editing as. */}
            {activeBiz ? (
              <Touchable
                onPress={() => go(businessSettingsPath(activeBiz.slug))}
                style={s.workspaceCard}
                scaleTo={0.98}
                accessibilityLabel={`Edit ${activeBiz.name}`}
              >
                <View style={s.workspaceIconWrap}>
                  <Building2 size={17} color={colors.blue} strokeWidth={2} />
                </View>
                <View style={s.workspaceInfo}>
                  <Text style={s.workspaceLabel}>YOUR BUSINESS</Text>
                  <Text style={s.workspaceName} numberOfLines={1}>
                    {activeBiz.name}
                  </Text>
                </View>
                <ChevronRight size={15} color={colors.muted3} strokeWidth={2} />
              </Touchable>
            ) : bizCount === 0 ? (
              <Touchable
                onPress={() => go("/businesses/new")}
                style={s.createBizCard}
                scaleTo={0.98}
                accessibilityLabel="Add your business"
              >
                <PlusCircle size={18} color={colors.blue} strokeWidth={2} />
                <Text style={s.createBizText}>Add your business</Text>
              </Touchable>
            ) : null}

            {/* Navigation rows */}
            <View style={s.navGroup}>
              {NAV_ITEMS.filter((item) => {
                if (item.key === "tracker") return surfaces.tracker && hasReached(level, "vkm");
                return !item.surface || surfaces[item.surface];
              }).map((item) => (
                <Touchable
                  key={item.key}
                  onPress={() => go(item.to)}
                  style={s.navRow}
                  scaleTo={1}
                  dimTo={0.6}
                  accessibilityLabel={`${item.label}. ${item.sub}`}
                >
                  <View style={[s.rowIcon, { backgroundColor: softFor(item.tint) }]}>
                    <AppIcon name={item.icon} size={18} color={tintFor(item.tint)} strokeWidth={2} />
                  </View>
                  <View style={s.rowText}>
                    <Text style={s.rowLabel}>{item.label}</Text>
                    <Text style={s.rowSub} numberOfLines={1}>
                      {item.sub}
                    </Text>
                  </View>
                  <ChevronRight size={15} color={colors.muted3} strokeWidth={2} />
                </Touchable>
              ))}
            </View>

            <View style={s.divider} />

            {/* Theme Toggle */}
            <Touchable
              onPress={() => {
                haptic("selection");
                toggle();
              }}
              style={s.themeRow}
              scaleTo={1}
              dimTo={0.6}
              accessibilityRole="switch"
              accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              <View style={[s.rowIcon, { backgroundColor: alpha(colors.ai, 0.12) }]}>
                {isDark ? (
                  <Moon size={18} color={colors.ai} strokeWidth={2} />
                ) : (
                  <Sun size={18} color={colors.ai} strokeWidth={2} />
                )}
              </View>
              <View style={s.rowText}>
                <Text style={s.rowLabel}>{isDark ? "Dark Mode" : "Light Mode"}</Text>
                <Text style={s.rowSub}>
                  {isDark ? "OLED high contrast" : "Clean light theme"}
                </Text>
              </View>
              <Switch
                value={isDark}
                onValueChange={() => {
                  haptic("selection");
                  toggle();
                }}
                trackColor={{ false: colors.borderStrong, true: colors.ai }}
                thumbColor="#fff"
                ios_backgroundColor={colors.borderStrong}
              />
            </Touchable>

            {/* App footer note */}
            <View style={s.footerNote}>
              <Text style={s.footerText}>Uniklife · Verified B2B Trade Network</Text>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  modalRoot: {
    flex: 1,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.54)",
  },
  drawer: {
    position: "absolute" as const,
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.surface,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: c.border,
    shadowColor: "#000",
    shadowOffset: { width: 6, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 24,
  },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  headerTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 12,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  identityBlock: {
    gap: 3,
  },
  nameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  name: {
    color: c.text,
    fontSize: 17,
    fontWeight: "800" as const,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  handle: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "500" as const,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.border,
    marginVertical: 4,
  },
  scroll: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 6,
  },
  workspaceCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: alpha(c.blue, 0.2),
    backgroundColor: alpha(c.blue, 0.05),
    marginBottom: 6,
  },
  workspaceIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  workspaceInfo: {
    flex: 1,
  },
  workspaceLabel: {
    fontSize: 9.5,
    fontWeight: "800" as const,
    color: c.blue,
    letterSpacing: 0.5,
  },
  workspaceName: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.text,
    marginTop: 1,
  },
  createBizCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    marginBottom: 6,
  },
  createBizText: {
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: c.blue,
  },
  navGroup: {
    gap: 2,
  },
  navRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  themeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowLabel: {
    color: c.text,
    fontSize: 14,
    fontWeight: "700" as const,
    letterSpacing: -0.15,
  },
  rowSub: {
    color: c.muted,
    fontSize: 11.5,
    fontWeight: "500" as const,
  },
  footerNote: {
    paddingVertical: 12,
    alignItems: "center" as const,
  },
  footerText: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
}));
