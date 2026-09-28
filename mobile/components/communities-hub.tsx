/**
 * Communities hub — the directory of district communities.
 *
 * WHAT THE DATA ACTUALLY IS
 *
 * Fifty-nine communities, fifty-eight of them districts, in two states, and
 * not one of them with a cover image. The previous version dressed that up:
 * it merged twenty-one hardcoded communities into the list ("Coimbatore
 * Industrial & Foundry Hub · 14.8k members") with fake ids that broke Join,
 * and offered Manufacturing / Tech / Trade / Services filters that matched
 * only those fakes. What looked like a rich directory was a real one hidden
 * behind a mock one.
 *
 * This shows the real thing and makes it handsome. The axis a district
 * directory actually has is state → district, so that is the structure:
 * your own district first, the ones you have joined as a quick rail, then
 * every state as a section of district tiles. The filter rail is built from
 * the states present in the data, not typed in.
 *
 * WHY THE TILES HAVE COLOUR
 *
 * No community has an image, and a grid of fifty-eight grey placeholders is
 * exactly the "plain and old" look. Each tile takes a hue from a stable hash
 * of its name — Hyderabad is always the same teal, Tirupati the same violet —
 * with a two-letter monogram. It reads as designed, it survives a real cover
 * being uploaded later (the image simply replaces the gradient), and it costs
 * nothing.
 *
 * Optimistic join, the member's district via `resolveDistrict`, the cache key
 * and the pull-to-refresh all carry over unchanged.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeInDown, useAnimatedScrollHandler, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Touchable } from "@/components/ui/press";
import { ScreenEmpty } from "@/components/ui/layout";
import { Check, Layers, MapPin, Plus, Search, XCircle } from "@/components/ui/app-icon";
import type { ReiconProps } from "@/components/ui/tint-icon";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { communityPathSlug, fetchCommunities, toggleJoinCommunity, type Community } from "@/lib/communities";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { supabase } from "@/lib/supabase";
import { resolveDistrict } from "@/lib/districts";
import { createThemedStyles } from "@/lib/themed-styles";
import { monogram, tileColors } from "@/lib/community-face";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { useMiniPlayerInset } from "@/components/lms-mini-player";
import { glassTabBarHeight } from "@/components/glass-tab-bar";

const PAD = 16;
const GAP = 10;

/* ------------------------------------------------------------- grouping */

type StateGroup = { state: string; items: Community[] };

function stateOf(c: Community): string {
  if (c.state) return c.state;
  const loc = c.location ?? "";
  const after = loc.split(",")[1]?.trim();
  return after || "Other";
}

function isDistrict(c: Community): boolean {
  return c.category === "District" || (c.type ?? "").toLowerCase() === "district" || !!c.district;
}

/* ------------------------------------------------------------- the hub */

