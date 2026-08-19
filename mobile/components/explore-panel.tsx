/**
 * Explore — business operating desk on Home's left capsule.
 *
 * Signature: owner greeting · search · three jobs with rich illustrative badges ·
 * live network strip · visually intuitive shortcuts · next-step nudge.
 *
 * THE LAYOUT RULES THIS SCREEN OBEYS
 *
 * Everything visual here comes from `lib/design` rather than local numbers. The
 * screen used to carry twelve different font sizes and five different horizontal
 * margins, which is why it read as busy rather than dense: no two things lined up,
 * and weight 800/900 on nearly every line meant nothing led. Now:
 *
 *   · One text margin — LIST.padH — shared by the hero, every section heading,
 *     the rail's first card, the grid and the nudge. Text lines up top to bottom.
 *   · Two vertical gaps — GAP.label between a heading and what it introduces,
 *     GAP.section between sections. Nothing in between, so "new idea" is legible.
 *   · Three type sizes from TYPE, with hierarchy carried by size and colour.
 *
 * The one deliberate exception is STAMP (see below).
 */
import { Image } from "expo-image";
import type { ComponentProps } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  FadeInDown,
  LinearTransition,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import {
  IllustrativeIconBadge,
  ILLUSTRATION_CONFIG,
  type ExploreIllustrationId,
} from "@/components/ui/explore-illustrations";
import { SpringPress } from "@/components/ui/tint-icon";
import { router } from "expo-router";
import { FreeAccessBanner } from "@/components/free-access-banner";
import { createThemedStyles } from "@/lib/themed-styles";
import { FONT, GAP, LINE, LIST, TEXT, TYPE } from "@/lib/design";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { haptic } from "@/lib/haptics";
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
  liveSearch,
  SEARCH_GROUP_LABEL,
  SEARCH_GROUP_ORDER,
  SEARCH_KIND_GATE,
  type SearchHit,
  type SearchResults,
} from "@/lib/search";

/**
 * The one size outside the blueprint's three, and the reason it exists.
 *
 * A stamp is not text — it is a mark on an object, like "VERIFIED GST" on a card
 * or "RFQ" on a rail tile. At TYPE.body it stops being a mark and competes with
 * the title it is stamping; below 10 it stops being readable. So the system gets
 * exactly ONE micro size, used for every stamp on the screen and nothing else.
 * The previous code had four (9, 8.5, 8 and 10), which is how a screen ends up
 * looking assembled.
 */
const STAMP = {
  size: 10,
  line: 13,
  tracking: 0.5,
} as const;

/** The shared text margin. Every heading, row and card edge sits on this line. */
const PAD = LIST.padH;

type Destination = {
  id: string;
  href: string;
  title: string;
  hint: string;
  illustrationId: ExploreIllustrationId;
  badgeTag: string;
};

const DESTINATIONS: Destination[] = [
  {
    id: "marketplace",
    href: "/marketplace",
    title: "Marketplace",
    hint: "Buy, sell products & requirements",
    illustrationId: "marketplace",
    badgeTag: "B2B SHOP",
  },
  {
    id: "directory",
    href: "/directory",
    title: "Directory",
    hint: "Find verified suppliers & services",
    illustrationId: "directory",
    badgeTag: "VERIFIED",
  },
  {
    id: "communities",
    href: "/(tabs)/clubs",
    title: "Clubs",
    hint: "Meet industry peers & grow",
    illustrationId: "communities",
    badgeTag: "NETWORKS",
  },
  {
    id: "events",
    href: "/events",
    title: "Events",
    hint: "Meetups, expos & networking",
    illustrationId: "events",
    badgeTag: "MEETUPS",
  },
  {
    id: "ai",
    href: "/ai",
    title: "Unik AI",
    hint: "Smart assistant & business ideas",
    illustrationId: "ai",
    badgeTag: "SMART AI",
  },
  {
    id: "learning",
    href: "/learning",
    title: "Learning",
    hint: "Practical courses for growth",
    illustrationId: "learning",
    badgeTag: "COURSES",
  },
  {
    id: "leaderboard",
    href: "/leaderboard",
    title: "Reputation",
    hint: "Rank, points & community trust",
    illustrationId: "leaderboard",
    badgeTag: "RANKS",
  },
  {
    id: "refer",
    href: "/refer",
    title: "Invite",
    hint: "Invite partners & unlock rewards",
    illustrationId: "refer",
    badgeTag: "EARN",
  },
];

