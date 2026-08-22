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
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  ZoomIn,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  Search,
  X,
  Trophy,
  Gift,
  ArrowRight,
  ChevronRight,
  Sparkles,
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
import { alpha, onColor, shade } from "@/lib/color";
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

type BoardFilter =
  | "all"
  | "verified"
  | "marketplace"
  | "community"
  | "learning";

const FILTERS: {
  id: BoardFilter;
  label: string;
  icon: string;
}[] = [
  { id: "all", label: "Overall", icon: "sparkles-outline" },
  { id: "verified", label: "Verified", icon: "shield-checkmark-outline" },
  { id: "marketplace", label: "Marketplace", icon: "storefront-outline" },
  { id: "community", label: "Community", icon: "people-outline" },
  { id: "learning", label: "Learning", icon: "school-outline" },
];

const STRENGTHS: {
  key: keyof RankedLeader["breakdown"];
  label: string;
  icon: string;
}[] = [
  { key: "growth", label: "Growth", icon: "trending-up-outline" },
  { key: "business", label: "Business", icon: "briefcase-outline" },
  { key: "marketplace", label: "Marketplace", icon: "storefront-outline" },
  { key: "community", label: "Community", icon: "people-outline" },
  { key: "trust", label: "Trust", icon: "shield-checkmark-outline" },
  { key: "reviews", label: "Reviews", icon: "star-outline" },
  { key: "learning", label: "Learning", icon: "school-outline" },
  { key: "followers", label: "Network", icon: "person-add-outline" },
  { key: "events", label: "Events", icon: "calendar-outline" },
  { key: "ai", label: "AI", icon: "hardware-chip-outline" },
];

function strongestSignal(leader: RankedLeader) {
  const best = STRENGTHS.reduce((currentBest, current) =>
    leader.breakdown[current.key] > leader.breakdown[currentBest.key]
      ? current
      : currentBest,
  );
  return leader.breakdown[best.key] > 0
    ? best
    : {
        key: "growth" as const,
        label: "Newcomer",
        icon: "sparkles-outline" as const,
      };
}