export function CommunitiesHub({ title = "Communities", inTab = false }: { title?: string; inTab?: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();
  const reduceMotion = useReducedMotion();
  const { me } = useSession();
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const { width } = useWindowDimensions();
  const COMMUNITIES_KEY = key("communities");

  const { data: rows = [], loading, refresh: load } = useCached(COMMUNITIES_KEY, fetchCommunities, { ttl: 0 });

  /* Never a disk copy, always a fresh read on mount and on focus; the in-memory
     list only bridges the moment the fetch is running. */
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /* Live while mounted: any community edit (low-write table, so unfiltered) and
     the viewer's own joins/leaves (filtered to their user id). Debounced 1s. */
  const { session } = useSession();
  const uid = session?.user?.id ?? null;
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    /* Throttled, not debounced, and at 5 s: every join anywhere rewrites
       communities.member_count, so a bulk import or a busy district fires this
       unfiltered subscription continuously. A 1 s debounce reloaded the whole
       hub over and over (or, under a steady stream, starved it). Now at most
       one reload per 5 s window, trailing the first event in it. */
    const bump = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void load();
      }, 5000);
    };
    let ch = client
      .channel(`communities-hub-${uid ?? "anon"}-${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "communities" }, bump);
    if (uid) {
      ch = ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "community_members", filter: `user_id=eq.${uid}` },
        bump,
      );
    }
    ch.subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void client.removeChannel(ch);
    };
  }, [uid, load]);

  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("all");

  const scrollRef = useRef<ScrollView>(null);
  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => { scrollY.value = e.contentOffset.y; } });

  const tileW = Math.floor((width - PAD * 2 - GAP) / 2);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function onToggleJoin(c: Community) {
    haptic(c.joined ? "selection" : "success");
    const nextJoined = !c.joined;
    const newCount = Math.max(0, (c.memberCount || 0) + (nextJoined ? 1 : -1));
    update<Community[]>(COMMUNITIES_KEY, (prev) =>
      prev.map((item) =>
        item.id === c.id
          ? { ...item, joined: nextJoined, memberCount: newCount, members: newCount >= 1000 ? `${(newCount / 1000).toFixed(1)}k` : String(newCount) }
          : item,
      ),
    );
    const res = await toggleJoinCommunity(c.id, !!c.joined);
    if (res.error) {
      toastError("Could not update", res.error);
      await load();
    } else if (nextJoined) {
      toastSuccess("Joined", `You are now a member of ${c.name}`);
    }
  }

  /* The member's own district, if their city resolves to one. */
  const myOfficial = useMemo(() => {
    const ref = resolveDistrict(me?.city);
    if (!ref) return null;
    const want = ref.name.toLowerCase();
    const pool = rows.filter(isDistrict);
    return pool.find((c) => (c.district || "").toLowerCase() === want) ?? pool.find((c) => c.name.toLowerCase().includes(want)) ?? null;
  }, [rows, me?.city]);

  const joined = useMemo(() => rows.filter((c) => c.joined), [rows]);

  /* The filter rail is whatever states the data holds, in order of size. */
  const states = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of rows) counts.set(stateOf(c), (counts.get(stateOf(c)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([state]) => state);
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((c) => {
        if (q) {
          const hay = `${c.name} ${c.district ?? ""} ${c.location ?? ""} ${stateOf(c)} ${c.blurb ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (filter === "joined") return !!c.joined;
        if (filter !== "all") return stateOf(c) === filter;
        return true;
      })
      .sort((a, b) => {
        if (!!a.joined !== !!b.joined) return a.joined ? -1 : 1;
        if ((b.memberCount || 0) !== (a.memberCount || 0)) return (b.memberCount || 0) - (a.memberCount || 0);
        return a.name.localeCompare(b.name);
      });
  }, [rows, filter, query]);

  const groups = useMemo<StateGroup[]>(() => {
    const m = new Map<string, Community[]>();
    for (const c of rows) {
      const st = stateOf(c);
      m.set(st, [...(m.get(st) ?? []), c]);
    }
    return states.map((state) => ({
      state,
      items: (m.get(state) ?? []).sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0) || a.name.localeCompare(b.name)),
    }));
  }, [rows, states]);

  const browsing = !query.trim() && filter === "all";

  return (
    <View style={s.page}>
      {loading && rows.length === 0 ? (
        <View style={s.centerLoading}><ActivityIndicator color={colors.blue} size="large" /></View>
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.blue} colors={[colors.blue]} progressBackgroundColor={colors.surface} progressViewOffset={H} />
          }
          contentContainerStyle={{ paddingTop: H + 8, paddingBottom: (inTab ? glassTabBarHeight(insets.bottom) : insets.bottom) + 16 + miniInset, gap: 22 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ paddingHorizontal: PAD, gap: 10 }}>
            <View style={s.searchBar}>
              <Search size={17} color={colors.muted3} strokeWidth={2.2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search districts and states"
                placeholderTextColor={colors.muted3}
                style={s.searchInput}
                returnKeyType="search"
                autoCapitalize="none"
              />
              {query ? (
                <Touchable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
                  <XCircle size={17} color={colors.muted3} strokeWidth={2} />
                </Touchable>
              ) : null}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <Chip label="All" Icon={Layers} on={filter === "all"} onPress={() => setFilter("all")} />
              {states.map((st) => (
                <Chip key={st} label={st} Icon={MapPin} on={filter === st} onPress={() => setFilter(st)} />
              ))}
              <Chip label="Joined" Icon={Check} on={filter === "joined"} count={joined.length} onPress={() => setFilter("joined")} />
            </ScrollView>
          </View>

          {browsing ? (
            <>
              {myOfficial ? (
                <View style={{ paddingHorizontal: PAD }}>
                  <DistrictHero community={myOfficial} onOpen={() => openCommunity(myOfficial)} onToggleJoin={() => void onToggleJoin(myOfficial)} />
                </View>
              ) : null}

              {joined.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <SectionHead title="Yours" count={`${joined.length}`} pad />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: GAP }}>
                    {joined.map((c) => (
                      <MiniTile key={c.id} community={c} onOpen={() => openCommunity(c)} />
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {groups.map((g) => (
                <View key={g.state} style={{ gap: 10 }}>
                  <SectionHead
                    title={g.state}
                    count={`${g.items.length} district${g.items.length === 1 ? "" : "s"}`}
                    onMore={g.items.length > 6 ? () => setFilter(g.state) : undefined}
                    pad
                  />
                  <View style={s.grid}>
                    {g.items.slice(0, 6).map((c, i) => (
                      <Animated.View key={c.id} entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 6) * 28).duration(220)}>
                        <DistrictTile community={c} width={tileW} onOpen={() => openCommunity(c)} onToggleJoin={() => void onToggleJoin(c)} />
                      </Animated.View>
                    ))}
                  </View>
                </View>
              ))}
            </>
          ) : (
            <View style={{ gap: 10 }}>
              <SectionHead
                title={query.trim() ? `Results for “${query.trim()}”` : filter === "joined" ? "Joined" : filter}
                count={`${filtered.length} ${filtered.length === 1 ? "community" : "communities"}`}
                pad
              />
              {filtered.length === 0 ? (
                <ScreenEmpty
                  title="No communities found"
                  body="Try another district or state, or clear the filter."
                  cta="Show all"
                  onCta={() => { setFilter("all"); setQuery(""); }}
                />
              ) : (
                <View style={s.grid}>
                  {filtered.map((c, i) => (
                    <Animated.View key={c.id} entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 8) * 24).duration(200)}>
                      <DistrictTile community={c} width={tileW} onOpen={() => openCommunity(c)} onToggleJoin={() => void onToggleJoin(c)} />
                    </Animated.View>
                  ))}
                </View>
              )}
            </View>
          )}
        </Animated.ScrollView>
      )}

      <GlassHeader title={title} back={!inTab} scrollY={scrollY} />
    </View>
  );
}

