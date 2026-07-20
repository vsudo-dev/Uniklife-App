import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PostCard } from "@/components/post-card";
import { Avatar } from "@/components/avatar";
import { GlassTopBar, glassTopBarHeight } from "@/components/glass-top-bar";
import { PersonalizeSheet } from "@/components/personalize-sheet";
import { useSession } from "@/providers/session-provider";
import { supabase } from "@/lib/supabase";
import { colors } from "@/lib/theme";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { fetchFeedPosts, fetchUpcomingEvents } from "@/lib/feed";
import type { FeedEvent, FeedPost, Profile } from "@/lib/types";

type FeedFilter =
  | "all"
  | "requirement"
  | "poll"
  | "video"
  | "event"
  | "achievement";

const welcome: FeedPost = {
  id: "welcome",
  kind: "update",
  text: "Welcome to Unikbiz — India’s business network. Share updates, requirements, wins and events. React, comment and grow with people who move business forward.",
  created_at: new Date().toISOString(),
  like_count: 84,
  comment_count: 9,
  share_count: 2,
  author: {
    id: "u",
    name: "Unikbiz",
    role: "Business Operating System",
    verified: true,
  },
  media: [],
};

const FILTERS: { id: FeedFilter; label: string }[] = [
  { id: "all", label: "For you" },
  { id: "poll", label: "Polls" },
  { id: "video", label: "Video" },
  { id: "requirement", label: "Requirements" },
  { id: "event", label: "Events" },
  { id: "achievement", label: "Wins" },
];

/** Open create tab with post type / media intent pre-selected. */
function openCreate(opts?: { kind?: string; media?: "image" | "video" | "photo" }) {
  const params: Record<string, string> = {};
  if (opts?.kind) params.kind = opts.kind;
  if (opts?.media) params.media = opts.media === "photo" ? "image" : opts.media;
  router.navigate({
    pathname: "/(tabs)/create",
    params,
  } as never);
}

const STORY_RING: [string, string] = ["#1D4ED8", "#7C3AED"];

