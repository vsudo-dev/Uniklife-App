import { useCallback, useEffect, useState } from "react";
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
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PostCard } from "@/components/post-card";
import { Avatar } from "@/components/avatar";
import { GlassTopBar, glassTopBarHeight } from "@/components/glass-top-bar";
import { PersonalizeSheet } from "@/components/personalize-sheet";
import { useSession } from "@/providers/session-provider";
import { supabase } from "@/lib/supabase";
import { colors } from "@/lib/theme";
import { fetchFeedPosts, fetchUpcomingEvents } from "@/lib/feed";
import type { FeedEvent, FeedPost } from "@/lib/types";

const welcome: FeedPost = {
  id: "welcome",
  kind: "update",
  text: "Welcome to Unikbiz. Build trust, find partners and grow your business network — posts with photos, video, requirements and events all appear here.",
  created_at: new Date().toISOString(),
  like_count: 84,
  comment_count: 9,
  share_count: 2,
  author: {
    id: "u",
    name: "Unikbiz",
    role: "India’s Business Operating System",
    verified: true,
  },
  media: [],
};

export default function Home() {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassTopBarHeight(insets.top, 52);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [posts, setPosts] = useState<FeedPost[]>([welcome]);
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [needsPersonalize, setNeedsPersonalize] = useState(false);

  // First run after auth: open the personalization sheet if the profile hasn't
  // completed it (onboarding_completed_at is null). Mirrors the web Home sheet.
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
      {/* Feed scrolls under status bar + glass nav (X-style) */}
      <Animated.FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <PostCard
            post={item}
            index={index}
            onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
          />
        )}
        onScroll={onScroll}
        scrollEventThrottle={16}
        // Allow content to draw under status bar / glass
        contentInsetAdjustmentBehavior="never"
        ListHeaderComponent={
          <>
            <Pressable onPress={() => router.navigate("/(tabs)/create")} style={styles.composer}>
              <Avatar name="You" size={38} />
              <Text style={styles.composerCopy}>Share an update, need or win…</Text>
              <Ionicons name="image-outline" color={colors.green} size={22} />
            </Pressable>

            {events.length > 0 && (
              <View style={styles.eventsBlock}>
                <View style={styles.eventsHead}>
                  <Text style={styles.sectionTitle}>Upcoming events</Text>
                  <Text style={styles.sectionSub}>From the network</Text>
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

            <View style={styles.stories}>
              <Text style={styles.sectionTitle}>Feed</Text>
              <Text style={styles.sectionSub}>
                Photos, video, requirements and updates — same as web
              </Text>
            </View>
          </>
        }
        contentContainerStyle={[
          styles.list,
          {
            paddingTop: headerH + 8,
            paddingBottom: 110 + insets.bottom,
          },
        ]}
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
            <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
          ) : (
            <Text style={styles.empty}>No posts yet — be the first to share.</Text>
          )
        }
      />

      {/* Sticky glass chrome over status bar + nav actions */}
      <GlassTopBar scrollY={scrollY} barHeight={52}>
        <Text style={styles.logo}>unikbiz</Text>
        <View style={styles.topActions}>
          <Pressable onPress={() => router.push("/notifications")} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="notifications-outline" color={colors.text} size={22} />
          </Pressable>
          <Pressable onPress={() => router.push("/search")} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="search-outline" color={colors.text} size={23} />
          </Pressable>
        </View>
      </GlassTopBar>
    </View>
  );
}

function EventChip({ event }: { event: FeedEvent }) {
  const when = event.starts_at
    ? new Date(event.starts_at).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "TBA";

  return (
    <View style={styles.eventCard}>
      {event.cover_url ? (
        <Image source={{ uri: event.cover_url }} style={styles.eventCover} />
      ) : (
        <View style={[styles.eventCover, styles.eventCoverFallback]}>
          <Ionicons name="calendar" size={28} color={colors.blue} />
        </View>
      )}
      <View style={styles.eventBody}>
        <Text style={styles.eventTitle} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={styles.eventMeta} numberOfLines={1}>
          {when}
          {event.city ? ` · ${event.city}` : ""}
          {event.mode ? ` · ${event.mode}` : ""}
        </Text>
        {event.host_name ? (
          <Text style={styles.eventHost} numberOfLines={1}>
            {event.host_name}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  list: { paddingBottom: 28 },
  logo: { fontWeight: "900", fontSize: 22, color: colors.text, letterSpacing: -1 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  composer: {
    marginHorizontal: 12,
    padding: 12,
    backgroundColor: colors.surface,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  composerCopy: { color: colors.muted, flex: 1, fontSize: 14 },
  stories: { paddingHorizontal: 17, paddingTop: 16, paddingBottom: 10 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  sectionSub: { color: colors.muted, marginTop: 2, fontSize: 13 },
  eventsBlock: { marginTop: 16 },
  eventsHead: { paddingHorizontal: 17, marginBottom: 10 },
  eventRow: { paddingHorizontal: 12, gap: 10 },
  eventCard: {
    width: 220,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  eventCover: { height: 88, width: "100%", backgroundColor: colors.softBlue },
  eventCoverFallback: { alignItems: "center", justifyContent: "center" },
  eventBody: { padding: 11 },
  eventTitle: { color: colors.text, fontWeight: "800", fontSize: 14, lineHeight: 18 },
  eventMeta: { color: colors.muted, fontSize: 11, marginTop: 4, fontWeight: "600" },
  eventHost: { color: colors.blue, fontSize: 11, marginTop: 4, fontWeight: "700" },
  empty: { textAlign: "center", color: colors.muted, marginTop: 40, fontSize: 14 },
});
