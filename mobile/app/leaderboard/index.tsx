import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  interpolate,
  Extrapolation,
  useAnimatedScrollHandler,
  useAnimatedReaction,
  useAnimatedStyle,
  runOnJS,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import {
  AccentChip,
  GradientHero,
  GradientIcon,
  PremiumCard,
  SectionHeader,
  useVivid,
  type Vivid,
} from "@/components/ui/premium";
import {
  AppIcon,
  Search,
  X,
  Trophy,
} from "@/components/ui/app-icon";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import { Counter, Meter } from "@/components/ui/motion";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { alpha, onColor } from "@/lib/color";
import {
  fanLevel,
  fetchLeaderboard,
  nextMilestone,
  POINT_GUIDE,
  rankLeaders,
  type RankedLeader,
} from "@/lib/leaderboard";
import { profilePath } from "@/lib/profiles";
import { key } from "@/lib/query-cache";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSurfaces } from "@/lib/surfaces";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

type BoardFilter = "all" | "verified" | "community" | "learning";

const FILTERS: { id: BoardFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "verified", label: "Verified" },
  { id: "community", label: "Community" },
  { id: "learning", label: "Learning" },
];

export default function LeaderboardScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const surfaces = useSurfaces();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const visibleFilters = useMemo(
    () =>
      FILTERS.filter(
        (item) =>
          (item.id !== "learning" || surfaces.learning) &&
          (item.id !== "community" || surfaces.communities),
      ),
    [surfaces.learning, surfaces.communities],
  );
  const activeFilter = visibleFilters.some((item) => item.id === filter)
    ? filter
    : "all";

  useEffect(() => {
    if (filter !== activeFilter) setFilter(activeFilter);
  }, [filter, activeFilter]);

  const {
    data: board,
    loading,
    refresh: load,
  } = useCached(key("leaderboard"), fetchLeaderboard, {
    ttl: 120_000,
    persist: true,
  });

  const leaders = board?.leaders ?? [];
  const error = board?.error ?? null;
  const allRanked = useMemo(() => rankLeaders(leaders, ""), [leaders]);

  const filtered = useMemo(() => {
    if (activeFilter === "all") return leaders;
    return leaders.filter((leader) => {
      if (activeFilter === "verified") return leader.verified;
      if (activeFilter === "community") {
        return (
          leader.breakdown.community > 0 ||
          leader.scopes.includes("community")
        );
      }
      if (activeFilter === "learning") {
        return (
          leader.breakdown.learning > 0 ||
          leader.scopes.includes("learning")
        );
      }
      return true;
    });
  }, [activeFilter, leaders]);

  const ranked = useMemo(
    () => rankLeaders(filtered, query),
    [filtered, query],
  );
  const showPodium =
    query.trim().length === 0 && activeFilter === "all" && ranked.length >= 3;
  const fullList = showPodium ? ranked.slice(3) : ranked;
  /* Rendered in steps of 30 inside the ScrollView: the board holds up to 150
     members since the import, and mounting every row (avatar, badges) at once
     was a visible stall on open. Resets when the filter or query changes. */
  const [shownCount, setShownCount] = useState(30);
  useEffect(() => setShownCount(30), [activeFilter, query]);
  const list = fullList.slice(0, shownCount);
  const you =
    myId == null
      ? null
      : allRanked.find((leader) => leader.id === myId) ?? null;

  const stats = useMemo(
    () => ({
      total: leaders.length,
      verified: leaders.filter((leader) => leader.verified).length,
      topRep: allRanked[0]?.reputation ?? 0,
    }),
    [allRanked, leaders],
  );

  const chipStops = useVivid("blue");
  const scrollY = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  /* Sticky "your rank" pill: fades in once the You card has scrolled under
     the header, so your standing stays one glance away down a long board. */
  const [stickyOn, setStickyOn] = useState(false);
  useAnimatedReaction(
    () => scrollY.value > 300,
    (on, prev) => {
      if (on !== prev) runOnJS(setStickyOn)(on);
    },
  );
  const stickyStyle = useAnimatedStyle(() => {
    const p = interpolate(scrollY.value, [260, 320], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: p,
      transform: [{ translateY: reduceMotion ? 0 : (1 - p) * 16 }],
    };
  });
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const headerHeight = glassHeaderHeight(insets.top);

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: headerHeight + 12,
          paddingBottom: 28 + Math.max(insets.bottom, 12),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.gold}
            colors={[colors.gold]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={headerHeight}
          />
        }
      >
        <GradientHero tone="amber" style={s.hero}>
          <View style={s.heroTop}>
            <View style={s.heroBadge}>
              <Trophy size={22} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.heroKicker}>LIVE RANKINGS</Text>
              <Text style={s.heroTitle}>Community leaderboard</Text>
            </View>
          </View>
          <View style={s.heroStats}>
            <StatChip label="Ranked" value={loading && !leaders.length ? null : stats.total} />
            <View style={s.heroDivider} />
            <StatChip label="Verified" value={loading && !leaders.length ? null : stats.verified} />
            <View style={s.heroDivider} />
            <StatChip label="Top score" value={loading && !leaders.length ? null : stats.topRep} />
          </View>
        </GradientHero>

        {you ? (
          <YouCard leader={you} myId={myId} />
        ) : !loading ? (
          <View style={s.climbCard}>
            <GradientIcon name="trending-up" tone="mint" size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.climbTitle}>Climb the board</Text>
              <Text style={s.climbCopy}>
                Build activity — profile, posts, community — to appear on the live leaderboard.
              </Text>
            </View>
          </View>
        ) : null}

        <View style={s.search}>
          <Search size={18} color={colors.muted3} strokeWidth={2.2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search name, business or city"
            placeholderTextColor={colors.muted3}
            style={s.searchInput}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardAppearance={isDark ? "dark" : "light"}
            accessibilityLabel="Search leaderboard"
          />
          {query ? (
            <Touchable
              onPress={() => setQuery("")}
              style={s.clearSearch}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <X size={16} color={colors.muted} strokeWidth={2.4} />
            </Touchable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.filters}
        >
          {visibleFilters.map((item) => {
            const selected = activeFilter === item.id;
            return (
              <Touchable
                key={item.id}
                onPress={() => setFilter(item.id)}
                style={[s.chip, selected && s.chipOn]}
                haptics="selection"
                selected={selected}
                accessibilityLabel={`Show ${item.label} leaderboard`}
              >
                {selected ? (
                  <LinearGradient
                    colors={chipStops}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <Text style={[s.chipText, selected && s.chipTextOn]}>
                  {item.label}
                </Text>
              </Touchable>
            );
          })}
        </ScrollView>

        {loading ? (
          <LoadingBoard />
        ) : error && ranked.length === 0 ? (
          <EmptyBoard
            icon="cloud-offline-outline"
            title="Leaderboard unavailable"
            copy={error}
            actionLabel="Try again"
            onAction={() => void load()}
          />
        ) : ranked.length === 0 ? (
          <EmptyBoard
            icon={query ? "search-outline" : "podium-outline"}
            title={query || activeFilter !== "all" ? "No matches" : "No rankings yet"}
            copy={
              query || activeFilter !== "all"
                ? "Try a different name, city, or filter."
                : "Real profiles with posts, products and trust appear here."
            }
            actionLabel={query || activeFilter !== "all" ? "Reset" : undefined}
            onAction={
              query || activeFilter !== "all"
                ? () => {
                    setQuery("");
                    setFilter("all");
                  }
                : undefined
            }
          />
        ) : (
          <>
            {showPodium ? (
              <Podium
                top={[ranked[0], ranked[1], ranked[2]]}
                myId={myId}
                reduceMotion={reduceMotion}
              />
            ) : null}

            {list.length > 0 ? (
              <View style={s.listBlock}>
                <SectionHeader
                  title={showPodium ? `Rankings · ${fullList.length} more` : "Rankings"}
                />
                <View style={s.rankList}>
                  {list.map((leader, index) => (
                    <StandingRow
                      key={leader.id}
                      leader={leader}
                      index={index}
                      isYou={leader.id === myId}
                      myId={myId}
                      reduceMotion={reduceMotion}
                    />
                  ))}
                </View>
                {fullList.length > list.length ? (
                  <Touchable
                    onPress={() => setShownCount((c) => c + 30)}
                    style={[s.chip, { alignSelf: "center", marginTop: 12 }]}
                    haptics="selection"
                    accessibilityLabel="Show more members"
                  >
                    <Text style={s.chipText}>
                      Show more ({fullList.length - list.length})
                    </Text>
                  </Touchable>
                ) : null}
              </View>
            ) : null}
          </>
        )}

        <View style={s.footnote}>
          <View style={s.liveDot} />
          <Text style={s.footnoteText}>
            Reputation from real business activity — not vanity metrics.
          </Text>
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title="Leaderboard"
        back
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            name="help-circle-outline"
            onPress={() => setGuideOpen(true)}
            label="How reputation works"
          />
        }
      />

      {you ? (
        <Animated.View
          pointerEvents={stickyOn ? "box-none" : "none"}
          style={[
            s.sticky,
            { bottom: Math.max(insets.bottom, 12) + 8 },
            stickyStyle,
          ]}
        >
          <Touchable
            style={s.stickyInner}
            onPress={() =>
              router.push(
                profilePath({ id: you.id, handle: you.handle, selfId: myId }) as never,
              )
            }
            haptics="selection"
            scaleTo={0.97}
            accessibilityLabel={`Your rank ${you.rank}, ${you.reputation} reputation`}
          >
            <LinearGradient
              colors={chipStops}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Text style={s.stickyRank}>#{you.rank}</Text>
            <Avatar name={you.name} uri={you.avatarUrl} size={28} />
            <Text style={s.stickyLabel} numberOfLines={1}>Your rank</Text>
            <Text style={s.stickyRep}>{you.reputation.toLocaleString("en-IN")} rep</Text>
          </Touchable>
        </Animated.View>
      ) : null}

      <PointsGuideSheet
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </View>
  );
}

/** Counter that counts up from 0 on mount (Counter alone starts at its value);
 *  lands straight on the number when the OS asks for reduced motion. */
function CountUp({
  value,
  style,
  delay = 0,
}: {
  value: number;
  style?: StyleProp<TextStyle>;
  delay?: number;
}) {
  const reduceMotion = useReducedMotion();
  const [target, setTarget] = useState(reduceMotion ? value : 0);
  useEffect(() => {
    if (reduceMotion || delay === 0) {
      setTarget(value);
      return;
    }
    const id = setTimeout(() => setTarget(value), delay);
    return () => clearTimeout(id);
  }, [value, delay, reduceMotion]);
  return (
    <Counter
      value={target}
      duration={reduceMotion ? 1 : 800}
      format={(n) => n.toLocaleString("en-IN")}
      style={style}
    />
  );
}

function StatChip({ label, value }: { label: string; value: number | null }) {
  const s = useStyles();
  return (
    <View style={s.statChip}>
      {value == null ? (
        <Text style={s.statValue}>—</Text>
      ) : (
        <CountUp value={value} style={s.statValue} />
      )}
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function YouCard({
  leader,
  myId,
}: {
  leader: RankedLeader;
  myId: string | null;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const level = fanLevel(leader.fans);
  const milestone = nextMilestone(leader.fans);
  const youStops = useVivid("violet");

  return (
    <Touchable
      style={s.youWrap}
      onPress={() =>
        router.push(
          profilePath({
            id: leader.id,
            handle: leader.handle,
            selfId: myId,
          }) as never,
        )
      }
      haptics="selection"
      scaleTo={0.985}
      accessibilityLabel={`Your standing, rank ${leader.rank}, ${leader.reputation} reputation`}
    >
     <PremiumCard style={s.youCard}>
      <View style={s.youTop}>
        <LinearGradient
          colors={youStops}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.youRankCol}
        >
          <Text style={s.youKicker}>You</Text>
          <Text style={s.youRank}>#{leader.rank}</Text>
        </LinearGradient>
        <Avatar name={leader.name} uri={leader.avatarUrl} size={44} />
        <View style={s.youCopy}>
          <View style={s.youNameRow}>
            <Text style={s.youTitle} numberOfLines={1}>
              Your standing
            </Text>
            {leader.verified ? <VerifiedBadge size={13} /> : null}
          </View>
          <Text style={s.youMeta} numberOfLines={1}>
            {[leader.company, leader.city].filter(Boolean).join(" · ") ||
              leader.role ||
              "Uniklife member"}
          </Text>
          <View style={s.youPills}>
            <AccentChip label={level.name} tone="violet" icon="ribbon" />
            <AccentChip label={`${leader.reputation.toLocaleString("en-IN")} rep`} tone="amber" icon="flash" />
          </View>
        </View>
      </View>

      {milestone.next ? (
        <View style={s.youNext}>
          <View style={s.youNextRow}>
            <Text style={s.youNextLabel}>Next level · {milestone.next.name}</Text>
            <Text style={s.youNextRemain}>
              {milestone.remaining.toLocaleString("en-IN")} to go
            </Text>
          </View>
          <Meter
            pct={milestone.progress}
            height={6}
            color={youStops[0]}
            trackColor={colors.card2}
            delay={180}
          />
        </View>
      ) : (
        <Text style={s.youTopLevel}>Top level reached</Text>
      )}
     </PremiumCard>
    </Touchable>
  );
}

function Podium({
  top,
  myId,
  reduceMotion,
}: {
  top: [RankedLeader, RankedLeader, RankedLeader];
  myId: string | null;
  reduceMotion: boolean;
}) {
  const s = useStyles();
  const [first, second, third] = top;
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInUp.duration(360)}
      style={s.podiumWrap}
    >
      <PremiumCard style={s.podium}>
        <PodiumCol leader={second} place={2} myId={myId} />
        <PodiumCol leader={first} place={1} myId={myId} champion />
        <PodiumCol leader={third} place={3} myId={myId} />
      </PremiumCard>
    </Animated.View>
  );
}

/* Medal gradients: gold (amber), silver (neutral), bronze (coral). Silver is a
   fixed pair because the theme has no grey vivid accent. */
const SILVER: [string, string] = ["#CBD5E1", "#64748B"];
const PLACE_TONE: Record<1 | 3, Vivid> = { 1: "amber", 3: "coral" };
const PLACE_HEIGHT: Record<1 | 2 | 3, number> = { 1: 64, 2: 44, 3: 32 };

function PodiumCol({
  leader,
  place,
  myId,
  champion,
}: {
  leader: RankedLeader;
  place: 1 | 2 | 3;
  myId: string | null;
  champion?: boolean;
}) {
  const s = useStyles();
  const vivid = useVivid(place === 2 ? "blue" : PLACE_TONE[place]);
  const stops = place === 2 ? SILVER : vivid;
  const isYou = leader.id === myId;

  return (
    <Touchable
      style={[s.podiumCol, champion && s.podiumColChamp]}
      onPress={() =>
        router.push(
          profilePath({
            id: leader.id,
            handle: leader.handle,
            selfId: myId,
          }) as never,
        )
      }
      scaleTo={0.97}
      haptics="selection"
      accessibilityLabel={`${leader.name}, rank ${place}`}
    >
      {champion ? (
        <Ionicons name="trophy" size={22} color={stops[0]} style={s.crown} />
      ) : null}
      <LinearGradient
        colors={stops}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.podiumRing}
      >
        <View style={s.podiumRingInner}>
          <Avatar
            name={leader.name}
            uri={leader.avatarUrl}
            size={champion ? 68 : 50}
          />
        </View>
        <LinearGradient
          colors={stops}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.placeBadge}
        >
          <Text style={s.placeBadgeText}>{place}</Text>
        </LinearGradient>
      </LinearGradient>
      <View style={s.podiumNameRow}>
        <Text style={[s.podiumName, champion && s.podiumNameChamp]} numberOfLines={1}>
          {isYou ? "You" : leader.name}
        </Text>
        {leader.verified ? <VerifiedBadge size={11} /> : null}
      </View>
      <CountUp
        value={leader.reputation}
        delay={200 + place * 80}
        style={[s.podiumRep, { color: stops[0] }]}
      />
      <LinearGradient
        colors={[alpha(stops[0], 0.28), alpha(stops[1], 0.06)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[s.podiumBase, { height: PLACE_HEIGHT[place] }]}
      >
        <Text style={[s.podiumBaseText, { color: stops[0] }]}>{place}</Text>
      </LinearGradient>
    </Touchable>
  );
}

