/**
 * Explore — FAANG-grade structured discovery home for Unikbiz.
 *
 * Architecture:
 *   1. Greeting + Location + Search Shell
 *   2. Featured Opportunity / Lead Card (Active RFQ, Upcoming Event, or Top Supplier)
 *   3. 3×3 Symmetric Service Grid (6 primary by default, smoothly expands to 9, balanced 3 per row)
 *   4. "Happening now" live feed with structured cards and formatted currency (₹)
 *   5. Contextual Next-step Nudge
 */
import { Image } from "expo-image";
import type { ComponentProps } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  MapPin,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Search,
  XCircle,
  ArrowRight,
  GraduationCap,
  Clock,
  Star,
} from "@/components/ui/app-icon";
import {
  SceneIcon,
  IllustrativeIconBadge,
  type ExploreIllustrationId,
} from "@/components/ui/explore-illustrations";
import { SpringPress } from "@/components/ui/tint-icon";
import { router } from "expo-router";
import { createThemedStyles } from "@/lib/themed-styles";
import { FONT, GAP, LIST, TEXT, TYPE } from "@/lib/design";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { shadow } from "@/lib/shadow";
import {
  businessPathSlug,
  fetchDirectoryBusinesses,
  type DirectoryBusiness,
} from "@/lib/businesses";
import {
  fetchMarketplaceProducts,
  fetchMarketplaceRfqs,
  type MarketProduct,
  type MarketRfq,
} from "@/lib/marketplace";
import { fetchUpcomingEvents } from "@/lib/feed";
import type { FeedEvent } from "@/lib/types";
import {
  fetchPublishedCourses,
  type LmsCourseShell,
} from "@/lib/lms";
import {
  liveSearch,
  SEARCH_GROUP_LABEL,
  SEARCH_GROUP_ORDER,
  SEARCH_KIND_GATE,
  type SearchHit,
  type SearchResults,
} from "@/lib/search";

const PAD = 16;
const GRID_GAP = 10;
const MINT = "#12B76A";

type Destination = {
  id: string;
  href: string;
  title: string;
  hint: string;
  illustrationId: ExploreIllustrationId;
};

const ALL_DESTINATIONS: Destination[] = [
  {
    id: "post-requirement",
    href: "/create/requirement",
    title: "Post",
    hint: "Broadcast what you need",
    illustrationId: "post-requirement",
  },
  {
    id: "directory",
    href: "/directory",
    title: "Directory",
    hint: "Find verified suppliers & services",
    illustrationId: "directory",
  },
  {
    id: "marketplace",
    href: "/marketplace",
    title: "Market",
    hint: "Buy, sell products & requirements",
    illustrationId: "marketplace",
  },
  {
    id: "communities",
    href: "/(tabs)/clubs",
    title: "Clubs",
    hint: "Meet industry peers & grow",
    illustrationId: "communities",
  },
  {
    id: "events",
    href: "/events",
    title: "Events",
    hint: "Meetups, expos & networking",
    illustrationId: "events",
  },
  {
    id: "ai",
    href: "/ai",
    title: "Unik AI",
    hint: "Smart assistant & business ideas",
    illustrationId: "ai",
  },
  {
    id: "learning",
    href: "/learning",
    title: "Learning",
    hint: "Practical courses for growth",
    illustrationId: "learning",
  },
  {
    id: "leaderboard",
    href: "/leaderboard",
    title: "Reputation",
    hint: "Rank, points & community trust",
    illustrationId: "leaderboard",
  },
  {
    id: "refer",
    href: "/refer",
    title: "Invite",
    hint: "Invite partners & unlock rewards",
    illustrationId: "refer",
  },
];

export function useExploreHasSearch(): boolean {
  return useMobileConfig().config.features.marketSearch;
}

export function formatBudget(raw?: string | number | null): string {
  if (!raw || raw === "—" || raw === "Open now" || raw === "Open") return "";
  const str = String(raw).trim();
  if (/quote/i.test(str)) return str;
  if (/₹|rs/i.test(str)) return str;
  const num = Number(str.replace(/,/g, ""));
  if (!Number.isNaN(num) && num > 0) {
    if (num >= 10000000) {
      const cr = num / 10000000;
      return `₹${cr % 1 === 0 ? cr : cr.toFixed(2).replace(/\.00$/, "")} Cr`;
    }
    if (num >= 100000) {
      const l = num / 100000;
      return `₹${l % 1 === 0 ? l : l.toFixed(2).replace(/\.00$/, "")} Lakh`;
    }
    return `₹${num.toLocaleString("en-IN")}`;
  }
  return str;
}

function firstToken(v?: string | null): string {
  return (v || "").toLowerCase().split(/[\s,/·-]+/)[0] || "";
}

function firstName(full?: string | null): string {
  const trimmed = (full || "").trim();
  if (!trimmed) return "";
  return trimmed.split(/\s+/)[0];
}

function longDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function shortTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function eventHref(e: FeedEvent): string {
  const key = (e.slug || e.id || "").trim();
  return `/event/${encodeURIComponent(key)}`;
}

type LiveKind = "rfq" | "business" | "event";

type LiveItem = {
  id: string;
  kind: LiveKind;
  title: string;
  category: string;
  city: string;
  timing: string;
  badge: string;
  cta: string;
  href: string;
  imageUrl?: string;
  illustrationId: ExploreIllustrationId;
};