export default function LeaderboardScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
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
          (item.id !== "marketplace" || surfaces.products) &&
          (item.id !== "learning" || surfaces.learning),
      ),
    [surfaces.products, surfaces.learning],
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
      if (activeFilter === "marketplace") {
        return (
          leader.products > 0 || leader.scopes.includes("marketplace")
        );
      }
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
    query.trim().length === 0 && activeFilter === "all" && allRanked.length >= 3;
  const standings = showPodium ? ranked.slice(3) : ranked;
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

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const headerHeight = glassHeaderHeight(insets.top);
  const bottomRoom = you
    ? 142 + Math.max(insets.bottom, 8)
    : 38 + Math.max(insets.bottom, 8);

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
          paddingTop: headerHeight,
          paddingBottom: bottomRoom,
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
            progressViewOffset={headerHeight}
          />
        }
      >
        <BoardHero
          total={stats.total}
          verified={stats.verified}
          topRep={stats.topRep}
          isDark={isDark}
        />

        {!loading && showPodium ? (
          <View style={s.section}>
            <SectionHeading
              eyebrow="THE SPOTLIGHT"
              title="Top of the board"
              trailing={`${stats.total} ranked`}
            />
            <PodiumStage
              leaders={[allRanked[0], allRanked[1], allRanked[2]]}
              myId={myId}
            />
          </View>
        ) : null}

        <View style={s.standingsSection}>
          <SectionHeading
            eyebrow={activeFilter === "all" ? "LIVE STANDINGS" : "CATEGORY"}
            title={
              visibleFilters.find((item) => item.id === activeFilter)?.label ?? "Standings"
            }
            trailing={`${ranked.length} ${ranked.length === 1 ? "member" : "members"}`}
          />

          <View style={s.toolbar}>
            <View style={s.search}>
              <Search size={18} color={colors.muted3} strokeWidth={2.2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search members or companies"
                placeholderTextColor={colors.muted3}
                style={s.searchInput}
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Search leaderboard"
              />
              {query ? (
                <Touchable
                  onPress={() => setQuery("")}
                  style={s.clearSearch}
                  hitSlop={8}
                  accessibilityLabel="Clear leaderboard search"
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
                    <AppIcon
                      name={item.icon}
                      size={14}
                      color={selected ? onColor(colors.blue) : colors.muted}
                      strokeWidth={2}
                    />
                    <Text style={[s.chipText, selected && s.chipTextOn]}>
                      {item.label}
                    </Text>
                  </Touchable>
                );
              })}
            </ScrollView>
          </View>

          {loading ? (
            <LoadingBoard />
          ) : error && ranked.length === 0 ? (
            <EmptyBoard
              icon="cloud-offline-outline"
              title="The board is offline"
              copy={error}
              actionLabel="Try again"
              onAction={() => void load()}
            />
          ) : ranked.length === 0 ? (
            <EmptyBoard
              icon={query ? "search-outline" : "podium-outline"}
              title={query ? "No matching leaders" : "No leaders here yet"}
              copy={
                query
                  ? "Try a different name, company, or category."
                  : "Build your reputation through business, learning, and community activity."
              }
              actionLabel={query || activeFilter !== "all" ? "Reset filters" : undefined}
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
            <View style={s.rankList}>
              {standings.length === 0 && showPodium ? (
                <View style={s.topThreeOnly}>
                  <Sparkles
                    size={18}
                    color={colors.gold}
                    strokeWidth={2}
                  />
                  <Text style={s.topThreeOnlyText}>
                    The first three places own the board right now.
                  </Text>
                </View>
              ) : (
                standings.map((leader, index) => (
                  <StandingRow
                    key={leader.id}
                    leader={leader}
                    index={index}
                    isYou={leader.id === myId}
                    myId={myId}
                  />
                ))
              )}
            </View>
          )}
        </View>

        <Animated.View entering={FadeInUp.delay(160).duration(360)}>
          <Touchable
            style={s.inviteCta}
            onPress={() => router.push("/refer" as never)}
            haptics="medium"
            accessibilityLabel="Invite members and grow your reputation"
          >
            <LinearGradient
              colors={
                isDark
                  ? [colors.softMint, colors.softBlue]
                  : ["#ECFDF5", "#EFF6FF"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={s.inviteIcon}>
              <Gift size={21} color={colors.events} strokeWidth={2} />
            </View>
            <View style={s.inviteCopy}>
              <Text style={s.inviteEyebrow}>CLIMB TOGETHER</Text>
              <Text style={s.inviteTitle}>Bring your network with you</Text>
              <Text style={s.inviteSub}>
                Invite trusted businesses, earn rewards, and grow your impact.
              </Text>
            </View>
            <View style={s.inviteArrow}>
              <ArrowRight size={17} color={colors.text} strokeWidth={2.2} />
            </View>
          </Touchable>
        </Animated.View>

        <View style={s.boardFootnote}>
          <View style={s.liveDot} />
          <Text style={s.boardFootnoteText}>
            Reputation refreshes as activity is verified across Unikbiz.
          </Text>
        </View>
      </Animated.ScrollView>

      {you ? <YourStanding leader={you} total={leaders.length} myId={myId} /> : null}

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

      <PointsGuideSheet
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </View>
  );
}