/** The accent a tile borrows from its own illustration, so stamp matches icon. */
function accentFor(id: ExploreIllustrationId): string {
  const cfg = ILLUSTRATION_CONFIG[id];
  return cfg.badgeColor ?? cfg.gradient[0];
}

/**
 * Whether the Explore pane renders its own search field.
 */
export function useExploreHasSearch(): boolean {
  return useMobileConfig().config.features.marketSearch;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const MOTION_SPRING = { damping: 18, stiffness: 300, mass: 0.55 };

function firstToken(v?: string | null): string {
  return (v || "").toLowerCase().split(/[\s,/·-]+/)[0] || "";
}

function firstName(full?: string | null): string {
  const trimmed = (full || "").trim();
  if (!trimmed) return "";
  return trimmed.split(/\s+/)[0];
}

function greetingWord(hour: number): "Morning" | "Afternoon" | "Evening" {
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  return "Evening";
}

function shortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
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
  meta: string;
  proof: string;
  href: string;
  imageUrl?: string;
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
    .slice(0, 4)
    .map((r) => ({
      id: `rfq-${r.id}`,
      kind: "rfq" as const,
      title: r.title,
      meta: [r.city, r.category].filter(Boolean).join(" · "),
      proof:
        r.quotes > 0
          ? `${r.quotes} quote${r.quotes === 1 ? "" : "s"}`
          : r.budget && r.budget !== "—"
            ? r.budget
            : "Open requirement",
      href: `/rfq/${r.id}`,
    }));

  const bizItems = businesses
    .filter((b) => !b.isOwn && b.id !== mine?.id)
    .sort((a, b) => {
      const as =
        scoreOverlap(`${b.city} ${b.category} ${b.industry ?? ""}`, city, cat) +
        (b.gst || b.verified ? 3 : 0);
      const bs =
        scoreOverlap(`${b.city} ${b.category} ${b.industry ?? ""}`, city, cat) +
        (b.gst || b.verified ? 3 : 0);
      return bs - as;
    })
    .slice(0, rfqItems.length ? 3 : 5)
    .map((b) => ({
      id: `biz-${b.id}`,
      kind: "business" as const,
      title: b.name,
      meta: [b.city, b.category].filter(Boolean).join(" · "),
      proof: b.gst || b.verified ? "GST" : b.city || "Business",
      href: `/business/${businessPathSlug(b)}`,
      imageUrl: b.logoUrl,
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
          meta: [eventPick.city, eventPick.host_name].filter(Boolean).join(" · "),
          proof: shortDate(eventPick.starts_at) || eventPick.mode || "Event",
          href: eventHref(eventPick),
          imageUrl: eventPick.cover_url,
        },
      ]
    : [];

  return [...rfqItems, ...bizItems, ...eventItems];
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
  const listed = products.some(
    (p) => p.businessId && p.businessId === mine.id,
  );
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

type Job = {
  id: string;
  title: string;
  hint: string;
  /** The verb on the primary card's action row. */
  action: string;
  href: string;
  illustrationId: ExploreIllustrationId;
  badgeTag: string;
  primary: boolean;
};

export function ExplorePanel({
  paddingTop,
  paddingBottom,
  onScroll,
  style,
  scrollY,
}: {
  paddingTop: number;
  paddingBottom: number;
  onScroll?: ComponentProps<typeof Animated.ScrollView>["onScroll"];
  style?: StyleProp<ViewStyle>;
  scrollY?: SharedValue<number>;
}) {
  const { colors, isDark } = useTheme();
  const t = useT();
  const s = useStyles();
  const marketSearch = useExploreHasSearch();
  const reduceHeroMotion = useReducedMotion();
  const [query, setQuery] = useState("");

  const heroMotion = useAnimatedStyle(() => {
    const y = scrollY?.value ?? 0;
    if (reduceHeroMotion) return { opacity: 1, transform: [{ translateY: 0 }] };
    return {
      opacity: interpolate(y, [0, 90], [1, 0], "clamp"),
      transform: [{ translateY: interpolate(y, [0, 90], [0, -12], "clamp") }],
    };
  });

  const { session, me } = useSession();
  const selfId = session?.user?.id ?? null;
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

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
    ]).then(([businesses, rfqs, events, products]) => {
      if (!alive) return;
      const own = businesses.find((b) => b.isOwn) ?? null;
      setMine(own);
      setLiveItems(
        buildLiveItems(rfqs, businesses, events, own, me?.city, selfId),
      );
      setNudge(buildNudge(own, products, surfaces.productCreate));
      setDeskReady(true);
    });
    return () => {
      alive = false;
    };
  }, [me?.city, selfId, surfaces.productCreate]);

  const localized = useMemo(
    () =>
      DESTINATIONS.filter((d) => d.id !== "learning" || surfaces.learning).map(
        (d) => ({
          ...d,
          title: t(d.title),
          hint: t(d.hint),
        }),
      ),
    [t, surfaces.learning],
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

  const searching = q.length > 0;
  const givenName = firstName(me?.name);
  const hello = t(greetingWord(new Date().getHours()));
  const heroTitle = givenName ? `${hello}, ${givenName}` : t("Your business desk");
  const tradeLine = mine
    ? [mine.city, mine.category].filter((v) => v && v !== "—").join(" · ")
    : "";

  const jobs = useMemo(() => {
    const list: Job[] = [];

    if (surfaces.requirements) {
      list.push({
        id: "post-requirement",
        title: t("Post a requirement"),
        hint: t("Broadcast what you need to verified sellers"),
        action: t("Broadcast requirement"),
        href: "/create/requirement",
        illustrationId: "post-requirement",
        badgeTag: "FAST MATCH",
        primary: true,
      });
    }

    list.push({
      id: "find-supplier",
      title: t("Find a supplier"),
      hint: t("Verified businesses & GST trust"),
      action: t("Browse the directory"),
      href: "/directory",
      illustrationId: "find-supplier",
      badgeTag: "VERIFIED GST",
      primary: !surfaces.requirements,
    });

    if (surfaces.products) {
      list.push({
        id: "list-sell",
        title: t("List or sell"),
        hint: t("Put catalogue in front of buyers"),
        action: surfaces.productCreate
          ? t("List a product")
          : t("Open the marketplace"),
        href: surfaces.productCreate ? "/create/product" : "/marketplace",
        illustrationId: "list-sell",
        badgeTag: "CATALOGUE",
        primary: false,
      });
    }
    return list;
  }, [surfaces.requirements, surfaces.products, surfaces.productCreate, t]);

  const primaryJob = jobs.find((j) => j.primary) ?? jobs[0];
  const sideJobs = jobs.filter((j) => j.id !== primaryJob?.id);

  return (
    <Animated.ScrollView
      style={style}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop, paddingBottom }}
    >
      <FreeAccessBanner />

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
          style={[s.heroIntro, heroMotion]}
        >
          <View style={s.heroCopy}>
            <Text style={s.heroTitle}>{heroTitle}</Text>
            {mine ? (
              tradeLine ? (
                <Text style={s.heroSub} numberOfLines={2}>
                  {tradeLine}
                </Text>
              ) : null
            ) : (
              <Touchable
                onPress={() => {
                  haptic("selection");
                  router.push("/businesses/new" as never);
                }}
                accessibilityRole="button"
                accessibilityLabel={t("Set up your business so buyers can find you")}
              >
                <Text style={s.heroCta}>
                  {t("Set up your business so buyers can find you")}
                </Text>
              </Touchable>
            )}
          </View>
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
              placeholder={t("Search a supplier, GST name, product, or city")}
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
          {primaryJob ? (
            <Animated.View
              entering={FadeInDown.delay(40).duration(240)}
              layout={LinearTransition}
              style={s.jobsSection}
            >
              <View style={s.jobsRow}>
                <View style={s.jobPrimarySlot}>
                  <JobCard dest={primaryJob} variant="primary" isDark={isDark} />
                </View>
                {sideJobs.length > 0 ? (
                  <View style={s.jobSide}>
                    {sideJobs.map((job) => (
                      <JobCard
                        key={job.id}
                        dest={job}
                        variant="compact"
                        isDark={isDark}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            </Animated.View>
          ) : null}

          {deskReady && liveItems.length > 0 ? (
            <Animated.View
              entering={FadeInDown.delay(80).duration(240)}
              style={s.liveSection}
            >
              <View style={s.liveHead}>
                <Text style={s.sectionTitle}>{t("Live on the network")}</Text>
                <Text style={s.sectionSub}>
                  {t("Open requirements, nearby businesses and events")}
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={s.liveRailScroll}
                contentContainerStyle={s.liveRail}
              >
                {liveItems.map((item) => (
                  <LiveCard key={item.id} item={item} />
                ))}
              </ScrollView>
            </Animated.View>
          ) : null}

          <Animated.View
            entering={FadeInDown.delay(110).duration(240)}
            layout={LinearTransition}
            style={s.section}
          >
            <View style={s.sectionHead}>
              <Text style={s.sectionTitle}>{t("Explore desk")}</Text>
              <Text style={s.sectionSub}>
                {t("Quick access to trade, community, and business tools")}
              </Text>
            </View>
            <View style={s.chipGrid}>
              {localized.map((d) => (
                <ShortcutChip key={d.id} dest={d} isDark={isDark} />
              ))}
            </View>
          </Animated.View>

          {nudge ? (
            <Animated.View
              entering={FadeInDown.delay(140).duration(240)}
              style={s.nudgeWrap}
            >
              <SpringPress
                onPress={() => router.push(nudge.href as never)}
                scaleTo={0.985}
                style={s.nudge}
                accessibilityLabel={`${t(nudge.title)}. ${t(nudge.hint)}`}
              >
                <View style={[s.nudgeIcon, { backgroundColor: colors.blue }]}>
                  <Ionicons name="arrow-forward" size={16} color={colors.white} />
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

/**
 * A job card.
 *
 * The primary card is the screen's one loud object: big illustration, its own
 * stamp, and an action row in the illustration's colour. The compact cards
 * deliberately carry no stamp — when all three were stamped there was no primary,
 * which is the same reason the shortcut chips lost theirs.
 */
function JobCard({
  dest,
  variant,
  isDark,
}: {
  dest: {
    title: string;
    hint: string;
    action?: string;
    href: string;
    illustrationId: ExploreIllustrationId;
    badgeTag?: string;
  };
  variant: "primary" | "compact";
  isDark: boolean;
}) {
  const s = useStyles();
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const primary = variant === "primary";
  const accent = accentFor(dest.illustrationId);
  const motion = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(pressed.value, [0, 1], [1, primary ? 0.97 : 0.98]) },
    ],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={`${dest.title}. ${dest.hint}`}
      onPressIn={() => {
        if (!reduceMotion) pressed.value = withSpring(1, MOTION_SPRING);
      }}
      onPressOut={() => {
        if (!reduceMotion) pressed.value = withSpring(0, MOTION_SPRING);
      }}
      onPress={() => {
        haptic("selection");
        router.push(dest.href as never);
      }}
      style={[primary ? s.jobPrimaryPress : s.jobCompactPress, motion]}
    >
      <View style={primary ? s.jobPrimary : s.jobCompact}>
        {primary ? (
          <>
            <View style={s.jobHeaderRow}>
              <IllustrativeIconBadge
                id={dest.illustrationId}
                size={52}
                isDark={isDark}
                glow
              />
              {dest.badgeTag ? (
                <View
                  style={[
                    s.stampPill,
                    {
                      backgroundColor: accent + (isDark ? "26" : "1A"),
                      borderColor: accent + "40",
                    },
                  ]}
                >
                  <Text style={[s.stampText, { color: accent }]}>
                    {dest.badgeTag}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={s.jobPrimaryCopy}>
              <Text style={s.jobPrimaryTitle} numberOfLines={2}>
                {dest.title}
              </Text>
              <Text style={s.jobPrimaryHint} numberOfLines={2}>
                {dest.hint}
              </Text>
            </View>

            {dest.action ? (
              <View style={s.jobActionRow}>
                <Text style={[s.jobActionText, { color: accent }]} numberOfLines={1}>
                  {dest.action}
                </Text>
                <Ionicons name="arrow-forward" size={13} color={accent} />
              </View>
            ) : null}
          </>
        ) : (
          <>
            <IllustrativeIconBadge
              id={dest.illustrationId}
              size={40}
              isDark={isDark}
              glow={false}
            />
            <View style={s.jobCompactCopy}>
              <Text style={s.jobCompactTitle} numberOfLines={1}>
                {dest.title}
              </Text>
              <Text style={s.jobCompactHint} numberOfLines={2}>
                {dest.hint}
              </Text>
            </View>
          </>
        )}
      </View>
    </AnimatedPressable>
  );
}

/**
 * A shortcut chip.
 *
 * Three across rather than four, and no stamp. Four across left 74dp of width for
 * a label, which forced 11px type and still truncated "Marketplace"; three leaves
 * room for the system's real body size, so every destination reads in full. The
 * illustration is the colour — the badge pill that used to hang off its bottom
 * edge was the eighth identical shout on the screen.
 */
function ShortcutChip({
  dest,
  isDark,
}: {
  dest: Destination;
  isDark: boolean;
}) {
  const s = useStyles();
  return (
    <SpringPress
      onPress={() => router.push(dest.href as never)}
      scaleTo={0.94}
      style={s.chip}
      accessibilityLabel={`${dest.title}. ${dest.hint}`}
    >
      <IllustrativeIconBadge
        id={dest.illustrationId}
        size={44}
        isDark={isDark}
        glow={false}
      />
      <Text style={s.chipLabel} numberOfLines={1}>
        {dest.title}
      </Text>
    </SpringPress>
  );
}

function LiveCard({ item }: { item: LiveItem }) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const t = useT();
  const kindLabel =
    item.kind === "rfq"
      ? t("Requirement")
      : item.kind === "business"
        ? t("Business")
        : t("Event");

  const illustrationId: ExploreIllustrationId =
    item.kind === "rfq"
      ? "rfq-live"
      : item.kind === "business"
        ? "business-live"
        : "event-live";
  const accent = accentFor(illustrationId);

  return (
    <SpringPress
      onPress={() => router.push(item.href as never)}
      scaleTo={0.98}
      style={s.liveCard}
      accessibilityLabel={`${kindLabel}. ${item.title}. ${item.proof}`}
    >
      <View style={s.liveCardTop}>
        {item.imageUrl ? (
          <Image
            source={{ uri: item.imageUrl }}
            style={s.liveThumb}
            contentFit="cover"
            transition={120}
            cachePolicy="memory-disk"
            recyclingKey={item.imageUrl}
          />
        ) : (
          <IllustrativeIconBadge
            id={illustrationId}
            size={36}
            isDark={isDark}
            glow={false}
          />
        )}
        <View style={[s.liveKind, { backgroundColor: colors.card2 }]}>
          <Text style={s.liveKindText}>{kindLabel}</Text>
        </View>
      </View>

      <Text style={s.liveTitle} numberOfLines={2}>
        {item.title}
      </Text>

      <View style={s.liveFoot}>
        <Text style={[s.liveProof, { color: accent }]} numberOfLines={1}>
          {item.proof}
        </Text>
        {item.meta ? (
          <Text style={s.liveMeta} numberOfLines={1}>
            {item.meta}
          </Text>
        ) : null}
      </View>
    </SpringPress>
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
      accessibilityLabel={`${dest.title}. ${dest.hint}`}
    >
      <View style={[s.row, !last && s.rowBorder]}>
        <IllustrativeIconBadge
          id={dest.illustrationId}
          size={40}
          isDark={isDark}
          glow={false}
        />
        <View style={s.rowBody}>
          <Text style={s.rowTitle} numberOfLines={1}>
            {dest.title}
          </Text>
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
              {t("Try a name, business, product, community, event or course.")}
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
  const { colors, isDark } = useTheme();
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
          <IllustrativeIconBadge
            id={searchKindToIllustration(hit.kind)}
            size={40}
            isDark={isDark}
            glow={false}
          />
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

/**
 * Fixed height for the "Live on the network" rail and its cards.
 *
 * A horizontal ScrollView nested inside a vertical one has nothing to measure
 * against: with no height on the rail and none on the card, Android resolved the
 * rail to zero height. The cards still painted — outside the parent's bounds —
 * so the "Explore desk" section below drew on top of them, and the two headings,
 * subtitles and the tile grid all overlapped. Fixing the visible symptom (the
 * text) would not have helped; the measurement is the bug.
 *
 * Derived from the card's own box rather than eyeballed. Three children now, so
 * two gaps — proof and meta share one footer line where they used to take two,
 * which is what pays for the larger body type without growing the rail:
 *   padding 14 + 14                        = 28
 *   thumbnail row                          = 36
 *   title 2 lines x LINE.body (20)         = 40
 *   footer 1 line x LINE.body (20)         = 20
 *   2 gaps of 8 between three children     = 16
 *                                           --- 140
 * The text styles below carry explicit lineHeight for exactly this reason — the
 * arithmetic only holds if the font cannot pick its own.
 */
const LIVE_CARD_H = 140;

const useStyles = createThemedStyles((c) => ({
  hero: {
    paddingHorizontal: PAD,
    paddingTop: 8,
    paddingBottom: 4,
  },
  heroIntro: {
    gap: 10,
  },
  heroCopy: { minWidth: 0 },
  heroTitle: {
    ...TEXT.title,
    fontFamily: FONT.bold,
    color: c.text,
    letterSpacing: -0.4,
  },
  heroSub: {
    ...TEXT.body,
    marginTop: 4,
    color: c.muted,
    maxWidth: 340,
  },
  heroCta: {
    ...TEXT.rowTitle,
    marginTop: 4,
    color: c.blue,
    maxWidth: 340,
  },
  searchShell: {
    marginTop: GAP.label,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 4, 12, "#000", 0.06),
  },
  searchInput: {
    ...TEXT.body,
    flex: 1,
    color: c.text,
    paddingVertical: 12,
  },

  /* ---- Stamps ---------------------------------------------------------- */

  stampPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stampText: {
    fontSize: STAMP.size,
    lineHeight: STAMP.line,
    fontWeight: "700" as const,
    letterSpacing: STAMP.tracking,
  },

  /* ---- Jobs ------------------------------------------------------------ */

  jobsSection: {
    paddingHorizontal: PAD,
    marginTop: GAP.section,
  },
  jobsRow: {
    flexDirection: "row" as const,
    gap: 10,
    alignItems: "stretch" as const,
  },
  jobPrimarySlot: {
    flex: 1.12,
    minWidth: 0,
  },
  jobSide: {
    flex: 1,
    minWidth: 0,
    gap: 10,
  },
  jobPrimaryPress: { flex: 1 },
  jobCompactPress: { flex: 1 },
  jobPrimary: {
    flex: 1,
    minHeight: 184,
    gap: 12,
    padding: 14,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 5, 14, "#000", 0.045),
    justifyContent: "space-between" as const,
  },
  jobCompact: {
    flex: 1,
    minHeight: 87,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: LIST.iconGap,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  jobHeaderRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    justifyContent: "space-between" as const,
  },
  jobPrimaryCopy: { minWidth: 0 },
  jobPrimaryTitle: {
    ...TEXT.emphasis,
    color: c.text,
    letterSpacing: -0.3,
  },
  jobPrimaryHint: {
    ...TEXT.body,
    marginTop: 2,
    color: c.muted,
  },
  jobActionRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  jobActionText: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontWeight: "500" as const,
    flexShrink: 1,
  },
  jobCompactCopy: { flex: 1, minWidth: 0 },
  jobCompactTitle: {
    ...TEXT.rowTitle,
    color: c.text,
    letterSpacing: -0.2,
  },
  jobCompactHint: {
    fontSize: TYPE.body,
    lineHeight: 17,
    fontWeight: "400" as const,
    marginTop: 1,
    color: c.muted,
  },

  /* ---- Live rail -------------------------------------------------------- */

  liveSection: {
    marginTop: GAP.section,
  },
  liveHead: {
    marginBottom: GAP.label,
    gap: 2,
    paddingHorizontal: PAD,
  },
  /* The rail itself is sized, so the vertical ScrollView has a real height to
     lay out around instead of collapsing it to zero. */
  liveRailScroll: {
    height: LIVE_CARD_H,
    flexGrow: 0,
  },
  liveRail: {
    paddingHorizontal: PAD,
    gap: 10,
    alignItems: "flex-start" as const,
  },
  liveCard: {
    width: 236,
    height: LIVE_CARD_H,
    padding: 14,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 8,
  },
  liveCardTop: {
    height: 36,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  liveThumb: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: c.card2,
  },
  liveKind: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  liveKindText: {
    fontSize: STAMP.size,
    lineHeight: STAMP.line,
    fontWeight: "700" as const,
    letterSpacing: STAMP.tracking,
    color: c.muted,
    textTransform: "uppercase" as const,
  },
  liveTitle: {
    ...TEXT.rowTitle,
    color: c.text,
    letterSpacing: -0.2,
  },
  liveFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  /* The footer holds two competing strings. Meta yields three times as fast as
     proof, so a long budget truncates the city rather than the other way round —
     the proof is the reason the card is worth tapping. */
  liveProof: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontWeight: "500" as const,
    flexShrink: 1,
  },
  liveMeta: {
    ...TEXT.body,
    color: c.muted,
    flexShrink: 3,
    minWidth: 0,
  },

  /* ---- Shortcut grid ---------------------------------------------------- */

  chipGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  /* 30% x 3 + two 10px gaps clears the narrowest phone this app ships to; a
     wider percentage wrapped to two per row there instead of three. */
  chip: {
    width: "30%" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingVertical: 14,
    /* 4, not the 12 a card would normally take: it buys the label the ~88dp it
       needs for "Marketplace" at body size, which is the longest label here and
       the one that decided the whole grid. */
    paddingHorizontal: 4,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipLabel: {
    ...TEXT.rowTitle,
    color: c.text,
    textAlign: "center" as const,
    letterSpacing: -0.1,
  },

  /* ---- Sections & rows -------------------------------------------------- */

  section: {
    marginTop: GAP.section,
    paddingHorizontal: PAD,
  },
  sectionHead: {
    marginBottom: GAP.label,
    gap: 2,
  },
  sectionTitle: {
    ...TEXT.emphasis,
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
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
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.card2,
  },
  rowPress: { width: "100%" },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: LIST.iconGap,
    paddingHorizontal: 14,
    paddingVertical: LIST.padV,
    minHeight: 72,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: {
    ...TEXT.rowTitle,
    color: c.text,
    letterSpacing: -0.2,
  },
  rowHint: {
    ...TEXT.body,
    marginTop: 1,
    color: c.muted,
  },
  rowChevron: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  /* ---- Empty state ------------------------------------------------------ */

  empty: {
    alignItems: "center" as const,
    paddingVertical: 36,
    paddingHorizontal: 24,
    gap: 4,
    backgroundColor: c.card,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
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
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: c.blueSoft,
  },
  emptyBtnText: {
    ...TEXT.rowTitle,
    color: c.blue,
    paddingHorizontal: 4,
  },

  /* ---- Nudge ------------------------------------------------------------ */

  nudgeWrap: {
    marginTop: GAP.section,
    marginHorizontal: PAD,
  },
  nudge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: LIST.iconGap,
    padding: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.blueSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.blue + "22",
  },
  nudgeIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  nudgeTitle: {
    ...TEXT.rowTitle,
    color: c.text,
  },
  nudgeHint: {
    ...TEXT.body,
    marginTop: 1,
    color: c.muted,
  },
}));
