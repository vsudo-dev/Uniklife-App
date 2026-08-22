/**
 * Business workspace — web BusinessWorkspace mobile dock parity.
 * Tabs: Dashboard · Catalogue · Enquiries · Edit · More
 */
import { useRef, useCallback, useEffect, useMemo, useState } from "react";
import { WorkspaceQuotesPanel } from "@/components/workspace-quotes-panel";
import { fetchBusinessFollowers } from "@/lib/business-social";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import {
  BusinessLocationPicker,
  type LocationValue,
} from "@/components/business/location-picker";
import {
  BusinessHoursEditor,
  DEFAULT_HOURS,
} from "@/components/business/hours-editor";
import type { BusinessHours } from "@/lib/businesses";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInRight,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  Building2,
  Lock,
  ChevronRight,
  Sparkles,
  ArrowRight,
  Package,
  Plus,
  Users,
  Mail,
  MessageSquare,
  CheckCircle2,
} from "@/components/ui/app-icon";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useBackIntercept, useGoBack } from "@/providers/back-provider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import Grid from "reicon-react-native/icons/Grid";
import { Avatar } from "@/components/avatar";
import { BusinessSwitcher } from "@/components/business-switcher";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  loadBusinessEnquiries,
  loadBusinessProducts,
  resolveMyBusiness,
  canEditBusiness,
  roleLabel,
  setActiveBusinessId,
  updateMyBusiness,
  type BusinessEnquiry,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useMyPlanLabel } from "@/lib/tier-tag";
import { LockerPanel } from "@/components/locker-panel";
import { PhotoField } from "@/components/photo-field";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSurfaces } from "@/lib/surfaces";
import { toastError, toastSuccess, toastWarn } from "@/lib/feedback";

type Tab = "dashboard" | "catalog" | "enquiries" | "quotes" | "audience" | "edit" | "locker";

/**
 * "audience" is new: followers were counted on the business record and shown
 * nowhere, so an owner could see the number go up and never who was behind it.
 */
const TABS: Tab[] = ["dashboard", "catalog", "enquiries", "quotes", "audience", "edit", "locker"];

const DOCK: { id: Tab | "more"; label: string; icon: string }[] = [
  { id: "dashboard", label: "Home", icon: "grid-outline" },
  { id: "catalog", label: "Catalogue", icon: "cube-outline" },
  { id: "enquiries", label: "Inbox", icon: "mail-outline" },
  { id: "edit", label: "Edit", icon: "create-outline" },
  { id: "more", label: "More", icon: "menu-outline" },
];

const TAB_TITLE: Record<Tab, string> = {
  dashboard: "Dashboard",
  catalog: "Catalogue",
  enquiries: "Enquiries",
  quotes: "RFQ & quotes",
  audience: "Followers",
  edit: "Edit business",
  locker: "Locker",
};