function StandingRow({
  leader,
  index,
  isYou,
  myId,
  reduceMotion,
}: {
  leader: RankedLeader;
  index: number;
  isYou: boolean;
  myId: string | null;
  reduceMotion: boolean;
}) {
  const s = useStyles();
  const topTen = leader.rank <= 10;
  const topStops = useVivid("amber");

  return (
    <Animated.View
      entering={
        reduceMotion
          ? undefined
          : FadeInDown.delay(Math.min(index * 24, 240)).duration(240)
      }
    >
      <Touchable
        style={[s.rankRow, isYou && s.rankRowYou]}
        onPress={() =>
          router.push(
            profilePath({
              id: leader.id,
              handle: leader.handle,
              selfId: myId,
            }) as never,
          )
        }
        scaleTo={0.985}
        haptics="selection"
        accessibilityLabel={`${leader.name}, rank ${leader.rank}`}
      >
        {topTen ? (
          <LinearGradient
            colors={topStops}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.rankBadge}
          >
            <Text style={[s.rankNumber, { color: "#FFFFFF" }]}>{leader.rank}</Text>
          </LinearGradient>
        ) : (
          <View style={s.rankBadge}>
            <Text style={s.rankNumber}>{leader.rank}</Text>
          </View>
        )}
        <Avatar name={leader.name} uri={leader.avatarUrl} size={40} />
        <View style={s.rankCopy}>
          <View style={s.rankNameRow}>
            <Text style={s.rankName} numberOfLines={1}>
              {isYou ? "You" : leader.name}
            </Text>
            {leader.verified ? <VerifiedBadge size={12} /> : null}
          </View>
          <Text style={s.rankMeta} numberOfLines={1}>
            {[leader.company, leader.city].filter(Boolean).join(" · ") ||
              "Uniklife member"}
          </Text>
        </View>
        <View style={s.rankScore}>
          <Text style={s.rankScoreValue}>
            {leader.reputation.toLocaleString("en-IN")}
          </Text>
          <Text style={s.rankScoreLabel}>REP</Text>
        </View>
      </Touchable>
    </Animated.View>
  );
}

