/**
 * Explore — the front door to everything that is not the feed.
 *
 * WHAT IS ON IT, TOP TO BOTTOM
 *
 *   1. Greeting, location, search
 *   2. The service grid — the eight doors, six shown, two behind "all"
 *   3. One featured item — an upcoming event with its cover, or a business
 *      worth knowing
 *   4. "Happening now" — a grouped list, not a stack of cards
 *   5. Courses, in a horizontal rail
 *   6. One next-step nudge
 *
 * WHY IT GOT QUIETER
 *
 * The previous version made every "Happening now" item a three-row card: a
 * coloured kind pill and a timing line, then the avatar and title, then a gold
 * value badge and a "View Profile →" that looked like a button inside a card
 * that was already a button. Four of those in a stack, each saying "GST
 * Verified" once as its timing and again as its badge, is what a page looks
 * like when every field on the record has been given its own chrome.
 *
 * Now a list item is a list item — mark, title, one meta line, chevron — and
 * only the featured card carries any weight. One type family throughout
 * (several labels had been rendering in the system font because they set a
 * weight without a face), one edge treatment per surface (a hairline border, or
 * a shadow on the single elevated card, never both), and uppercase eyebrows in
 * exactly one style.
 */
import { Image } from "expo-image";
import type { ComponentProps } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { LinearGradient } from "expo-linear-gradient";
import {
  MapPin,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Search,
  XCircle,
  ArrowRight,
  GraduationCap,
  Clock,
} from "@/components/ui/app-icon";
import {
  SceneIcon,
  type ExploreIllustrationId,
} from "@/components/ui/explore-illustrations";
import { SpringPress } from "@/components/ui/tint-icon";
import { SectionIconTile, exploreHue, type SectionIconId } from "@/components/ui/section-icons";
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
import { fetchUpcomingEvents } from "@/lib/feed";
import type { FeedEvent } from "@/lib/types";
import {
  fetchPublishedCourses,
  type LmsCourseShell,
  courseAudienceLabel,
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
/** Course rail card width; the rail snaps to it. */
const COURSE_W = 200;


type Destination = {
  id: string;
  href: string;
  title: string;
  hint: string;
  illustrationId: ExploreIllustrationId;
  /** The coloured badge. Each section owns one colour and one concrete object. */
  iconId: SectionIconId;
};

const ALL_DESTINATIONS: Destination[] = [
  {
    id: "directory",
    href: "/directory",
    title: "Directory",
    hint: "Find verified suppliers & services",
    illustrationId: "directory",
    iconId: "directory",
  },
  {
    id: "communities",
    href: "/communities",
    title: "Community",
    hint: "Meet industry peers & grow",
    illustrationId: "communities",
    iconId: "community",
  },
  {
    id: "channels",
    href: "/channels",
    title: "Channels",
    hint: "Level groups & announcements",
    illustrationId: "channels",
    iconId: "channels",
  },
  {
    id: "events",
    href: "/events",
    title: "Events",
    hint: "Meetups, expos & networking",
    illustrationId: "events",
    iconId: "events",
  },
  {
    id: "ai",
    href: "/ai",
    title: "Unik AI",
    hint: "Smart assistant & business ideas",
    illustrationId: "ai",
    iconId: "ai",
  },
  {
    id: "learning",
    href: "/learning",
    title: "Learning",
    hint: "Practical courses for growth",
    illustrationId: "learning",
    iconId: "learning",
  },
  {
    id: "leaderboard",
    href: "/leaderboard",
    title: "Leaderboard",
    hint: "Your rank, points and standing",
    illustrationId: "leaderboard",
    iconId: "leaderboard",
  },
  {
    id: "refer",
    href: "/refer",
    title: "Affiliate",
    hint: "Promote and earn commission",
    illustrationId: "refer",
    iconId: "affiliate",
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

type LiveKind = "business" | "event";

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

function scoreOverlap(hay: string, city: string, cat: string): number {
  let n = 0;
  const h = hay.toLowerCase();
  if (city && (firstToken(hay) === city || h.includes(city))) n += 6;
  if (cat && h.includes(cat)) n += 5;
  return n;
}

function buildLiveItems(
  businesses: DirectoryBusiness[],
  events: FeedEvent[],
  mine: DirectoryBusiness | null,
  profileCity: string | undefined,
  selfId: string | null,
): LiveItem[] {
  const city = firstToken(mine?.city) || firstToken(profileCity);
  const cat = firstToken(mine?.category) || firstToken(mine?.industry);

  const bizItems = businesses
    .filter((b) => !b.isOwn && b.id !== mine?.id)
    .sort((a, b) => {
      const as =
        scoreOverlap(`${a.city} ${a.category} ${a.industry ?? ""}`, city, cat) +
        (a.gst || a.verified ? 3 : 0);
      const bs =
        scoreOverlap(`${b.city} ${b.category} ${b.industry ?? ""}`, city, cat) +
        (b.gst || b.verified ? 3 : 0);
      return bs - as;
    })
    .slice(0, 4)
    .map((b) => ({
      id: `biz-${b.id}`,
      kind: "business" as const,
      title: b.name,
      category: b.category || b.industry || "",
      city: b.city || "",
      /* One trust word, said once. It used to be the "timing" AND the badge,
         so every card told you a business was verified twice. */
      timing: b.gst ? "GST verified" : b.verified ? "Verified" : "",
      badge: "",
      cta: "View profile",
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
          category: eventPick.mode === "online" ? "Online" : "In person",
          city: eventPick.city || "",
          timing: eventPick.starts_at ? `${longDate(eventPick.starts_at)} · ${shortTime(eventPick.starts_at)}` : "Upcoming",
          badge: eventPick.attendee_count ? `${eventPick.attendee_count} going` : "",
          cta: "View event",
          href: eventHref(eventPick),
          imageUrl: eventPick.cover_url,
          illustrationId: "event-live" as const,
        },
      ]
    : [];

  return [...eventItems, ...bizItems].slice(0, 4);
}

function buildNudge(mine: DirectoryBusiness | null): DeskNudge | null {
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
      title: "Add GST so people can trust you",
      hint: "GST on your profile is the fastest trust signal",
      href: `/businesses/${businessPathSlug(mine)}/settings`,
    };
  }
  return {
    id: "first-catalogue-item",
    title: "Add to your catalogue",
    hint: "A photo and a name is enough for people to see what you sell",
    href: `/businesses/${businessPathSlug(mine)}/settings`,
  };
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
  const { colors, isDark } = useTheme();
  const t = useT();
  const s = useStyles();
  const { width: winW } = useWindowDimensions();
  const marketSearch = useExploreHasSearch();
  const [query, setQuery] = useState("");
  const [showMore, setShowMore] = useState(false);

  const tileW = Math.floor((winW - PAD * 2 - GRID_GAP * 2) / 3);
  const tileH = Math.round(tileW * 1.05);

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
      void liveSearch(term, { selfId, limitPerKind: 8, communities: surfaces.communities }).then((r) => {
        if (!alive) return;
        setResults(r);
        setSearchLoading(false);
      });
    }, 260);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [query, selfId, surfaces.communities]);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      fetchDirectoryBusinesses().catch(() => [] as DirectoryBusiness[]),
      fetchUpcomingEvents(8).catch(() => [] as FeedEvent[]),
      fetchPublishedCourses().catch(() => [] as LmsCourseShell[]),
    ]).then(([businesses, events, lmsCourses]) => {
      if (!alive) return;
      const own = businesses.find((b) => b.isOwn) ?? null;
      setMine(own);
      setLiveItems(buildLiveItems(businesses, events, own, me?.city, selfId));
      setCourses(lmsCourses.slice(0, 8));
      setNudge(buildNudge(own));
      setDeskReady(true);
    });
    return () => {
      alive = false;
    };
  }, [me?.city, selfId]);

  const localizedTiles: Destination[] = useMemo(() => {
    return ALL_DESTINATIONS.filter((d) => {
      if (d.id === "learning" && !surfaces.learning) return false;
      if (d.id === "communities" && !surfaces.communities) return false;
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

  const leadItem: LiveItem | null = liveItems[0] ?? null;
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
        <Text style={s.heroTitle} numberOfLines={1}>
          {heroTitle}
        </Text>
        <Touchable
          onPress={() => {
            if (cityLine) go("/directory");
            else go(mine ? "/(tabs)/profile" : "/businesses/new");
          }}
          accessibilityRole="button"
          accessibilityLabel={locationLabel || t("Set your location")}
          style={s.locationPill}
        >
          <MapPin size={12} color={colors.blue} strokeWidth={2.2} />
          <Text style={s.locationText} numberOfLines={1}>
            {locationLabel || t("Set your location")}
          </Text>
          <ChevronDown size={11} color={colors.muted3} strokeWidth={2.4} />
        </Touchable>

        {marketSearch ? (
          <View style={s.searchShell}>
            <Search size={16} color={colors.muted3} strokeWidth={2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("Search businesses, people, events or a city")}
              placeholderTextColor={colors.muted3}
              keyboardAppearance={isDark ? "dark" : "light"}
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
                <XCircle size={17} color={colors.muted3} strokeWidth={2} />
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
          {/* 3×3 Symmetric Service Tiles Grid */}
          <Animated.View
            entering={FadeInDown.delay(40).duration(240)}
            layout={LinearTransition}
            style={s.gridSection}
          >
            <View style={s.grid}>
              {visibleTiles.map((tile, i) => (
                <Animated.View
                  key={tile.id}
                  entering={FadeInDown.delay(40 + i * 28).duration(280)}
                >
                  <CategoryTile
                    tile={tile}
                    width={tileW}
                    height={tileH}
                    onPress={() => go(tile.href)}
                  />
                </Animated.View>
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
                  {showMore ? t("Show less") : `${t("Explore all")} ${localizedTiles.length} ${t("services")}`}
                </Text>
                {showMore ? (
                  <ChevronUp size={13} color={colors.muted} strokeWidth={2.4} />
                ) : (
                  <ChevronDown size={13} color={colors.muted} strokeWidth={2.4} />
                )}
              </Touchable>
            ) : null}
          </Animated.View>

          {/* One thing worth your attention, then the rest as a list. */}
          {deskReady && leadItem ? (
            <Animated.View entering={FadeInDown.delay(80).duration(240)} style={s.section}>
              <FeaturedCard item={leadItem} onOpen={() => go(leadItem.href)} />
            </Animated.View>
          ) : null}

          {deskReady && stripItems.length > 0 ? (
            <Animated.View entering={FadeInDown.delay(110).duration(240)} style={s.section}>
              <SectionHeader
                title={t("Happening now")}
                actionLabel={t("See all")}
                onAction={() => go("/directory")}
              />
              <View style={s.listCard}>
                {stripItems.map((item, i) => (
                  <LiveListRow
                    key={item.id}
                    item={item}
                    last={i === stripItems.length - 1}
                    onOpen={() => go(item.href)}
                  />
                ))}
              </View>
            </Animated.View>
          ) : null}

          {deskReady && courses.length > 0 ? (
            <Animated.View entering={FadeInDown.delay(125).duration(240)} style={s.railSection}>
              <View style={s.railHead}>
                <SectionHeader
                  title={t("Learn & grow")}
                  actionLabel={t("See all")}
                  onAction={() => go("/learning")}
                />
              </View>
              <Animated.ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.coursesScroll}
                decelerationRate="fast"
                snapToInterval={COURSE_W + GRID_GAP}
                snapToAlignment="start"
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

          {nudge ? (
            <Animated.View entering={FadeInDown.delay(140).duration(240)} style={s.nudgeWrap}>
              <SpringPress
                onPress={() => go(nudge.href)}
                scaleTo={0.985}
                style={s.nudge}
                accessibilityLabel={`${t(nudge.title)}. ${t(nudge.hint)}`}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.eyebrow}>{t("Next step")}</Text>
                  <Text style={s.nudgeTitle} numberOfLines={1}>{t(nudge.title)}</Text>
                  <Text style={s.nudgeHint} numberOfLines={2}>{t(nudge.hint)}</Text>
                </View>
                <View style={s.nudgeArrow}>
                  <ArrowRight size={15} color={colors.white} strokeWidth={2.4} />
                </View>
              </SpringPress>
            </Animated.View>
          ) : null}
        </>
      )}
    </Animated.ScrollView>
  );
}

const TILE_SPRING = { damping: 18, stiffness: 400, mass: 0.5 };

/** Title on the left, one optional text action on the right. Every section
    uses this, so no section can grow a subtitle the others do not have. */
function SectionHeader({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.sectionHead}>
      <View style={s.sectionTitleRow}>
        <View style={[s.sectionAccent, { backgroundColor: colors.blue }]} />
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      {actionLabel && onAction ? (
        <Touchable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={s.seeAll}
          hitSlop={8}
        >
          <Text style={s.seeAllText}>{actionLabel}</Text>
          <ChevronRight size={14} color={colors.blue} strokeWidth={2.4} />
        </Touchable>
      ) : null}
    </View>
  );
}

/**
 * A door out of Explore.
 *
 * One spring on one value. The previous press ran a scale on the tile plus a
 * squash-then-bounce sequence on the icon, three shared values per tile with
 * eight tiles on screen — and the bounce on a 52px icon read as a stutter more
 * often than as delight. The tint change on press-in is what tells the finger
 * it landed.
 */
function CategoryTile({
  tile,
  width,
  height,
  onPress,
}: {
  tile: Destination;
  width: number;
  height: number;
  onPress: () => void;
}) {
  const s = useStyles();
  const { colors, isDark } = useTheme();
  const reduced = useReducedMotion();
  const [held, setHeld] = useState(false);
  const scale = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const down = () => {
    haptic("selection");
    setHeld(true);
    scale.value = reduced ? 0.97 : withSpring(0.95, TILE_SPRING);
  };
  const up = () => {
    setHeld(false);
    scale.value = withSpring(1, TILE_SPRING);
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={down}
      onPressOut={up}
      accessibilityRole="button"
      accessibilityLabel={`${tile.title}. ${tile.hint}`}
      android_ripple={null}
      style={{ width, height }}
    >
      <Animated.View style={[s.tile, { width, height }, motion]}>
        <View pointerEvents="none" style={[s.tileWash, { backgroundColor: exploreHue(tile.iconId, colors.card, isDark).well }]} />
        <SectionIconTile id={tile.iconId} size={52} radius={17} pressed={held} variant="gradient" />
        <Text style={s.tileLabel} numberOfLines={1}>
          {tile.title}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Clean mark for Happening now — never a cropped/brushed business logo. */
function LiveMark({ item, size }: { item: LiveItem; size: number }) {
  if (item.kind === "event" && item.imageUrl) {
    return (
      <Image
        source={{ uri: item.imageUrl }}
        style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}
        contentFit="cover"
        transition={140}
        cachePolicy="memory-disk"
        recyclingKey={item.imageUrl}
      />
    );
  }
  return (
    <SectionIconTile
      id={item.kind === "event" ? "events" : "directory"}
      size={size}
      radius={Math.round(size * 0.28)}
    />
  );
}

/** "GST verified · Textiles · Surat" — the facts, once, in one line. */
function metaLine(item: LiveItem): string {
  return [item.timing, item.category, item.city].filter(Boolean).join(" · ");
}

/**
 * The one card on the page that carries weight.
 *
 * An event with a cover gets the cover, because a photo of the venue is the
 * most honest thing the page can show about it. Everything else is a row with
 * a mark — never a cropped business logo stretched into a banner.
 */
function FeaturedCard({ item, onOpen }: { item: LiveItem; onOpen: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  const t = useT();
  const cover = item.kind === "event" && item.imageUrl ? item.imageUrl : null;
  const kindLabel = item.kind === "event" ? t("Upcoming event") : t("Business to know");

  return (
    <SpringPress
      onPress={onOpen}
      scaleTo={0.985}
      style={s.featured}
      accessibilityLabel={`${kindLabel}: ${item.title}. ${metaLine(item)}`}
    >
      {cover ? (
        <View style={s.featuredCover}>
          <Image
            source={{ uri: cover }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={160}
            cachePolicy="memory-disk"
            recyclingKey={cover}
          />
          <LinearGradient
            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.62)"]}
            locations={[0.35, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.featuredCoverText}>
            <Text style={s.featuredCoverEyebrow}>{kindLabel}</Text>
            <Text style={s.featuredCoverTitle} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={s.featuredBody}>
        {!cover ? <LiveMark item={item} size={46} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {!cover ? (
            <>
              <Text style={s.eyebrow}>{kindLabel}</Text>
              <Text style={s.featuredTitle} numberOfLines={2}>
                {item.title}
              </Text>
            </>
          ) : null}
          <Text style={s.metaText} numberOfLines={1}>
            {metaLine(item) || (item.kind === "event" ? t("Upcoming") : t("Member business"))}
            {item.badge ? `  ·  ${item.badge}` : ""}
          </Text>
        </View>
        <ChevronRight size={16} color={colors.muted3} strokeWidth={2.2} />
      </View>
    </SpringPress>
  );
}

/** A row in "Happening now". A list item, so it looks like one. */
function LiveListRow({
  item,
  last,
  onOpen,
}: {
  item: LiveItem;
  last: boolean;
  onOpen: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <SpringPress
      onPress={onOpen}
      scaleTo={0.985}
      hapticKind="selection"
      style={s.rowPress}
      accessibilityLabel={`${item.title}. ${metaLine(item)}`}
    >
      <View style={[s.row, !last && s.rowBorder]}>
        <LiveMark item={item} size={40} />
        <View style={s.rowBody}>
          <Text style={s.rowTitle} numberOfLines={1}>
            {item.title}
          </Text>
          {metaLine(item) ? (
            <Text style={s.rowHint} numberOfLines={1}>
              {metaLine(item)}
            </Text>
          ) : null}
        </View>
        {item.badge ? (
          <Text style={s.rowTrail} numberOfLines={1}>
            {item.badge}
          </Text>
        ) : null}
        <ChevronRight size={16} color={colors.muted3} strokeWidth={2.2} />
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

  /* Only a course narrowed to particular levels earns a badge. The old one
     said "FREE" on almost every card, which is a word doing no work — every
     course is free now. "SIP only" is worth the pixels; "open to all" is not. */
  const audienceLabel = course.audience.all ? null : courseAudienceLabel(course).toUpperCase();

  return (
    <SpringPress
      onPress={onOpen}
      scaleTo={0.97}
      style={s.courseCard}
      accessibilityLabel={`${course.title}. ${course.mentorName || "Uniklife"}`}
    >
      <View style={s.courseCoverWrap}>
        {course.coverUrl ? (
          <Image
            source={{ uri: course.coverUrl }}
            style={s.courseCover}
            contentFit="cover"
            transition={140}
            cachePolicy="memory-disk"
            recyclingKey={course.coverUrl}
          />
        ) : (
          <LinearGradient
            colors={isDark ? [colors.card2, colors.bg] : [colors.blueSoft, colors.card2]}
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
        {audienceLabel ? (
          <View style={[s.coursePlanBadge, { backgroundColor: colors.card }]}>
            <Text style={[s.coursePlanText, { color: colors.blue }]}>{audienceLabel}</Text>
          </View>
        ) : null}
      </View>

      <View style={s.courseBody}>
        {course.category ? (
          <Text style={s.eyebrow} numberOfLines={1}>
            {course.category}
          </Text>
        ) : null}
        <Text style={s.courseTitle} numberOfLines={2}>
          {course.title}
        </Text>
        {/* One line, not a bordered footer that was empty for most courses. */}
        <Text style={s.metaText} numberOfLines={1}>
          {[
            course.mentorName ? `by ${course.mentorName}` : "Uniklife Academy",
            course.learnerCount
              ? `${course.learnerCount > 999 ? `${(course.learnerCount / 1000).toFixed(1)}k` : course.learnerCount} learners`
              : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
    </SpringPress>
  );
}

function searchKindToIllustration(kind: SearchHit["kind"]): ExploreIllustrationId {
  switch (kind) {
    case "business":
      return "directory";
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
        </View>

        {loading && total === 0 ? (
          <View style={s.searchLoading}>
            <ActivityIndicator color={colors.blue} size="small" />
            <Text style={s.searchLoadingText}>{t("Searching everything…")}</Text>
          </View>
        ) : showEmpty ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{t("No results for \"{q}\"").replace("{q}", query)}</Text>
            <Text style={s.emptyCopy}>
              {t("Try a business category (e.g. \"textiles\"), a supplier name, or a city like \"Surat\".")}
            </Text>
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
  const { colors } = useTheme();
  return (
    <SpringPress
      onPress={() => router.push(dest.href as never)}
      scaleTo={0.985}
      hapticKind="medium"
      style={s.rowPress}
      accessibilityLabel={`${dest.title}. ${dest.hint}`}
    >
      <View style={[s.row, !last && s.rowBorder]}>
        <SectionIconTile id={dest.iconId} size={42} radius={13} />
        <View style={s.rowBody}>
          <Text style={s.rowTitle} numberOfLines={1}>
            {dest.title}
          </Text>
          <Text style={s.rowHint} numberOfLines={2}>
            {dest.hint}
          </Text>
        </View>
        <ChevronRight size={16} color={colors.muted3} strokeWidth={2.2} />
      </View>
    </SpringPress>
  );
}

function SearchHitRow({ hit, last }: { hit: SearchHit; last?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <SpringPress
      onPress={() => router.push(hit.href as never)}
      scaleTo={0.985}
      hapticKind="medium"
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
          <SceneIcon id={searchKindToIllustration(hit.kind)} size={44} />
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
        <ChevronRight size={16} color={colors.muted3} strokeWidth={2.2} />
      </View>
    </SpringPress>
  );
}

const useStyles = createThemedStyles((c) => ({
  /* One uppercase label style for the whole page. Face set explicitly: a
     weight alone falls back to the system font, which is how half the pills
     on this screen had been rendering outside Inter. */
  eyebrow: {
    fontSize: 10.5,
    lineHeight: 14,
    fontFamily: FONT.semibold,
    letterSpacing: 0.7,
    textTransform: "uppercase" as const,
    color: c.muted3,
  },
  /* The one-line facts under a title. */
  metaText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: FONT.regular,
    color: c.muted,
    marginTop: 3,
  },

  hero: {
    paddingHorizontal: PAD,
    paddingTop: 4,
    paddingBottom: 2,
  },
  heroTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FONT.bold,
    color: c.text,
    letterSpacing: -0.5,
  },
  locationPill: {
    marginTop: 6,
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingLeft: 8,
    paddingRight: 7,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  locationText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: FONT.medium,
    color: c.text,
    maxWidth: 200,
  },
  searchShell: {
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 13,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
  },
  searchInput: {
    ...TEXT.body,
    flex: 1,
    fontSize: 13.5,
    color: c.text,
    paddingVertical: 9,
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
  tileWash: {
    position: "absolute" as const,
    top: -30,
    right: -30,
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  sectionTitleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    flexShrink: 1,
  },
  sectionAccent: {
    width: 4,
    height: 16,
    borderRadius: 2,
  },
  tile: {
    paddingTop: 14,
    paddingBottom: 11,
    paddingHorizontal: 4,
    overflow: "hidden" as const,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 9,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  tileLabel: {
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.1,
    textAlign: "center" as const,
    paddingHorizontal: 2,
  },
  moreToggleBtn: {
    marginTop: 10,
    alignSelf: "center" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  moreToggleText: {
    fontSize: 12.5,
    fontFamily: FONT.medium,
    color: c.muted,
  },

  featured: {
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    overflow: "hidden" as const,
    /* The single elevated surface on the page: a shadow and no border. Every
       other card is a hairline border and no shadow. */
    boxShadow: shadow(0, 6, 18, "#000", 0.06),
  },
  featuredCover: {
    height: 150,
    backgroundColor: c.card2,
    justifyContent: "flex-end" as const,
  },
  featuredCoverText: {
    padding: 14,
    gap: 3,
  },
  featuredCoverEyebrow: {
    fontSize: 10.5,
    lineHeight: 14,
    fontFamily: FONT.semibold,
    letterSpacing: 0.7,
    textTransform: "uppercase" as const,
    color: "rgba(255,255,255,0.82)",
  },
  featuredCoverTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontFamily: FONT.semibold,
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  featuredBody: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
  },
  featuredTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.2,
    marginTop: 2,
  },
  seeAll: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 1,
  },
  seeAllText: {
    fontSize: 12.5,
    fontFamily: FONT.medium,
    color: c.blue,
  },
  rowTrail: {
    fontSize: 11.5,
    fontFamily: FONT.medium,
    color: c.muted3,
    maxWidth: 88,
  },

  /* Horizontal rails: the header is inset, the scroller bleeds to the edge. */
  railSection: {
    marginTop: GAP.section,
  },
  railHead: {
    paddingHorizontal: PAD,
  },
  coursesScroll: {
    gap: GRID_GAP,
    paddingHorizontal: PAD,
    paddingBottom: 2,
  },
  courseCard: {
    width: COURSE_W,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    overflow: "hidden" as const,
  },
  courseCoverWrap: {
    width: "100%",
    height: 104,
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
  },
  coursePlanText: {
    fontSize: 10,
    lineHeight: 13,
    fontFamily: FONT.semibold,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
  },
  courseBody: {
    padding: 12,
    gap: 2,
  },
  courseTitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.15,
    minHeight: 36,
  },

  section: {
    marginTop: GAP.section,
    paddingHorizontal: PAD,
  },
  sectionHead: {
    marginBottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.3,
  },
  listCard: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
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
    paddingVertical: 11,
    minHeight: 62,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.hairline,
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
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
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

  nudgeWrap: {
    marginTop: GAP.section,
    marginHorizontal: PAD,
    marginBottom: 8,
  },
  nudge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  nudgeArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blue,
  },
  nudgeTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.15,
    marginTop: 2,
  },
  nudgeHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: FONT.regular,
    marginTop: 1,
    color: c.muted,
  },
}));