type DeskNudge = {
  id: string;
  title: string;
  hint: string;
  href: string;
};

type Tile = {
  id: string;
  href: string;
  title: string;
  hint: string;
  illustrationId: ExploreIllustrationId;
};

function scoreOverlap(hay: string, city: string, cat: string): number {
  let n = 0;
  const h = hay.toLowerCase();
  if (city && (firstToken(hay) === city || h.includes(city))) n += 6;
  if (cat && h.includes(cat)) n += 5;
  return n;
}

function buildLiveItems(
  rfqs: MarketRfq[],
  businesses: DirectoryBusiness[],
  events: FeedEvent[],
  mine: DirectoryBusiness | null,
  profileCity: string | undefined,
  selfId: string | null,
): LiveItem[] {
  const city = firstToken(mine?.city) || firstToken(profileCity);
  const cat = firstToken(mine?.category) || firstToken(mine?.industry);

  const rfqItems = [...rfqs]
    .filter((r) => r.status === "open" && r.id && r.buyer?.id !== selfId)
    .sort((a, b) => {
      const as =
        scoreOverlap(`${a.city} ${a.category} ${a.title}`, city, cat) +
        (a.quotes > 0 ? 1 : 0);
      const bs =
        scoreOverlap(`${b.city} ${b.category} ${b.title}`, city, cat) +
        (b.quotes > 0 ? 1 : 0);
      return bs - as;
    })
    .slice(0, 3)
    .map((r) => {
      const budgetStr = formatBudget(r.budget);
      return {
        id: `rfq-${r.id}`,
        kind: "rfq" as const,
        title: r.title,
        category: r.category || "General Requirement",
        city: r.city || mine?.city || "India",
        timing: r.closesAt ? `Closes ${longDate(r.closesAt)}` : "Open for quotes",
        badge: budgetStr || (r.quotes > 0 ? `${r.quotes} quote${r.quotes === 1 ? "" : "s"}` : "Budget open"),
        cta: "Submit Quote",
        href: `/rfq/${r.id}`,
        imageUrl: r.buyer?.avatarUrl,
        illustrationId: "rfq-live" as const,
      };
    });

  const bizItems = businesses
    .filter((b) => !b.isOwn && b.id !== mine?.id)
    .sort((a, b) => {
      const as =
        scoreOverlap(`${a.city} ${a.category} ${a.industry ?? ""}`, city, cat) +
        (a.gst || a.verified ? 3 : 0) +
        (a.rating || 0);
      const bs =
        scoreOverlap(`${b.city} ${b.category} ${b.industry ?? ""}`, city, cat) +
        (b.gst || b.verified ? 3 : 0) +
        (b.rating || 0);
      return bs - as;
    })
    .slice(0, rfqItems.length ? 2 : 4)
    .map((b) => ({
      id: `biz-${b.id}`,
      kind: "business" as const,
      title: b.name,
      category: b.category || b.industry || "Verified Business",
      city: b.city || "All India",
      timing: b.gst ? "GST Verified" : b.verified ? "Verified Supplier" : "Member Business",
      badge: b.rating > 0 ? `${b.rating.toFixed(1)} ★ Rating` : b.verified ? "Verified Supplier" : "Registered Business",
      cta: "View Profile",
      href: `/business/${businessPathSlug(b)}`,
      imageUrl: b.logoUrl,
      illustrationId: "business-live" as const,
    }));

  const eventPick = [...events]
    .filter((e) => e.id && e.title)
    .sort((a, b) => {
      const as = scoreOverlap(`${a.city ?? ""} ${a.title}`, city, cat);
      const bs = scoreOverlap(`${b.city ?? ""} ${b.title}`, city, cat);
      return bs - as;
    })[0];

  const eventItems: LiveItem[] = eventPick
    ? [
        {
          id: `evt-${eventPick.id}`,
          kind: "event",
          title: eventPick.title,
          category: eventPick.mode ? (eventPick.mode === "online" ? "Virtual Meet" : "In-Person Event") : "Business Event",
          city: eventPick.city || (eventPick.mode === "online" ? "Online" : "Networking"),
          timing: eventPick.starts_at ? `${longDate(eventPick.starts_at)} · ${shortTime(eventPick.starts_at)}` : "Upcoming",
          badge: eventPick.attendee_count ? `${eventPick.attendee_count} attending` : eventPick.mode === "online" ? "Virtual Meet" : "Free Entry",
          cta: "Join Event",
          href: eventHref(eventPick),
          imageUrl: eventPick.cover_url,
          illustrationId: "event-live" as const,
        },
      ]
    : [];

  return [...rfqItems, ...eventItems, ...bizItems].slice(0, 4);
}

function buildNudge(
  mine: DirectoryBusiness | null,
  products: MarketProduct[],
  canCreateProduct: boolean,
): DeskNudge | null {
  if (!mine) {
    return {
      id: "add-business",
      title: "Add your business",
      hint: "Buyers can find you once your listing is public",
      href: "/businesses/new",
    };
  }
  if (!mine.gst) {
    return {
      id: "add-gst",
      title: "Add GST so buyers trust you",
      hint: "GST on your profile is the fastest trust signal",
      href: `/businesses/${businessPathSlug(mine)}/workspace`,
    };
  }
  const listed = products.some((p) => p.businessId && p.businessId === mine.id);
  if (!listed && canCreateProduct) {
    return {
      id: "first-product",
      title: "List your first product",
      hint: "Show what you sell so buyers can enquire",
      href: "/create/product",
    };
  }
  return null;
}