export default function BusinessWorkspace() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { slug, tab: tabParam } = useLocalSearchParams<{ slug: string; tab?: string }>();
  const { session } = useSession();
  const goBack = useGoBack();
  const myId = session?.user?.id ?? null;
  /* Product posting ships off; the workspace must not offer it until staff
     switch it on. */
  const surfaces = useSurfaces();

  const initialTab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "dashboard";

  const [tab, setTab] = useState<Tab>(initialTab);

  /**
   * Section history inside the workspace.
   *
   * The dock switches sections with local state, not routes, so navigation knew
   * nothing about them: moving Dashboard -> Catalog -> Enquiries created no history,
   * and one back press therefore left the workspace entirely and landed on whatever
   * was underneath (Home, for anyone who opened it from the home menu). Three taps
   * in, one back out, is the bug — back skipped everything the user had actually
   * done on the screen.
   *
   * Deliberately NOT one route per section. Routes would give this for free, but
   * every section shares one loaded payload (business + products + enquiries) and
   * splitting them would refetch per tab and lose scroll position. A local stack
   * keeps the single payload and still gives back something to pop.
   */
  const tabStack = useRef<Tab[]>([initialTab]);

  const goTab = useCallback((next: Tab) => {
    setTab((cur) => {
      if (cur === next) return cur;
      // Collapse instead of stacking when returning to a section already below:
      // Dashboard -> Catalog -> Dashboard should leave one entry, not three, or
      // back would walk a loop the user never perceived as separate steps.
      const at = tabStack.current.indexOf(next);
      if (at >= 0) tabStack.current = tabStack.current.slice(0, at + 1);
      else tabStack.current = [...tabStack.current, next];
      return next;
    });
  }, []);

  /**
   * Pop a section, or report that there is nothing left to pop.
   *
   * Shared by the hardware back button and the header chevron so the two can never
   * disagree — the whole complaint was back doing something different from what the
   * screen led you to expect.
   */
  const popTab = useCallback((): boolean => {
    if (tabStack.current.length <= 1) return false;
    tabStack.current = tabStack.current.slice(0, -1);
    setTab(tabStack.current[tabStack.current.length - 1]);
    return true;
  }, []);
  /**
   * Workspace payload, cached per business.
   *
   * setActiveBusinessId is a write, so it stays OUT of the fetcher: a cached read
   * can be replayed or shared and must not have side effects. It moved to an
   * effect keyed on the resolved id.
   */
  const WORKSPACE_KEY = slug ? key("workspace", String(slug), myId) : null;
  const {
    data: bundle,
    loading,
    refresh: load,
  } = useCached(
    WORKSPACE_KEY,
    async () => {
      const b = await resolveMyBusiness(String(slug), myId);
      if (!b) return { business: null, products: [], enquiries: [] };
      const [prods, enqs] = await Promise.all([
        loadBusinessProducts(b.id),
        loadBusinessEnquiries(b.id),
      ]);
      return { business: b, products: prods, enquiries: enqs };
    },
    { ttl: 45_000 },
  );
  const business = bundle?.business ?? null;
  /** Edits from the profile modal write through the cache. */
  const setBusiness = useCallback(
    (next: MyBusiness) => {
      if (!WORKSPACE_KEY) return;
      update<typeof bundle>(WORKSPACE_KEY, (cur) =>
        cur ? { ...cur, business: next } : cur,
      );
    },
    [WORKSPACE_KEY],
  );
  const products = bundle?.products ?? [];
  const enquiries = bundle?.enquiries ?? [];
  const [refreshing, setRefreshing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  // Opening a workspace makes that business active. Kept as an effect rather than
  // inside the cached fetcher, which must stay side-effect free.
  useEffect(() => {
    const bizId = bundle?.business?.id;
    if (bizId) void setActiveBusinessId(bizId, myId);
  }, [bundle?.business?.id, myId]);

  useEffect(() => {
    if (tabParam && (TABS as string[]).includes(tabParam)) {
      // An external link into a section is a fresh entry, not a step deeper: the
      // stack is reset so back leaves the workspace rather than walking sections
      // the user never opened.
      tabStack.current = [tabParam as Tab];
      setTab(tabParam as Tab);
    }
  }, [tabParam]);

  // Hardware back: pop a section before leaving the screen. Returning false hands
  // the press on to navigation, which is what makes the LAST back still exit.
  useBackIntercept(() => popTab(), true);

  const newEnquiries = useMemo(
    () => enquiries.filter((e) => e.status === "new").length,
    [enquiries],
  );

  if (loading && !business) {
    return (
      <View style={s.page}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[s.centered, { flex: 1, paddingTop: H }]}>
          <ActivityIndicator color={colors.blue} size="large" />
          <Text style={s.loadingCopy}>Opening workspace…</Text>
        </View>
        <GlassHeader title="Workspace" />
      </View>
    );
  }

  if (!business) {
    return (
      <View style={s.page}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[s.centered, { flex: 1, paddingTop: H }]}>
          <Building2 size={36} color={colors.muted} strokeWidth={1.8} />
          <Text style={s.emptyTitle}>Business not found</Text>
          <Text style={s.emptyCopy}>
            You may not be a member of this business, or it was removed.
          </Text>
          <Touchable style={s.primaryBtn} onPress={() => router.replace("/businesses" as never)}>
            <Text style={s.primaryBtnText}>All businesses</Text>
          </Touchable>
        </View>
        <GlassHeader title="Workspace" />
      </View>
    );
  }

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: 100 + Math.max(insets.bottom, 8),
          paddingHorizontal: 14,
          paddingTop: H + 14,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.blue}
            progressViewOffset={H}
          />
        }
      >
        {tab === "dashboard" && (
          <Dashboard
            business={business}
            productCount={products.length}
            enquiryCount={enquiries.length}
            newEnquiries={newEnquiries}
            onOpenCatalog={() => goTab("catalog")}
            onOpenEnquiries={() => goTab("enquiries")}
            onOpenLocker={() => goTab("locker")}
            onOpenPublic={() =>
              router.push(`/business/${encodeURIComponent(business.slug || business.id)}` as never)
            }
          />
        )}
        {tab === "locker" && <LockerPanel businessId={business.id} />}
        {tab === "catalog" && surfaces.products && (
          <CatalogPanel
            products={products}
            /* Existing listings stay readable while product posting is off —
               only the way to add another goes. */
            onAdd={
              surfaces.productCreate
                ? () => router.navigate("/create/product" as never)
                : undefined
            }
          />
        )}
        {tab === "enquiries" && <EnquiriesPanel enquiries={enquiries} />}
        {tab === "quotes" && surfaces.requirements && <WorkspaceQuotesPanel userId={myId} />}
        {tab === "audience" && <AudiencePanel businessId={business.id} />}
        {tab === "edit" &&
          (canEditBusiness(business.role) ? (
            <EditPanel
              business={business}
              onSaved={(next) => setBusiness(next)}
            />
          ) : (
            /*
              Roles outside owner/co_owner/admin/manager are members but cannot
              write the business row (see is_business_manager in the UPDATE
              policy). Showing them the form meant filling it in and then getting
              a raw Postgres RLS error on save.
            */
            <View style={s.readOnlyCard}>
              <Lock size={22} color={colors.muted} strokeWidth={2} />
              <Text style={s.readOnlyTitle}>You have view-only access</Text>
              <Text style={s.readOnlyBody}>
                Your role on this business is {roleLabel(business.role)}. Ask an owner, admin or
                manager to change the business profile, location or opening hours.
              </Text>
            </View>
          ))}
      </Animated.ScrollView>

      <GlassHeader
        title="Workspace"
        // Same rule as hardware back, or the chevron and the button would disagree.
        onBack={() => {
          if (!popTab()) goBack();
        }}
        subtitle={`${TAB_TITLE[tab]} · ${business.name}${business.city ? ` · ${business.city}` : ""}`}
        scrollY={scrollY}
        actions={
          <>
            <GlassHeaderAction
              name="open-outline"
              label="Public page"
              onPress={() =>
                router.push(
                  `/business/${encodeURIComponent(business.slug || business.id)}` as never,
                )
              }
            />
            {surfaces.productCreate ? (
              <GlassHeaderAction
                name="add"
                label="Add product"
                onPress={() =>
                  router.navigate("/create/product" as never)
                }
              />
            ) : null}
          </>
        }
      />

      {/* Bottom dock */}
      <View
        style={[
          s.dock,
          {
            marginBottom: kb, paddingBottom: kb > 0 ? 8 : Math.max(insets.bottom, 8),
            borderTopColor: colors.border,
          },
        ]}
      >
        {DOCK.filter((d) => d.id !== "catalog" || surfaces.products).map((d) => {
          const active = d.id !== "more" && tab === d.id;
          const badge = d.id === "enquiries" && newEnquiries > 0 ? newEnquiries : 0;
          return (
            <Touchable
              key={d.id}
              style={s.dockItem}
              onPress={() => {
                if (d.id === "more") setMoreOpen(true);
                else goTab(d.id);
              }}
            >
              <View>
                <AppIcon
                  name={d.icon}
                  size={22}
                  color={active ? colors.blue : colors.muted}
                  strokeWidth={2}
                />
                {badge > 0 ? (
                  <View style={s.dockBadge}>
                    <Text style={s.dockBadgeText}>{badge > 9 ? "9+" : badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[s.dockLabel, active && { color: colors.blue }]}>{d.label}</Text>
            </Touchable>
          );
        })}
      </View>

      {/* More sheet */}
      <Modal visible={moreOpen} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={s.scrim} onPress={() => setMoreOpen(false)} />
        <View style={[s.moreSheet, { marginBottom: kb, paddingBottom: kb > 0 ? 16 : Math.max(insets.bottom, 16) }]}>
          <View style={s.handle} />
          <Text style={s.moreTitle}>Workspace</Text>
          <View style={{ paddingHorizontal: 14, marginBottom: 12 }}>
            <BusinessSwitcher
              stayOnManage
              onSwitched={(b) => {
                setMoreOpen(false);
                router.replace(
                  `/businesses/${encodeURIComponent(b.slug || b.id)}/workspace` as never,
                );
              }}
            />
          </View>
          {[
            {
              icon: "lock-closed-outline" as const,
              label: "Locker · private files",
              onPress: () => {
                setMoreOpen(false);
                goTab("locker");
              },
            },
            {
              icon: "storefront-outline" as const,
              label: "Marketplace",
              onPress: () => {
                setMoreOpen(false);
                router.push("/marketplace" as never);
              },
            },
            {
              icon: "people-outline" as const,
              label: "All businesses",
              onPress: () => {
                setMoreOpen(false);
                router.push("/businesses" as never);
              },
            },
            {
              icon: "open-outline" as const,
              label: "Public page",
              onPress: () => {
                setMoreOpen(false);
                router.push(
                  `/business/${encodeURIComponent(business.slug || business.id)}` as never,
                );
              },
            },
            ...(surfaces.requirements
              ? [
                  {
                    icon: "clipboard-outline" as const,
                    label: "Post requirement",
                    onPress: () => {
                      setMoreOpen(false);
                      router.navigate("/create/requirement" as never);
                    },
                  },
                ]
              : []),
          ].map((item) => (
            <Touchable
              key={item.label}
              style={s.moreRow}
              onPress={item.onPress}
            >
              <AppIcon name={item.icon} size={18} color={colors.blue} strokeWidth={2} />
              <Text style={s.moreRowText}>{item.label}</Text>
              <ChevronRight size={16} color={colors.muted3} strokeWidth={2.2} />
            </Touchable>
          ))}
        </View>
      </Modal>
    </View>
  );
}

