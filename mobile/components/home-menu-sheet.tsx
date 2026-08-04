/**
 * Home account menu — opened from the hamburger on the left of the X top bar.
 *
 * Replaces the bare avatar that used to sit there, which only deep-linked to the
 * profile tab. The settings surfaces (General, Plan, Security, Sync) were
 * otherwise reachable only by going to Settings first and then picking a
 * segment, so this collapses that into one tap from the feed.
 *
 * Destinations are the real settings segments — `/settings?tab=<id>` — so there
 * is one implementation of each panel rather than a mobile-menu copy.
 */
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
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
import { getPlan, normalizePlanId, type PlanId } from "@/lib/plans";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Row = {
  key: string;
  label: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: "brand" | "gold" | "green" | "events";
  to: string;
};

/** Mirrors the settings segment ids so each row lands on the real panel. */
const ROWS: Row[] = [
  {
    key: "general",
    label: "General settings",
    sub: "Appearance, language, notifications",
    icon: "options-outline",
    tint: "brand",
    to: "/settings?tab=general",
  },
  {
    key: "billing",
    label: "Plan",
    sub: "Your subscription and invoices",
    icon: "diamond-outline",
    tint: "gold",
    to: "/settings?tab=billing",
  },
  {
    key: "security",
    label: "Security",
    sub: "Sessions, devices, account access",
    icon: "shield-checkmark-outline",
    tint: "green",
    to: "/settings?tab=security",
  },
  {
    key: "sync",
    label: "Location & sync",
    sub: "Connection health and offline data",
    icon: "cloud-outline",
    tint: "events",
    to: "/settings?tab=sync",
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
  /**
   * Plan from the shared my_plan() hook, not a second local lookup.
   *
   * This screen used loadUserSubscription() while the web sidebar used nothing at
   * all and the badge uses my_plan(). Three readings of "what plan is this user
   * on" is how one surface ends up offering Pro to somebody who already has it.
   * my_plan() is the single rule and it covers subscriptions AND comps.
   */
  const tier = useMyTier();
  const plan = normalizePlanId(tier?.planKey ?? "free");
  const [workspace, setWorkspace] = useState<{ slug: string; name: string } | null>(null);
  const [bizCount, setBizCount] = useState<number | null>(null);

  // Read plan + businesses only while open — the sheet is mounted alongside the
  // feed, so an unconditional fetch would run on every home render.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    // Plan now arrives via useMyTier above.
    void (async () => {
      const [list, activeId] = await Promise.all([
        listMyBusinesses(),
        getActiveBusinessId(),
      ]);
      if (!alive) return;
      setBizCount(list.length);
      // Prefer the business the user last switched to; fall back to the first.
      const pick = list.find((b) => b.id === activeId) ?? list[0] ?? null;
      setWorkspace(pick ? { slug: pick.slug || pick.id, name: pick.name } : null);
    })();
    return () => {
      alive = false;
    };
  }, [visible]);

  const planName = getPlan(plan).name;
  const canUpgrade = plan !== "max";

  /** Close first, then navigate — pushing under an open modal strands it. */
  function go(to: string) {
    onClose();
    requestAnimationFrame(() => router.push(to as never));
  }


  const tintFor = (t: Row["tint"]) =>
    t === "gold" ? colors.gold : t === "green" ? colors.green : t === "events" ? colors.events : colors.blue;
  const softFor = (t: Row["tint"]) =>
    t === "gold" ? colors.softGold : t === "green" ? colors.softMint : t === "events" ? colors.softTeal : colors.blueSoft;

  return (
    /*
      Native `animationType="slide"` — the same pattern as every other sheet in
      the app (share-choice, update, quote, enquiry).

      This previously used animationType="none" plus Reanimated FadeIn/FadeInDown
      entering animations, which flickered: the modal window appears immediately,
      the Reanimated driver attaches a frame later and re-animates from scratch,
      and the backdrop and panel ran as two independent animations that could
      desync. It also had no exit animation, so closing was a hard cut. Letting
      the platform own the transition fixes all three and matches the rest of the
      app's sheets.
    */
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      {/* Scrim and panel are siblings directly under the Modal, and the panel is
          pushed down with marginTop:"auto" — the exact structure the app's other
          sheets use. Taps on the panel never bubble to the scrim, so its own
          padding cannot dismiss it. */}
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Dismiss menu" />
      <View style={[s.panel, { paddingBottom: Math.max(insets.bottom, 14) + 4 }]}>
        <View style={s.handle} />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
          bounces={false}
        >
          {/* Identity — same destination as the Profile details row in Settings */}
          <Touchable
            onPress={() => go("/(tabs)/profile")}
            style={s.identity}
            scaleTo={0.98}
            accessibilityLabel="Your profile"
          >
            <Avatar name={meName} uri={meAvatarUrl} size={52} />
            <View style={s.identityText}>
              <Text style={s.identityName} numberOfLines={1}>
                {meName}
              </Text>
              <Text style={s.identitySub} numberOfLines={1}>
                {meHandle ? `@${meHandle} · ${planName}` : planName}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted3} />
          </Touchable>

          <View style={s.divider} />

          {/*
            Business workspace. Goes straight to the active business's
            workspace when there is one; otherwise to the businesses list so
            the user can create or pick one, rather than a dead route.
          */}
          <Touchable
            onPress={() =>
              go(workspace ? workspacePath(workspace.slug) : "/businesses")
            }
            style={s.row}
            scaleTo={1}
            dimTo={0.6}
            accessibilityLabel={
              workspace
                ? `Business workspace for ${workspace.name}`
                : "Set up a business workspace"
            }
          >
            <View style={[s.rowIcon, { backgroundColor: colors.blueSoft }]}>
              <Ionicons name="grid-outline" size={18} color={colors.blue} />
            </View>
            <View style={s.rowText}>
              <Text style={s.rowLabel}>Business workspace</Text>
              <Text style={s.rowSub} numberOfLines={1}>
                {workspace
                  ? workspace.name
                  : bizCount === 0
                    ? "Create your business profile"
                    : "Catalogue, enquiries and locker"}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted3} />
          </Touchable>

          {ROWS.map((r) => (
            <Touchable
              key={r.key}
              onPress={() => go(r.to)}
              style={s.row}
              // Full-width rows dim rather than scale so they stay flush.
              scaleTo={1}
              dimTo={0.6}
              accessibilityLabel={`${r.label}. ${r.sub}`}
            >
              <View style={[s.rowIcon, { backgroundColor: softFor(r.tint) }]}>
                <Ionicons name={r.icon} size={18} color={tintFor(r.tint)} />
              </View>
              <View style={s.rowText}>
                <Text style={s.rowLabel}>{r.label}</Text>
                <Text style={s.rowSub} numberOfLines={1}>
                  {r.sub}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted3} />
            </Touchable>
          ))}

          {/* Upgrade — the web sidebar's gradient card, brand-derived so it
              follows a published brand colour rather than a fixed blue. */}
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
                  <Ionicons name="sparkles" size={15} color={onColor(colors.blue)} />
                </LinearGradient>
                <View style={s.rowText}>
                  <Text style={s.upgradeTitle}>
                    {plan === "free" ? "Upgrade to Pro" : "Upgrade to Max"}
                  </Text>
                  <Text style={s.upgradeSub}>
                    {plan === "pro"
                      ? "Higher limits & unlimited AI"
                      : "AI matching & priority RFQs"}
                  </Text>
                </View>
              </LinearGradient>
            </Touchable>
          ) : null}

          {/* Saved posts — moved off the home feed, where it was a fifth filter chip
              competing with the four that are actually about discovery. */}
          <Touchable
            // navigate, not push: home is already mounted (this sheet opens from
            // it), and push neither updates the params of a live tab screen nor
            // belongs on a tab route. navigate targets the existing screen and
            // hands it the new params, which is what the effect there listens for.
            onPress={() => {
              onClose();
              requestAnimationFrame(() =>
                router.navigate({
                  pathname: "/(tabs)/home",
                  params: { filter: "saved" },
                } as never),
              );
            }}
            style={s.row}
            scaleTo={1}
            dimTo={0.6}
            accessibilityLabel="Saved posts"
          >
            <View style={[s.rowIcon, { backgroundColor: alpha(colors.blue, 0.12) }]}>
              <Ionicons name="bookmark-outline" size={18} color={colors.blue} />
            </View>
            <View style={s.rowText}>
              <Text style={s.rowLabel}>Saved posts</Text>
              <Text style={s.rowSub}>Everything you bookmarked</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted3} />
          </Touchable>

          <View style={s.divider} />

          {/* Appearance, in the slot Sign out used to occupy.

              Sign out is a rare, irreversible-feeling action and it was the single
              most prominent row in the menu — one mis-tap from a destructive confirm.
              It still lives in Settings > General, which is where people look for it.
              Theme is the opposite: frequent, instant and reversible, so it earns the
              quick-access slot. Toggles in place rather than navigating, so the
              result is visible behind the sheet as it happens. */}
          <Touchable
            onPress={() => {
              haptic("selection");
              toggle();
            }}
            style={s.row}
            scaleTo={1}
            dimTo={0.6}
            accessibilityRole="switch"
            accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
          >
            <View style={[s.rowIcon, { backgroundColor: alpha(colors.ai, 0.12) }]}>
              <Ionicons
                name={isDark ? "sunny-outline" : "moon-outline"}
                size={18}
                color={colors.ai}
              />
            </View>
            <View style={s.rowText}>
              <Text style={s.rowLabel}>{isDark ? "Light mode" : "Dark mode"}</Text>
              <Text style={s.rowSub}>
                {isDark ? "Currently dark" : "Currently light"}
              </Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={() => {
                haptic("selection");
                toggle();
              }}
              trackColor={{ false: colors.border, true: alpha(colors.ai, 0.5) }}
              thumbColor={isDark ? colors.ai : colors.card}
            />
          </Touchable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: c.overlay },
  panel: {
    // Pushed to the bottom by auto margin rather than a flex wrapper — matches
    // the other sheets and keeps the Modal's child tree one level shallower.
    marginTop: "auto" as const,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderCurve: "continuous",
    paddingTop: 8,
    maxHeight: "88%",
  },
  handle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginBottom: 6,
  },
  scroll: { paddingHorizontal: 14, paddingTop: 4, gap: 2 },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  identityText: { flex: 1, gap: 2 },
  identityName: { color: c.text, fontSize: 16, fontWeight: "800", letterSpacing: -0.3 },
  identitySub: { color: c.muted, fontSize: 12, fontWeight: "600" },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.border,
    marginVertical: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 4,
    minHeight: 56,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, gap: 1 },
  rowLabel: { color: c.text, fontSize: 14, fontWeight: "700" },
  rowSub: { color: c.muted3, fontSize: 12, fontWeight: "600" },
  upgradeWrap: { marginTop: 6 },
  upgrade: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  upgradeIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  upgradeTitle: { color: c.text, fontSize: 14, fontWeight: "800", letterSpacing: -0.2 },
  upgradeSub: { color: c.muted, fontSize: 12, fontWeight: "600" },
}));