export function ExplorePanel({
  paddingTop,
  paddingBottom,
  onScroll,
  style,
}: {
  paddingTop: number;
  paddingBottom: number;
  onScroll?: ComponentProps<typeof Animated.ScrollView>["onScroll"];
  style?: StyleProp<ViewStyle>;
  scrollY?: unknown;
}) {
  const { colors } = useTheme();
  const t = useT();
  const s = useStyles();
  const { width: winW } = useWindowDimensions();
  const marketSearch = useExploreHasSearch();
  const [query, setQuery] = useState("");
  const [showMore, setShowMore] = useState(false);

  const tileW = Math.floor((winW - PAD * 2 - GRID_GAP * 2) / 3);
  const tileH = Math.round(tileW * 0.88);

  const { session, me } = useSession();
  const selfId = session?.user?.id ?? null;
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  const [courses, setCourses] = useState<LmsCourseShell[]>([]);
  const [mine, setMine] = useState<DirectoryBusiness | null>(null);
  const [liveItems, setLiveItems] = useState<LiveItem[]>([]);
  const [nudge, setNudge] = useState<DeskNudge | null>(null);
  const [deskReady, setDeskReady] = useState(false);

  const surfaces = useSurfaces();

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

  useEffect(() => {
    let alive = true;
    void Promise.all([
      fetchDirectoryBusinesses().catch(() => [] as DirectoryBusiness[]),
      fetchMarketplaceRfqs(16).catch(() => [] as MarketRfq[]),
      fetchUpcomingEvents(8).catch(() => [] as FeedEvent[]),
      fetchMarketplaceProducts(24).catch(() => [] as MarketProduct[]),
      fetchPublishedCourses().catch(() => [] as LmsCourseShell[]),
    ]).then(([businesses, rfqs, events, products, lmsCourses]) => {
      if (!alive) return;
      const own = businesses.find((b) => b.isOwn) ?? null;
      setMine(own);
      setLiveItems(
        buildLiveItems(rfqs, businesses, events, own, me?.city, selfId),
      );
      setCourses(lmsCourses.slice(0, 8));
      setNudge(buildNudge(own, products, surfaces.productCreate));
      setDeskReady(true);
    });
    return () => {
      alive = false;
    };
  }, [me?.city, selfId, surfaces.productCreate]);

  const localizedTiles: Tile[] = useMemo(() => {
    return ALL_DESTINATIONS.filter((d) => {
      if (d.id === "post-requirement" && !surfaces.requirements) return false;
      if (d.id === "marketplace" && !surfaces.products) return false;
      if (d.id === "learning" && !surfaces.learning) return false;
      return true;
    }).map((d) => ({
      ...d,
      title: t(d.title),
      hint: t(d.hint),
    }));
  }, [t, surfaces]);

  const primaryTiles = localizedTiles.slice(0, 6);
  const extraTiles = localizedTiles.slice(6);
  const visibleTiles = showMore ? localizedTiles : primaryTiles;

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return localizedTiles;
    return localizedTiles.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.hint.toLowerCase().includes(q) ||
        d.id.includes(q),
    );
  }, [localizedTiles, q]);

  const searching = q.length > 0;
  const givenName = firstName(me?.name);
  const heroTitle = givenName
    ? t("Hello, {name}").replace("{name}", givenName)
    : t("Hello");
  const cityLine = mine?.city || me?.city || "";
  const locationLabel = cityLine;

  const leadItem: LiveItem | null =
    liveItems.find((i) => i.kind === "rfq") ?? liveItems[0] ?? null;
  const stripItems = liveItems.filter((i) => i.id !== leadItem?.id);

  const go = (href: string) => {
    router.push(href as never);
  };

  return (
    <Animated.ScrollView
      style={style}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: paddingTop + 4, paddingBottom }}
    >
      <Animated.View entering={FadeInDown.duration(240)} style={s.hero}>
        <View style={s.heroHeader}>
          <View style={s.heroCopy}>
            <Text style={s.heroTitle} numberOfLines={1}>
              {heroTitle} 👋
            </Text>
            <Touchable
              onPress={() => {
                if (cityLine) go("/directory");
                else go(mine ? "/(tabs)/profile" : "/businesses/new");
              }}
              accessibilityRole="button"
              accessibilityLabel={
                locationLabel
                  ? locationLabel
                  : t("Set your location")
              }
              style={s.locationRow}
            >
              <MapPin size={13} color={MINT} strokeWidth={2} />
              <Text style={s.locationText} numberOfLines={1}>
                {locationLabel || t("Set your location")}
              </Text>
              <ChevronDown size={11} color={colors.muted3} strokeWidth={2.4} />
            </Touchable>
          </View>
        </View>

        {marketSearch ? (
          <View style={s.searchShell}>
            <Search size={17} color={colors.muted3} strokeWidth={2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("Search suppliers, products, clubs, or city...")}
              placeholderTextColor={colors.muted3}
              style={s.searchInput}
              returnKeyType="search"
            />
            {query.length > 0 ? (
              <Touchable
                onPress={() => setQuery("")}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("Clear search")}
              >
                <XCircle size={18} color={colors.muted3} strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>
        ) : null}
      </Animated.View>

      {searching ? (
        <SearchResultsView
          query={query.trim()}
          results={results}
          loading={searchLoading}
          jumpTo={filtered}
          onClear={() => setQuery("")}
        />
      ) : (
        <>
          {/* Featured Opportunity / Active Requirement */}
          {deskReady && leadItem ? (
            <Animated.View
              entering={FadeInDown.delay(30).duration(240)}
              style={s.leadWrap}
            >
              <LeadCard item={leadItem} onOpen={() => go(leadItem.href)} />
            </Animated.View>
          ) : null}

          {/* 3×3 Symmetric Service Tiles Grid */}
          <Animated.View
            entering={FadeInDown.delay(40).duration(240)}
            layout={LinearTransition}
            style={s.gridSection}
          >
            <View style={s.grid}>
              {visibleTiles.map((tile) => (
                <CategoryTile
                  key={tile.id}
                  tile={tile}
                  width={tileW}
                  height={tileH}
                  onPress={() => go(tile.href)}
                />
              ))}
            </View>

            {extraTiles.length > 0 ? (
              <Touchable
                onPress={() => setShowMore((v) => !v)}
                style={s.moreToggleBtn}
                accessibilityRole="button"
                accessibilityLabel={showMore ? t("Show less") : t("Explore all services")}
              >
                <Text style={s.moreToggleText}>
                  {showMore ? t("Show less") : t("Explore all 9 services")}
                </Text>
                {showMore ? (
                  <ChevronUp size={13} color={colors.muted} strokeWidth={2.4} />
                ) : (
                  <ChevronDown size={13} color={colors.muted} strokeWidth={2.4} />
                )}
              </Touchable>
            ) : null}
          </Animated.View>

          {/* Live Opportunities Feed */}
          {deskReady && stripItems.length > 0 ? (
            <Animated.View
              entering={FadeInDown.delay(110).duration(240)}
              style={s.liveSection}
            >
              <View style={s.liveHead}>
                <Text style={s.sectionTitle}>{t("Happening now")}</Text>
                <Touchable
                  onPress={() => go("/marketplace")}
                  accessibilityRole="button"
                  accessibilityLabel={t("See all")}
                  style={s.seeAll}
                  hitSlop={8}
                >
                  <Text style={s.seeAllText}>{t("See All")}</Text>
                  <ArrowRight size={13} color={MINT} strokeWidth={2.4} />
                </Touchable>
              </View>

              <View style={s.liveStack}>
                {stripItems.map((item) => (
                  <LiveRow key={item.id} item={item} onOpen={() => go(item.href)} />
                ))}
              </View>
            </Animated.View>
          ) : null}

          {/* LMS Learning Courses Section */}
          {deskReady && courses.length > 0 ? (
            <Animated.View
              entering={FadeInDown.delay(125).duration(240)}
              style={s.learningSection}
            >
              <View style={s.learningHead}>
                <View style={s.learningTitleWrap}>
                  <Text style={s.sectionTitle}>{t("Learn & Grow")}</Text>
                  <Text style={s.learningSub}>{t("Practical business courses & skills")}</Text>
                </View>
                <Touchable
                  onPress={() => go("/learning")}
                  accessibilityRole="button"
                  accessibilityLabel={t("See all courses")}
                  style={s.seeAll}
                  hitSlop={8}
                >
                  <Text style={s.seeAllText}>{t("See All")}</Text>
                  <ArrowRight size={13} color={MINT} strokeWidth={2.4} />
                </Touchable>
              </View>

              <Animated.ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.coursesScroll}
              >
                {courses.map((course) => (
                  <CourseCard
                    key={course.id}
                    course={course}
                    onOpen={() => go(`/course/${course.slug || course.id}`)}
                  />
                ))}
              </Animated.ScrollView>
            </Animated.View>
          ) : null}

          {/* Next-Step Action Nudge */}
          {nudge ? (
            <Animated.View
              entering={FadeInDown.delay(140).duration(240)}
              style={s.nudgeWrap}
            >
              <SpringPress
                onPress={() => go(nudge.href)}
                scaleTo={0.985}
                style={s.nudge}
                accessibilityLabel={`${t(nudge.title)}. ${t(nudge.hint)}`}
              >
                <View style={s.nudgeIcon}>
                  <ArrowRight size={16} color={colors.white} strokeWidth={2.4} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.nudgeTitle}>{t(nudge.title)}</Text>
                  <Text style={s.nudgeHint}>{t(nudge.hint)}</Text>
                </View>
              </SpringPress>
            </Animated.View>
          ) : null}
        </>
      )}
    </Animated.ScrollView>
  );
}