export default function Home() {
  const { colors } = useTheme();
  const styles = useStyles();

  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassTopBarHeight(insets.top, 52);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const meName =
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "You";

  const [posts, setPosts] = useState<FeedPost[]>([welcome]);
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [needsPersonalize, setNeedsPersonalize] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>("all");

  useEffect(() => {
    if (!userId || !supabase) return;
    let active = true;
    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("onboarding_completed_at")
        .eq("id", userId)
        .maybeSingle();
      if (active && data && !data.onboarding_completed_at) setNeedsPersonalize(true);
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  const load = useCallback(async () => {
    try {
      const [feed, upcoming] = await Promise.all([
        fetchFeedPosts(40),
        fetchUpcomingEvents(8),
      ]);
      setPosts(feed.length ? feed : [welcome]);
      setEvents(upcoming);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (filter === "all") return posts;
    if (filter === "poll") return posts.filter((p) => p.kind === "poll" || !!p.poll);
    if (filter === "video") {
      return posts.filter((p) => (p.media ?? []).some((m) => m.kind === "video"));
    }
    if (filter === "event") {
      return posts.filter((p) => p.kind === "event");
    }
    return posts.filter((p) => p.kind === filter);
  }, [posts, filter]);

  /** Story avatars from recent distinct authors (FB/IG density). */
  const storyPeople = useMemo(() => {
    const seen = new Set<string>();
    const list: Profile[] = [];
    for (const p of posts) {
      const a = p.author;
      if (!a?.id || a.id === "u" || seen.has(a.id)) continue;
      seen.add(a.id);
      list.push(a);
      if (list.length >= 12) break;
    }
    return list;
  }, [posts]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  return (
    <View style={styles.page}>
      <PersonalizeSheet
        visible={needsPersonalize}
        userId={userId}
        onDone={() => setNeedsPersonalize(false)}
      />

      <Animated.FlatList
        data={filtered}
        extraData={filter}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <PostCard
            post={item}
            index={index}
            variant="feed"
            onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
          />
        )}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            {/* Stories — Facebook / LinkedIn density, Unikbiz network */}
            <View style={styles.storiesBlock}>
              <Animated.FlatList
                horizontal
                data={[
                  { id: "__you__", name: meName, avatar_url: undefined, isYou: true },
                  ...storyPeople.map((p) => ({
                    id: p.id,
                    name: p.name,
                    avatar_url: p.avatar_url,
                    isYou: false,
                  })),
                ]}
                keyExtractor={(item) => item.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.storiesRow}
                renderItem={({ item }) =>
                  item.isYou ? (
                    <Pressable
                      style={styles.storyItem}
                      onPress={() => openCreate()}
                      accessibilityLabel="Add your update"
                    >
                      <View style={styles.storyYouRing}>
                        <Avatar name={meName} size={56} />
                        <View style={styles.storyPlus}>
                          <Ionicons name="add" size={14} color="#fff" />
                        </View>
                      </View>
                      <Text style={styles.storyLabel} numberOfLines={1}>
                        Your story
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable style={styles.storyItem} accessibilityLabel={item.name}>
                      <LinearGradient colors={STORY_RING} style={styles.storyRing}>
                        <View style={styles.storyRingInner}>
                          <Avatar name={item.name} uri={item.avatar_url} size={52} />
                        </View>
                      </LinearGradient>
                      <Text style={styles.storyLabel} numberOfLines={1}>
                        {item.name.split(" ")[0]}
                      </Text>
                    </Pressable>
                  )
                }
              />
            </View>

            {/* X / IG composer entry */}
            <View style={styles.composerCard}>
              <Pressable
                onPress={() => openCreate()}
                style={styles.composer}
                accessibilityRole="button"
                accessibilityLabel="Create a post"
              >
                <Avatar name={meName} size={40} />
                <View style={styles.composerField}>
                  <Text style={styles.composerCopy}>What&apos;s happening?</Text>
                </View>
              </Pressable>
              <View style={styles.composerActions}>
                <ComposerAction
                  icon="image-outline"
                  label="Photo"
                  color={colors.green}
                  onPress={() => openCreate({ media: "image" })}
                />
                <ComposerAction
                  icon="videocam-outline"
                  label="Video"
                  color={colors.blue}
                  onPress={() => openCreate({ media: "video" })}
                />
                <ComposerAction
                  icon="stats-chart-outline"
                  label="Poll"
                  color="#0891B2"
                  onPress={() => openCreate({ kind: "poll" })}
                />
                <ComposerAction
                  icon="briefcase-outline"
                  label="RFQ"
                  color={colors.orange}
                  onPress={() => openCreate({ kind: "requirement" })}
                />
              </View>
            </View>

            {/* Events story rail */}
            {events.length > 0 && (
              <View style={styles.eventsBlock}>
                <View style={styles.eventsHead}>
                  <Text style={styles.railTitle}>Upcoming events</Text>
                  <Pressable hitSlop={8} onPress={() => router.push("/events" as never)}>
                    <Text style={styles.railLink}>See all</Text>
                  </Pressable>
                </View>
                <Animated.FlatList
                  horizontal
                  data={events}
                  keyExtractor={(e) => e.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.eventRow}
                  renderItem={({ item }) => <EventChip event={item} />}
                />
              </View>
            )}

            {/* Network shortcuts — LinkedIn “grow” density */}
            <View style={styles.shortcuts}>
              <Shortcut
                icon="business-outline"
                label="Directory"
                onPress={() => router.push("/directory" as never)}
              />
              <Shortcut
                icon="people-outline"
                label="Communities"
                onPress={() => router.push("/communities" as never)}
              />
              <Shortcut
                icon="school-outline"
                label="Learning"
                onPress={() => router.push("/learning" as never)}
              />
              <Shortcut
                icon="storefront-outline"
                label="Market"
                onPress={() => router.push("/explore" as never)}
              />
            </View>

            {/* Feed segments — X “For you” + Unikbiz kinds */}
            <View style={styles.segments}>
              <Animated.FlatList
                horizontal
                data={FILTERS}
                keyExtractor={(f) => f.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.segmentsRow}
                extraData={filter}
                renderItem={({ item: f }) => {
                  const on = filter === f.id;
                  return (
                    <Pressable
                      onPress={() => setFilter(f.id)}
                      style={[styles.seg, on && styles.segOn]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.segText, on && styles.segTextOn]}>{f.label}</Text>
                    </Pressable>
                  );
                }}
              />
            </View>
          </>
        }
        contentContainerStyle={{
          paddingTop: headerH,
          paddingBottom: 96 + insets.bottom,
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
            progressViewOffset={headerH}
          />
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 48 }} />
          ) : (
            <View style={styles.emptyWrap}>
              <Ionicons name="newspaper-outline" size={36} color={colors.muted} />
              <Text style={styles.emptyTitle}>Nothing here yet</Text>
              <Text style={styles.empty}>
                {filter === "all"
                  ? "Be the first to share an update with the network."
                  : `No ${FILTERS.find((f) => f.id === filter)?.label.toLowerCase()} posts right now.`}
              </Text>
              <Pressable
                onPress={() =>
                  openCreate(
                    filter === "poll"
                      ? { kind: "poll" }
                      : filter === "requirement"
                        ? { kind: "requirement" }
                        : filter === "event"
                          ? { kind: "event" }
                          : filter === "achievement"
                            ? { kind: "achievement" }
                            : filter === "video"
                              ? { media: "video" }
                              : undefined,
                  )
                }
                style={styles.emptyBtn}
              >
                <Text style={styles.emptyBtnText}>Create a post</Text>
              </Pressable>
            </View>
          )
        }
        ItemSeparatorComponent={null}
      />

      {/* Sticky top bar — X / LinkedIn */}
      <GlassTopBar scrollY={scrollY} barHeight={52}>
        <Text style={styles.logo}>
          unik<Text style={styles.logoAccent}>biz</Text>
        </Text>
        <View style={styles.topActions}>
          <Pressable onPress={() => router.push("/search")} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="search-outline" color={colors.text} size={22} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/notifications")}
            hitSlop={10}
            style={styles.iconBtn}
          >
            <Ionicons name="notifications-outline" color={colors.text} size={22} />
          </Pressable>
        </View>
      </GlassTopBar>
    </View>
  );
}

