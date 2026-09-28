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
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import {
  AppIcon,
  Search,
  X,
  Trophy,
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

  const scrollY = useSharedValue(0);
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
        <View style={s.statsRow}>
          <StatChip label="Ranked" value={loading && !leaders.length ? null : stats.total} />
          <StatChip label="Verified" value={loading && !leaders.length ? null : stats.verified} />
          <StatChip label="Top score" value={loading && !leaders.length ? null : stats.topRep} />
        </View>

        {you ? (
          <YouCard leader={you} myId={myId} />
        ) : !loading ? (
          <View style={s.climbCard}>
            <View style={s.climbIcon}>
              <Trophy size={18} color={colors.muted} strokeWidth={2} />
            </View>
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
              />
            ) : null}

            {list.length > 0 ? (
              <View style={s.listBlock}>
                {showPodium ? (
                  <Text style={s.listLabel}>
                    {fullList.length} more
                  </Text>
                ) : null}
                <View style={s.rankList}>
                  {list.map((leader, index) => (
                    <StandingRow
                      key={leader.id}
                      leader={leader}
                      index={index}
                      isYou={leader.id === myId}
                      myId={myId}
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

      <PointsGuideSheet
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </View>
  );
}

function StatChip({ label, value }: { label: string; value: number | null }) {
  const s = useStyles();
  return (
    <View style={s.statChip}>
      <Text style={s.statLabel}>{label}</Text>
      {value == null ? (
        <Text style={s.statValue}>—</Text>
      ) : (
        <Counter value={value} style={s.statValue} />
      )}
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

  return (
    <Touchable
      style={s.youCard}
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
      <View style={s.youTop}>
        <View style={s.youRankCol}>
          <Text style={s.youKicker}>You</Text>
          <Text style={s.youRank}>#{leader.rank}</Text>
        </View>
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
            <View style={[s.pill, { backgroundColor: colors.blueSoft }]}>
              <Text style={[s.pillText, { color: colors.blue }]}>{level.name}</Text>
            </View>
            <View style={[s.pill, { backgroundColor: colors.softGold }]}>
              <Text style={[s.pillText, { color: colors.gold }]}>
                {leader.reputation} rep
              </Text>
            </View>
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
            color={colors.blue}
            trackColor={colors.card2}
            delay={180}
          />
        </View>
      ) : (
        <Text style={s.youTopLevel}>Top level reached</Text>
      )}
    </Touchable>
  );
}

function Podium({
  top,
  myId,
}: {
  top: [RankedLeader, RankedLeader, RankedLeader];
  myId: string | null;
}) {
  const s = useStyles();
  const [first, second, third] = top;
  return (
    <Animated.View entering={FadeInUp.duration(360)} style={s.podium}>
      <PodiumCol leader={second} place={2} myId={myId} />
      <PodiumCol leader={first} place={1} myId={myId} champion />
      <PodiumCol leader={third} place={3} myId={myId} />
    </Animated.View>
  );
}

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
  const { colors } = useTheme();
  const s = useStyles();
  const medal =
    place === 1 ? colors.gold : place === 2 ? colors.muted : colors.orange;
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
      <View
        style={[
          s.podiumRing,
          { borderColor: medal, backgroundColor: alpha(medal, 0.12) },
        ]}
      >
        <Avatar
          name={leader.name}
          uri={leader.avatarUrl}
          size={champion ? 64 : 48}
        />
        <View style={[s.placeBadge, { backgroundColor: medal }]}>
          <Text style={[s.placeBadgeText, { color: onColor(medal) }]}>
            {place}
          </Text>
        </View>
      </View>
      <Text style={[s.podiumName, champion && s.podiumNameChamp]} numberOfLines={1}>
        {isYou ? "You" : leader.name}
      </Text>
      <Text style={s.podiumRep} numberOfLines={1}>
        {leader.reputation} rep
      </Text>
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
  const topTen = leader.rank <= 10;

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index * 24, 240)).duration(240)}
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
        <View
          style={[
            s.rankBadge,
            topTen && { backgroundColor: alpha(colors.gold, 0.14) },
          ]}
        >
          <Text style={[s.rankNumber, topTen && { color: colors.gold }]}>
            {leader.rank}
          </Text>
        </View>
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
          <Text style={s.rankScoreValue}>{leader.reputation}</Text>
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
            <View style={s.sheetIcon}>
              <Sparkles size={20} color={colors.gold} strokeWidth={2.2} />
            </View>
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
  statsRow: {
    marginHorizontal: 14,
    flexDirection: "row" as const,
    gap: 8,
  },
  statChip: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  statLabel: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  statValue: {
    marginTop: 2,
    color: c.text,
    fontSize: 18,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  youCard: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 14,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.blue, 0.28),
  },
  youTop: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 10,
  },
  youRankCol: {
    width: 44,
    alignItems: "center" as const,
    paddingTop: 2,
  },
  youKicker: {
    color: c.blue,
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.6,
    textTransform: "uppercase" as const,
  },
  youRank: {
    marginTop: 2,
    color: c.text,
    fontSize: 22,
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
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipOn: {
    backgroundColor: c.text,
    borderColor: c.text,
  },
  chipText: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "700" as const,
  },
  chipTextOn: {
    color: c.bg,
  },
  podium: {
    marginHorizontal: 14,
    marginTop: 14,
    paddingHorizontal: 8,
    paddingTop: 18,
    paddingBottom: 14,
    borderRadius: 22,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-around" as const,
  },
  podiumCol: {
    flex: 1,
    alignItems: "center" as const,
    minWidth: 0,
    paddingBottom: 4,
  },
  podiumColChamp: {
    paddingBottom: 12,
  },
  podiumRing: {
    padding: 3,
    borderRadius: 999,
    borderWidth: 2,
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
  },
  placeBadgeText: {
    fontSize: 11,
    fontWeight: "800" as const,
  },
  podiumName: {
    marginTop: 10,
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
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  listBlock: { marginTop: 16 },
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
    backgroundColor: c.blueSoft,
    borderColor: alpha(c.blue, 0.32),
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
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
