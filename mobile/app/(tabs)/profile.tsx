import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { key, put, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { getActiveBusinessId } from "@/lib/business-profiles";
import {
  AppIcon,
  Camera,
  Building2,
  Edit3,
  CheckCircle2,
  ShieldCheck,
  Trophy,
  TrendingUp,
  Wallet,
  Diamonds,
  LogOut,
  ChevronRight,
  LayoutGrid,
  ArrowLeftRight,
} from "@/components/ui/app-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { ShareIcon } from "@/components/ui/share-icon";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { EdgeFadeRow } from "@/components/ui/edge-fade-row";
import { PostCard } from "@/components/post-card";
import { JourneyIcon, JourneyRail } from "@/components/journey-rail";
import { JOURNEY_STAGES } from "@/lib/uniklife";
import { Touchable } from "@/components/ui/press";
import { clearUserScopedData } from "@/lib/session-teardown";
import { alpha, onColor, readableOn } from "@/lib/color";
import { sharePayload, shareUrls } from "@/lib/share-links";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { useSession } from "@/providers/session-provider";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import {
  computeProfileMetrics,
  dedupeIdentityLines,
  fetchConnectionCount,
  fetchMyPosts,
  fetchMyProfile,
  fetchProfileBusinesses,
  profileCompletion,
  trustFromProfile,
  updateMyProfile,
  type ProfileBusiness,
  type PublicProfile,
} from "@/lib/profiles";
import type { FeedPost } from "@/lib/types";
import { PhotoField } from "@/components/photo-field";
import { pickCropUpload } from "@/lib/image-upload";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSurfaces } from "@/lib/surfaces";
import { supabase } from "@/lib/supabase";
import { toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";
import { useMiniPlayerInset } from "@/components/lms-mini-player";

import {
  BrandSurface,
  ProfileAvatar,
  ProfileCover,
  ProfileSkeleton,
  ProfileStatRow,
  useCoverHeight,
} from "@/components/profile/profile-premium";
import { Settings as LucideSettings } from "lucide-react-native";
import type { ReiconProps } from "@/components/ui/tint-icon";
import { ProfileEditor } from "@/components/profile/profile-editor";

/** Modern rounded gear for the header (replaces the old hexagon glyph). */
function SettingsGlyph({ size = 22, color }: ReiconProps) {
  return <LucideSettings size={size} color={color} strokeWidth={1.9} />;
}

type TabId =
  | "overview"
  | "business"
  | "posts"
  | "learning";

/* `gate` names the surface switch a tab needs; the rest are always present. */
const TABS: { id: TabId; label: string; gate?: "learning" }[] = [
  { id: "overview", label: "Overview" },
  { id: "business", label: "Business" },
  { id: "posts", label: "Posts" },
  { id: "learning", label: "Learning", gate: "learning" },
];

export default function Profile() {
  const { colors, isDark } = useTheme();
  const s = useStyles();

  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const scrollY = useSharedValue(0);
  const headerH = glassHeaderHeight(insets.top);
  const coverH = useCoverHeight(headerH);
  const { session, patchMe } = useSession();
  const userId = session?.user?.id ?? null;


  // Primary business = profiles.active_business_id (same as web) — not just the
  // first in the list, so setting a Primary elsewhere reflects here too.
  const [activeIdOverride, setActiveId] = useState<string | null>(null);
  /**
   * Your own profile in one cached payload.
   *
   * The old loader was three waves: profile, then businesses+primary, then
   * products+posts+connections. Only the product lookup needs the business names,
   * so everything else now goes out together — three waves become two — and a tab
   * switch back paints from cache instead of reloading the whole profile.
   *
   * This key holds the BUNDLE. useMe() holds a bare profile under "me-card" — the
   * two must never share a key again; see the note in lib/me.ts.
   */
  const MY_PROFILE_KEY = userId ? key("my-profile", userId) : null;
  const {
    data: bundle,
    loading,
    refresh: load,
  } = useCached(
    MY_PROFILE_KEY,
    async () => {
      const [p, biz, aId, myPosts, conn] = await Promise.all([
        fetchMyProfile(userId!),
        fetchProfileBusinesses(userId!),
        getActiveBusinessId(userId!),
        fetchMyPosts(userId!),
        fetchConnectionCount(userId!),
      ]);
      // Same profiles row useMe() reads. Hand it over rather than letting the top
      // bar issue its own round trip for a row we already have, and so an edit made
      // here is reflected in the app-wide name/avatar immediately.
      put(key("me-card", userId!), p, { persist: true });
      return {
        profile: p,
        businesses: biz,
        activeId: aId,
        posts: myPosts,
        connections: conn,
      };
    },
    { ttl: 45_000, persist: true },
  );
  const profile = bundle?.profile ?? null;
  const businesses = bundle?.businesses ?? [];
  // Local override so the focus re-read of the Primary shows immediately without
  // refetching the whole profile.
  const activeId = activeIdOverride ?? bundle?.activeId ?? null;
  const posts = bundle?.posts ?? [];
  const connections = bundle?.connections ?? 0;
  const [wantedTab, setTab] = useState<TabId>("overview");
  /* Overview is never gated, so there is always somewhere to fall back to when
     a section is switched off under someone standing on its tab. */
  const surfaces = useSurfaces();
  const tabs = useMemo(() => TABS.filter((t) => !t.gate || surfaces[t.gate]), [surfaces]);
  const tab: TabId = tabs.some((t) => t.id === wantedTab) ? wantedTab : "overview";
  const [editOpen, setEditOpen] = useState(false);


  // Cheaply re-read the Primary on focus so a change made in the Businesses
  // screen shows the moment you return here (no full reload needed).
  useFocusEffect(
    useCallback(() => {
      if (userId) void getActiveBusinessId(userId).then(setActiveId);
    }, [userId]),
  );

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const primary =
    (activeId ? businesses.find((b) => b.id === activeId) : null) ?? businesses[0] ?? null;
  const others = businesses.filter((b) => b.id !== primary?.id);
  const metrics = useMemo(
    () => computeProfileMetrics({ business: primary }),
    [primary],
  );
  const completion = profileCompletion(profile, primary, metrics.productCount);
  const trust = trustFromProfile(profile, primary, metrics);
  const showTrustRing = useMobileConfig().config.features.profileTrustRing;

  const fallbackName =
    (session?.user.user_metadata?.name as string | undefined) ||
    session?.user.email?.split("@")[0] ||
    "Your name";
  const name = profile?.name || fallbackName;
  const handle = profile?.handle || "";

  async function logout() {
    // local scope → sign out ONLY this device, leaving other devices active.
    await supabase?.auth.signOut({ scope: "local" });
    // Drop this account's device state (saved posts, streak, active business,
    // composer draft…) so the next person to sign in on this phone does not
    // inherit it.
    clearUserScopedData();
    router.replace("/(auth)/login");
  }

  async function shareProfile() {
    // A handle is nicer in a shared link; fall back to the user id so the share
    // still resolves for accounts that have not picked one.
    const key = handle || userId;
    if (!key) {
      return toastInfo("Add a username", "Pick a username so your profile can be shared.");
    }
    try {
      await Share.share(
        sharePayload({
          title: name,
          lines: [
            `${name}${handle ? ` (@${handle})` : ""} on Uniklife`,
            profile?.headline || null,
          ],
          url: shareUrls.profile(key),
        }),
      );
    } catch {
      /* cancelled */
    }
  }

  /** Tap the hero DP to crop + upload a new profile photo. */
  async function changeDp() {
    if (!userId) return;
    haptic("selection");
    const res = await pickCropUpload("profile_avatar");
    if (res.canceled) return;
    if (res.error || !res.url) {
      toastError("Couldn’t upload", res.error);
      return;
    }
    haptic("success");
    if (MY_PROFILE_KEY && userId) {
      update<typeof bundle>(MY_PROFILE_KEY, (cur) =>
        cur && cur.profile
          ? { ...cur, profile: { ...cur.profile, avatarUrl: res.url! } }
          : cur,
      );
      // The identity entry is a separate key with a 5 minute TTL — without this it
      // would keep serving the old photo to every other screen until it lapsed.
      update<PublicProfile | null>(
        key("me-card", userId),
        // Cached null means the profile row had not been read yet — there is
        // nothing to patch, and spreading it would invent a profile with an
        // avatar and no name.
        (cur) => (cur ? { ...cur, avatarUrl: res.url! } : cur),
        { persist: true },
      );
    }
    patchMe({ avatarUrl: res.url }); // instant refresh of home top bar etc.
    void updateMyProfile(userId, { avatarUrl: res.url });
    toastSuccess("Profile photo updated");
  }

  return (
    <SwipeTabPager style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        /**
         * No paddingTop here on purpose.
         *
         * It used to offset the whole scroller by the header height, which pushed the
         * COVER down too — so the strip behind the translucent header had nothing but
         * page background under it and rendered as a white band above the photo. The
         * cover now absorbs that height itself (see coverWrap below), which is the
         * point of a glass header: real content passes under it.
         */
        contentContainerStyle={{
          paddingBottom: glassTabBarHeight(insets.bottom) + 16 + miniInset,
        }}
      >
        {loading ? (
          <ProfileSkeleton coverHeight={coverH} />
        ) : (
          <>
            {/* ── Hero ──
                The cover is a true 3:1 band (the profile_cover crop) plus the
                header height, so the photo runs under the glass header with no
                blank strip and nothing washed out over it. */}
            <View style={s.heroCard}>
              <ProfileCover uri={profile?.coverUrl} topInset={headerH} />

              <View style={s.heroBody}>
                <View style={s.avatarRow}>
                  <ProfileAvatar
                    name={name}
                    uri={profile?.avatarUrl}
                    size={92}
                    onPress={changeDp}
                  />
                </View>

                {/* Identity — name, handle + badges, headline, company, place */}
                <View style={s.nameRow}>
                  <Text style={s.name} numberOfLines={2}>{name}</Text>
                  {profile?.verified ? <VerifiedBadge size={18} /> : null}
                </View>

                <View style={s.handleRow}>
                  {handle ? (
                    <Text style={s.handle}>@{handle}</Text>
                  ) : (
                    <Touchable
                      onPress={() => setEditOpen(true)}
                      scaleTo={1}
                      dimTo={0.5}
                      hitSlop={10}
                      accessibilityLabel="Add username"
                    >
                      <Text style={s.addHandle}>Add username</Text>
                    </Touchable>
                  )}
                  {showTrustRing ? (
                    <View style={s.trustPill}>
                      <ShieldCheck size={11} color={colors.blue} strokeWidth={2.4} />
                      <Text style={s.trustText}>
                        {trust.score} · L{trust.level}
                      </Text>
                    </View>
                  ) : null}
                  {profile?.availableForWork ? (
                    <View style={s.availPill}>
                      <View style={s.availDot} />
                      <Text style={s.availText}>Open to work</Text>
                    </View>
                  ) : null}
                </View>

                {/* Joining role and headline printed "Business Owner · Business
                    Owner · ZUNAX…" for every member whose headline was composed
                    from their role at onboarding. */}
                <Text style={s.headline}>
                  {dedupeIdentityLines([profile?.role, profile?.headline]).join(" · ") ||
                    "Add your role and headline"}
                </Text>

                {primary ? (
                  <Touchable
                    style={s.primaryBizChip}
                    onPress={() => router.push("/businesses" as never)}
                    scaleTo={0.97}
                    accessibilityLabel={`Primary business: ${primary.name}`}
                  >
                    <Avatar name={primary.name} uri={primary.logoUrl} size={22} rounded />
                    <Text style={s.primaryBizName} numberOfLines={1}>
                      {primary.name}
                    </Text>
                    {primary.gst ? (
                      <ShieldCheck size={12} color={colors.blue} strokeWidth={2.2} />
                    ) : null}
                    <Text style={s.primaryTagText}>Primary</Text>
                    <ChevronRight size={14} color={colors.muted} strokeWidth={2.2} />
                  </Touchable>
                ) : null}

                {/* Meta line */}
                {profile?.city || others.length > 0 || profile?.website ? (
                  <View style={s.metaChips}>
                    {profile?.city ? (
                      <Chip icon="location-outline" label={profile.city} />
                    ) : null}
                    {others.length > 0 ? (
                      <Chip
                        icon="business-outline"
                        label={`+${others.length} more`}
                        onPress={() => router.push("/businesses" as never)}
                      />
                    ) : null}
                    {profile?.website ? (
                      <Chip
                        icon="link-outline"
                        label={profile.website.replace(/^https?:\/\//i, "")}
                        brand
                        onPress={() =>
                          void Linking.openURL(
                            /^https?:\/\//i.test(profile.website!)
                              ? profile.website!
                              : `https://${profile.website}`,
                          )
                        }
                      />
                    ) : null}
                  </View>
                ) : null}

                {/* Stats — Connections · Posts · Trust/Profile */}
                <ProfileStatRow
                  items={[
                    { label: "Connections", value: connections },
                    { label: "Posts", value: posts.length, onPress: () => setTab("posts") },
                    showTrustRing
                      ? { label: `Trust · L${trust.level}`, value: trust.score }
                      : { label: "Profile", value: `${completion}%` },
                  ]}
                />

                {/* Actions — one aligned row, equal heights */}
                <View style={s.actionRow}>
                  <Touchable
                    style={s.actionPrimaryWrap}
                    onPress={() => setEditOpen(true)}
                    scaleTo={0.97}
                    haptics="medium"
                    accessibilityLabel="Edit profile"
                  >
                    <BrandSurface style={s.actionPrimary}>
                      <Edit3 size={16} color="#FFFFFF" strokeWidth={2.2} />
                      <Text style={s.actionPrimaryText}>Edit profile</Text>
                    </BrandSurface>
                  </Touchable>
                  <Touchable
                    style={s.actionSecondary}
                    onPress={shareProfile}
                    scaleTo={0.97}
                    accessibilityLabel="Share profile"
                  >
                    <ShareIcon kind="entity" size={16} color={colors.text as string} />
                    <Text style={s.actionSecondaryText}>Share</Text>
                  </Touchable>
                  <Touchable
                    style={s.actionIcon}
                    onPress={() => router.push("/businesses" as never)}
                    scaleTo={0.94}
                    accessibilityLabel="Your businesses"
                  >
                    <Building2 size={18} color={colors.text} strokeWidth={2} />
                  </Touchable>
                </View>
              </View>
            </View>

            {/* Profile strength — title + percentage on one line, a single-colour
                bar, then what's missing on its own row. No ring, no overlap. */}
            <View style={s.strengthCard}>
              <View style={s.strengthHead}>
                <Text style={s.strengthTitle}>Profile strength</Text>
                <Text style={s.strengthPct}>{completion}%</Text>
              </View>
              <View style={s.progressTrack}>
                <View
                  style={[
                    s.progressFill,
                    {
                      width: `${Math.max(0, Math.min(100, completion))}%`,
                      backgroundColor: completion >= 100 ? colors.green : colors.blue,
                    },
                  ]}
                />
              </View>
              {completion < 100 ? (
                <View style={s.strengthFoot}>
                  <View style={s.tipRow}>
                    {(profile?.about || "").length < 40 ? (
                      <View style={s.tipChip}>
                        <Text style={s.tipText}>+ Longer about</Text>
                      </View>
                    ) : null}
                    {(profile?.certifications.length || 0) < 2 ? (
                      <View style={s.tipChip}>
                        <Text style={s.tipText}>+ Certifications</Text>
                      </View>
                    ) : null}
                  </View>
                  <Touchable
                    onPress={() => setEditOpen(true)}
                    scaleTo={0.96}
                    hitSlop={8}
                    style={s.improveBtn}
                    accessibilityLabel="Improve profile completeness"
                  >
                    <Text style={s.improve}>Improve</Text>
                    <ChevronRight size={14} color={colors.blue} strokeWidth={2.4} />
                  </Touchable>
                </View>
              ) : (
                <View style={s.strengthFoot}>
                  <View style={s.completeChip}>
                    <CheckCircle2 size={12} color={colors.green} strokeWidth={2.4} />
                    <Text style={s.completeChipText}>Complete</Text>
                  </View>
                  <Text style={s.strengthDone}>You’re fully set for discovery.</Text>
                </View>
              )}
            </View>

            {/* Growth shortcuts — one grouped list, web nav parity */}
            <View style={s.growthList}>
              {[
                {
                  icon: "trophy-outline",
                  title: "Leaderboard",
                  sub: "Reputation rankings",
                  href: "/leaderboard",
                  a11y: "Leaderboard — reputation rankings",
                },
                {
                  icon: "wallet-outline",
                  title: "Affiliate",
                  sub: "Earn commission on real sales",
                  href: "/refer",
                  a11y: "Affiliate programme — earn commission on real sales",
                },
                {
                  icon: "diamond-outline",
                  title: "Membership",
                  sub: "Your level and how to upgrade",
                  href: "/membership",
                  a11y: "Membership — your level and how to upgrade",
                },
              ].map((g, i) => (
                <Touchable
                  key={g.href}
                  style={[s.growthItem, i > 0 && s.growthItemBorder]}
                  onPress={() => router.push(g.href as never)}
                  scaleTo={0.985}
                  accessibilityLabel={g.a11y}
                >
                  <View style={s.growthIcon}>
                    <AppIcon name={g.icon} size={18} color={colors.blue} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.growthTitle}>{g.title}</Text>
                    <Text style={s.growthSub} numberOfLines={1}>{g.sub}</Text>
                  </View>
                  <ChevronRight size={16} color={colors.muted} strokeWidth={2.2} />
                </Touchable>
              ))}
            </View>

            {/* Tabs — seven of them, so the row always overflows. EdgeFadeRow adds
                the fade + trailing padding that stop the last chip being sliced
                mid-word with nothing to show the row scrolls. fadeColor matches the
                strip background (card), not the page. */}
            <EdgeFadeRow fadeColor={colors.card as string} contentContainerStyle={s.tabs}>
              {tabs.map((t) => {
                const on = tab === t.id;
                const badge =
                  t.id === "posts"
                    ? posts.length
                    : 0;
                return (
                  <Touchable
                    key={t.id}
                    onPress={() => setTab(t.id)}
                    // Re-tapping the active tab is a no-op, so it must not tick.
                    haptics={on ? null : "selection"}
                    scaleTo={0.96}
                    dimTo={on ? 1 : 0.7}
                    accessibilityRole="tab"
                    accessibilityLabel={t.label}
                    selected={on}
                    style={[s.tab, on && s.tabOn]}
                  >
                    <Text style={[s.tabText, on && s.tabTextOn]}>
                      {t.label}
                      {badge > 0 ? ` ${badge}` : ""}
                    </Text>
                  </Touchable>
                );
              })}
            </EdgeFadeRow>

            {/* Tab panels */}
            {tab === "overview" && (
              <OverviewPanel
                profile={profile}
                primary={primary}
                others={others}
                metrics={metrics}
                onEdit={() => setEditOpen(true)}
              />
            )}
            {tab === "business" && (
              <BusinessPanel primary={primary} metrics={metrics} />
            )}
            {tab === "posts" && (
              <PostsPanel
                posts={posts}
                onCreate={() => router.navigate("/create/post" as never)}
              />
            )}
            {tab === "learning" && (
              <EmptyPanel
                icon="school-outline"
                title="Learning progress"
                sub="Courses, streaks and certificates from Uniklife Learning."
                cta="Open Learning"
                onCta={() => router.push("/learning" as never)}
              />
            )}

            <Touchable
              onPress={logout}
              style={s.logout}
              scaleTo={0.98}
              // Signing out ends the session — a warning tick, not a tap tick.
              haptics="warning"
              accessibilityLabel="Sign out"
            >
              <LogOut color={colors.danger} size={20} strokeWidth={2} />
              <Text style={s.logoutText}>Sign out</Text>
            </Touchable>
          </>
        )}
      </Animated.ScrollView>

      <GlassHeader
        title="Profile"
        back={false}
        scrollY={scrollY}
        /* A settings cog, not the three-line "menu" glyph: this button opens
           Settings, and the hamburger read as a navigation drawer that isn't there. */
        actions={
          <GlassHeaderAction
            icon={SettingsGlyph}
            onPress={() => router.push("/settings")}
            label="Settings"
          />
        }
      />

      {profile && userId ? (
        <ProfileEditor
          open={editOpen}
          profile={profile}
          userId={userId}
          emailFallback={session?.user?.email || ""}
          onClose={() => setEditOpen(false)}
          onSaved={(next) => {
            if (MY_PROFILE_KEY && userId) {
              update<typeof bundle>(MY_PROFILE_KEY, (cur) =>
                cur ? { ...cur, profile: next } : cur,
              );
              // Keep the app-wide identity in step with the edit — the name and
              // handle just changed, and every other screen reads them from here.
              put(key("me-card", userId), next, { persist: true });
            }
            setEditOpen(false);
          }}
        />
      ) : null}
    </SwipeTabPager>
  );
}

/* ─── Subcomponents ─────────────────────────────────────────────── */

function Chip({
  icon,
  label,
  brand,
  onPress,
}: {
  icon: string;
  label: string;
  brand?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Touchable
      onPress={onPress}
      disabled={!onPress}
      // Meta chips are often purely informational; only tick when actionable.
      haptics={onPress ? "light" : null}
      scaleTo={onPress ? 0.94 : 1}
      dimTo={onPress ? 0.6 : 1}
      accessibilityRole={onPress ? "button" : "none"}
      accessibilityLabel={label}
      style={[s.chip, brand && s.chipBrand]}
    >
      <AppIcon name={icon} size={12} color={brand ? colors.blue : colors.muted} strokeWidth={2} />
      <Text style={[s.chipText, brand && { color: colors.blue }]} numberOfLines={1}>
        {label}
      </Text>
    </Touchable>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.statTile}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{title}</Text>
        {action}
      </View>
      <View style={s.sectionBody}>{children}</View>
    </View>
  );
}

function OverviewPanel({
  profile,
  primary,
  others,
  metrics,
  onEdit,
}: {
  profile: PublicProfile | null;
  primary: ProfileBusiness | null;
  others: ProfileBusiness[];
  metrics: ReturnType<typeof computeProfileMetrics>;
  onEdit: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.panelStack}>
      <JourneyRail
        journey={profile?.uniklifeJourney ?? null}
        enrolled={!!profile?.uniklifeEnrolled}
        self
        onEnrol={onEdit}
      />

      <Section
        title="About"
        action={
          <Touchable onPress={onEdit} scaleTo={1} dimTo={0.5} hitSlop={10} accessibilityLabel="Edit">
            <Text style={s.link}>Edit</Text>
          </Touchable>
        }
      >
        <Text style={s.body}>
          {profile?.about ||
            profile?.bio ||
            "Tell the network your story — role, expertise and how you help businesses grow."}
        </Text>
      </Section>

      <Section title="Contact">
        <ContactRow
          icon="call-outline"
          label={profile?.phone || "Add phone"}
          empty={!profile?.phone}
          onPress={onEdit}
        />
        <ContactRow
          icon="mail-outline"
          label={profile?.email || "Add email"}
          empty={!profile?.email}
          onPress={onEdit}
        />
        <ContactRow
          icon="globe-outline"
          label={profile?.website || "Add website"}
          empty={!profile?.website}
          onPress={
            profile?.website
              ? () =>
                  void Linking.openURL(
                    /^https?:\/\//i.test(profile.website!)
                      ? profile.website!
                      : `https://${profile.website}`,
                  )
              : onEdit
          }
        />
      </Section>

      <Section title="AI profile summary">
        <View style={s.aiCard}>
          {[
            `${profile?.role || "Member"}${profile?.company ? ` at ${profile.company}` : ""} — focused on verified Indian supplier networks.`,
            profile?.headline || "Add a headline to sharpen your summary.",
            "Best fit for brands needing reliable partners. Open to collaborations.",
          ].map((line) => (
            <View key={line} style={s.aiLine}>
              <View style={s.aiDot} />
              <Text style={s.aiText}>{line}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section
        title="Primary business"
        action={
          <Touchable onPress={() => router.push("/businesses" as never)} scaleTo={1} dimTo={0.5} hitSlop={10} accessibilityLabel="Manage businesses">
            <Text style={s.link}>Manage</Text>
          </Touchable>
        }
      >
        {primary ? (
          <View>
            <View style={s.bizRow}>
              <Avatar name={primary.name} uri={primary.logoUrl} size={52} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.bizName}>{primary.name}</Text>
                <Text style={s.bizMeta}>
                  {[primary.category, primary.city].filter(Boolean).join(" · ") ||
                    "Business profile"}
                </Text>
              </View>
              <View style={s.primaryTag}>
                <Text style={s.primaryTagText}>Primary</Text>
              </View>
            </View>
            {primary.blurb ? <Text style={s.bizBlurb}>{primary.blurb}</Text> : null}
            <View style={s.metricGrid}>
              <MiniMetric label="GST" value={primary.gst ? "Yes" : "—"} />
            </View>
          </View>
        ) : (
          <Touchable
            style={s.emptyBiz}
            onPress={() => router.push("/businesses" as never)}
            scaleTo={0.98}
            accessibilityLabel="No primary business yet — open businesses"
          >
            <Text style={s.emptyBizTitle}>No primary business yet</Text>
            <Text style={s.emptyBizSub}>
              Set a primary on Business Profiles to feature it here.
            </Text>
            <Text style={s.link}>Open businesses</Text>
          </Touchable>
        )}
      </Section>

      {others.length > 0 && (
        <Section title="Other businesses">
          {others.map((b) => (
            <Touchable
              key={b.id}
              style={s.otherBiz}
              onPress={() =>
                router.push(
                  (b.slug ? `/business/${b.slug}` : `/business/${b.id}`) as never,
                )
              }
              // Full-width row: dim rather than scale, so it stays flush with
              // its neighbours' hairlines.
              scaleTo={1}
              dimTo={0.6}
              accessibilityLabel={b.name}
            >
              <Avatar name={b.name} uri={b.logoUrl} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={s.bizName}>{b.name}</Text>
                <Text style={s.bizMeta}>
                  {[b.category, b.city].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          ))}
        </Section>
      )}

      <Section
        title="Certifications"
        action={
          <Touchable onPress={onEdit} scaleTo={1} dimTo={0.5} hitSlop={10} accessibilityLabel="Edit">
            <Text style={s.link}>Edit</Text>
          </Touchable>
        }
      >
        {profile?.certifications?.length ? (
          <View style={s.chipWrap}>
            {profile.certifications.map((c) => (
              <View key={c} style={s.certChip}>
                <Text style={s.certChipText}>{c}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={s.muted}>Add certifications to lift trust.</Text>
        )}
      </Section>

      {profile?.skills?.length ? (
        <Section title="Skills & interests">
          <View style={s.chipWrap}>
            {profile.skills.map((sk) => (
              <View key={sk} style={s.skillChip}>
                <Text style={s.skillChipText}>{sk}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
    </View>
  );
}

function BusinessPanel({
  primary,
  metrics,
}: {
  primary: ProfileBusiness | null;
  metrics: ReturnType<typeof computeProfileMetrics>;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  if (!primary) {
    return (
      <EmptyPanel
        icon="business-outline"
        title="No business yet"
        sub="Create a business profile to unlock catalogue, GST trust and enquiries."
        cta="Create business"
        onCta={() => router.push("/businesses/new" as never)}
      />
    );
  }
  const businessSlug = primary.slug || primary.id;
  return (
    <View style={s.panelStack}>
      <View style={s.section}>
        {primary.coverUrl ? (
          <Image source={{ uri: primary.coverUrl }} style={s.bizCover} contentFit="cover" />
        ) : (
          <LinearGradient colors={[colors.blueSoft, colors.card2]} style={s.bizCover} />
        )}
        <View style={s.sectionBody}>
          <View style={s.bizRow}>
            <Avatar name={primary.name} uri={primary.logoUrl} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={s.bizNameLg}>{primary.name}</Text>
              <Text style={s.bizMeta}>
                {[primary.category, primary.city].filter(Boolean).join(" · ")}
              </Text>
            </View>
          </View>
          {primary.blurb ? <Text style={s.bizBlurb}>{primary.blurb}</Text> : null}

          <View style={s.metricGrid4}>
            <MetricTile label="Avg response" value={metrics.responseLabel} hint="From chat" />
            <MetricTile
              label="Reply rate"
              value={`${metrics.responseRate}%`}
              hint="Threads answered"
            />
          </View>
          <Text style={s.metricNote}>
            Stats come from real activity — buyers see the same numbers.
          </Text>

          <View style={s.infoList}>
            <InfoRow label="Website" value={primary.website || "—"} />
            <InfoRow label="Phone" value={primary.phone || "—"} />
            <InfoRow label="Email" value={primary.email || "—"} />
            <InfoRow label="GST" value={primary.gst ? "Verified" : "Not verified"} />
            <InfoRow label="Exporter" value={primary.exporter ? "Yes" : "No"} />
            <InfoRow label="City" value={primary.city || "—"} />
            <InfoRow
              label="Years in business"
              value={primary.years != null ? String(primary.years) : "—"}
            />
          </View>

          <Touchable
            style={s.manageBiz}
            onPress={() =>
              router.push(
                `/businesses/${encodeURIComponent(businessSlug)}/settings` as never,
              )
            }
            scaleTo={0.98}
            haptics="medium"
            accessibilityLabel="Edit business page"
          >
            <LayoutGrid size={16} color={onColor(colors.blue)} strokeWidth={2} />
            <Text style={s.manageBizText}>Edit business page</Text>
          </Touchable>
          <Touchable
            style={[s.manageBiz, { backgroundColor: colors.blueSoft, marginTop: 8 }]}
            onPress={() => router.push("/businesses" as never)}
            scaleTo={0.98}
            accessibilityLabel="Switch business"
          >
            <ArrowLeftRight size={16} color={colors.blue} strokeWidth={2} />
            <Text style={[s.manageBizText, { color: colors.blue }]}>Switch business</Text>
          </Touchable>
        </View>
      </View>
    </View>
  );
}

function PostsPanel({
  posts,
  onCreate,
}: {
  posts: FeedPost[];
  onCreate: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.panelStack}>
      <Touchable
        style={s.composer}
        onPress={onCreate}
        scaleTo={0.99}
        dimTo={0.8}
        accessibilityLabel="Share an update with your network"
      >
        <Text style={s.composerText}>Share an update with your network…</Text>
      </Touchable>
      {posts.length === 0 ? (
        <Text style={s.emptyCenter}>No posts yet — share your first update.</Text>
      ) : (
        posts.map((p, i) => (
          <PostCard key={p.id} post={p} index={i} variant="card" />
        ))
      )}
    </View>
  );
}

function EmptyPanel({
  icon,
  title,
  sub,
  cta,
  onCta,
}: {
  icon: string;
  title: string;
  sub: string;
  cta?: string;
  onCta?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.emptyPanel}>
      <View style={s.emptyHalo}>
        <AppIcon name={icon} size={30} color={colors.blue} strokeWidth={1.8} />
      </View>
      <Text style={s.emptyBizTitle}>{title}</Text>
      <Text style={s.emptyBizSub}>{sub}</Text>
      {cta && onCta ? (
        <Touchable
          style={s.primaryBtn}
          onPress={onCta}
          scaleTo={0.95}
          haptics="medium"
          accessibilityLabel={cta}
        >
          <Text style={s.primaryBtnText}>{cta}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

function ContactRow({
  icon,
  label,
  empty,
  onPress,
}: {
  icon: string;
  label: string;
  empty?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Touchable
      style={s.contactRow}
      onPress={onPress}
      scaleTo={1}
      dimTo={0.6}
      accessibilityLabel={label}
    >
      <View style={[s.contactIcon, empty && { backgroundColor: colors.bg }]}>
        <AppIcon name={icon} size={16} color={empty ? colors.muted : colors.blue} strokeWidth={2} />
      </View>
      <Text style={[s.contactText, empty && { color: colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </Touchable>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.miniMetric}>
      <Text style={s.miniMetricValue}>{value}</Text>
      <Text style={s.miniMetricLabel}>{label}</Text>
    </View>
  );
}

function MetricTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.metricTile}>
      <Text style={s.metricTileLabel}>{label}</Text>
      <Text style={s.metricTileValue}>{value}</Text>
      <Text style={s.metricTileHint} numberOfLines={1}>
        {hint}
      </Text>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.infoRow}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/* ─── Styles ────────────────────────────────────────────────────── */

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },

  heroCard: {
    backgroundColor: colors.card,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: "hidden",
  },
  heroBody: { paddingHorizontal: 16, paddingBottom: 16 },
  /* 100px avatar (92 + 4px ring) rides half over the cover. */
  avatarRow: { marginTop: -50, flexDirection: "row", alignItems: "flex-end" },

  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    minWidth: 0,
  },
  name: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.5,
    flexShrink: 1,
    minWidth: 0,
  },
  handleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  handle: { fontSize: 14, fontWeight: "600", color: colors.muted },
  addHandle: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.blue,
  },
  trustPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  trustText: { fontSize: 11, fontWeight: "800", color: colors.blue },
  availPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  availDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.green },
  availText: { fontSize: 11, fontWeight: "800", color: colors.green },
  headline: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "500",
    color: colors.text,
  },

  primaryBizChip: {
    marginTop: 10,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
    paddingVertical: 2,
  },
  primaryBizName: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
    flexShrink: 1,
  },
  primaryTagText: { fontSize: 12, fontWeight: "600", color: colors.muted },
  primaryTag: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  primaryBtnText: { fontSize: 13, fontWeight: "800", color: colors.blue },

  metaChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: "60%",
  },
  chipBrand: { backgroundColor: colors.blueSoft },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.muted },

  statTile: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
  },
  statValue: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
  },
  statLabel: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },

  actionRow: { flexDirection: "row", gap: 8, marginTop: 14, alignItems: "center" },
  actionPrimaryWrap: { flex: 1.4, borderRadius: 12, overflow: "hidden" },
  actionPrimary: {
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  actionPrimaryText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
  actionSecondary: {
    flex: 1,
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  actionSecondaryText: { fontSize: 14, fontWeight: "700", color: colors.text },
  actionIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },

  strengthCard: {
    marginTop: 12,
    marginHorizontal: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 16,
  },
  strengthHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  strengthTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  strengthPct: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.blue,
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    marginTop: 10,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.bg,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 3 },
  strengthFoot: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  tipRow: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tipChip: {
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tipText: { fontSize: 12, fontWeight: "600", color: colors.muted },
  improveBtn: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 },
  improve: { fontSize: 13, fontWeight: "700", color: colors.blue },
  completeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  completeChipText: { fontSize: 11, fontWeight: "800", color: colors.green },
  strengthDone: { flex: 1, fontSize: 12, fontWeight: "500", color: colors.muted },

  growthList: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 12,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: "hidden" as const,
  },
  growthItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  growthItemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  growthIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: colors.blueSoft,
  },
  growthTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: colors.text,
  },
  growthSub: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "500" as const,
    color: colors.muted,
  },

  tabs: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 6,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
  },
  // Active tab: soft brand tint, not a solid navy slab.
  tabOn: { backgroundColor: colors.blueSoft },
  tabText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  tabTextOn: { color: colors.blue },

  panelStack: { gap: 8, paddingTop: 8 },
  section: {
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    overflow: "hidden",
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  sectionBody: { padding: 14 },
  link: { fontSize: 12, fontWeight: "800", color: colors.blue },
  body: { fontSize: 14, lineHeight: 21, color: colors.muted, fontWeight: "500" },
  muted: { fontSize: 12, color: colors.muted, fontWeight: "500" },

  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  contactIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.softBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  contactText: { flex: 1, fontSize: 14, fontWeight: "600", color: colors.text },

  aiCard: {
    backgroundColor: colors.softPurple,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  aiLine: { flexDirection: "row", gap: 8 },
  aiDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.ai,
    marginTop: 7,
  },
  aiText: { flex: 1, fontSize: 14, lineHeight: 18, color: colors.text, fontWeight: "500" },

  bizRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  bizName: { fontSize: 14, fontWeight: "800", color: colors.text },
  bizNameLg: { fontSize: 16, fontWeight: "900", color: colors.text, letterSpacing: -0.3 },
  bizMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },
  bizBlurb: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 19,
    color: colors.muted,
    fontWeight: "500",
  },
  metricGrid: { flexDirection: "row", gap: 8, marginTop: 12 },
  miniMetric: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 10,
    alignItems: "center",
  },
  miniMetricValue: { fontSize: 14, fontWeight: "900", color: colors.text },
  miniMetricLabel: { marginTop: 2, fontSize: 11, fontWeight: "600", color: colors.muted },
  metricGrid4: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
  },
  metricTile: {
    width: "48%",
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  metricTileLabel: { fontSize: 11, fontWeight: "600", color: colors.muted },
  metricTileValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: "900",
    color: colors.text,
  },
  metricTileHint: { marginTop: 2, fontSize: 11, color: colors.muted, fontWeight: "500" },
  metricNote: {
    marginTop: 8,
    fontSize: 11,
    color: colors.muted,
    lineHeight: 15,
    fontWeight: "500",
  },
  infoList: { marginTop: 14, gap: 6 },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: colors.bg,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoLabel: { fontSize: 11, fontWeight: "600", color: colors.muted },
  infoValue: { fontSize: 14, fontWeight: "700", color: colors.text, maxWidth: "60%" },
  manageBiz: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.blue,
    paddingVertical: 13,
    borderRadius: 12,
  },
  manageBizText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  bizCover: { height: 96, width: "100%", backgroundColor: colors.softBlue },

  emptyBiz: { alignItems: "center", padding: 12, gap: 6 },
  emptyBizTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  emptyBizSub: {
    fontSize: 14,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 18,
  },
  otherBiz: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },

  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  journeyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  journeyChipText: { fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  journeyHint: { fontSize: 11, color: colors.muted, marginTop: 6 },
  skillChip: {
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  skillChipText: { fontSize: 12, fontWeight: "700", color: colors.text },
  certChip: {
    backgroundColor: colors.softMint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  certChipText: { fontSize: 12, fontWeight: "700", color: colors.green },

  composer: {
    marginHorizontal: 12,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  composerText: { color: colors.muted, fontWeight: "600", fontSize: 14 },
  emptyCenter: {
    textAlign: "center",
    color: colors.muted,
    padding: 28,
    fontWeight: "600",
  },

  productsHead: {
    marginHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  marketBtn: {
    backgroundColor: colors.softOrange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  marketBtnText: { color: colors.orange, fontWeight: "800", fontSize: 12 },
  productCard: {
    marginHorizontal: 12,
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  productImg: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: colors.bg,
  },
  productImgFallback: { alignItems: "center", justifyContent: "center" },
  productTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  productPrice: {
    marginTop: 3,
    fontSize: 14,
    fontWeight: "800",
    color: colors.blue,
  },
  productMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },

  emptyPanel: {
    marginHorizontal: 12,
    marginTop: 8,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  emptyHalo: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.blueSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },

  logout: {
    marginTop: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 14,
  },
  logoutText: { color: colors.danger, fontWeight: "700", fontSize: 14 },

  /* Edit modal */
  editRoot: { flex: 1, backgroundColor: colors.card },
  editTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  editCancel: { fontSize: 14, fontWeight: "600", color: colors.muted },
  editTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  editSave: { fontSize: 14, fontWeight: "800", color: colors.blue },
  editBody: { padding: 16, paddingBottom: 48, gap: 4 },
  editSub: {
    fontSize: 14,
    color: colors.muted,
    fontWeight: "500",
    marginBottom: 12,
  },
  photoBlock: { gap: 14, marginBottom: 14 },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
    marginBottom: 6,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: "500",
    color: colors.text,
  },
  inputArea: { minHeight: 96, paddingTop: 12 },
  editRow2: { flexDirection: "row", gap: 10 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingVertical: 4,
  },
  tagAdd: { flexDirection: "row", gap: 8, marginTop: 8 },
  tagAddBtn: {
    backgroundColor: colors.blue,
    paddingHorizontal: 14,
    borderRadius: 12,
    justifyContent: "center",
  },
  tagAddBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
}));
