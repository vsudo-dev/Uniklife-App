/**
 * Home account side drawer — opened from the hamburger menu on the X top bar.
 *
 * Slides in from the left like X (Twitter) and LinkedIn drawer navigation,
 * providing instant access to user profile, business workspace, settings segments,
 * saved posts, subscription tier, and theme toggle.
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
import { AppIcon, X, Building2, ChevronRight, PlusCircle, Sparkles, Sun, Moon } from "@/components/ui/app-icon";
import { LinearGradient } from "expo-linear-gradient";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { alpha, gradientFor, onColor } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import { useMyTier } from "@/lib/tier-tag";
import {
  getActiveBusinessId,
  listMyBusinesses,
  workspacePath,
} from "@/lib/business-profiles";
import { getPlan, normalizePlanId } from "@/lib/plans";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type NavItem = {
  key: string;
  label: string;
  sub: string;
  icon: string;
  tint: "brand" | "gold" | "green" | "events" | "purple";
  to: string;
};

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
    sub: "Manage catalogue & workspaces",
    icon: "business-outline",
    tint: "brand",
    to: "/businesses",
  },
  {
    key: "billing",
    label: "Plan & Billing",
    sub: "Your subscription & benefits",
    icon: "diamond-outline",
    tint: "gold",
    to: "/settings?tab=billing",
  },
  {
    key: "saved",
    label: "Saved Posts",
    sub: "Bookmarked requirements & posts",
    icon: "bookmark-outline",
    tint: "purple",
    to: "/(tabs)/home?filter=saved",
  },
  {
    key: "general",
    label: "General Settings",
    sub: "Appearance, language, alerts",
    icon: "options-outline",
    tint: "brand",
    to: "/settings?tab=general",
  },
  {
    key: "security",
    label: "Security & Access",
    sub: "Sessions, 2FA, devices",
    icon: "shield-checkmark-outline",
    tint: "green",
    to: "/settings?tab=security",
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
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(Math.round(width * 0.82), 330);

  const [modalVisible, setModalVisible] = useState(visible);
  const progress = useSharedValue(0);

  const tier = useMyTier();
  const plan = normalizePlanId(tier?.planKey ?? "free");
  const [workspace, setWorkspace] = useState<{ slug: string; name: string } | null>(null);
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
      setWorkspace(pick ? { slug: pick.slug || pick.id, name: pick.name } : null);
    })();
    return () => {
      alive = false;
    };
  }, [visible]);

  const planName = getPlan(plan).name;
  const canUpgrade = plan !== "max";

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
    requestAnimationFrame(() => {
      if (to.includes("filter=saved")) {
        router.navigate({
          pathname: "/(tabs)/home",
          params: { filter: "saved" },
        } as never);
      } else {
        router.push(to as never);
      }
    });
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
                {tier?.tag ? (
                  <LinearGradient
                    colors={[tier.from || "#2563EB", tier.to || "#7C3AED"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.tierBadge}
                  >
                    <Text style={s.tierText}>{tier.tag}</Text>
                  </LinearGradient>
                ) : null}
              </View>
              <Text style={s.handle} numberOfLines={1}>
                {meHandle ? `@${meHandle}` : planName}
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
            {/* Active Workspace Quick Pill */}
            {workspace ? (
              <Touchable
                onPress={() => go(workspacePath(workspace.slug))}
                style={s.workspaceCard}
                scaleTo={0.98}
                accessibilityLabel={`Active workspace: ${workspace.name}`}
              >
                <View style={s.workspaceIconWrap}>
                  <Building2 size={17} color={colors.blue} strokeWidth={2} />
                </View>
                <View style={s.workspaceInfo}>
                  <Text style={s.workspaceLabel}>ACTIVE WORKSPACE</Text>
                  <Text style={s.workspaceName} numberOfLines={1}>
                    {workspace.name}
                  </Text>
                </View>
                <ChevronRight size={15} color={colors.muted3} strokeWidth={2} />
              </Touchable>
            ) : bizCount === 0 ? (
              <Touchable
                onPress={() => go("/businesses/new")}
                style={s.createBizCard}
                scaleTo={0.98}
                accessibilityLabel="Create business workspace"
              >
                <PlusCircle size={18} color={colors.blue} strokeWidth={2} />
                <Text style={s.createBizText}>Create business workspace</Text>
              </Touchable>
            ) : null}

            {/* Navigation rows */}
            <View style={s.navGroup}>
              {NAV_ITEMS.map((item) => (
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

            {/* Upgrade Card */}
            {canUpgrade ? (
              <Touchable
                onPress={() => go("/settings?tab=billing")}
                style={s.upgradeWrap}
                scaleTo={0.98}
                haptics="medium"
                accessibilityLabel={
                  plan === "pro"
                    ? "Upgrade to Max — higher limits and unlimited AI"
                    : "Upgrade to Pro — AI matching and priority RFQs"
                }
              >
                <LinearGradient
                  colors={[alpha(colors.blue, 0.14), alpha(colors.ai, 0.12)]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={s.upgrade}
                >
                  <LinearGradient
                    colors={gradientFor(colors.blue)}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.upgradeIcon}
                  >
                    <Sparkles size={15} color={onColor(colors.blue)} strokeWidth={2.2} />
                  </LinearGradient>
                  <View style={s.rowText}>
                    <Text style={s.upgradeTitle}>
                      {plan === "free" ? "Upgrade to Pro" : "Upgrade to Max"}
                    </Text>
                    <Text style={s.upgradeSub}>
                      {plan === "pro"
                        ? "Unlimited AI & higher limits"
                        : "AI matching & priority RFQs"}
                    </Text>
                  </View>
                </LinearGradient>
              </Touchable>
            ) : null}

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
              <Text style={s.footerText}>Unikbiz · Verified B2B Trade Network</Text>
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
  tierBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tierText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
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
  upgradeWrap: {
    marginTop: 4,
    marginBottom: 4,
  },
  upgrade: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  upgradeIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  upgradeTitle: {
    color: c.text,
    fontSize: 13.5,
    fontWeight: "800" as const,
    letterSpacing: -0.2,
  },
  upgradeSub: {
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
