/**
 * Explore — discovery hub for founders.
 * Signature: search hero · accent shortcut grid · grouped destinations · growth rail.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  Easing,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Shop from "reicon-react-native/icons/Shop";
import Buildings from "reicon-react-native/icons/Buildings";
import Users from "reicon-react-native/icons/Users";
import CalendarDays from "reicon-react-native/icons/CalendarDays";
import GraduationCap from "reicon-react-native/icons/GraduationCap";
import Trophy from "reicon-react-native/icons/Trophy";
import Gift from "reicon-react-native/icons/Gift";
import Sparkles from "reicon-react-native/icons/Sparkles";
import Grid from "reicon-react-native/icons/Grid";
import Compass from "reicon-react-native/icons/Compass";
import type { ReiconProps } from "@/components/ui/tint-icon";
import {
  IconChip,
  SpringPress,
  type TintName,
} from "@/components/ui/tint-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassHeader, GlassHeaderAction, glassHeaderHeight } from "@/components/glass-header";
import { useSearchOverlay } from "@/providers/search-provider";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { useSession } from "@/providers/session-provider";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import {
  liveSearch,
  SEARCH_GROUP_LABEL,
  SEARCH_GROUP_ORDER,
  SEARCH_KIND_ICON,
  type SearchHit,
  type SearchResults,
} from "@/lib/search";

type Accent = "brand" | "market" | "community" | "events" | "learn" | "ai" | "gold";

const ACCENT_TINT: Record<Accent, TintName> = {
  brand: "blue",
  market: "amber",
  community: "emerald",
  events: "teal",
  learn: "orange",
  ai: "violet",
  gold: "amber",
};

type Destination = {
  id: string;
  href: string;
  title: string;
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
  ricon: React.ComponentType<ReiconProps>;
  accent: Accent;
  group: "trade" | "network" | "grow";
  featured?: boolean;
};

const DESTINATIONS: Destination[] = [
  {
    id: "marketplace",
    href: "/marketplace",
    title: "Marketplace",
    hint: "Products, RFQs and quote requests",
    icon: "storefront-outline",
    ricon: Shop,
    accent: "market",
    group: "trade",
    featured: true,
  },
  {
    id: "directory",
    href: "/directory",
    title: "Business Directory",
    hint: "Find verified suppliers and services",
    icon: "business-outline",
    ricon: Buildings,
    accent: "brand",
    group: "trade",
  },
  {
    id: "communities",
    href: "/communities",
    title: "Communities",
    hint: "Meet people building in your industry",
    icon: "people-outline",
    ricon: Users,
    accent: "community",
    group: "network",
    featured: true,
  },
  {
    id: "events",
    href: "/events",
    title: "Events",
    hint: "Network at relevant industry events",
    icon: "calendar-outline",
    ricon: CalendarDays,
    accent: "events",
    group: "network",
  },
  {
    id: "learning",
    href: "/learning",
    title: "Learning",
    hint: "Courses, mentors and certificates",
    icon: "school-outline",
    ricon: GraduationCap,
    accent: "learn",
    group: "grow",
  },
  {
    id: "leaderboard",
    href: "/leaderboard",
    title: "Leaderboard",
    hint: "Reputation rankings and how points work",
    icon: "trophy-outline",
    ricon: Trophy,
    accent: "gold",
    group: "grow",
  },
  {
    id: "refer",
    href: "/refer",
    title: "Invite members",
    hint: "Share your link and earn rewards",
    icon: "gift-outline",
    ricon: Gift,
    accent: "events",
    group: "grow",
    featured: true,
  },
  {
    id: "ai",
    href: "/ai",
    title: "Unik AI",
    hint: "Your always-on business copilot",
    icon: "sparkles",
    ricon: Sparkles,
    accent: "ai",
    group: "grow",
    featured: true,
  },
];

const QUICK: {
  id: string;
  href: string;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  ricon: React.ComponentType<ReiconProps>;
  accent: Accent;
}[] = [
  { id: "m", href: "/marketplace", title: "Market", icon: "storefront", ricon: Shop, accent: "market" },
  { id: "d", href: "/directory", title: "Directory", icon: "grid", ricon: Grid, accent: "brand" },
  { id: "c", href: "/communities", title: "Groups", icon: "people", ricon: Users, accent: "community" },
  { id: "e", href: "/events", title: "Events", icon: "calendar", ricon: CalendarDays, accent: "events" },
];

const GROUPS: { id: Destination["group"]; title: string; sub: string }[] = [
  {
    id: "trade",
    title: "Trade & supply",
    sub: "Buy, sell and find partners",
  },
  {
    id: "network",
    title: "Network",
    sub: "People and events in your industry",
  },
  {
    id: "grow",
    title: "Grow",
    sub: "Skills, reputation and rewards",
  },
];

function useAccent() {
  const { colors } = useTheme();
  return useCallback(
    (a: Accent) => {
      switch (a) {
        case "market":
          return { fg: colors.market, bg: colors.softGold };
        case "community":
          return { fg: colors.events, bg: colors.softMint };
        case "events":
          return { fg: colors.events, bg: colors.softTeal };
        case "learn":
          return { fg: colors.learn, bg: colors.softPurple };
        case "ai":
          return { fg: colors.ai, bg: colors.softPurple };
        case "gold":
          return { fg: colors.gold, bg: colors.softGold };
        default:
          return { fg: colors.blue, bg: colors.blueSoft };
      }
    },
    [colors],
  );
}

function DiscoveryOrb() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const motion = useSharedValue(0);

  useEffect(() => {
    motion.value = withRepeat(
      withTiming(1, { duration: 5200, easing: Easing.linear }),
      -1,
      false,
    );
  }, [motion]);

  const orbitMotion = useAnimatedStyle(() => ({
    transform: [{ rotate: `${motion.value * 360}deg` }],
  }));
  const chipMotion = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(motion.value, [0, 0.5, 1], [0, -4, 0]) },
      { scale: interpolate(motion.value, [0, 0.5, 1], [1, 1.035, 1]) },
    ],
  }));

  return (
    <View style={s.discoveryOrb} pointerEvents="none">
      <Animated.View
        style={[s.discoveryRing, orbitMotion, { borderColor: colors.blue + "30" }]}
      >
        <View style={[s.discoveryNode, { backgroundColor: colors.blue }]} />
      </Animated.View>
      <Animated.View style={chipMotion}>
        <IconChip icon={Compass} tint="violet" size={58} isDark={isDark} />
        <View style={[s.discoveryBadge, { backgroundColor: colors.blue }]}>
          <Sparkles size={11} weight="Filled" color="#FFFFFF" />
        </View>
      </Animated.View>
    </View>
  );
}

export default function Explore() {
  const { colors, isDark } = useTheme();
  const t = useT();
  const s = useStyles();
  const accentOf = useAccent();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassHeaderHeight(insets.top);
  const marketSearch = useMobileConfig().config.features.marketSearch;
  const { openSearch } = useSearchOverlay();
  const [query, setQuery] = useState("");

  const { session } = useSession();
  const selfId = session?.user?.id ?? null;
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  // Debounced universal live search — people, businesses, products, RFQs,
  // communities, events and learning, scoped to what RLS allows.
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults(null);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    let alive = true;
    const handle = setTimeout(() => {
      void liveSearch(term, { selfId, limitPerKind: 8 }).then((r) => {
        if (!alive) return;
        setResults(r);
        setSearchLoading(false);
      });
    }, 260);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [query, selfId]);

  const localized = useMemo(
    () =>
      DESTINATIONS.map((d) => ({
        ...d,
        title: t(d.title),
        hint: t(d.hint),
      })),
    [t],
  );

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return localized;
    return localized.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.hint.toLowerCase().includes(q) ||
        d.id.includes(q),
    );
  }, [localized, q]);

  const featured = useMemo(
    () => filtered.filter((d) => d.featured),
    [filtered],
  );

  const byGroup = useMemo(() => {
    return GROUPS.map((g) => ({
      ...g,
      title: t(g.title),
      sub: t(g.sub),
      items: filtered.filter((d) => d.group === g.id),
    })).filter((g) => g.items.length > 0);
  }, [filtered, t]);

  const searching = q.length > 0;

  return (
    <SwipeTabPager style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: headerH,
          paddingBottom: 108 + insets.bottom,
        }}
      >
        {/* ── Hero ─────────────────────────────────────────────── */}
        <LinearGradient
          colors={
            isDark
              ? ["#0F1C33", "#0C0C0E", "#000000"]
              : ["#E8F0FE", "#F5F5F7", "#F5F5F7"]
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={s.hero}
        >
          <Animated.View
            entering={FadeInDown.duration(260)}
            style={s.heroIntro}
          >
            <View style={s.heroCopy}>
              <Text style={s.heroEye}>{t("Discover")}</Text>
              <Text style={s.heroTitle}>{t("Grow your network")}</Text>
              <Text style={s.heroSub}>
                Markets, communities, learning and AI — one place to expand your
                business.
              </Text>
            </View>
            <DiscoveryOrb />
          </Animated.View>

          {marketSearch ? (
            <Animated.View
              entering={FadeInDown.delay(60).duration(260)}
              style={s.searchShell}
            >
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t("Search people, businesses, products")}
                placeholderTextColor={colors.muted3}
                style={s.searchInput}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              {query.length > 0 ? (
                <Touchable onPress={() => setQuery("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.muted3} />
                </Touchable>
              ) : null}
            </Animated.View>
          ) : null}
        </LinearGradient>

        {/* ── Quick launch ─────────────────────────────────────── */}
        {!searching ? (
          <View style={s.quickRow}>
            {QUICK.map((item, i) => {
              return (
                <Animated.View
                  key={item.id}
                  entering={FadeInDown.delay(40 * i).duration(240)}
                  style={{ flex: 1 }}
                >
                  <SpringPress
                    onPress={() => router.push(item.href as never)}
                    scaleTo={0.93}
                    style={s.quickPress}
                    accessibilityLabel={item.title}
                  >
                    <View style={s.quickCard}>
                      <IconChip
                        icon={item.ricon}
                        tint={ACCENT_TINT[item.accent]}
                        size={42}
                        isDark={isDark}
                      />
                      <Text style={s.quickLabel} numberOfLines={1}>
                        {item.title === "Market"
                          ? t("Marketplace")
                          : item.title === "Directory"
                            ? t("Directory")
                            : item.title === "Groups"
                              ? t("Communities")
                              : t(item.title)}
                      </Text>
                    </View>
                  </SpringPress>
                </Animated.View>
              );
            })}
          </View>
        ) : null}

        {/* ── Featured spotlight ───────────────────────────────── */}
        {!searching && featured.length > 0 ? (
          <View style={s.section}>
            <View style={s.sectionHead}>
              <Text style={s.sectionTitle}>{t("Start here")}</Text>
              <Text style={s.sectionSub}>{t("Most used by founders")}</Text>
            </View>
            <View style={s.featureGrid}>
              {featured.map((d, i) => {
                const ac = accentOf(d.accent);
                return (
                  <Animated.View
                    key={d.id}
                    entering={FadeInDown.delay(60 + i * 35).duration(240)}
                    style={s.featureHalf}
                  >
                    <SpringPress
                      onPress={() => router.push(d.href as never)}
                      scaleTo={0.965}
                      style={s.featurePress}
                      accessibilityLabel={d.title}
                    >
                      <View style={s.featureCard}>
                        <LinearGradient
                          colors={[ac.bg, colors.card]}
                          style={StyleSheet.absoluteFill}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                        />
                        <IconChip
                          icon={d.ricon}
                          tint={ACCENT_TINT[d.accent]}
                          size={42}
                          isDark={isDark}
                        />
                        <Text style={s.featureTitle} numberOfLines={1}>
                          {d.title}
                        </Text>
                        <Text style={s.featureHint} numberOfLines={2}>
                          {d.hint}
                        </Text>
                        <View style={s.featureGo}>
                          <Text style={[s.featureGoText, { color: ac.fg }]}>
                            {t("Open")}
                          </Text>
                          <View style={[s.featureArrow, { backgroundColor: ac.fg + "18" }]}>
                            <Ionicons name="arrow-forward" size={12} color={ac.fg} />
                          </View>
                        </View>
                      </View>
                    </SpringPress>
                  </Animated.View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* ── Search results / grouped list ────────────────────── */}
        {searching ? (
          <SearchResultsView
            query={query.trim()}
            results={results}
            loading={searchLoading}
            jumpTo={filtered}
            onClear={() => setQuery("")}
          />
        ) : (
          byGroup.map((g, gi) => (
            <View key={g.id} style={s.section}>
              <View style={s.sectionHead}>
                <View style={{ flex: 1 }}>
                  <Text style={s.sectionTitle}>{g.title}</Text>
                  <Text style={s.sectionSub}>{g.sub}</Text>
                </View>
              </View>
              <Animated.View
                entering={FadeInDown.delay(80 + gi * 40).duration(240)}
                style={s.listCard}
              >
                {g.items.map((d, i) => (
                  <DestRow
                    key={d.id}
                    dest={d}
                    last={i === g.items.length - 1}
                  />
                ))}
              </Animated.View>
            </View>
          ))
        )}

        {/* ── Footer tip ───────────────────────────────────────── */}
        {!searching ? (
          <View style={s.tip}>
            <Ionicons name="compass-outline" size={16} color={colors.blue} />
            <Text style={s.tipText}>
              Tip: use the search bar to jump straight into a product area.
            </Text>
          </View>
        ) : null}
      </Animated.ScrollView>

      <GlassHeader
        title={t("Explore")}
        back={false}
        icon={Compass}
        tint="violet"
        scrollY={scrollY}
        /* Was "options-outline" — a sliders/filters glyph on a control that opens
           SEARCH and is labelled Search. Anyone reading the icon expected filters
           and got a search screen. */
        actions={
          <GlassHeaderAction
            name="search"
            onPress={() => openSearch()}
            label={t("Search")}
          />
        }
      />
    </SwipeTabPager>
  );
}

function DestRow({
  dest,
  last,
}: {
  dest: Destination;
  last?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  return (
    <SpringPress
      onPress={() => router.push(dest.href as never)}
      scaleTo={0.985}
      style={s.rowPress}
      accessibilityLabel={dest.title}
    >
      <View style={[s.row, !last && s.rowBorder]}>
        <IconChip
          icon={dest.ricon}
          tint={ACCENT_TINT[dest.accent]}
          size={42}
          isDark={isDark}
          glow={false}
        />
        <View style={s.rowBody}>
          <Text style={s.rowTitle}>{dest.title}</Text>
          <Text style={s.rowHint} numberOfLines={2}>
            {dest.hint}
          </Text>
        </View>
        <View style={[s.rowChevron, { backgroundColor: colors.card2 }]}>
          <Ionicons name="arrow-forward" size={13} color={colors.muted} />
        </View>
      </View>
    </SpringPress>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   UNIVERSAL SEARCH RESULTS — live people / businesses / products / RFQs /
   communities / events / learning, grouped and tappable (web parity).
═══════════════════════════════════════════════════════════════════════ */

function SearchResultsView({
  query,
  results,
  loading,
  jumpTo,
  onClear,
}: {
  query: string;
  results: SearchResults | null;
  loading: boolean;
  jumpTo: Destination[];
  onClear: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const t = useT();

  const groups = SEARCH_GROUP_ORDER.map((kind) => ({
    kind,
    label: SEARCH_GROUP_LABEL[kind],
    items: results?.byKind[kind] ?? [],
  })).filter((g) => g.items.length > 0);

  const total = results?.hits.length ?? 0;
  const showEmpty = !loading && !!results && total === 0;

  return (
    <>
      {/* Quick app-area jumps (e.g. typing "market" → Marketplace) */}
      {jumpTo.length > 0 && jumpTo.length < DESTINATIONS.length ? (
        <View style={s.section}>
          <View style={s.sectionHead}>
            <Text style={s.sectionTitle}>{t("Go to")}</Text>
          </View>
          <View style={s.listCard}>
            {jumpTo.slice(0, 3).map((d, i) => (
              <DestRow key={d.id} dest={d} last={i === Math.min(2, jumpTo.length - 1)} />
            ))}
          </View>
        </View>
      ) : null}

      <View style={s.section}>
        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>
            {loading && total === 0
              ? t("Searching…")
              : `${total} result${total === 1 ? "" : "s"}`}
          </Text>
          <Text style={s.sectionSub}>
            {t("Matching")} “{query}”
          </Text>
        </View>

        {loading && total === 0 ? (
          <View style={s.searchLoading}>
            <ActivityIndicator color={colors.blue} />
            <Text style={s.searchLoadingText}>{t("Searching the Unikbiz network…")}</Text>
          </View>
        ) : showEmpty ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Ionicons name="search-outline" size={26} color={colors.muted3} />
            </View>
            <Text style={s.emptyTitle}>{t("No matches")}</Text>
            <Text style={s.emptyCopy}>
              Try a name, business, product, community, event or course.
            </Text>
            <Touchable style={s.emptyBtn} onPress={onClear}>
              <Text style={s.emptyBtnText}>{t("Clear search")}</Text>
            </Touchable>
          </View>
        ) : (
          groups.map((g) => (
            <View key={g.kind} style={s.searchGroup}>
              <Text style={s.searchGroupLabel}>{t(g.label)}</Text>
              <View style={s.listCard}>
                {g.items.map((hit, i) => (
                  <SearchHitRow key={hit.kind + hit.id} hit={hit} last={i === g.items.length - 1} />
                ))}
              </View>
            </View>
          ))
        )}
      </View>
    </>
  );
}

function SearchHitRow({ hit, last }: { hit: SearchHit; last?: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <SpringPress
      onPress={() => router.push(hit.href as never)}
      scaleTo={0.985}
      style={s.rowPress}
      accessibilityLabel={hit.title}
    >
      <View style={[s.row, !last && s.rowBorder]}>
        {hit.imageUrl ? (
          <Image source={{ uri: hit.imageUrl }} style={s.hitAvatar} />
        ) : (
          <View style={[s.hitIcon, { backgroundColor: colors.card2 }]}>
            <Ionicons
              name={SEARCH_KIND_ICON[hit.kind] as keyof typeof Ionicons.glyphMap}
              size={19}
              color={colors.blue}
            />
          </View>
        )}
        <View style={s.rowBody}>
          <Text style={s.rowTitle} numberOfLines={1}>
            {hit.title}
          </Text>
          {hit.subtitle ? (
            <Text style={s.rowHint} numberOfLines={1}>
              {hit.subtitle}
            </Text>
          ) : null}
        </View>
        <View style={[s.rowChevron, { backgroundColor: colors.card2 }]}>
          <Ionicons name="arrow-forward" size={13} color={colors.muted} />
        </View>
      </View>
    </SpringPress>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },

  hero: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 18,
  },
  heroIntro: {
    minHeight: 112,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  heroCopy: { flex: 1, minWidth: 0 },
  discoveryOrb: {
    width: 78,
    height: 78,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  discoveryRing: {
    position: "absolute" as const,
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1,
    alignItems: "flex-end" as const,
    justifyContent: "center" as const,
  },
  discoveryNode: {
    width: 7,
    height: 7,
    borderRadius: 4,
    boxShadow: shadow(0, 0, 9, "#2563EB", 0.55),
  },
  discoveryBadge: {
    position: "absolute" as const,
    right: -5,
    bottom: -3,
    width: 23,
    height: 23,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  heroEye: {
    fontSize: 10.5,
    fontWeight: "800" as const,
    letterSpacing: 1,
    color: c.blue,
    textTransform: "uppercase" as const,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.7,
  },
  heroSub: {
    marginTop: 6,
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
    maxWidth: 340,
  },
  searchShell: {
    marginTop: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 4, 12, "#000", 0.06),
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600" as const,
    color: c.text,
    paddingVertical: 12,
  },

  quickRow: {
    flexDirection: "row" as const,
    gap: 8,
    paddingHorizontal: 14,
    marginTop: 4,
    marginBottom: 8,
  },
  quickPress: { flex: 1 },
  quickCard: {
    alignItems: "center" as const,
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  quickLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.text,
  },

  section: {
    marginTop: 14,
    paddingHorizontal: 14,
  },
  sectionHead: {
    marginBottom: 10,
    gap: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  sectionSub: {
    fontSize: 12.5,
    fontWeight: "500" as const,
    color: c.muted,
  },

  featureGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  featureHalf: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
  },
  featurePress: { flex: 1 },
  featureCard: {
    borderRadius: 18,
    padding: 14,
    minHeight: 148,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
    gap: 6,
    boxShadow: shadow(0, 3, 10, "#000", 0.05),
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  featureTitle: {
    fontSize: 14.5,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  featureHint: {
    fontSize: 11.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 15.5,
    flex: 1,
  },
  featureGo: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    marginTop: 4,
  },
  featureArrow: {
    width: 22,
    height: 22,
    borderRadius: 8,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  featureGoText: {
    fontSize: 12,
    fontWeight: "800" as const,
  },

  listCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  searchGroup: { marginBottom: 14 },
  searchGroupLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    color: c.muted3,
    textTransform: "uppercase" as const,
    marginBottom: 7,
    marginLeft: 4,
  },
  searchLoading: {
    alignItems: "center" as const,
    paddingVertical: 34,
    gap: 10,
  },
  searchLoadingText: {
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: c.muted,
  },
  hitAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.card2,
  },
  hitIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rowPress: { width: "100%" },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 72,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  rowHint: {
    marginTop: 2,
    fontSize: 12.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 17,
  },
  rowChevron: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  empty: {
    alignItems: "center" as const,
    paddingVertical: 36,
    paddingHorizontal: 24,
    gap: 6,
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
  },
  emptyCopy: {
    fontSize: 13,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 18,
  },
  emptyBtn: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.blueSoft,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.blue,
  },

  tip: {
    marginTop: 20,
    marginHorizontal: 14,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.blueSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.blue + "22",
  },
  tipText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: c.muted,
    lineHeight: 17,
  },
}));