function LoadingBoard() {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.loadingBoard}>
      <ActivityIndicator color={colors.gold} size="small" />
      <Text style={s.loadingText}>Ranking the community…</Text>
    </View>
  );
}

function EmptyBoard({
  icon,
  title,
  copy,
  actionLabel,
  onAction,
}: {
  icon: string;
  title: string;
  copy: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(240)} style={s.empty}>
      <View style={s.emptyIcon}>
        <AppIcon name={icon} size={26} color={colors.blue} strokeWidth={2} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {actionLabel && onAction ? (
        <Touchable style={s.emptyAction} onPress={onAction} haptics="selection">
          <Text style={s.emptyActionText}>{actionLabel}</Text>
        </Touchable>
      ) : null}
    </Animated.View>
  );
}

function PointsGuideSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={s.sheetRoot}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close reputation guide"
        />
        <Animated.View
          entering={FadeInUp.duration(280)}
          style={[
            s.sheet,
            {
              marginBottom: kb,
              paddingBottom: kb > 0 ? 20 : Math.max(insets.bottom, 12) + 8,
            },
          ]}
        >
          <View style={s.sheetGrabber} />
          <View style={s.sheetHeader}>
            <GradientIcon name="sparkles" tone="amber" size={40} />
            <View style={s.sheetHeaderCopy}>
              <Text style={s.sheetTitle}>How your score grows</Text>
              <Text style={s.sheetSubtitle}>
                Real platform activity becomes a balanced business reputation.
              </Text>
            </View>
            <Touchable
              style={s.sheetClose}
              onPress={onClose}
              accessibilityLabel="Close"
            >
              <X size={20} color={colors.text} strokeWidth={2.4} />
            </Touchable>
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.guideList}
          >
            {POINT_GUIDE.map((group, index) => (
              <View key={group.id} style={s.guideGroup}>
                <View
                  style={[
                    s.guideIcon,
                    {
                      backgroundColor: alpha(
                        index % 2 === 0 ? colors.blue : colors.gold,
                        0.12,
                      ),
                    },
                  ]}
                >
                  <AppIcon
                    name={group.icon}
                    size={18}
                    color={index % 2 === 0 ? colors.blue : colors.gold}
                    strokeWidth={2}
                  />
                </View>
                <View style={s.guideCopy}>
                  <Text style={s.guideTitle}>{group.title}</Text>
                  <Text style={s.guideDescription}>{group.description}</Text>
                  {group.actions.map((action) => (
                    <View key={action.label} style={s.guideAction}>
                      <Text style={s.guideActionLabel}>{action.label}</Text>
                      <Text style={s.guideActionPoints}>{action.points}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  hero: { marginHorizontal: 14, padding: 18 },
  heroTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  heroKicker: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 1,
  },
  heroTitle: {
    marginTop: 2,
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800" as const,
  },
  heroStats: {
    marginTop: 16,
    paddingVertical: 10,
    borderRadius: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  heroDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: "stretch" as const,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  statChip: {
    flex: 1,
    alignItems: "center" as const,
  },
  statLabel: {
    marginTop: 1,
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "600" as const,
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  youWrap: { marginHorizontal: 14, marginTop: 12 },
  youCard: {
    padding: 14,
    borderCurve: "continuous" as const,
    borderColor: alpha(c.vividViolet, 0.35),
  },
  youTop: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 10,
  },
  youRankCol: {
    width: 52,
    paddingVertical: 8,
    borderRadius: 14,
    alignItems: "center" as const,
  },
  youKicker: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.6,
    textTransform: "uppercase" as const,
  },
  youRank: {
    marginTop: 1,
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  youCopy: { flex: 1, minWidth: 0 },
  youNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  youTitle: {
    flexShrink: 1,
    color: c.text,
    fontSize: 15,
    fontWeight: "800" as const,
  },
  youMeta: {
    marginTop: 2,
    color: c.muted,
    fontSize: 12,
    fontWeight: "500" as const,
  },
  youPills: {
    marginTop: 8,
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "700" as const,
  },
  youNext: { marginTop: 12 },
  youNextRow: {
    marginBottom: 6,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  youNextLabel: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
    flexShrink: 1,
  },
  youNextRemain: {
    color: c.muted3,
    fontSize: 12,
    fontWeight: "700" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  youTopLevel: {
    marginTop: 10,
    color: c.gold,
    fontSize: 12,
    fontWeight: "700" as const,
  },
  climbCard: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderStyle: "dashed" as const,
    backgroundColor: c.card,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  climbIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  climbTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: "700" as const,
  },
  climbCopy: {
    marginTop: 3,
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  search: {
    marginHorizontal: 14,
    marginTop: 14,
    minHeight: 46,
    paddingHorizontal: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  searchInput: {
    flex: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "500" as const,
    paddingVertical: 10,
  },
  clearSearch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  filters: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 4,
    gap: 8,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    overflow: "hidden" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipOn: {
    borderColor: "transparent",
  },
  chipText: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "700" as const,
  },
  chipTextOn: {
    color: "#FFFFFF",
  },
  podiumWrap: { marginHorizontal: 14, marginTop: 14 },
  podium: {
    paddingHorizontal: 8,
    paddingTop: 18,
    paddingBottom: 0,
    borderRadius: 24,
    overflow: "hidden" as const,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-around" as const,
  },
  podiumCol: {
    flex: 1,
    alignItems: "center" as const,
    minWidth: 0,
    paddingHorizontal: 4,
  },
  podiumColChamp: {},
  crown: { marginBottom: 4 },
  podiumRing: {
    padding: 3,
    borderRadius: 999,
  },
  podiumRingInner: {
    padding: 2,
    borderRadius: 999,
    backgroundColor: c.card,
  },
  podiumNameRow: {
    marginTop: 10,
    maxWidth: "100%",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  podiumBase: {
    marginTop: 8,
    alignSelf: "stretch" as const,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  podiumBaseText: {
    fontSize: 18,
    fontWeight: "900" as const,
    opacity: 0.7,
  },
  placeBadge: {
    position: "absolute" as const,
    bottom: -4,
    alignSelf: "center" as const,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: c.card,
    overflow: "hidden" as const,
  },
  placeBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  podiumName: {
    flexShrink: 1,
    color: c.text,
    fontSize: 12,
    fontWeight: "700" as const,
    textAlign: "center" as const,
    maxWidth: "100%",
  },
  podiumNameChamp: {
    fontSize: 14,
    fontWeight: "800" as const,
  },
  podiumRep: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  listBlock: { marginTop: 20 },
  sticky: {
    position: "absolute" as const,
    left: 14,
    right: 14,
    alignItems: "center" as const,
  },
  stickyInner: {
    minHeight: 46,
    paddingLeft: 14,
    paddingRight: 16,
    borderRadius: 999,
    overflow: "hidden" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    boxShadow: shadow(0, 8, 20, "#000", 0.22),
  },
  stickyRank: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  stickyLabel: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    fontWeight: "700" as const,
  },
  stickyRep: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800" as const,
  },
  listLabel: {
    marginHorizontal: 18,
    marginBottom: 8,
    color: c.muted3,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  rankList: {
    marginHorizontal: 14,
    gap: 8,
  },
  rankRow: {
    minHeight: 64,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rankRowYou: {
    backgroundColor: alpha(c.vividViolet, 0.1),
    borderColor: alpha(c.vividViolet, 0.4),
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    overflow: "hidden" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  rankNumber: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  rankCopy: { flex: 1, minWidth: 0 },
  rankNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  rankName: {
    flexShrink: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "700" as const,
  },
  rankMeta: {
    marginTop: 2,
    color: c.muted,
    fontSize: 12,
  },
  rankScore: { alignItems: "flex-end" as const },
  rankScoreValue: {
    color: c.text,
    fontSize: 15,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  rankScoreLabel: {
    color: c.muted3,
    fontSize: 9,
    fontWeight: "700" as const,
    letterSpacing: 0.4,
  },
  loadingBoard: {
    minHeight: 140,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
  },
  loadingText: { color: c.muted, fontSize: 13 },
  empty: {
    marginHorizontal: 14,
    marginTop: 16,
    padding: 24,
    alignItems: "center" as const,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blueSoft,
  },
  emptyTitle: {
    marginTop: 12,
    color: c.text,
    fontSize: 16,
    fontWeight: "800" as const,
  },
  emptyCopy: {
    marginTop: 6,
    color: c.muted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center" as const,
  },
  emptyAction: {
    marginTop: 14,
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blue,
  },
  emptyActionText: {
    color: onColor(c.blue),
    fontSize: 13,
    fontWeight: "700" as const,
  },
  footnote: {
    marginTop: 20,
    marginHorizontal: 24,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.green,
  },
  footnoteText: {
    flexShrink: 1,
    color: c.muted3,
    fontSize: 12,
    textAlign: "center" as const,
  },
  sheetRoot: {
    flex: 1,
    justifyContent: "flex-end" as const,
    backgroundColor: c.overlay,
  },
  sheet: {
    maxHeight: "86%",
    paddingTop: 8,
    paddingHorizontal: 14,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, -12, 32, "#000", 0.2),
  },
  sheetGrabber: {
    alignSelf: "center" as const,
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
  },
  sheetHeader: {
    paddingVertical: 14,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  sheetIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softGold,
  },
  sheetHeaderCopy: { flex: 1, minWidth: 0 },
  sheetTitle: {
    color: c.text,
    fontSize: 17,
    fontWeight: "800" as const,
  },
  sheetSubtitle: {
    marginTop: 4,
    color: c.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  guideList: { paddingVertical: 12, gap: 14 },
  guideGroup: {
    flexDirection: "row" as const,
    gap: 10,
  },
  guideIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  guideCopy: { flex: 1, minWidth: 0 },
  guideTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: "700" as const,
  },
  guideDescription: {
    marginTop: 2,
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  guideAction: {
    marginTop: 6,
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  guideActionLabel: {
    flex: 1,
    color: c.muted,
    fontSize: 12,
  },
  guideActionPoints: {
    color: c.blue,
    fontSize: 12,
    fontWeight: "700" as const,
  },
}));
