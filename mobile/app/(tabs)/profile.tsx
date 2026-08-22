import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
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
  Gift,
  LogOut,
  ChevronRight,
  LayoutGrid,
  ArrowLeftRight,
  Package,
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
import { alpha, onColor } from "@/lib/color";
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
  fetchProfileProducts,
  fetchMyProfile,
  fetchProfileBusinesses,
  profileCompletion,
  trustFromProfile,
  updateMyProfile,
  type ProfileBusiness,
  type ProfileProduct,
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

type TabId =
  | "overview"
  | "business"
  | "posts"
  | "products"
  | "reviews"
  | "analytics"
  | "learning";

/* `gate` names the surface switch a tab needs; the rest are always present. */
const TABS: { id: TabId; label: string; gate?: "products" | "learning" }[] = [
  { id: "overview", label: "Overview" },
  { id: "business", label: "Business" },
  { id: "posts", label: "Posts" },
  { id: "products", label: "Products", gate: "products" },
  { id: "reviews", label: "Reviews" },
  { id: "analytics", label: "Analytics" },
  { id: "learning", label: "Learning", gate: "learning" },
];

export default function Profile() {
  const { colors } = useTheme();
  const s = useStyles();

  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassHeaderHeight(insets.top);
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
      // Products hang off the businesses, so they need the business rows — which
      // is why this second wave exists at all.
      const prods = await fetchProfileProducts(biz, { includeInactive: true });
      // Same profiles row useMe() reads. Hand it over rather than letting the top
      // bar issue its own round trip for a row we already have, and so an edit made
      // here is reflected in the app-wide name/avatar immediately.
      put(key("me-card", userId!), p, { persist: true });
      return {
        profile: p,
        businesses: biz,
        activeId: aId,
        products: prods,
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
  const products = bundle?.products ?? [];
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
    () => computeProfileMetrics({ products, business: primary }),
    [products, primary],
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
            `${name}${handle ? ` (@${handle})` : ""} on Unikbiz`,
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
          paddingBottom: 120 + insets.bottom,
        }}
      >
        {loading ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: headerH + 48 }} />
        ) : (
          <>
            {/* ── Hero card (matches web) ── */}
            <View style={s.heroCard}>
              {/* Taller by the header height so the image runs to the top of the
                  screen and under the status bar, instead of starting below the
                  header and leaving a gap. */}
              <View style={[s.coverWrap, { height: 128 + headerH }]}>
                {profile?.coverUrl ? (
                  <Image source={{ uri: profile.coverUrl }} style={s.cover} contentFit="cover" />
                ) : (
                  <LinearGradient
                    colors={["#1D4ED8", "#6366F1", "#22D3EE"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.cover}
                  />
                )}
                <LinearGradient
                  colors={["transparent", alpha(colors.card, 0.92)]}
                  style={s.coverFade}
                />
              </View>

              <View style={s.heroBody}>
                <View style={s.avatarRow}>
                  <Touchable
                    style={s.avatarRing}
                    onPress={changeDp}
                    scaleTo={0.95}
                    accessibilityLabel="Change profile photo"
                  >
                    <Avatar name={name} uri={profile?.avatarUrl} size={88} />
                    <View style={s.dpBadge}>
                      <Camera size={14} color={onColor(colors.blue)} strokeWidth={2} />
                    </View>
                  </Touchable>
                  <View style={s.heroActions}>
                    <Touchable
                      style={s.softBtn}
                      onPress={shareProfile}
                      scaleTo={0.95}
                      accessibilityLabel="Share profile"
                    >
                      <ShareIcon kind="entity" size={16} color={colors.text as string} />
                      <Text style={s.softBtnText}>Share</Text>
                    </Touchable>
                    <Touchable
                      style={s.outlineBtn}
                      onPress={() => router.push("/businesses" as never)}
                      scaleTo={0.95}
                      accessibilityLabel="Your businesses"
                    >
                      <Building2 size={16} color={colors.text} strokeWidth={2} />
                      <Text style={s.softBtnText}>Businesses</Text>
                    </Touchable>
                    <Touchable
                      style={s.primaryBtn}
                      onPress={() => setEditOpen(true)}
                      scaleTo={0.95}
                      haptics="medium"
                      accessibilityLabel="Edit profile"
                    >
                      <Edit3 size={16} color={onColor(colors.blue)} strokeWidth={2.2} />
                      <Text style={s.primaryBtnText}>Edit</Text>
                    </Touchable>
                  </View>
                </View>

                <View style={s.nameRow}>
                  <Text style={s.name}>{name}</Text>
                  {profile?.verified ? (
                    <VerifiedBadge size={17} />
                  ) : null}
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
                    <>
                      <View style={s.trustPill}>
                        <Text style={s.trustText}>{trust.score}</Text>
                      </View>
                      <View style={s.levelPill}>
                        <Text style={s.levelText}>L{trust.level}</Text>
                      </View>
                    </>
                  ) : null}
                  {profile?.availableForWork ? (
                    <View style={s.availPill}>
                      <CheckCircle2 size={12} color={colors.green} strokeWidth={2.2} />
                      <Text style={s.availText}>Available</Text>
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
                    scaleTo={0.96}
                    accessibilityLabel={`Primary business: ${primary.name}`}
                  >
                    <Avatar name={primary.name} uri={primary.logoUrl} size={22} />
                    <Text style={s.primaryBizName} numberOfLines={1}>
                      {primary.name}
                    </Text>
                    <View style={s.primaryTag}>
                      <Text style={s.primaryTagText}>Primary</Text>
                    </View>
                    {primary.gst ? (
                      <ShieldCheck size={12} color={colors.blue} strokeWidth={2.2} />
                    ) : null}
                  </Touchable>
                ) : null}

                {/* Meta chips */}
                <View style={s.metaChips}>
                  {profile?.city ? (
                    <Chip icon="location-outline" label={profile.city} />
                  ) : null}
                  <Chip
                    icon="star"
                    label={
                      metrics.rating != null
                        ? `${metrics.rating.toFixed(1)} (${metrics.reviewCount})`
                        : "No ratings"
                    }
                  />
                  <Chip icon="cube-outline" label={`${metrics.productCount} products`} />
                  {others.length > 0 ? (
                    <Chip icon="business-outline" label={`+${others.length} more`} />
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

                {/* Stats rail — Connections · Posts · Products · Reviews */}
                <View style={s.statsRail}>
                  <StatTile label="Connections" value={String(connections)} />
                  <StatTile label="Posts" value={String(posts.length)} />
                  <StatTile label="Products" value={String(metrics.productCount)} />
                  <StatTile label="Reviews" value={String(metrics.reviewCount)} />
                </View>
              </View>
            </View>

            {/* Profile strength */}
            <View style={s.strengthCard}>
              <View style={s.ring}>
                <Text style={s.ringText}>{completion}%</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={s.strengthHead}>
                  <Text style={s.strengthTitle}>Profile strength</Text>
                  {completion >= 100 ? (
                    <View style={s.completeChip}>
                      <Text style={s.completeChipText}>Complete</Text>
                    </View>
                  ) : (
                    <Touchable
                      onPress={() => setEditOpen(true)}
                      scaleTo={1}
                      dimTo={0.5}
                      hitSlop={10}
                      accessibilityLabel="Improve profile completeness"
                    >
                      <Text style={s.improve}>Improve</Text>
                    </Touchable>
                  )}
                </View>
                <View style={s.progressTrack}>
                  <LinearGradient
                    colors={[colors.blue, "#22D3EE"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[s.progressFill, { width: `${completion}%` }]}
                  />
                </View>
                {completion < 100 ? (
                  <View style={s.tipRow}>
                    {(profile?.about || "").length < 40 ? (
                      <View style={s.tipChip}>
                        <Text style={s.tipText}>Longer about</Text>
                      </View>
                    ) : null}
                    {metrics.productCount === 0 ? (
                      <View style={s.tipChip}>
                        <Text style={s.tipText}>List products</Text>
                      </View>
                    ) : null}
                    {(profile?.certifications.length || 0) < 2 ? (
                      <View style={s.tipChip}>
                        <Text style={s.tipText}>Certifications</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <Text style={s.strengthDone}>You’re fully set for discovery.</Text>
                )}
              </View>
            </View>

            {/* Growth shortcuts — web nav parity */}
            <View style={s.growthRow}>
              <Touchable
                style={s.growthCard}
                onPress={() => router.push("/leaderboard" as never)}
                scaleTo={0.96}
                accessibilityLabel="Leaderboard — reputation rankings"
              >
                <View style={[s.growthIcon, { backgroundColor: colors.softGold }]}>
                  <Trophy size={18} color={colors.gold} strokeWidth={2} />
                </View>
                <Text style={s.growthTitle}>Leaderboard</Text>
                <Text style={s.growthSub}>Reputation rankings</Text>
              </Touchable>
              <Touchable
                style={s.growthCard}
                onPress={() => router.push("/refer" as never)}
                scaleTo={0.96}
                accessibilityLabel="Invite members — share link and earn"
              >
                <View style={[s.growthIcon, { backgroundColor: colors.softMint }]}>
                  <Gift size={18} color={colors.events} strokeWidth={2} />
                </View>
                <Text style={s.growthTitle}>Invite members</Text>
                <Text style={s.growthSub}>Share link & earn</Text>
              </Touchable>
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
                    : t.id === "products"
                      ? metrics.productCount
                      : t.id === "reviews"
                        ? metrics.reviewCount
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
                onCreate={() => router.navigate("/(tabs)/create")}
              />
            )}
            {tab === "products" && (
              <ProductsPanel
                products={products}
                metrics={metrics}
                // The product form, like the workspace and marketplace use. This
                // used to open the businesses LIST, leaving "Add product" one more
                // navigation away from adding a product; the form's business
                // picker already offers "Create your business" when there is none.
                onAdd={
                  surfaces.productCreate
                    ? () => router.push("/create/product" as never)
                    : undefined
                }
              />
            )}
            {tab === "reviews" && (
              <EmptyPanel
                icon="star-outline"
                title={
                  metrics.reviewCount
                    ? `${metrics.reviewCount} marketplace reviews`
                    : "No reviews yet"
                }
                sub="Buyer deal reviews appear here once partners rate your products."
              />
            )}
            {tab === "analytics" && (
              <EmptyPanel
                icon="bar-chart-outline"
                title="Your analytics"
                sub="Reach, profile views and engagement — open full analytics for charts."
                cta="Open analytics"
                onCta={() => router.push("/analytics" as never)}
              />
            )}
            {tab === "learning" && (
              <EmptyPanel
                icon="school-outline"
                title="Learning progress"
                sub="Courses, streaks and certificates from Unikbiz Learning."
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
        /* The same "menu" glyph the home top bar uses, rather than a cog. Home and
           Profile are the two places a user goes looking for their own settings, and
           two different marks for it made them look unrelated. */
        actions={
          <GlassHeaderAction
            name="menu"
            onPress={() => router.push("/settings")}
            label="Settings"
          />
        }
      />

      {profile && userId ? (
        <EditProfileModal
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
              <MiniMetric label="Products" value={String(metrics.productCount)} />
              <MiniMetric
                label="Rating"
                value={metrics.rating != null ? metrics.rating.toFixed(1) : "—"}
              />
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
        sub="Create a business profile to unlock catalogue, GST trust and marketplace."
        cta="Create business"
        onCta={() => router.push("/businesses/new" as never)}
      />
    );
  }
  const workspaceSlug = primary.slug || primary.id;
  return (
    <View style={s.panelStack}>
      <View style={s.section}>
        {primary.coverUrl ? (
          <Image source={{ uri: primary.coverUrl }} style={s.bizCover} contentFit="cover" />
        ) : (
          <LinearGradient colors={["#DBEAFE", "#E0E7FF"]} style={s.bizCover} />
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
            <MetricTile label="Catalogue" value={String(metrics.productCount)} hint="Listings" />
            <MetricTile
              label="Rating"
              value={metrics.rating != null ? metrics.rating.toFixed(1) : "—"}
              hint={metrics.reviewCount ? `${metrics.reviewCount} reviews` : "No reviews"}
            />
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
                `/businesses/${encodeURIComponent(workspaceSlug)}/workspace` as never,
              )
            }
            scaleTo={0.98}
            haptics="medium"
            accessibilityLabel="Open workspace"
          >
            <LayoutGrid size={16} color={onColor(colors.blue)} strokeWidth={2} />
            <Text style={s.manageBizText}>Open workspace</Text>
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

function ProductsPanel({
  products,
  metrics,
  onAdd,
}: {
  products: ProfileProduct[];
  metrics: ReturnType<typeof computeProfileMetrics>;
  /** Undefined while product posting is switched off — the catalogue stays readable. */
  onAdd?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.panelStack}>
      <View style={s.productsHead}>
        <View>
          <Text style={s.sectionTitle}>Your catalogue</Text>
          <Text style={s.muted}>
            {metrics.productCount} listing{metrics.productCount === 1 ? "" : "s"}
            {metrics.rating != null
              ? ` · ${metrics.rating.toFixed(1)}★`
              : " · no reviews yet"}
          </Text>
        </View>
        {onAdd ? (
          <Touchable
            style={s.marketBtn}
            onPress={onAdd}
            scaleTo={0.95}
            haptics="medium"
            accessibilityLabel="Add product"
          >
            <Text style={s.marketBtnText}>Add product</Text>
          </Touchable>
        ) : null}
      </View>
      {products.length === 0 ? (
        <EmptyPanel
          icon="cube-outline"
          title="No products listed"
          sub={
            onAdd
              ? "Add a product to grow your catalogue and collect reviews."
              : "Product posting is switched off right now."
          }
          cta={onAdd ? "Add first product" : undefined}
          onCta={onAdd}
        />
      ) : (
        products.map((p) => (
          <View key={p.id} style={s.productCard}>
            {p.imageUrl ? (
              <Image source={{ uri: p.imageUrl }} style={s.productImg} contentFit="cover" />
            ) : (
              <View style={[s.productImg, s.productImgFallback]}>
                <Package size={22} color={colors.muted} strokeWidth={1.8} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.productTitle} numberOfLines={2}>
                {p.title}
              </Text>
              <Text style={s.productPrice}>
                {p.price}
                {p.unit ? ` ${p.unit}` : ""}
              </Text>
              <Text style={s.productMeta} numberOfLines={1}>
                {[p.moq, p.city].filter(Boolean).join(" · ") || "Catalogue item"}
              </Text>
            </View>
          </View>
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
      <AppIcon name={icon} size={32} color={colors.muted} strokeWidth={1.8} />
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

/* ─── Edit profile modal ────────────────────────────────────────── */

function EditProfileModal({
  open,
  profile,
  userId,
  emailFallback,
  onClose,
  onSaved,
}: {
  open: boolean;
  profile: PublicProfile;
  userId: string;
  emailFallback: string;
  onClose: () => void;
  onSaved: (p: PublicProfile) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { patchMe } = useSession();

  const [form, setForm] = useState(profile);
  const [skillDraft, setSkillDraft] = useState("");
  const [certDraft, setCertDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        ...profile,
        email: profile.email || emailFallback,
      });
      setSkillDraft("");
      setCertDraft("");
    }
  }, [open, profile, emailFallback]);

  function setField<K extends keyof PublicProfile>(key: K, value: PublicProfile[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function addTag(kind: "skills" | "certifications", raw: string) {
    const t = raw.trim();
    if (!t) return;
    setForm((f) => {
      const list = f[kind];
      if (list.some((x) => x.toLowerCase() === t.toLowerCase())) return f;
      return { ...f, [kind]: [...list, t] };
    });
    if (kind === "skills") setSkillDraft("");
    else setCertDraft("");
  }

  function removeTag(kind: "skills" | "certifications", value: string) {
    setForm((f) => ({ ...f, [kind]: f[kind].filter((x) => x !== value) }));
  }

  async function save() {
    if (!form.name.trim()) {
      toastWarn("Name required", "Enter your full name.");
      return;
    }
    setSaving(true);
    const res = await updateMyProfile(userId, {
      name: form.name,
      handle: form.handle,
      role: form.role,
      company: form.company,
      city: form.city,
      headline: form.headline,
      about: form.about,
      phone: form.phone,
      email: form.email,
      website: form.website,
      skills: form.skills,
      certifications: form.certifications,
      availableForWork: !!form.availableForWork,
      uniklifeEnrolled: !!form.uniklifeEnrolled,
      uniklifeJourney: form.uniklifeJourney ?? null,
    });
    setSaving(false);
    if (res.error) {
      toastError("Could not save", res.error);
      return;
    }
    // City feeds the communities Official slot (the member's district community),
    // so the app-wide `me` has to carry the new value the moment it is saved —
    // otherwise that screen keeps resolving the old city, or none, until a reload.
    patchMe({
      name: form.name.trim(),
      avatarUrl: form.avatarUrl || undefined,
      city: form.city.trim() || undefined,
    });
    onSaved({
      ...form,
      name: form.name.trim(),
      handle: form.handle.trim().replace(/^@+/, "").toLowerCase(),
    });
  }

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Android gets no avoidance from KeyboardAvoidingView inside a Modal —
          behavior was literally undefined there — so the sheet is lifted by the
          measured keyboard height instead, on both platforms. */}
      <View style={[s.editRoot, { paddingBottom: kb }]}>
        <View style={[s.editTop, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
          <Touchable
            onPress={onClose}
            hitSlop={12}
            scaleTo={1}
            dimTo={0.5}
            accessibilityLabel="Cancel"
          >
            <Text style={s.editCancel}>Cancel</Text>
          </Touchable>
          <Text style={s.editTitle}>Edit profile</Text>
          <Touchable
            onPress={save}
            disabled={saving}
            hitSlop={12}
            scaleTo={1}
            dimTo={0.5}
            haptics="success"
            accessibilityLabel="Save profile"
          >
            <Text style={[s.editSave, saving && { opacity: 0.5 }]}>
              {saving ? "Saving…" : "Save"}
            </Text>
          </Touchable>
        </View>
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.editBody} keyboardShouldPersistTaps="handled">
          <Text style={s.editSub}>Personal details shown on your public profile</Text>

          {/* Photos — crop + upload, exact web sizes (DP 512², cover 1500×500) */}
          <View style={s.photoBlock}>
            <PhotoField
              slot="profile_cover"
              kind="cover"
              label="Cover photo"
              url={form.coverUrl}
              onChange={(url) => {
                setField("coverUrl", url);
                void updateMyProfile(userId, { coverUrl: url });
              }}
            />
            <PhotoField
              slot="profile_avatar"
              kind="avatar-circle"
              label="Profile photo"
              url={form.avatarUrl}
              name={form.name}
              onChange={(url) => {
                setField("avatarUrl", url);
                patchMe({ avatarUrl: url });
                void updateMyProfile(userId, { avatarUrl: url });
              }}
            />
          </View>

          <Field label="Full name">
            <TextInput
              style={s.input}
              value={form.name}
              onChangeText={(v) => setField("name", v)}
            />
          </Field>
          <Field label="Username">
            <TextInput
              style={s.input}
              autoCapitalize="none"
              value={form.handle}
              onChangeText={(v) => setField("handle", v.replace(/^@+/, ""))}
              placeholder="handle"
              placeholderTextColor={colors.muted}
            />
          </Field>
          <View style={s.editRow2}>
            <View style={{ flex: 1 }}>
              <Field label="Role / title">
                <TextInput
                  style={s.input}
                  value={form.role}
                  onChangeText={(v) => setField("role", v)}
                />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Company">
                <TextInput
                  style={s.input}
                  value={form.company}
                  onChangeText={(v) => setField("company", v)}
                />
              </Field>
            </View>
          </View>
          <Field label="City">
            <TextInput
              style={s.input}
              value={form.city}
              onChangeText={(v) => setField("city", v)}
            />
          </Field>
          <Field label="Headline">
            <TextInput
              style={s.input}
              value={form.headline}
              onChangeText={(v) => setField("headline", v)}
              placeholder="What you help businesses with"
              placeholderTextColor={colors.muted}
            />
          </Field>
          <Field label="About">
            <TextInput
              style={[s.input, s.inputArea]}
              value={form.about}
              onChangeText={(v) => setField("about", v)}
              multiline
              textAlignVertical="top"
            />
          </Field>
          <View style={s.editRow2}>
            <View style={{ flex: 1 }}>
              <Field label="Phone">
                <TextInput
                  style={s.input}
                  value={form.phone}
                  onChangeText={(v) => setField("phone", v)}
                  keyboardType="phone-pad"
                />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Email">
                <TextInput
                  style={s.input}
                  value={form.email}
                  onChangeText={(v) => setField("email", v)}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </Field>
            </View>
          </View>
          <Field label="Website">
            <TextInput
              style={s.input}
              value={form.website || ""}
              onChangeText={(v) => setField("website", v)}
              autoCapitalize="none"
              placeholder="example.com"
              placeholderTextColor={colors.muted}
            />
          </Field>

          <View style={s.switchRow}>
            <Text style={s.fieldLabel}>Available for work / partnerships</Text>
            <Switch
              value={!!form.availableForWork}
              onValueChange={(v) => setField("availableForWork", v)}
              trackColor={{ true: colors.blue, false: colors.hairline }}
            />
          </View>

          {/* Uniklife — the switch answers "are you enrolled", the chips answer
              "how far". Collapsing them would make enrolment unanswerable for
              anyone who has joined but not finished a stage. */}
          <View style={s.switchRow}>
            <Text style={s.fieldLabel}>Enrolled with Uniklife</Text>
            <Switch
              value={!!form.uniklifeEnrolled}
              onValueChange={(v) => {
                setField("uniklifeEnrolled", v);
                // Leaving clears the stage — a badge must never outlive the claim.
                if (!v) setField("uniklifeJourney", null);
              }}
              trackColor={{ true: colors.blue, false: colors.hairline }}
            />
          </View>

          {form.uniklifeEnrolled ? (
            <Field label="Stage reached">
              <View style={s.chipWrap}>
                {JOURNEY_STAGES.map((stage) => {
                  const on = form.uniklifeJourney === stage.key;
                  return (
                    <Touchable
                      key={stage.key}
                      onPress={() => setField("uniklifeJourney", on ? null : stage.key)}
                      scaleTo={0.96}
                      style={[
                        s.journeyChip,
                        on
                          ? { backgroundColor: stage.color, borderColor: stage.color }
                          : { borderColor: colors.hairline },
                      ]}
                      accessibilityLabel={`Uniklife ${stage.code}`}
                    >
                      <JourneyIcon
                        journey={stage.key}
                        size={13}
                        color={on ? "#FFFFFF" : stage.color}
                      />
                      <Text
                        style={[
                          s.journeyChipText,
                          { color: on ? "#FFFFFF" : stage.color },
                        ]}
                      >
                        {stage.code}
                      </Text>
                    </Touchable>
                  );
                })}
              </View>
              <Text style={s.journeyHint}>BOSS is the first stage, VKM the last. Tap again to clear.</Text>
            </Field>
          ) : null}

          <Field label="Skills">
            <View style={s.chipWrap}>
              {form.skills.map((sk) => (
                <Touchable
                  key={sk}
                  onPress={() => removeTag("skills", sk)}
                  style={s.skillChip}
                  scaleTo={0.9}
                  accessibilityLabel={`Remove skill ${sk}`}
                >
                  <Text style={s.skillChipText}>{sk} ×</Text>
                </Touchable>
              ))}
            </View>
            <View style={s.tagAdd}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={skillDraft}
                onChangeText={setSkillDraft}
                placeholder="Add skill"
                placeholderTextColor={colors.muted}
                onSubmitEditing={() => addTag("skills", skillDraft)}
              />
              <Touchable
                style={s.tagAddBtn}
                onPress={() => addTag("skills", skillDraft)}
                scaleTo={0.94}
                accessibilityLabel="Add skill"
              >
                <Text style={s.tagAddBtnText}>Add</Text>
              </Touchable>
            </View>
          </Field>

          <Field label="Certifications">
            <View style={s.chipWrap}>
              {form.certifications.map((c) => (
                <Touchable
                  key={c}
                  onPress={() => removeTag("certifications", c)}
                  style={s.certChip}
                  scaleTo={0.9}
                  accessibilityLabel={`Remove certification ${c}`}
                >
                  <Text style={s.certChipText}>{c} ×</Text>
                </Touchable>
              ))}
            </View>
            <View style={s.tagAdd}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={certDraft}
                onChangeText={setCertDraft}
                placeholder="Add certification"
                placeholderTextColor={colors.muted}
                onSubmitEditing={() => addTag("certifications", certDraft)}
              />
              <Touchable
                style={s.tagAddBtn}
                onPress={() => addTag("certifications", certDraft)}
                scaleTo={0.94}
                accessibilityLabel="Add certification"
              >
                <Text style={s.tagAddBtnText}>Add</Text>
              </Touchable>
            </View>
          </Field>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

/* ─── Styles ────────────────────────────────────────────────────── */

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },

  heroCard: {
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    overflow: "hidden",
  },
  coverWrap: { height: 128, backgroundColor: colors.softBlue },
  cover: { width: "100%", height: "100%" },
  coverFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 48,
  },
  heroBody: { paddingHorizontal: 16, paddingBottom: 16 },
  avatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: -44,
  },
  avatarRing: {
    borderRadius: 50,
    borderWidth: 3,
    borderColor: colors.card,
    backgroundColor: colors.card,
  },
  dpBadge: {
    position: "absolute",
    right: 0,
    bottom: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.card,
  },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 4, maxWidth: "62%", justifyContent: "flex-end" },
  softBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.card,
  },
  softBtnText: { fontSize: 12, fontWeight: "700", color: colors.text },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.blue,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  primaryBtnText: { fontSize: 12, fontWeight: "800", color: "#fff" },

  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    minWidth: 0,
  },
  name: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.4,
    flexShrink: 1,
    minWidth: 0,
  },
  handleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  handle: { fontSize: 14, fontWeight: "700", color: colors.blue },
  addHandle: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.muted,
    textDecorationLine: "underline",
  },
  trustPill: {
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  trustText: { fontSize: 11, fontWeight: "800", color: colors.blue },
  levelPill: {
    backgroundColor: colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  levelText: { fontSize: 11, fontWeight: "800", color: colors.muted },
  availPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  availText: { fontSize: 11, fontWeight: "800", color: colors.green },
  headline: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "600",
    color: colors.muted,
  },

  primaryBizChip: {
    marginTop: 10,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    backgroundColor: colors.bg,
    borderRadius: 999,
    paddingVertical: 5,
    paddingLeft: 5,
    paddingRight: 10,
    maxWidth: "100%",
  },
  primaryBizName: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.text,
    maxWidth: 140,
  },
  primaryTag: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  primaryTagText: { fontSize: 11, fontWeight: "800", color: colors.blue },

  metaChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: "48%",
  },
  chipBrand: { backgroundColor: colors.blueSoft },
  chipText: { fontSize: 11, fontWeight: "600", color: colors.muted },

  statsRail: {
    marginTop: 14,
    flexDirection: "row",
    backgroundColor: colors.bg,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    padding: 6,
  },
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

  strengthCard: {
    marginTop: 8,
    backgroundColor: colors.card,
    flexDirection: "row",
    gap: 14,
    alignItems: "center",
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  ring: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 4,
    borderColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blueSoft,
  },
  ringText: { fontSize: 12, fontWeight: "900", color: colors.blue },
  strengthHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  strengthTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  improve: { fontSize: 12, fontWeight: "800", color: colors.blue },
  completeChip: {
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  completeChipText: { fontSize: 11, fontWeight: "800", color: colors.green },
  progressTrack: {
    marginTop: 8,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.bg,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 3 },
  tipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  tipChip: {
    backgroundColor: colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tipText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  strengthDone: { marginTop: 6, fontSize: 11, fontWeight: "500", color: colors.muted },

  growthRow: {
    flexDirection: "row" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.bg,
  },
  growthCard: {
    flex: 1,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  growthIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 2,
  },
  growthTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: colors.text,
  },
  growthSub: {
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
  tabOn: { backgroundColor: colors.blueSoft },
  tabText: { fontSize: 12, fontWeight: "700", color: colors.muted },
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
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 28,
    alignItems: "center",
    gap: 8,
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