function Dashboard({
  business,
  productCount,
  enquiryCount,
  newEnquiries,
  onOpenCatalog,
  onOpenEnquiries,
  onOpenLocker,
  onOpenPublic,
}: {
  business: MyBusiness;
  productCount: number;
  enquiryCount: number;
  newEnquiries: number;
  onOpenCatalog: () => void;
  onOpenEnquiries: () => void;
  onOpenLocker: () => void;
  onOpenPublic: () => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  // Account-level, not per business — see useMyPlanLabel.
  const planText = useMyPlanLabel();
  /* Commands for a switched-off section are not commands. */
  const surfaces = useSurfaces();

  return (
    <View style={{ gap: 16 }}>
      {/* Cinematic hero */}
      <Animated.View entering={FadeIn.duration(280)} style={s.heroCard}>
        <View style={s.heroCover}>
          {business.coverUrl ? (
            <Image
              source={{ uri: business.coverUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : (
            <LinearGradient
              colors={
                isDark
                  ? ["#0B1B3A", "#1E1B4B", "#0C4A6E"]
                  : ["#1D4ED8", "#4F46E5", "#0EA5E9"]
              }
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            />
          )}
          <LinearGradient
            colors={["transparent", "rgba(0,0,0,0.55)"]}
            style={StyleSheet.absoluteFill}
          />
          {/* Floating metrics on cover */}
          <View style={s.heroCoverStats}>
            <View style={s.heroCoverChip}>
              <Text style={s.heroCoverChipVal}>{productCount}</Text>
              <Text style={s.heroCoverChipLab}>products</Text>
            </View>
            <View style={s.heroCoverChip}>
              <Text style={s.heroCoverChipVal}>
                {business.rating > 0 ? business.rating.toFixed(1) : "—"}
              </Text>
              <Text style={s.heroCoverChipLab}>rating</Text>
            </View>
            {newEnquiries > 0 ? (
              <View style={[s.heroCoverChip, s.heroCoverChipHot]}>
                <Text style={s.heroCoverChipVal}>{newEnquiries}</Text>
                <Text style={s.heroCoverChipLab}>new inbox</Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={s.heroBody}>
          <View style={s.heroAvatar}>
            <Avatar name={business.name} uri={business.logoUrl || undefined} size={64} />
          </View>
          <View style={s.heroText}>
            <View style={s.nameRow}>
              <Text style={s.heroName} numberOfLines={2}>
                {business.name}
              </Text>
              {business.verified || business.gst ? (
                <CheckCircle2
                  size={18}
                  color={colors.blue}
                  strokeWidth={2.2}
                  style={s.heroVerified}
                />
              ) : null}
            </View>
            <Text style={s.heroMeta} numberOfLines={1}>
              {roleLabel(business.role)}
              {planText ? ` · ${planText}` : ""}
              {business.city ? ` · ${business.city}` : ""}
            </Text>
            <View style={s.heroTags}>
              {business.published ? (
                <View style={[s.pill, s.pillMint]}>
                  <View style={s.liveDot} />
                  <Text style={s.pillMintText}>Live</Text>
                </View>
              ) : (
                <View style={s.pill}>
                  <Text style={s.pillText}>Draft</Text>
                </View>
              )}
              {business.gst ? (
                <View style={[s.pill, s.pillBrand]}>
                  <Text style={s.pillBrandText}>GST</Text>
                </View>
              ) : null}
              {business.exporter ? (
                <View style={s.pill}>
                  <Text style={s.pillText}>Exporter</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        {business.blurb ? (
          <Text style={s.heroBlurb} numberOfLines={3}>
            {business.blurb}
          </Text>
        ) : (
          <View style={s.heroHint}>
            <Sparkles size={13} color={colors.blue} strokeWidth={2} />
            <Text style={s.heroHintText}>
              Add a short about in Edit to lift trust on your public page
            </Text>
          </View>
        )}
      </Animated.View>

      {/* KPI strip */}
      <Animated.View entering={FadeInDown.delay(60).duration(280)} style={s.statsGrid}>
        <Stat
          icon="cube"
          tint={colors.softBlue}
          iconColor={colors.blue}
          label="Products"
          value={String(productCount)}
          onPress={onOpenCatalog}
        />
        <Stat
          icon="mail"
          tint={colors.softOrange}
          iconColor={colors.orange}
          label="Enquiries"
          value={String(enquiryCount)}
          hint={newEnquiries > 0 ? `${newEnquiries} new` : undefined}
          onPress={onOpenEnquiries}
        />
        <Stat
          icon="star"
          tint={colors.softGold}
          iconColor={colors.gold}
          label="Rating"
          value={business.rating > 0 ? business.rating.toFixed(1) : "—"}
          hint={
            business.reviewCount > 0 ? `${business.reviewCount} reviews` : "No reviews"
          }
        />
        <Stat
          icon="shield-checkmark"
          tint={colors.softMint}
          iconColor={colors.green}
          label="Trust"
          value={business.trustScore > 0 ? String(Math.round(business.trustScore)) : "—"}
        />
      </Animated.View>

      {/* Quick actions */}
      <Animated.View entering={FadeInDown.delay(100).duration(280)}>
        <Text style={s.sectionEyebrow}>COMMANDS</Text>
        <Text style={s.sectionLabel}>What do you want to do?</Text>
        <View style={s.actionsGrid}>
          {surfaces.productCreate ? (
            <Action
              icon="cube-outline"
              label="Add product"
              sub="Catalogue"
              accent={colors.market}
              onPress={() =>
                router.navigate("/create/product" as never)
              }
            />
          ) : null}
          <Action
            icon="mail-outline"
            label="Inbox"
            sub={newEnquiries > 0 ? `${newEnquiries} waiting` : "Enquiries"}
            accent={colors.blue}
            onPress={onOpenEnquiries}
          />
          <Action
            icon="lock-closed-outline"
            label="Locker"
            sub="Private files"
            accent={colors.green}
            onPress={onOpenLocker}
          />
          <Action
            icon="open-outline"
            label="Public page"
            sub="Share profile"
            accent={colors.ai}
            onPress={onOpenPublic}
          />
          {surfaces.requirements ? (
            <Action
              icon="clipboard-outline"
              label="Post RFQ"
              sub="Source"
              accent={colors.orange}
              onPress={() =>
                router.navigate("/create/requirement" as never)
              }
            />
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

function Stat({
  label,
  value,
  hint,
  onPress,
  icon,
  tint,
  iconColor,
}: {
  label: string;
  value: string;
  hint?: string;
  onPress?: () => void;
  icon: string;
  tint: string;
  iconColor: string;
}) {
  const s = useStyles();
  return (
    <Touchable
      style={s.statCard}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={[s.statIcon, { backgroundColor: tint }]}>
        <AppIcon name={icon} size={14} color={iconColor} strokeWidth={2} />
      </View>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      {hint ? <Text style={s.statHint}>{hint}</Text> : null}
    </Touchable>
  );
}

function Action({
  icon,
  label,
  sub,
  accent,
  onPress,
}: {
  icon: string;
  label: string;
  sub: string;
  accent: string;
  onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Touchable
      style={s.actionCard}
      onPress={onPress}
    >
      <View style={[s.actionIcon, { backgroundColor: accent + "18" }]}>
        <AppIcon name={icon} size={20} color={accent} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.actionLabel}>{label}</Text>
        <Text style={s.actionSub}>{sub}</Text>
      </View>
      <ArrowRight size={14} color={accent} strokeWidth={2.2} />
    </Touchable>
  );
}

function CatalogPanel({
  products,
  onAdd,
}: {
  products: Awaited<ReturnType<typeof loadBusinessProducts>>;
  /** Undefined while product posting is switched off — no add path at all. */
  onAdd?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  if (!products.length) {
    return (
      <Animated.View entering={FadeIn.duration(240)} style={s.emptyBlock}>
        <LinearGradient
          colors={[colors.softGold, colors.softOrange]}
          style={s.emptyOrb}
        >
          <Package size={30} color={colors.market} strokeWidth={1.8} />
        </LinearGradient>
        <Text style={s.emptyTitle}>Catalogue is empty</Text>
        <Text style={s.emptyCopy}>
          {onAdd
            ? "List your first product — buyers find you in Marketplace and request quotes."
            : "Product posting is switched off right now. Anything you list later shows up here."}
        </Text>
        {onAdd ? (
          <Touchable style={s.primaryBtn} onPress={onAdd}>
            <Plus size={18} color="#fff" strokeWidth={2.2} />
            <Text style={s.primaryBtnText}>Add product</Text>
          </Touchable>
        ) : null}
      </Animated.View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={s.catalogHead}>
        <View>
          <Text style={s.sectionEyebrow}>CATALOGUE</Text>
          <Text style={s.sectionLabel}>{products.length} listings</Text>
        </View>
        <Touchable style={s.addChip} onPress={onAdd}>
          <Plus size={16} color="#fff" strokeWidth={2.2} />
          <Text style={s.addChipText}>Add</Text>
        </Touchable>
      </View>
      {products.map((p, i) => (
        <Animated.View
          key={p.id}
          entering={FadeInRight.delay(Math.min(i * 40, 200)).duration(220)}
          style={s.productRow}
        >
          <View style={s.productThumb}>
            {p.imageUrl ? (
              <Image source={{ uri: p.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <LinearGradient
                colors={[colors.softGold, colors.softOrange]}
                style={StyleSheet.absoluteFill}
              />
            )}
            {!p.imageUrl ? (
              <Package size={22} color={colors.muted} strokeWidth={2} />
            ) : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.productTitle} numberOfLines={1}>
              {p.title}
            </Text>
            <Text style={s.productPrice}>
              {p.price}
              {p.unit ? ` / ${p.unit}` : ""}
            </Text>
            {p.moq ? <Text style={s.productMoq}>MOQ {p.moq}</Text> : null}
          </View>
          <View style={s.productChevron}>
            <ChevronRight size={16} color={colors.muted3} strokeWidth={2.2} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/**
 * Who follows this business.
 *
 * business_followers has existed since migration 0032 and nothing read it, so a
 * follower was invisible to the business they followed, and follower_count had no
 * trigger keeping it honest. Names are public-facing by design (the same as the
 * count), so this needs no privileged path.
 */
function AudiencePanel({ businessId }: { businessId: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const { data: followers, loading } = useCached(
    key("business-followers", businessId),
    () => fetchBusinessFollowers(businessId, 100),
    { ttl: 60_000 },
  );

  if (loading && !followers) {
    return (
      <View style={{ alignItems: "center", paddingVertical: 28 }}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  const rows = followers ?? [];
  if (rows.length === 0) {
    return (
      <Animated.View entering={FadeIn.duration(240)} style={s.emptyBlock}>
        <LinearGradient colors={[colors.softBlue, colors.softPurple]} style={s.emptyOrb}>
          <Users size={28} color={colors.blue} strokeWidth={1.8} />
        </LinearGradient>
        <Text style={s.emptyTitle}>No followers yet</Text>
        <Text style={s.emptyCopy}>
          Share your business page. Followers see everything you post as this
          business in their Following feed.
        </Text>
      </Animated.View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={s.sectionEyebrow}>FOLLOWERS</Text>
      <Text style={s.sectionLabel}>
        {rows.length} {rows.length === 1 ? "person follows" : "people follow"} this business
      </Text>
      <View style={{ gap: 2 }}>
        {rows.map((f) => (
          <Touchable
            key={f.userId + f.kind}
            style={s.followerRow}
            onPress={() => router.push(("/profile/" + (f.handle || f.userId)) as never)}
            accessibilityLabel={f.name + " profile"}
          >
            <Avatar name={f.name} uri={f.avatarUrl} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.followerName} numberOfLines={1}>{f.name}</Text>
              <Text style={s.followerMeta} numberOfLines={1}>
                {[f.company, f.city].filter(Boolean).join(" · ") || "Follower"}
              </Text>
            </View>
            <ChevronRight size={16} color={colors.muted} strokeWidth={2.2} />
          </Touchable>
        ))}
      </View>
    </View>
  );
}

function EnquiriesPanel({ enquiries }: { enquiries: BusinessEnquiry[] }) {
  const { colors } = useTheme();
  const s = useStyles();

  if (!enquiries.length) {
    return (
      <Animated.View entering={FadeIn.duration(240)} style={s.emptyBlock}>
        <LinearGradient colors={[colors.softBlue, colors.softPurple]} style={s.emptyOrb}>
          <Mail size={28} color={colors.blue} strokeWidth={1.8} />
        </LinearGradient>
        <Text style={s.emptyTitle}>Inbox zero</Text>
        <Text style={s.emptyCopy}>
          When buyers request quotes on your products, they land here with chat threads.
        </Text>
      </Animated.View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={s.sectionEyebrow}>INBOX</Text>
      <Text style={s.sectionLabel}>{enquiries.length} enquiries</Text>
      {enquiries.map((e, i) => (
        <Animated.View
          key={e.id}
          entering={FadeInDown.delay(Math.min(i * 36, 180)).duration(220)}
          style={s.enquiryCard}
        >
          <View style={s.enquiryTop}>
            <View
              style={[
                s.statusPill,
                {
                  backgroundColor:
                    e.status === "new"
                      ? colors.blueSoft
                      : e.status === "quoted"
                        ? colors.softMint
                        : colors.card2,
                },
              ]}
            >
              <View
                style={[
                  s.statusDot,
                  {
                    backgroundColor:
                      e.status === "new"
                        ? colors.blue
                        : e.status === "quoted"
                          ? colors.green
                          : colors.muted3,
                  },
                ]}
              />
              <Text
                style={[
                  s.enquiryStatus,
                  {
                    color:
                      e.status === "new"
                        ? colors.blue
                        : e.status === "quoted"
                          ? colors.green
                          : colors.muted,
                  },
                ]}
              >
                {e.status}
              </Text>
            </View>
            <Text style={s.enquiryTime}>
              {e.createdAt
                ? new Date(e.createdAt).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                  })
                : ""}
            </Text>
          </View>
          {e.quantity ? (
            <Text style={s.enquiryQty}>Qty · {e.quantity}</Text>
          ) : null}
          <Text style={s.enquiryMsg} numberOfLines={4}>
            {e.message || "No message"}
          </Text>
          {e.conversationId ? (
            <Touchable
              style={s.replyBtn}
              onPress={() => router.push(`/chat/${e.conversationId}` as never)}
            >
              <MessageSquare size={14} color="#fff" strokeWidth={2} />
              <Text style={s.replyBtnText}>Open chat</Text>
            </Touchable>
          ) : null}
        </Animated.View>
      ))}
    </View>
  );
}

function EditPanel({
  business,
  onSaved,
}: {
  business: MyBusiness;
  onSaved: (b: MyBusiness) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [name, setName] = useState(business.name);
  const [category, setCategory] = useState(business.category);
  const [industry, setIndustry] = useState(business.industry);
  const [businessType, setBusinessType] = useState(business.businessType);
  const [city, setCity] = useState(business.city);
  const [blurb, setBlurb] = useState(business.blurb);
  const [phone, setPhone] = useState(business.phone);
  const [website, setWebsite] = useState(business.website);
  const [email, setEmail] = useState(business.email);
  const [years, setYears] = useState(
    business.years != null ? String(business.years) : "",
  );
  const [gstin, setGstin] = useState(business.gstin ?? "");
  const [published, setPublished] = useState(business.published);
  const [gst, setGst] = useState(business.gst);
  const [msme, setMsme] = useState(business.msme);
  const [exporter, setExporter] = useState(business.exporter === true);
  const [location, setLocation] = useState<LocationValue>({
    lat: business.lat ?? null,
    lng: business.lng ?? null,
    address: business.address ?? "",
    city: business.city ?? "",
  });
  const [hours, setHours] = useState<BusinessHours>(business.hours ?? DEFAULT_HOURS);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) {
      return toastWarn("Name required", "Business name cannot be empty.");
    }
    // The picker also resolves a city from the pin, which can disagree with the
    // City field. What the owner typed wins — reverse geocoding often returns a
    // suburb or district, and silently replacing a deliberate entry with that is
    // worse than leaving it. The geocoded value only fills a blank field.
    const resolvedCity = (city.trim() || location.city || "").trim();
    const yearsNum = years.trim() === "" ? undefined : Number(years);
    if (yearsNum !== undefined && (!Number.isFinite(yearsNum) || yearsNum < 0)) {
      return toastWarn("Years looks wrong", "Enter how many years you have traded, e.g. 7.");
    }

    setBusy(true);
    const patch = {
      name: name.trim(),
      category: category.trim(),
      industry: industry.trim(),
      businessType: businessType.trim(),
      city: resolvedCity,
      blurb: blurb.trim(),
      phone: phone.trim(),
      website: website.trim(),
      email: email.trim(),
      address: location.address.trim(),
      published,
      gst,
      gstin: gstin.trim(),
      msme,
      exporter,
      lat: location.lat,
      lng: location.lng,
      hours,
      ...(yearsNum !== undefined ? { years: yearsNum } : null),
    };
    const res = await updateMyBusiness(business.id, patch);
    setBusy(false);
    if (res.error) {
      return toastError("Could not save", res.error);
    }
    onSaved({
      ...business,
      name: patch.name,
      category: patch.category,
      industry: patch.industry,
      businessType: patch.businessType,
      city: resolvedCity,
      blurb: patch.blurb,
      phone: patch.phone,
      website: patch.website,
      email: patch.email,
      address: patch.address,
      published,
      gst,
      gstin: patch.gstin,
      msme,
      exporter,
      lat: location.lat,
      lng: location.lng,
      hours,
      ...(yearsNum !== undefined ? { years: yearsNum } : null),
      verified: gst || business.verified,
    });
    setCity(resolvedCity);
    toastSuccess("Saved", "Business profile updated.");
  }

  return (
    <View style={{ gap: 12 }}>
      {/* Logo + cover — crop + upload, exact web sizes (logo 512², cover 1500×500) */}
      <View style={{ gap: 14 }}>
        <PhotoField
          slot="business_cover"
          kind="cover"
          label="Business cover"
          url={business.coverUrl}
          onChange={(url) => {
            onSaved({ ...business, coverUrl: url });
            void updateMyBusiness(business.id, { coverUrl: url });
          }}
        />
        <PhotoField
          slot="business_logo"
          kind="avatar-rounded"
          label="Business logo"
          url={business.logoUrl}
          name={business.name}
          onChange={(url) => {
            onSaved({ ...business, logoUrl: url });
            void updateMyBusiness(business.id, { logoUrl: url });
          }}
        />
      </View>

      <EditField label="Name" value={name} onChangeText={setName} />
      <EditField label="Category" value={category} onChangeText={setCategory} />
      <EditField label="Industry" value={industry} onChangeText={setIndustry} />
      <EditField
        label="Business type"
        value={businessType}
        onChangeText={setBusinessType}
        placeholder="Manufacturer, Supplier, Distributor…"
      />
      <EditField label="City" value={city} onChangeText={setCity} />
      <EditField label="About" value={blurb} onChangeText={setBlurb} multiline />
      <EditField label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <EditField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
      />
      <EditField label="Website" value={website} onChangeText={setWebsite} keyboardType="url" />
      <EditField
        label="Years in business"
        value={years}
        onChangeText={setYears}
        placeholder="e.g. 7"
        keyboardType="number-pad"
      />

      {/* Map pin — was missing entirely on mobile, so a business created here
          never appeared on the directory map or in "near me" results. */}
      <BusinessLocationPicker value={location} onChange={setLocation} />

      {/* Opening hours — drives Open-now in the directory, same jsonb as web. */}
      <BusinessHoursEditor value={hours} onChange={setHours} />

      <View style={s.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.switchLabel}>Published</Text>
          <Text style={s.switchHint}>Visible in directory & marketplace</Text>
        </View>
        <Switch value={published} onValueChange={setPublished} trackColor={{ true: colors.blue }} />
      </View>
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.switchLabel}>GST registered</Text>
          <Text style={s.switchHint}>Shows verified badge</Text>
        </View>
        <Switch value={gst} onValueChange={setGst} trackColor={{ true: colors.blue }} />
      </View>
      {gst ? (
        <EditField
          label="GSTIN"
          value={gstin}
          onChangeText={setGstin}
          placeholder="22AAAAA0000A1Z5"
          autoCapitalize="characters"
        />
      ) : null}
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.switchLabel}>MSME registered</Text>
          <Text style={s.switchHint}>Shown on your public profile</Text>
        </View>
        <Switch value={msme} onValueChange={setMsme} trackColor={{ true: colors.blue }} />
      </View>
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.switchLabel}>Exporter</Text>
          <Text style={s.switchHint}>Appears in the Exporters directory filter</Text>
        </View>
        <Switch value={exporter} onValueChange={setExporter} trackColor={{ true: colors.blue }} />
      </View>

      <Touchable
        style={[s.primaryBtn, busy && { opacity: 0.6 }]}
        onPress={() => void save()}
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={s.primaryBtnText}>Save changes</Text>
        )}
      </Touchable>
    </View>
  );
}

function EditField({
  label,
  value,
  onChangeText,
  multiline,
  placeholder,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  keyboardType?: TextInputProps["keyboardType"];
  autoCapitalize?: TextInputProps["autoCapitalize"];
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        style={[s.fieldInput, multiline && { minHeight: 80, textAlignVertical: "top" }]}
        multiline={multiline}
        placeholder={placeholder}
        keyboardType={keyboardType}
        // Emails, URLs and GSTINs are all mis-capitalised by the default
        // sentence-case behaviour.
        autoCapitalize={
          autoCapitalize ??
          (keyboardType === "email-address" || keyboardType === "url" ? "none" : undefined)
        }
        autoCorrect={keyboardType === "email-address" || keyboardType === "url" ? false : undefined}
        placeholderTextColor={colors.muted3}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  readOnlyCard: {
    alignItems: "center" as const,
    gap: 8,
    padding: 22,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  readOnlyTitle: { color: c.text, fontSize: 14, fontWeight: "800" as const },
  readOnlyBody: {
    color: c.muted,
    fontSize: 14,
    lineHeight: 19,
    textAlign: "center" as const,
  },
  centered: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    padding: 28,
  },
  loadingCopy: { fontSize: 14, fontWeight: "600" as const, color: c.muted },

  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },

  heroCard: {
    borderRadius: 24,
    overflow: "hidden" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 8, 20, "#1D4ED8", 0.12),
  },
  heroCover: {
    height: 132,
    backgroundColor: c.softBlue,
  },
  // Top-right so the pulled-up avatar (bottom-left) never overlaps the chips.
  heroCoverStats: {
    position: "absolute" as const,
    top: 10,
    right: 10,
    flexDirection: "row" as const,
    gap: 8,
  },
  heroCoverChip: {
    backgroundColor: "rgba(0,0,0,0.4)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 64,
  },
  heroCoverChipHot: {
    backgroundColor: "rgba(239,68,68,0.75)",
  },
  heroCoverChipVal: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "900" as const,
    letterSpacing: -0.3,
  },
  heroCoverChipLab: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 9,
    fontWeight: "700" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.3,
    marginTop: 1,
  },
  heroBody: {
    flexDirection: "row" as const,
    gap: 12,
    paddingHorizontal: 14,
    // Text sits BELOW the cover so long, wrapping names are never painted over
    // the cover art (where dark name text is unreadable). Only the avatar floats
    // up into the cover via its own negative margin below.
    paddingTop: 12,
    alignItems: "flex-start" as const,
  },
  heroAvatar: {
    marginTop: -40,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: c.card,
    backgroundColor: c.card,
    boxShadow: shadow(0, 3, 8, "#000", 0.15),
  },
  heroText: { flex: 1, minWidth: 0, paddingTop: 2 },
  nameRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 5,
  },
  heroName: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  // Nudge the verify badge to sit on the name's first line (not centred across
  // a wrapped two-line name).
  heroVerified: { marginTop: 3 },
  heroMeta: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  heroTags: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    marginTop: 8,
  },
  pill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.muted,
  },
  pillMint: { backgroundColor: c.softMint },
  pillMintText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.green,
  },
  pillBrand: { backgroundColor: c.blueSoft },
  pillBrandText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.blue,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.green,
  },
  heroBlurb: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 10,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500" as const,
    color: c.muted,
  },
  heroHint: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    marginHorizontal: 14,
    marginBottom: 14,
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: c.blueSoft,
  },
  heroHintText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.blue,
    lineHeight: 16,
  },

  statsGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  statCard: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  statValue: {
    fontSize: 24,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.6,
  },
  statLabel: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  statHint: {
    marginTop: 3,
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.blue,
  },

  /* Follower rows (Audience tab) */
  followerRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  followerName: { color: c.text, fontSize: 14, fontWeight: "700" as const },
  followerMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.muted3,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.3,
    marginBottom: 12,
  },
  actionsGrid: {
    gap: 8,
  },
  actionCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  actionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  actionLabel: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  actionSub: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },

  catalogHead: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
    marginBottom: 4,
  },
  addChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: c.blue,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  addChipText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
  productRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  productThumb: {
    width: 58,
    height: 58,
    borderRadius: 14,
    backgroundColor: c.softGold,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
  },
  productTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  productPrice: {
    marginTop: 3,
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  productMoq: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },
  productChevron: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  enquiryCard: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 8,
  },
  enquiryTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  statusPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  enquiryStatus: {
    fontSize: 12,
    fontWeight: "800" as const,
    textTransform: "capitalize" as const,
  },
  enquiryTime: {
    marginLeft: "auto" as const,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  enquiryQty: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  enquiryMsg: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500" as const,
    color: c.text,
  },
  replyBtn: {
    alignSelf: "flex-start" as const,
    marginTop: 4,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.blue,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  replyBtnText: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: "#fff",
  },

  field: { gap: 6 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  fieldInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
  },
  switchRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  switchHint: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },

  dock: {
    position: "absolute" as const,
    left: 10,
    right: 10,
    bottom: 0,
    flexDirection: "row" as const,
    backgroundColor: c.surface,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingTop: 8,
    marginBottom: 4,
    boxShadow: shadow(0, 6, 18, "#000", 0.14),
  },
  dockItem: {
    flex: 1,
    alignItems: "center" as const,
    gap: 3,
    paddingVertical: 4,
  },
  dockLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
  },
  dockBadge: {
    position: "absolute" as const,
    top: -5,
    right: -11,
    minWidth: 16,
    minHeight: 16,
    borderRadius: 8,
    backgroundColor: c.danger,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: c.surface,
  },
  dockBadgeText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "800" as const,
  },

  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.overlay,
  },
  moreSheet: {
    marginTop: "auto" as const,
    backgroundColor: c.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  handle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginTop: 10,
    marginBottom: 6,
  },
  moreTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  moreRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  moreRowText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.text,
  },

  emptyBlock: {
    alignItems: "center" as const,
    paddingTop: 48,
    gap: 10,
  },
  emptyOrb: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  emptyCopy: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 20,
    maxWidth: 280,
  },
  primaryBtn: {
    marginTop: 12,
    flexDirection: "row" as const,
    gap: 6,
    backgroundColor: c.blue,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 16,
    alignItems: "center" as const,
    minHeight: 48,
    justifyContent: "center" as const,
    boxShadow: shadow(0, 4, 10, c.blue, 0.3),
  },
  primaryBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
}));