function ComposerAction({
  icon,
  label,
  color,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <Pressable onPress={onPress} style={styles.composerAct} hitSlop={4}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={styles.composerActLabel}>{label}</Text>
    </Pressable>
  );
}

function Shortcut({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <Pressable onPress={onPress} style={styles.shortcut}>
      <View style={styles.shortcutIcon}>
        <Ionicons name={icon} size={18} color={colors.blue} />
      </View>
      <Text style={styles.shortcutLabel}>{label}</Text>
    </Pressable>
  );
}

function EventChip({ event }: { event: FeedEvent }) {
  const { colors } = useTheme();
  const styles = useStyles();

  const when = event.starts_at
    ? new Date(event.starts_at).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "TBA";
  const href = `/event/${encodeURIComponent(event.slug || event.id)}`;

  return (
    <Pressable style={styles.eventCard} onPress={() => router.push(href as never)}>
      {event.cover_url ? (
        <Image source={{ uri: event.cover_url }} style={styles.eventCover} />
      ) : (
        <View style={[styles.eventCover, styles.eventCoverFallback]}>
          <Ionicons name="calendar" size={26} color={colors.blue} />
        </View>
      )}
      <View style={styles.eventBody}>
        <Text style={styles.eventTitle} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={styles.eventMeta} numberOfLines={1}>
          {when}
          {event.city ? ` · ${event.city}` : ""}
        </Text>
        {event.host_name ? (
          <Text style={styles.eventHost} numberOfLines={1}>
            {event.host_name}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  logo: {
    fontWeight: "900",
    fontSize: 22,
    color: colors.text,
    letterSpacing: -1.2,
  },
  logoAccent: { color: colors.blue },
  topActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(128,128,128,0.08)",
  },

  /* Stories rail */
  storiesBlock: {
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    paddingVertical: 12,
  },
  storiesRow: {
    paddingHorizontal: 12,
    gap: 14,
  },
  storyItem: {
    width: 72,
    alignItems: "center",
  },
  storyYouRing: {
    position: "relative",
    width: 60,
    height: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  storyPlus: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.card,
  },
  storyRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    padding: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  storyRingInner: {
    borderRadius: 28,
    padding: 2,
    backgroundColor: colors.card,
  },
  storyLabel: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
    width: "100%",
    textAlign: "center",
  },

  /* Composer — LinkedIn / Facebook card */
  composerCard: {
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    paddingBottom: 4,
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
  },
  composerField: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    backgroundColor: colors.bg,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  composerCopy: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  composerActions: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginHorizontal: 8,
  },
  composerAct: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  composerActLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: colors.muted,
  },

  /* Events rail */
  eventsBlock: {
    backgroundColor: colors.card,
    marginTop: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  eventsHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    marginBottom: 10,
  },
  railTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  railLink: { color: colors.blue, fontSize: 13, fontWeight: "700" },
  eventRow: { paddingHorizontal: 12, gap: 10 },
  eventCard: {
    width: 200,
    backgroundColor: colors.bg,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: "hidden",
  },
  eventCover: { height: 84, width: "100%", backgroundColor: colors.softBlue },
  eventCoverFallback: { alignItems: "center", justifyContent: "center" },
  eventBody: { padding: 10 },
  eventTitle: {
    color: colors.text,
    fontWeight: "800",
    fontSize: 13.5,
    lineHeight: 17,
    letterSpacing: -0.2,
  },
  eventMeta: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
    fontWeight: "600",
  },
  eventHost: {
    color: colors.blue,
    fontSize: 11,
    marginTop: 3,
    fontWeight: "700",
  },

  /* Network shortcuts */
  shortcuts: {
    flexDirection: "row",
    backgroundColor: colors.card,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    gap: 4,
  },
  shortcut: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  shortcutIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.softBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
  },

  /* Segments */
  segments: {
    backgroundColor: colors.card,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  segmentsRow: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: "center" as const,
  },
  seg: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  segOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  segText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  segTextOn: { color: "#FFFFFF", fontWeight: "800" },

  emptyWrap: {
    alignItems: "center",
    paddingTop: 48,
    paddingHorizontal: 32,
    backgroundColor: colors.card,
    minHeight: 280,
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  empty: {
    textAlign: "center",
    color: colors.muted,
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
  },
  emptyBtn: {
    marginTop: 16,
    backgroundColor: colors.blue,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
}));