function openCommunity(c: Community) {
  router.push(`/community/${communityPathSlug(c)}` as never);
}

/* ------------------------------------------------------------- pieces */

function Chip({ label, Icon, on, count, onPress }: { label: string; Icon: ComponentType<ReiconProps>; on: boolean; count?: number; onPress: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable haptics="selection" onPress={() => { onPress(); }} style={[s.chip, on && { backgroundColor: colors.blue }]} accessibilityRole="button" accessibilityLabel={label} selected={on}>
      <Icon size={13} color={on ? colors.white : colors.muted} strokeWidth={2.2} />
      <Text style={[s.chipText, on && { color: colors.white }]}>{label}</Text>
      {count ? <Text style={[s.chipCount, on && { color: colors.white, opacity: 0.85 }]}>{count}</Text> : null}
    </Touchable>
  );
}

function SectionHead({ title, count, onMore, pad }: { title: string; count?: string; onMore?: () => void; pad?: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.sectionHead, pad && { paddingHorizontal: PAD + 2 }]}>
      <Text style={s.sectionTitle}>{title}</Text>
      {onMore ? (
        <Touchable onPress={onMore} hitSlop={8} accessibilityLabel={`See all ${title}`}>
          <Text style={{ color: colors.blue, fontSize: 12.5, fontWeight: "700" }}>See all</Text>
        </Touchable>
      ) : count ? (
        <Text style={s.sectionCount}>{count}</Text>
      ) : null}
    </View>
  );
}

/** The coloured face of a community: its image if it ever gets one, else a gradient monogram. */
function Face({ community: c, height, radius = 18, size = 26 }: { community: Community; height: number; radius?: number; size?: number }) {
  const { isDark } = useTheme();
  const [a, b] = tileColors(c.name, isDark);
  if (c.coverUrl || c.avatarUrl) {
    return <Image source={{ uri: c.coverUrl || c.avatarUrl }} style={{ height, borderRadius: radius }} contentFit="cover" transition={140} />;
  }
  return (
    <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height, borderRadius: radius, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", top: -height * 0.35, right: -height * 0.2, width: height * 0.9, height: height * 0.9, borderRadius: height, backgroundColor: "rgba(255,255,255,0.10)" }} />
      <Text style={{ color: "#fff", fontSize: size, fontWeight: "800", letterSpacing: 1 }}>{monogram(c.name)}</Text>
    </LinearGradient>
  );
}