function BoardHero({
  total,
  verified,
  topRep,
  isDark,
}: {
  total: number;
  verified: number;
  topRep: number;
  isDark: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Animated.View entering={FadeInDown.duration(420)} style={s.heroWrap}>
      <LinearGradient
        colors={
          isDark
            ? [shade(colors.gold, -0.7), colors.card, shade(colors.blue, -0.72)]
            : [colors.softGold, colors.card, colors.softBlue]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.hero}
      >
        <View
          style={[
            s.heroGlow,
            {
              backgroundColor: alpha(colors.gold, isDark ? 0.16 : 0.2),
            },
          ]}
        />
        <View
          style={[
            s.heroGlowBlue,
            {
              backgroundColor: alpha(colors.blue, isDark ? 0.14 : 0.1),
            },
          ]}
        />

        <View style={s.livePill}>
          <View style={s.livePulse} />
          <Text style={s.livePillText}>LIVE REPUTATION</Text>
        </View>

        <Text style={s.heroTitle}>The people moving{"\n"}business forward</Text>
        <Text style={s.heroCopy}>
          One score shaped by trust, momentum, learning, and contribution.
        </Text>

        <View style={s.heroMetrics}>
          <HeroMetric value={total} label="Ranked" />
          <View style={s.metricDivider} />
          <HeroMetric value={verified} label="Verified" />
          <View style={s.metricDivider} />
          <HeroMetric value={topRep} label="Top score" />
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function HeroMetric({ value, label }: { value: number; label: string }) {
  const s = useStyles();
  return (
    <View style={s.heroMetric}>
      {value > 0 ? (
        <Counter value={value} style={s.heroMetricValue} />
      ) : (
        <Text style={s.heroMetricValue}>—</Text>
      )}
      <Text style={s.heroMetricLabel}>{label}</Text>
    </View>
  );
}

function SectionHeading({
  eyebrow,
  title,
  trailing,
}: {
  eyebrow: string;
  title: string;
  trailing: string;
}) {
  const s = useStyles();
  return (
    <View style={s.sectionHeading}>
      <View style={s.sectionHeadingCopy}>
        <Text style={s.sectionEyebrow}>{eyebrow}</Text>
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      <View style={s.sectionCount}>
        <Text style={s.sectionCountText}>{trailing}</Text>
      </View>
    </View>
  );
}

function PodiumStage({
  leaders,
  myId,
}: {
  leaders: [RankedLeader, RankedLeader, RankedLeader];
  myId: string | null;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const [first, second, third] = leaders;

  return (
    <Animated.View entering={FadeInUp.delay(90).duration(420)}>
      <LinearGradient
        colors={
          isDark
            ? [alpha(colors.gold, 0.18), colors.card, alpha(colors.blue, 0.12)]
            : [colors.softGold, colors.card, colors.softBlue]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.podiumStage}
      >
        <View style={s.podiumHalo} />
        <Animated.View entering={ZoomIn.delay(150).duration(420)}>
          <PodiumProfile
            leader={first}
            place={1}
            champion
            isYou={first.id === myId}
            myId={myId}
          />
        </Animated.View>

        <View style={s.runnerRule}>
          <View style={s.runnerLine} />
          <Text style={s.runnerRuleText}>RUNNERS UP</Text>
          <View style={s.runnerLine} />
        </View>

        <View style={s.runners}>
          <Animated.View
            entering={FadeInDown.delay(220).duration(360)}
            style={s.runnerCell}
          >
            <PodiumProfile
              leader={second}
              place={2}
              isYou={second.id === myId}
              myId={myId}
            />
          </Animated.View>
          <View style={s.runnerDivider} />
          <Animated.View
            entering={FadeInDown.delay(280).duration(360)}
            style={s.runnerCell}
          >
            <PodiumProfile
              leader={third}
              place={3}
              isYou={third.id === myId}
              myId={myId}
            />
          </Animated.View>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function PodiumProfile({
  leader,
  place,
  champion,
  isYou,
  myId,
}: {
  leader: RankedLeader;
  place: 1 | 2 | 3;
  champion?: boolean;
  isYou: boolean;
  myId: string | null;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const medal =
    place === 1 ? colors.gold : place === 2 ? "#94A3B8" : "#C77B30";
  const signal = strongestSignal(leader);

  return (
    <Touchable
      style={[s.podiumProfile, champion && s.championProfile]}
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
      accessibilityLabel={`Open ${leader.name}, rank ${place}`}
    >
      <View style={s.podiumAvatarArea}>
        {champion ? (
          <View style={[s.crown, { backgroundColor: medal }]}>
            <Trophy size={13} color={onColor(medal)} strokeWidth={2.2} />
          </View>
        ) : null}
        <View
          style={[
            s.podiumAvatarRing,
            champion && s.championAvatarRing,
            { borderColor: medal, backgroundColor: alpha(medal, 0.12) },
          ]}
        >
          <Avatar
            name={leader.name}
            uri={leader.avatarUrl}
            size={champion ? 74 : 52}
          />
        </View>
        <View style={[s.placeBadge, { backgroundColor: medal }]}>
          <Text style={[s.placeBadgeText, { color: onColor(medal) }]}>
            {place}
          </Text>
        </View>
      </View>

      <View style={s.podiumNameRow}>
        <Text
          style={[s.podiumName, champion && s.championName]}
          numberOfLines={1}
        >
          {isYou ? "You" : leader.name}
        </Text>
        {leader.verified ? <VerifiedBadge size={champion ? 14 : 12} /> : null}
      </View>
      <Text style={s.podiumMeta} numberOfLines={1}>
        {leader.company || leader.role || signal.label}
      </Text>
      <View
        style={[
          s.podiumScore,
          champion && { backgroundColor: alpha(colors.gold, 0.14) },
        ]}
      >
        <Counter
          value={leader.reputation}
          style={[s.podiumScoreValue, champion && { color: colors.gold }]}
        />
        <Text style={s.podiumScoreLabel}>REP</Text>
      </View>
    </Touchable>
  );
}

function StandingRow({
  leader,
  index,
  isYou,
  myId,
}: {
  leader: RankedLeader;
  index: number;
  isYou: boolean;
  myId: string | null;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const signal = strongestSignal(leader);

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index * 30, 300)).duration(280)}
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
        accessibilityLabel={`Open ${leader.name}, rank ${leader.rank}`}
      >
        {isYou ? <View style={s.youRail} /> : null}
        <View
          style={[
            s.rankBadge,
            leader.rank <= 10 && {
              backgroundColor: alpha(colors.gold, 0.12),
            },
          ]}
        >
          <Text
            style={[
              s.rankNumber,
              leader.rank <= 10 && { color: colors.gold },
            ]}
          >
            {leader.rank}
          </Text>
        </View>

        <Avatar name={leader.name} uri={leader.avatarUrl} size={46} />

        <View style={s.rankCopy}>
          <View style={s.rankNameRow}>
            <Text style={s.rankName} numberOfLines={1}>
              {isYou ? "You" : leader.name}
            </Text>
            {leader.verified ? <VerifiedBadge size={13} /> : null}
            {isYou ? (
              <View style={s.youPill}>
                <Text style={s.youPillText}>YOU</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.rankMeta} numberOfLines={1}>
            {[leader.company || leader.role, leader.city]
              .filter(Boolean)
              .join(" · ") || "Unikbiz member"}
          </Text>
          <View style={s.signalRow}>
            <AppIcon name={signal.icon} size={12} color={colors.blue} strokeWidth={2} />
            <Text style={s.signalText}>{signal.label}</Text>
            <View style={s.signalDot} />
            <Text style={s.signalText}>{fanLevel(leader.fans).name}</Text>
          </View>
        </View>

        <View style={s.rankScore}>
          <Counter value={leader.reputation} style={s.rankScoreValue} />
          <Text style={s.rankScoreLabel}>REP</Text>
        </View>
        <ChevronRight size={15} color={colors.muted3} strokeWidth={2.2} />
      </Touchable>
    </Animated.View>
  );
}

function YourStanding({
  leader,
  total,
  myId,
}: {
  leader: RankedLeader;
  total: number;
  myId: string | null;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const milestone = nextMilestone(leader.fans);
  const nextLabel = milestone.next?.name ?? "Legend";

  return (
    <Animated.View
      entering={FadeInUp.delay(180).duration(360)}
      style={[s.youDockWrap, { bottom: Math.max(insets.bottom, 8) + 8 }]}
    >
      <Touchable
        style={s.youDock}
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
        accessibilityLabel={`Your leaderboard standing, rank ${leader.rank} of ${total}`}
      >
        <LinearGradient
          colors={[alpha(colors.blue, 0.16), colors.card]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={s.youDockRank}>
          <Text style={s.youDockRankLabel}>YOU</Text>
          <Text style={s.youDockRankValue}>#{leader.rank}</Text>
        </View>
        <Avatar name={leader.name} uri={leader.avatarUrl} size={42} />
        <View style={s.youDockCopy}>
          <View style={s.youDockTopline}>
            <Text style={s.youDockName} numberOfLines={1}>
              Your standing
            </Text>
            <Text style={s.youDockPosition}>
              {leader.rank} of {total}
            </Text>
          </View>
          <View style={s.youProgressRow}>
            <Meter
              pct={milestone.progress}
              height={5}
              color={colors.blue}
              trackColor={colors.card2}
              delay={260}
              style={s.youProgress}
            />
            <Text style={s.youProgressText}>
              {milestone.next
                ? `${milestone.remaining} to ${nextLabel}`
                : "Top level"}
            </Text>
          </View>
        </View>
        <View style={s.youDockScore}>
          <Counter value={leader.reputation} style={s.youDockScoreValue} />
          <Text style={s.youDockScoreLabel}>REP</Text>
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
      <Text style={s.loadingText}>Ranking the community...</Text>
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
    <Animated.View entering={FadeIn.duration(260)} style={s.empty}>
      <View style={s.emptyIcon}>
        <AppIcon name={icon} size={27} color={colors.blue} strokeWidth={2} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {actionLabel && onAction ? (
        <Touchable
          style={s.emptyAction}
          onPress={onAction}
          haptics="selection"
        >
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
      onRequestClose={onClose}
    >
      <View style={s.sheetRoot}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close reputation guide"
        />
        <Animated.View
          entering={FadeInUp.duration(300)}
          style={[
            s.sheet,
            {
              marginBottom: kb, paddingBottom: kb > 0 ? 12 + 8 : Math.max(insets.bottom, 12) + 8,
            },
          ]}
        >
          <View style={s.sheetGrabber} />
          <View style={s.sheetHeader}>
            <View style={s.sheetIcon}>
              <Sparkles size={20} color={colors.gold} strokeWidth={2.2} />
            </View>
            <View style={s.sheetHeaderCopy}>
              <Text style={s.sheetEyebrow}>REPUTATION SYSTEM</Text>
              <Text style={s.sheetTitle}>How your score grows</Text>
              <Text style={s.sheetSubtitle}>
                Real platform activity becomes a balanced business reputation.
              </Text>
            </View>
            <Touchable
              style={s.sheetClose}
              onPress={onClose}
              accessibilityLabel="Close reputation guide"
            >
              <X size={20} color={colors.text} strokeWidth={2.4} />
            </Touchable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.guideList}
          >
            {POINT_GUIDE.map((group, index) => (
              <Animated.View
                key={group.id}
                entering={FadeInDown.delay(Math.min(index * 45, 260)).duration(
                  280,
                )}
                style={s.guideGroup}
              >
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
                  <View style={s.guideActions}>
                    {group.actions.map((action) => (
                      <View key={action.label} style={s.guideAction}>
                        <Text style={s.guideActionLabel}>{action.label}</Text>
                        <Text style={s.guideActionPoints}>{action.points}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </Animated.View>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.bg,
  },
  heroWrap: {
    marginHorizontal: 14,
    marginTop: 12,
  },
  hero: {
    minHeight: 252,
    padding: 20,
    borderRadius: 28,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
    boxShadow: shadow(0, 14, 30, "#000", 0.08),
  },
  heroGlow: {
    position: "absolute" as const,
    width: 190,
    height: 190,
    borderRadius: 95,
    top: -100,
    right: -45,
  },
  heroGlowBlue: {
    position: "absolute" as const,
    width: 170,
    height: 170,
    borderRadius: 85,
    bottom: -105,
    left: -55,
  },
  livePill: {
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
    paddingHorizontal: 10,
    minHeight: 28,
    borderRadius: 14,
    backgroundColor: alpha(c.card, 0.76),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  livePulse: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.green,
    boxShadow: shadow(0, 0, 8, c.green, 0.7),
  },
  livePillText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "900" as const,
    letterSpacing: 0.8,
  },
  heroTitle: {
    marginTop: 18,
    color: c.text,
    fontSize: 29,
    lineHeight: 32,
    fontWeight: "900" as const,
    letterSpacing: -1.1,
  },
  heroCopy: {
    marginTop: 8,
    maxWidth: 300,
    color: c.muted,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600" as const,
  },
  heroMetrics: {
    marginTop: 22,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingTop: 15,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  heroMetric: {
    flex: 1,
  },
  heroMetricValue: {
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  heroMetricLabel: {
    marginTop: 2,
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
    backgroundColor: c.border,
    marginHorizontal: 12,
  },
  section: {
    marginTop: 28,
  },
  standingsSection: {
    marginTop: 28,
  },
  sectionHeading: {
    minHeight: 48,
    marginHorizontal: 16,
    marginBottom: 12,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
    gap: 12,
  },
  sectionHeadingCopy: {
    flex: 1,
    minWidth: 0,
  },
  sectionEyebrow: {
    color: c.gold,
    fontSize: 9.5,
    fontWeight: "900" as const,
    letterSpacing: 1.15,
  },
  sectionTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 21,
    fontWeight: "900" as const,
    letterSpacing: -0.55,
  },
  sectionCount: {
    paddingHorizontal: 9,
    minHeight: 27,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  sectionCountText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "800" as const,
  },
  podiumStage: {
    marginHorizontal: 14,
    paddingHorizontal: 14,
    paddingTop: 20,
    paddingBottom: 14,
    borderRadius: 28,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  podiumHalo: {
    position: "absolute" as const,
    width: 220,
    height: 220,
    borderRadius: 110,
    left: "50%" as const,
    marginLeft: -110,
    top: -125,
    backgroundColor: alpha(c.gold, 0.1),
  },
  podiumProfile: {
    alignItems: "center" as const,
    minWidth: 0,
  },
  championProfile: {
    paddingHorizontal: 40,
  },
  podiumAvatarArea: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  podiumAvatarRing: {
    padding: 3,
    borderRadius: 34,
    borderWidth: 2,
  },
  championAvatarRing: {
    padding: 4,
    borderRadius: 45,
    borderWidth: 2.5,
    boxShadow: shadow(0, 8, 22, c.gold, 0.28),
  },
  crown: {
    position: "absolute" as const,
    top: -13,
    zIndex: 2,
    width: 30,
    height: 24,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: c.card,
  },
  placeBadge: {
    position: "absolute" as const,
    bottom: -5,
    minWidth: 24,
    minHeight: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: c.card,
  },
  placeBadgeText: {
    fontSize: 11,
    fontWeight: "900" as const,
  },
  podiumNameRow: {
    marginTop: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
    maxWidth: "100%",
  },
  podiumName: {
    color: c.text,
    fontSize: 12,
    fontWeight: "800" as const,
    textAlign: "center" as const,
    flexShrink: 1,
  },
  championName: {
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.35,
  },
  podiumMeta: {
    marginTop: 2,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
    textAlign: "center" as const,
    maxWidth: 150,
  },
  podiumScore: {
    marginTop: 7,
    minWidth: 62,
    minHeight: 29,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: c.card2,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
  },
  podiumScoreValue: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  podiumScoreLabel: {
    color: c.muted3,
    fontSize: 8,
    fontWeight: "900" as const,
    letterSpacing: 0.4,
  },
  runnerRule: {
    marginTop: 18,
    marginBottom: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  runnerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.border,
  },
  runnerRuleText: {
    color: c.muted3,
    fontSize: 8,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  runners: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  runnerCell: {
    flex: 1,
    minWidth: 0,
  },
  runnerDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: "stretch" as const,
    marginHorizontal: 12,
    backgroundColor: c.border,
  },
  toolbar: {
    gap: 10,
    marginBottom: 12,
  },
  search: {
    marginHorizontal: 14,
    minHeight: 48,
    paddingHorizontal: 13,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    borderRadius: 17,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  searchInput: {
    flex: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "600" as const,
    paddingVertical: 11,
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
    gap: 8,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipOn: {
    backgroundColor: c.blue,
    borderColor: c.blue,
    boxShadow: shadow(0, 4, 10, c.blue, 0.18),
  },
  chipText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "700" as const,
  },
  chipTextOn: {
    color: onColor(c.blue),
    fontWeight: "800" as const,
  },
  rankList: {
    marginHorizontal: 14,
    gap: 8,
  },
  rankRow: {
    minHeight: 78,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  rankRowYou: {
    backgroundColor: c.blueSoft,
    borderColor: alpha(c.blue, 0.36),
  },
  youRail: {
    position: "absolute" as const,
    left: 0,
    top: 14,
    bottom: 14,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: c.blue,
  },
  rankBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  rankNumber: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  rankCopy: {
    flex: 1,
    minWidth: 0,
  },
  rankNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  rankName: {
    flexShrink: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  youPill: {
    minHeight: 18,
    paddingHorizontal: 6,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blue,
  },
  youPillText: {
    color: onColor(c.blue),
    fontSize: 7.5,
    fontWeight: "900" as const,
    letterSpacing: 0.5,
  },
  rankMeta: {
    marginTop: 2,
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  signalRow: {
    marginTop: 4,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  signalText: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  signalDot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 2,
    marginHorizontal: 1,
    backgroundColor: c.muted3,
  },
  rankScore: {
    alignItems: "flex-end" as const,
  },
  rankScoreValue: {
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  rankScoreLabel: {
    marginTop: -1,
    color: c.muted3,
    fontSize: 8,
    fontWeight: "900" as const,
    letterSpacing: 0.55,
  },
  topThreeOnly: {
    minHeight: 66,
    paddingHorizontal: 16,
    borderRadius: 18,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  topThreeOnlyText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  loadingBoard: {
    minHeight: 140,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
  },
  loadingText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  empty: {
    marginHorizontal: 14,
    minHeight: 220,
    padding: 26,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 24,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blueSoft,
  },
  emptyTitle: {
    marginTop: 14,
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.25,
  },
  emptyCopy: {
    marginTop: 6,
    color: c.muted,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    maxWidth: 280,
  },
  emptyAction: {
    marginTop: 16,
    minHeight: 40,
    paddingHorizontal: 18,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blue,
  },
  emptyActionText: {
    color: onColor(c.blue),
    fontSize: 12,
    fontWeight: "800" as const,
  },
  inviteCta: {
    marginHorizontal: 14,
    marginTop: 26,
    minHeight: 128,
    padding: 16,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  inviteIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.events, 0.12),
  },
  inviteCopy: {
    flex: 1,
    minWidth: 0,
  },
  inviteEyebrow: {
    color: c.events,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  inviteTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
    letterSpacing: -0.2,
  },
  inviteSub: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  inviteArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.card, 0.74),
  },
  boardFootnote: {
    marginTop: 18,
    marginHorizontal: 24,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.green,
  },
  boardFootnoteText: {
    flexShrink: 1,
    color: c.muted3,
    fontSize: 11,
    fontWeight: "600" as const,
    textAlign: "center" as const,
  },
  youDockWrap: {
    position: "absolute" as const,
    left: 10,
    right: 10,
    zIndex: 20,
    boxShadow: shadow(0, 16, 32, "#000", 0.18),
  },
  youDock: {
    minHeight: 86,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    overflow: "hidden" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.blue, 0.32),
  },
  youDockRank: {
    width: 42,
    alignItems: "center" as const,
  },
  youDockRankLabel: {
    color: c.blue,
    fontSize: 7.5,
    fontWeight: "900" as const,
    letterSpacing: 0.6,
  },
  youDockRankValue: {
    marginTop: 2,
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  youDockCopy: {
    flex: 1,
    minWidth: 0,
  },
  youDockTopline: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 6,
  },
  youDockName: {
    flexShrink: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  youDockPosition: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  youProgressRow: {
    marginTop: 7,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
  },
  youProgress: {
    flex: 1,
  },
  youProgressText: {
    color: c.muted,
    fontSize: 8.5,
    fontWeight: "700" as const,
    maxWidth: 76,
  },
  youDockScore: {
    alignItems: "flex-end" as const,
  },
  youDockScoreValue: {
    color: c.blue,
    fontSize: 16,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  youDockScoreLabel: {
    color: c.muted3,
    fontSize: 7.5,
    fontWeight: "900" as const,
    letterSpacing: 0.5,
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
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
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
    paddingVertical: 16,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  sheetIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softGold,
  },
  sheetHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  sheetEyebrow: {
    color: c.gold,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  sheetTitle: {
    marginTop: 2,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
  },
  sheetSubtitle: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  guideList: {
    paddingVertical: 14,
    gap: 10,
  },
  guideGroup: {
    padding: 13,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 11,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  guideIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  guideCopy: {
    flex: 1,
    minWidth: 0,
  },
  guideTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  guideDescription: {
    marginTop: 3,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500" as const,
  },
  guideActions: {
    marginTop: 9,
    gap: 6,
  },
  guideAction: {
    minHeight: 28,
    paddingHorizontal: 9,
    borderRadius: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
    backgroundColor: c.card2,
  },
  guideActionLabel: {
    flex: 1,
    color: c.text,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  guideActionPoints: {
    color: c.blue,
    fontSize: 11,
    fontWeight: "900" as const,
  },
}));