function CategoryTile({
  tile,
  width,
  height,
  onPress,
}: {
  tile: Tile;
  width: number;
  height: number;
  onPress: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <SpringPress
      onPress={onPress}
      scaleTo={0.95}
      style={[
        s.tile,
        {
          width,
          height,
          backgroundColor: colors.card,
        },
      ]}
      accessibilityLabel={`${tile.title}. ${tile.hint}`}
    >
      <View style={s.tileIconWrap}>
        <SceneIcon id={tile.illustrationId} size={38} />
      </View>
      <Text style={s.tileLabel} numberOfLines={1}>
        {tile.title}
      </Text>
    </SpringPress>
  );
}

/**
 * Featured Opportunity / Active Requirement Lead Card.
 */
function LeadCard({ item, onOpen }: { item: LiveItem; onOpen: () => void }) {
  const { colors, isDark } = useTheme();
  const s = useStyles();

  const kindTag =
    item.kind === "rfq"
      ? { label: "FEATURED REQUIREMENT", color: "#EA580C", bg: isDark ? "rgba(234,88,12,0.18)" : "#FFF7ED", icon: "document-text" as const }
      : item.kind === "business"
        ? { label: "FEATURED SUPPLIER", color: "#2563EB", bg: isDark ? "rgba(37,99,235,0.18)" : "#EFF6FF", icon: "business" as const }
        : { label: "UPCOMING EVENT", color: "#E11D48", bg: isDark ? "rgba(225,29,72,0.18)" : "#FFF1F2", icon: "calendar" as const };

  return (
    <SpringPress
      onPress={onOpen}
      scaleTo={0.985}
      style={s.lead}
      accessibilityLabel={`${kindTag.label}: ${item.title}. ${item.city}. ${item.badge}`}
    >
      <View style={s.leadTop}>
        <View style={[s.leadBadge, { backgroundColor: kindTag.bg }]}>
          <View style={[s.leadDot, { backgroundColor: kindTag.color }]} />
          <Text style={[s.leadBadgeText, { color: kindTag.color }]}>{kindTag.label}</Text>
        </View>
        <Text style={s.leadWhen} numberOfLines={1}>
          {item.timing}
        </Text>
      </View>

      <View style={s.leadBody}>
        {item.imageUrl ? (
          <Image
            source={{ uri: item.imageUrl }}
            style={s.leadAvatar}
            contentFit="cover"
            transition={120}
            cachePolicy="memory-disk"
            recyclingKey={item.imageUrl}
          />
        ) : (
          <IllustrativeIconBadge id={item.illustrationId} size={46} isDark={isDark} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={s.leadTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={s.leadMetaRow}>
            {item.city ? (
              <View style={s.leadMetaItem}>
                <MapPin size={11} color={colors.muted3} strokeWidth={2} />
                <Text style={s.leadMetaText} numberOfLines={1}>
                  {item.city}
                </Text>
              </View>
            ) : null}
            {item.category ? (
              <View style={s.leadMetaItem}>
                <Text style={s.leadMetaDot}>·</Text>
                <Text style={s.leadMetaText} numberOfLines={1}>
                  {item.category}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      <View style={s.leadFooter}>
        <View style={[s.budgetPill, { backgroundColor: isDark ? "rgba(18,183,106,0.15)" : "#E7F8EF" }]}>
          <Text style={s.budgetText}>{item.badge}</Text>
        </View>

        <View style={s.leadActions}>
          <View style={[s.leadPrimary, { backgroundColor: colors.blue }]}>
            <Text style={s.leadPrimaryText} numberOfLines={1}>
              {item.cta}
            </Text>
            <ArrowRight size={13} color="#FFF" strokeWidth={2.4} style={{ marginLeft: 4 }} />
          </View>
        </View>
      </View>
    </SpringPress>
  );
}

/**
 * Structured Live Opportunity Card for "Happening now".
 */
function LiveRow({ item, onOpen }: { item: LiveItem; onOpen: () => void }) {
  const { colors, isDark } = useTheme();
  const s = useStyles();

  const kindTag =
    item.kind === "rfq"
      ? { label: "REQUIREMENT", color: "#EA580C", bg: isDark ? "rgba(234,88,12,0.14)" : "#FFF7ED", icon: "document-text" as const }
      : item.kind === "business"
        ? { label: "SUPPLIER", color: "#2563EB", bg: isDark ? "rgba(37,99,235,0.14)" : "#EFF6FF", icon: "business" as const }
        : { label: "EVENT", color: "#E11D48", bg: isDark ? "rgba(225,29,72,0.14)" : "#FFF1F2", icon: "calendar" as const };

  return (
    <SpringPress
      onPress={onOpen}
      scaleTo={0.985}
      style={s.liveCard}
      accessibilityLabel={`${kindTag.label}: ${item.title}. ${item.city}. ${item.badge}`}
    >
      {/* 1. Header Bar: Tag & Timing */}
      <View style={s.liveCardHeader}>
        <View style={[s.liveKindPill, { backgroundColor: kindTag.bg }]}>
          <AppIcon name={kindTag.icon} size={11} color={kindTag.color} strokeWidth={2.2} />
          <Text style={[s.liveKindText, { color: kindTag.color }]}>
            {kindTag.label}
          </Text>
        </View>
        <Text style={s.liveTimingText} numberOfLines={1}>
          {item.timing}
        </Text>
      </View>

      {/* 2. Main Content Body: Avatar/Icon + Title + Category + City */}
      <View style={s.liveCardBody}>
        <View style={s.liveCardAvatarWrap}>
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              style={s.liveCardAvatar}
              contentFit="cover"
              transition={140}
            />
          ) : (
            <IllustrativeIconBadge id={item.illustrationId} size={42} isDark={isDark} />
          )}
        </View>

        <View style={s.liveCardInfo}>
          <Text style={s.liveCardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={s.liveCardMetaRow}>
            {item.city ? (
              <View style={s.liveCardMetaItem}>
                <MapPin size={11} color={colors.muted3} strokeWidth={2} />
                <Text style={s.liveCardMetaText} numberOfLines={1}>
                  {item.city}
                </Text>
              </View>
            ) : null}
            {item.category ? (
              <View style={s.liveCardMetaItem}>
                <Text style={s.liveCardDot}>·</Text>
                <Text style={s.liveCardMetaText} numberOfLines={1}>
                  {item.category}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* 3. Footer: Value Metric Badge + Action Button */}
      <View style={s.liveCardFooter}>
        <View style={[s.liveValueBadge, { backgroundColor: isDark ? "rgba(18,183,106,0.12)" : "#E7F8EF" }]}>
          <Text style={s.liveValueText} numberOfLines={1}>
            {item.badge}
          </Text>
        </View>

        <View style={s.liveCtaBtn}>
          <Text style={s.liveCtaText}>{item.cta}</Text>
          <ArrowRight size={12} color={colors.blue} strokeWidth={2.4} />
        </View>
      </View>
    </SpringPress>
  );
}

/**
 * LMS Learning Course Card with Thumbnail & Metadata.
 */
function CourseCard({
  course,
  onOpen,
}: {
  course: LmsCourseShell;
  onOpen: () => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();

  const planLabel = course.minPlan === "pro" ? "Pro" : course.minPlan === "max" ? "Max" : "Free";
  const planTone = course.minPlan === "pro" ? colors.blue : course.minPlan === "max" ? colors.gold : colors.green;

  return (
    <SpringPress
      onPress={onOpen}
      scaleTo={0.96}
      style={s.courseCard}
      accessibilityLabel={`${course.title}. ${course.mentorName}`}
    >
      <View style={s.courseCoverWrap}>
        {course.coverUrl ? (
          <Image
            source={{ uri: course.coverUrl }}
            style={s.courseCover}
            contentFit="cover"
            transition={160}
          />
        ) : (
          <LinearGradient
            colors={isDark ? ["#1E293B", "#0F172A"] : ["#E0E7FF", "#EEF2FF"]}
            style={s.courseCoverFallback}
          >
            <GraduationCap size={28} color={colors.blue} strokeWidth={1.8} />
          </LinearGradient>
        )}
        <View style={s.courseCoverScrim} />
        {course.duration ? (
          <View style={s.courseDurationBadge}>
            <Clock size={11} color="#FFF" strokeWidth={2.2} />
            <Text style={s.courseDurationText}>{course.duration}</Text>
          </View>
        ) : null}
        <View style={[s.coursePlanBadge, { backgroundColor: isDark ? "rgba(15,23,42,0.85)" : "#FFF" }]}>
          <Text style={[s.coursePlanText, { color: planTone }]}>{planLabel}</Text>
        </View>
      </View>

      <View style={s.courseBody}>
        {course.category ? (
          <Text style={s.courseCategory} numberOfLines={1}>
            {course.category.toUpperCase()}
          </Text>
        ) : null}
        <Text style={s.courseTitle} numberOfLines={2}>
          {course.title}
        </Text>
        <Text style={s.courseMentor} numberOfLines={1}>
          {course.mentorName ? `by ${course.mentorName}` : "Unikbiz Academy"}
        </Text>
        <View style={s.courseFooter}>
          <View style={s.courseRatingRow}>
            <Star size={12} color={colors.gold} fill={colors.gold} strokeWidth={2} />
            <Text style={s.courseRatingText}>
              {course.rating ? course.rating.toFixed(1) : "4.8"}
            </Text>
          </View>
          {course.learnerCount ? (
            <Text style={s.courseLearners}>
              {course.learnerCount > 999
                ? `${(course.learnerCount / 1000).toFixed(1)}k`
                : course.learnerCount}{" "}
              learners
            </Text>
          ) : null}
        </View>
      </View>
    </SpringPress>
  );
}

function searchKindToIllustration(kind: SearchHit["kind"]): ExploreIllustrationId {
  switch (kind) {
    case "business":
      return "directory";
    case "product":
      return "marketplace";
    case "rfq":
      return "post-requirement";
    case "community":
      return "communities";
    case "event":
      return "events";
    case "course":
      return "learning";
    default:
      return "directory";
  }
}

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

  const surfaces = useSurfaces();
  const groups = SEARCH_GROUP_ORDER.filter((kind) => {
    const gate = SEARCH_KIND_GATE[kind];
    return !gate || surfaces[gate];
  })
    .map((kind) => ({
      kind,
      label: SEARCH_GROUP_LABEL[kind],
      items: results?.byKind[kind] ?? [],
    }))
    .filter((g) => g.items.length > 0);

  const total = results?.hits.length ?? 0;
  const showEmpty = !loading && !!results && total === 0;

  return (
    <>
      {jumpTo.length > 0 && jumpTo.length < ALL_DESTINATIONS.length ? (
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
            <ActivityIndicator color={MINT} />
            <Text style={s.searchLoadingText}>{t("Searching the Unikbiz network…")}</Text>
          </View>
        ) : showEmpty ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Search size={26} color={colors.muted3} strokeWidth={2} />
            </View>
            <Text style={s.emptyTitle}>{t("No matches")}</Text>
            <Text style={s.emptyCopy}>
              {t("Try a name, business, product, community, event or course.")}
            </Text>
            <Touchable
              style={s.emptyBtn}
              onPress={onClear}
              accessibilityRole="button"
              accessibilityLabel={t("Clear search")}
            >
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

function DestRow({ dest, last }: { dest: Destination; last?: boolean }) {
  const s = useStyles();
  return (
    <SpringPress
      onPress={() => router.push(dest.href as never)}
      scaleTo={0.985}
      style={s.rowPress}
      accessibilityLabel={`${dest.title}. ${dest.hint}`}
    >
      <View style={[s.row, !last && s.rowBorder]}>
        <SceneIcon id={dest.illustrationId} size={38} />
        <View style={s.rowBody}>
          <Text style={s.rowTitle} numberOfLines={1}>
            {dest.title}
          </Text>
          <Text style={s.rowHint} numberOfLines={2}>
            {dest.hint}
          </Text>
        </View>
        <ChevronRight size={16} color="#C5C7CC" strokeWidth={2.2} />
      </View>
    </SpringPress>
  );
}

function SearchHitRow({ hit, last }: { hit: SearchHit; last?: boolean }) {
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
          <Image
            source={{ uri: hit.imageUrl }}
            style={s.hitAvatar}
            contentFit="cover"
            transition={120}
            cachePolicy="memory-disk"
            recyclingKey={hit.imageUrl}
          />
        ) : (
          <SceneIcon id={searchKindToIllustration(hit.kind)} size={38} />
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
        <ChevronRight size={16} color="#C5C7CC" strokeWidth={2.2} />
      </View>
    </SpringPress>
  );
}

const useStyles = createThemedStyles((c) => ({
  hero: {
    paddingHorizontal: PAD,
    paddingTop: 2,
    paddingBottom: 4,
  },
  heroHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
  },
  heroTitle: {
    fontSize: 20,
    lineHeight: 25,
    fontFamily: FONT.bold,
    color: c.text,
    letterSpacing: -0.5,
  },
  locationRow: {
    marginTop: 3,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    alignSelf: "flex-start" as const,
  },
  locationText: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: FONT.medium,
    color: c.muted,
    maxWidth: 220,
  },
  searchShell: {
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  searchInput: {
    ...TEXT.body,
    flex: 1,
    fontSize: 13.5,
    color: c.text,
    paddingVertical: 10,
  },

  gridSection: {
    marginTop: 14,
    paddingHorizontal: PAD,
  },
  grid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: GRID_GAP,
  },
  tile: {
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 1,
    borderColor: c.border,
    boxShadow: shadow(0, 4, 12, "#000", 0.04),
  },
  tileIconWrap: {
    height: 40,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  tileLabel: {
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.2,
    textAlign: "center" as const,
  },
  moreToggleBtn: {
    marginTop: 10,
    alignSelf: "center" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  moreToggleText: {
    fontSize: 12,
    fontFamily: FONT.medium,
    color: c.muted,
  },

  leadWrap: {
    marginTop: 12,
    paddingHorizontal: PAD,
  },
  lead: {
    padding: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    boxShadow: shadow(0, 6, 16, "#000", 0.04),
  },
  leadTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  leadBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderCurve: "continuous" as const,
  },
  leadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  leadBadgeText: {
    fontSize: 10,
    fontWeight: "700" as const,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
  },
  leadWhen: {
    fontSize: 12,
    fontFamily: FONT.medium,
    color: c.muted3,
  },
  leadBody: {
    flexDirection: "row" as const,
    gap: 12,
    marginTop: 10,
    alignItems: "center" as const,
  },
  leadAvatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
  },
  leadTitle: {
    fontSize: 14.5,
    lineHeight: 20,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.2,
  },
  leadMetaRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    marginTop: 2,
  },
  leadMetaItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  leadMetaText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: FONT.regular,
    color: c.muted,
  },
  leadMetaDot: {
    fontSize: 12,
    color: c.muted3,
    marginHorizontal: 2,
  },
  leadFooter: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  budgetPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderCurve: "continuous" as const,
  },
  budgetText: {
    fontSize: 12.5,
    fontFamily: FONT.bold,
    color: MINT,
    letterSpacing: -0.1,
  },
  leadActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  leadPrimary: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderCurve: "continuous" as const,
  },
  leadPrimaryText: {
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: "#FFF",
  },

  liveSection: {
    marginTop: 18,
    paddingHorizontal: PAD,
  },
  liveHead: {
    marginBottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  seeAll: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  seeAllText: {
    fontSize: 12.5,
    fontFamily: FONT.semibold,
    color: MINT,
  },
  liveStack: {
    gap: 10,
  },
  liveCard: {
    padding: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    gap: 10,
    boxShadow: shadow(0, 2, 8, "#000", 0.03),
  },
  liveCardHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  liveKindPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    borderCurve: "continuous" as const,
  },
  liveKindText: {
    fontSize: 10.5,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
  },
  liveTimingText: {
    fontSize: 11.5,
    fontFamily: FONT.regular,
    color: c.muted3,
  },
  liveCardBody: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  liveCardAvatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  liveCardAvatar: {
    width: "100%",
    height: "100%",
  },
  liveCardInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  liveCardTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.15,
  },
  liveCardMetaRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 2,
  },
  liveCardMetaItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  liveCardMetaText: {
    fontSize: 11.5,
    fontFamily: FONT.regular,
    color: c.muted3,
  },
  liveCardDot: {
    fontSize: 11.5,
    color: c.muted3,
    marginHorizontal: 2,
  },
  liveCardFooter: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginTop: 2,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  liveValueBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderCurve: "continuous" as const,
  },
  liveValueText: {
    fontSize: 12,
    fontFamily: FONT.bold,
    color: MINT,
  },
  liveCtaBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  liveCtaText: {
    fontSize: 12.5,
    fontFamily: FONT.semibold,
    color: c.blue,
  },

  /* LMS Courses Section */
  learningSection: {
    marginTop: 22,
    paddingLeft: PAD,
  },
  learningHead: {
    marginBottom: 12,
    paddingRight: PAD,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  learningTitleWrap: {
    gap: 2,
  },
  learningSub: {
    fontSize: 12,
    color: c.muted,
    fontFamily: FONT.regular,
  },
  coursesScroll: {
    gap: 12,
    paddingRight: PAD,
    paddingBottom: 4,
  },
  courseCard: {
    width: 220,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden" as const,
    boxShadow: shadow(0, 3, 10, "#000", 0.04),
  },
  courseCoverWrap: {
    width: "100%",
    height: 110,
    position: "relative" as const,
    backgroundColor: c.card2,
  },
  courseCover: {
    width: "100%",
    height: "100%",
  },
  courseCoverFallback: {
    width: "100%",
    height: "100%",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  courseCoverScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  courseDurationBadge: {
    position: "absolute" as const,
    bottom: 8,
    right: 8,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderCurve: "continuous" as const,
  },
  courseDurationText: {
    fontSize: 10.5,
    fontFamily: FONT.semibold,
    color: "#FFF",
  },
  coursePlanBadge: {
    position: "absolute" as const,
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderCurve: "continuous" as const,
    boxShadow: shadow(0, 1, 4, "#000", 0.1),
  },
  coursePlanText: {
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.3,
    textTransform: "uppercase" as const,
  },
  courseBody: {
    padding: 12,
    gap: 3,
  },
  courseCategory: {
    fontSize: 9.5,
    fontWeight: "800" as const,
    letterSpacing: 0.5,
    color: c.muted,
  },
  courseTitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.15,
    minHeight: 36,
  },
  courseMentor: {
    fontSize: 11.5,
    fontFamily: FONT.regular,
    color: c.muted,
    marginTop: 2,
  },
  courseFooter: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  courseRatingRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  courseRatingText: {
    fontSize: 11.5,
    fontFamily: FONT.bold,
    color: c.text,
  },
  courseLearners: {
    fontSize: 11,
    fontFamily: FONT.regular,
    color: c.muted3,
  },

  section: {
    marginTop: GAP.section,
    paddingHorizontal: PAD,
  },
  sectionHead: {
    marginBottom: GAP.label,
    gap: 2,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontFamily: FONT.bold,
    color: c.text,
    letterSpacing: -0.3,
  },
  sectionSub: {
    ...TEXT.body,
    color: c.muted,
  },
  listCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    borderWidth: 1,
    borderColor: c.border,
  },
  searchGroup: { marginBottom: GAP.label },
  searchGroupLabel: {
    ...TEXT.body,
    color: c.muted,
    marginBottom: 6,
    marginLeft: 2,
  },
  searchLoading: {
    alignItems: "center" as const,
    paddingVertical: 34,
    gap: 10,
  },
  searchLoadingText: {
    ...TEXT.body,
    color: c.muted,
  },
  hitAvatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.card2,
  },
  rowPress: { width: "100%" },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: LIST.iconGap,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 64,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: {
    ...TEXT.rowTitle,
    fontSize: 13.5,
    color: c.text,
    letterSpacing: -0.2,
  },
  rowHint: {
    ...TEXT.body,
    fontSize: 12,
    marginTop: 1,
    color: c.muted,
  },

  empty: {
    alignItems: "center" as const,
    paddingVertical: 36,
    paddingHorizontal: 24,
    gap: 4,
    backgroundColor: c.card,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 6,
  },
  emptyTitle: {
    ...TEXT.emphasis,
    color: c.text,
  },
  emptyCopy: {
    ...TEXT.body,
    color: c.muted,
    textAlign: "center" as const,
  },
  emptyBtn: {
    marginTop: GAP.label,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: c.softMint,
  },
  emptyBtnText: {
    ...TEXT.rowTitle,
    fontSize: 13,
    color: c.green,
    paddingHorizontal: 4,
  },

  nudgeWrap: {
    marginTop: 16,
    marginHorizontal: PAD,
    marginBottom: 8,
  },
  nudge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    boxShadow: shadow(0, 4, 12, "#000", 0.04),
  },
  nudgeIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: MINT,
  },
  nudgeTitle: {
    fontSize: 13.5,
    fontFamily: FONT.semibold,
    color: c.text,
  },
  nudgeHint: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
    color: c.muted,
  },
}));