function JoinPill({ joined, onPress, light }: { joined?: boolean; onPress: () => void; light?: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();
  const bg = joined ? (light ? "rgba(255,255,255,0.22)" : colors.card2) : light ? "#fff" : colors.blue;
  const fg = joined ? (light ? "#fff" : colors.muted) : light ? colors.blue : "#fff";
  return (
    <Touchable onPress={onPress} scaleTo={0.92} hitSlop={6} style={[s.join, { backgroundColor: bg }]} accessibilityLabel={joined ? "Leave community" : "Join community"}>
      {joined ? <Check size={12} color={fg} strokeWidth={2.6} /> : <Plus size={12} color={fg} strokeWidth={2.6} />}
      <Text style={[s.joinText, { color: fg }]}>{joined ? "Joined" : "Join"}</Text>
    </Touchable>
  );
}

function DistrictTile({ community: c, width, onOpen, onToggleJoin }: { community: Community; width: number; onOpen: () => void; onToggleJoin: () => void }) {
  const s = useStyles();
  const place = c.district ? stateOf(c) : c.location || c.category || "Community";
  return (
    <Touchable onPress={onOpen} style={[s.tile, { width }]} accessibilityLabel={`Open ${c.name}`}>
      <Face community={c} height={92} />
      <View style={{ gap: 3, paddingTop: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={s.tileName} numberOfLines={1}>{c.name}</Text>
          {c.verified ? <VerifiedBadge size={13} /> : null}
        </View>
        <Text style={s.tileMeta} numberOfLines={1}>{place} · {c.members} member{c.memberCount === 1 ? "" : "s"}</Text>
      </View>
      <View style={{ paddingTop: 10 }}>
        <JoinPill joined={c.joined} onPress={onToggleJoin} />
      </View>
    </Touchable>
  );
}

function MiniTile({ community: c, onOpen }: { community: Community; onOpen: () => void }) {
  const s = useStyles();
  return (
    <Touchable onPress={onOpen} style={{ width: 96, gap: 6 }} accessibilityLabel={`Open ${c.name}`}>
      <Face community={c} height={72} radius={16} size={20} />
      <Text style={[s.tileName, { fontSize: 12.5 }]} numberOfLines={1}>{c.name}</Text>
    </Touchable>
  );
}

function DistrictHero({ community: c, onOpen, onToggleJoin }: { community: Community; onOpen: () => void; onToggleJoin: () => void }) {
  const { isDark } = useTheme();
  const s = useStyles();
  const [a, b] = tileColors(c.name, isDark);
  return (
    <Touchable onPress={onOpen} style={s.hero} accessibilityLabel={`Open ${c.name}, your district`}>
      {c.coverUrl ? (
        <Image source={{ uri: c.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      )}
      <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]} locations={[0.3, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={{ position: "absolute", top: -60, right: -40, width: 200, height: 200, borderRadius: 100, backgroundColor: "rgba(255,255,255,0.10)" }} />
      <View style={s.heroBody}>
        <View style={s.heroKicker}>
          <MapPin size={11} color="#fff" strokeWidth={2.4} />
          <Text style={s.heroKickerText}>Your district</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={s.heroName} numberOfLines={1}>{c.name}</Text>
          {c.verified ? <VerifiedBadge size={16} color="#fff" /> : null}
        </View>
        <Text style={s.heroMeta} numberOfLines={1}>{stateOf(c)} · {c.members} member{c.memberCount === 1 ? "" : "s"}</Text>
      </View>
      <View style={{ position: "absolute", top: 14, right: 14 }}>
        <JoinPill joined={c.joined} onPress={onToggleJoin} light />
      </View>
    </Touchable>
  );
}

/* ------------------------------------------------------------- styles */

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centerLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  searchBar: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.inputBg },
  searchInput: { flex: 1, paddingVertical: 10, color: c.text, fontSize: 14.5, fontWeight: "500" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: c.card2 },
  chipText: { color: c.muted, fontSize: 13, fontWeight: "700" },
  chipCount: { color: c.muted3, fontSize: 12, fontWeight: "700" },
  sectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 2 },
  sectionTitle: { color: c.text, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  sectionCount: { color: c.muted3, fontSize: 12.5, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, paddingHorizontal: PAD },
  tile: { backgroundColor: c.card, borderRadius: 20, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
  tileName: { color: c.text, fontSize: 14.5, fontWeight: "700", letterSpacing: -0.2, flexShrink: 1 },
  tileMeta: { color: c.muted3, fontSize: 12, fontWeight: "500" },
  join: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  joinText: { fontSize: 12.5, fontWeight: "700" },
  hero: { height: 176, borderRadius: 24, overflow: "hidden", backgroundColor: c.card2, justifyContent: "flex-end" },
  heroBody: { padding: 16, gap: 4 },
  heroKicker: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, marginBottom: 4 },
  heroKickerText: { color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  heroName: { color: "#fff", fontSize: 22, fontWeight: "800", letterSpacing: -0.4, flexShrink: 1 },
  heroMeta: { color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: "600" },
}));
