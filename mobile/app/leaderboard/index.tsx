/**
 * Leaderboard — web reputation board for React Native.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  FadeInUp,
  FadeInDown,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Trophy from "reicon-react-native/icons/Trophy";
import { Avatar } from "@/components/avatar";
import { Counter, Meter } from "@/components/ui/motion";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  fanLevel,
  fetchLeaderboard,
  nextMilestone,
  rankLeaders,
  POINT_GUIDE,
  type RankedLeader,
} from "@/lib/leaderboard";
import { profilePath } from "@/lib/profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type BoardFilter = "all" | "verified" | "marketplace" | "community" | "learning";

const FILTERS: { id: BoardFilter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "all", label: "All", icon: "trophy-outline" },
  { id: "verified", label: "Verified", icon: "shield-checkmark-outline" },
  { id: "marketplace", label: "Market", icon: "storefront-outline" },
  { id: "community", label: "Community", icon: "people-outline" },
  { id: "learning", label: "Learning", icon: "school-outline" },
];

export default function LeaderboardScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BoardFilter>("all");
  // Cached: the board changes slowly, so a revisit should never spin.
  const {
    data: board,
    loading,
    refresh: load,
  } = useCached(key("leaderboard"), fetchLeaderboard, { ttl: 120_000, persist: true });
  const leaders = board?.leaders ?? [];
  const error = board?.error ?? null;
  const [refreshing, setRefreshing] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  const filtered = useMemo(() => {
    if (filter === "all") return leaders;
    return leaders.filter((l) => {
      if (filter === "verified") return l.verified;
      if (filter === "marketplace")
        return l.products > 0 || l.scopes.includes("marketplace");
      if (filter === "community")
        return l.breakdown.community > 0 || l.scopes.includes("community");
      if (filter === "learning")
        return l.breakdown.learning > 0 || l.scopes.includes("learning");
      return true;
    });
  }, [leaders, filter]);

  const ranked = useMemo(
    () => rankLeaders(filtered, query),
    [filtered, query],
  );
  const showPodium = !query && filter === "all" && ranked.length >= 3;
  const list = showPodium ? ranked.slice(3) : ranked;

  const you = useMemo(() => {
    if (!myId) return null;
    return rankLeaders(leaders, "").find((l) => l.id === myId) ?? null;
  }, [leaders, myId]);

  const stats = useMemo(() => {
    const total = leaders.length;
    const verified = leaders.filter((l) => l.verified).length;
    const topRep = ranked[0]?.reputation ?? 0;
    return { total, verified, topRep };
  }, [leaders, ranked]);

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.gold}
            progressViewOffset={H}
          />
        }
      >
        {/* Hero */}
        <LinearGradient
          colors={
            isDark
              ? ["#1A1205", "#0C0C0E", "#0F1C33"]
              : ["#FFFBEB", "#FFFFFF", "#EAF2FF"]
          }
          style={s.hero}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <View style={s.heroBadge}>
            <Ionicons name="trophy" size={13} color={colors.gold} />
            <Text style={s.heroBadgeText}>Live · updated as you trade</Text>
          </View>
          {/* Counts animate on load and on refresh, so a rank that moved reads as
              having moved rather than as a different static number. */}
          <View style={s.heroStats}>
            <HeroStat value={stats.total} label="Leaders" />
            <HeroStat value={stats.verified} label="Verified" />
            <HeroStat value={stats.topRep} label="Top rep" />
          </View>
        </LinearGradient>

        {/* Search + filters */}
        <View style={s.toolbar}>
          <View style={s.search}>
            <Ionicons name="search" size={16} color={colors.muted3} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search people or companies…"
              placeholderTextColor={colors.muted3}
              style={s.searchInput}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filters}
          >
            {FILTERS.map((f) => {
              const on = filter === f.id;
              return (
                <Touchable
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  style={[s.chip, on && s.chipOn]}
                >
                  <Ionicons
                    name={f.icon}
                    size={13}
                    color={on ? "#fff" : colors.muted}
                  />
                  <Text style={[s.chipText, on && s.chipTextOn]}>{f.label}</Text>
                </Touchable>
              );
            })}
          </ScrollView>
        </View>


        {loading ? (
          <ActivityIndicator color={colors.gold} style={{ marginTop: 40 }} />
        ) : error && !ranked.length ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Could not load</Text>
            <Text style={s.emptyCopy}>{error}</Text>
            <Touchable style={s.retry} onPress={() => void load()}>
              <Text style={s.retryText}>Retry</Text>
            </Touchable>
          </View>
        ) : ranked.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="trophy-outline" size={36} color={colors.muted3} />
            <Text style={s.emptyTitle}>No leaders yet</Text>
            <Text style={s.emptyCopy}>
              Be the first — post, list products, and grow your network.
            </Text>
          </View>
        ) : (
          <>
            {showPodium ? (
              <View style={s.podium}>
                <PodiumPlace leader={ranked[1]} place={2} />
                <PodiumPlace leader={ranked[0]} place={1} tall />
                <PodiumPlace leader={ranked[2]} place={3} />
              </View>
            ) : null}

            <View style={s.list}>
              {list.map((l, i) => (
                <Animated.View
                  key={l.id}
                  /* Staggered entrance, capped so a long list does not take two
                     seconds to finish arriving. */
                  entering={FadeInDown.delay(Math.min(i * 28, 320)).duration(240)}
                >
                <Touchable
                  style={[s.row, l.id === myId && s.rowYou]}
                  onPress={() =>
                    router.push(
                      profilePath({
                        id: l.id,
                        handle: l.handle,
                        selfId: myId,
                      }) as never,
                    )
                  }
                >
                  <Text style={s.rank}>#{l.rank}</Text>
                  <Avatar name={l.name} uri={l.avatarUrl} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={s.nameRow}>
                      <Text style={s.name} numberOfLines={1}>
                        {l.name}
                      </Text>
                      {l.verified ? <VerifiedBadge size={13} /> : null}
                    </View>
                    <Text style={s.meta} numberOfLines={1}>
                      {[l.company || l.role, l.city].filter(Boolean).join(" · ") ||
                        "Member"}
                    </Text>
                  </View>
                  <View style={s.repBlock}>
                    <Counter value={l.reputation} style={s.rep} />
                    <Text style={s.repLab}>rep</Text>
                  </View>
                </Touchable>
                </Animated.View>
              ))}
            </View>
          </>
        )}

        {showGuide ? (
          <View style={s.guide}>
            <Text style={s.guideTitle}>How points work</Text>
            {POINT_GUIDE.map((g) => (
              <View key={g.id} style={s.guideCard}>
                <View style={s.guideHead}>
                  <Ionicons
                    name={g.icon as keyof typeof Ionicons.glyphMap}
                    size={18}
                    color={colors.blue}
                  />
                  <Text style={s.guideCardTitle}>{g.title}</Text>
                </View>
                <Text style={s.guideDesc}>{g.description}</Text>
                {g.actions.map((a) => (
                  <View key={a.label} style={s.guideAction}>
                    <Text style={s.guideActionLabel}>{a.label}</Text>
                    <Text style={s.guidePoints}>{a.points}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        <Touchable
          style={s.inviteCta}
          onPress={() => router.push("/refer" as never)}
        >
          <Ionicons name="gift-outline" size={18} color={colors.events} />
          <View style={{ flex: 1 }}>
            <Text style={s.inviteCtaTitle}>Invite members</Text>
            <Text style={s.inviteCtaSub}>
              Share your link — earn cash & climb invite rankings
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Touchable>
      </Animated.ScrollView>

      {/* Your standing, docked.

          It used to sit inline near the top and scrolled away as soon as you looked
          at anyone else — the one row that should stay put on a leaderboard. Docked
          above the tab bar it is always answerable: where am I, and how far to the
          next level. */}
      {you ? (
        <Animated.View
          entering={FadeInUp.delay(160).duration(300)}
          style={[s.youDock, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          <Text style={s.youRank}>#{you.rank}</Text>
          <Avatar name={you.name} uri={you.avatarUrl} size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.youName} numberOfLines={1}>
              {you.name}
            </Text>
            <View style={s.youMeterRow}>
              <Meter
                pct={nextMilestone(you.fans).progress}
                height={6}
                color={colors.gold as string}
                trackColor={colors.card2 as string}
                delay={260}
                style={{ flex: 1 }}
              />
              <Text style={s.youMeta}>
                {nextMilestone(you.fans).progress}% to {fanLevel(you.fans).name}
              </Text>
            </View>
          </View>
          <View style={s.repBlock}>
            <Counter value={you.reputation} style={s.rep} />
            <Text style={s.repLab}>rep</Text>
          </View>
        </Animated.View>
      ) : null}

      <GlassHeader
        title="Leaderboard"
        subtitle="Live business reputation rankings"
        back
        icon={Trophy}
        tint="amber"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            name={showGuide ? "close" : "help-circle-outline"}
            onPress={() => setShowGuide((v) => !v)}
            label={showGuide ? "Hide points guide" : "How points work"}
          />
        }
      />
    </View>
  );
}

function HeroStat({ value, label }: { value: number; label: string }) {
  const s = useStyles();
  return (
    <View style={s.heroStat}>
      {/* Zero renders as an em-dash: "0 Top rep" on an empty board reads as a broken
          number, where "—" reads as nothing to show yet. */}
      {value > 0 ? (
        <Counter value={value} style={s.heroStatVal} />
      ) : (
        <Text style={s.heroStatVal}>—</Text>
      )}
      <Text style={s.heroStatLab}>{label}</Text>
    </View>
  );
}

function PodiumPlace({
  leader,
  place,
  tall,
}: {
  leader: RankedLeader;
  place: number;
  tall?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const medal =
    place === 1 ? "#F59E0B" : place === 2 ? "#94A3B8" : "#D97706";
  return (
    <Touchable
      style={[s.podiumCol, tall && s.podiumTall]}
      onPress={() =>
        router.push(
          profilePath({ id: leader.id, handle: leader.handle }) as never,
        )
      }
    >
      <View style={[s.medal, { backgroundColor: medal + "22", borderColor: medal }]}>
        <Text style={[s.medalText, { color: medal }]}>{place}</Text>
      </View>
      <Avatar name={leader.name} uri={leader.avatarUrl} size={tall ? 56 : 48} />
      <Text style={s.podiumName} numberOfLines={1}>
        {leader.name}
      </Text>
      <Text style={s.podiumRep}>{leader.reputation}</Text>
      {leader.verified ? (
        <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
      ) : null}
    </Touchable>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  hero: {
    margin: 14,
    padding: 18,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  heroBadge: {
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.softGold,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 10,
  },
  heroBadgeText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.gold,
  },
  heroStats: {
    flexDirection: "row" as const,
    gap: 10,
    marginTop: 16,
  },
  heroStat: {
    flex: 1,
    backgroundColor: c.card,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  heroStatVal: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: c.text,
  },
  heroStatLab: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },
  toolbar: { paddingHorizontal: 14, gap: 10, marginBottom: 8 },
  search: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: c.card,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
    paddingVertical: 10,
  },
  filters: { gap: 8 },
  chip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipOn: { backgroundColor: c.text, borderColor: c.text },
  chipText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  chipTextOn: { color: c.bg, fontWeight: "800" as const },
  youDock: {
    position: "absolute" as const,
    left: 10,
    right: 10,
    bottom: 62,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: "0 10px 28px rgba(0,0,0,0.16)",
  },
  youMeterRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 4 },
  youCard: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.blueSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.blue + "33",
  },
  youLabel: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.blue,
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  youRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  youRank: {
    fontSize: 20,
    fontWeight: "900" as const,
    color: c.blue,
    minWidth: 40,
  },
  youName: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: c.text,
  },
  youMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  milestone: { alignItems: "flex-end" as const },
  milestoneVal: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.blue,
  },
  milestoneLab: {
    fontSize: 10,
    fontWeight: "600" as const,
    color: c.muted,
  },
  podium: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  podiumCol: {
    flex: 1,
    alignItems: "center" as const,
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  podiumTall: {
    paddingTop: 18,
    marginBottom: 8,
    borderColor: c.gold + "55",
    boxShadow: shadow(0, 4, 12, c.gold, 0.2),
  },
  medal: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  medalText: { fontSize: 13, fontWeight: "900" as const },
  podiumName: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.text,
    textAlign: "center" as const,
  },
  podiumRep: {
    fontSize: 14,
    fontWeight: "900" as const,
    color: c.gold,
  },
  list: { paddingHorizontal: 14, gap: 8 },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rowYou: {
    borderColor: c.blue + "55",
    backgroundColor: c.blueSoft,
  },
  rank: {
    width: 36,
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.muted,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  nameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  name: {
    fontSize: 14.5,
    fontWeight: "800" as const,
    color: c.text,
    flexShrink: 1,
  },
  meta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  repBlock: { alignItems: "flex-end" as const },
  rep: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
  },
  repLab: {
    fontSize: 10,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  empty: {
    alignItems: "center" as const,
    paddingTop: 48,
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptyCopy: {
    fontSize: 13.5,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
  },
  retry: {
    marginTop: 8,
    backgroundColor: c.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: "#fff", fontWeight: "800" as const },
  guide: { padding: 14, gap: 12 },
  guideTitle: {
    fontSize: 17,
    fontWeight: "900" as const,
    color: c.text,
  },
  guideCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 8,
  },
  guideHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  guideCardTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  guideDesc: {
    fontSize: 12.5,
    color: c.muted,
    fontWeight: "500" as const,
  },
  guideAction: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  guideActionLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600" as const,
    color: c.text,
  },
  guidePoints: {
    fontSize: 13,
    fontWeight: "900" as const,
    color: c.blue,
  },
  inviteCta: {
    marginHorizontal: 14,
    marginTop: 20,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.softMint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.events + "33",
  },
  inviteCtaTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  inviteCtaSub: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
}));
