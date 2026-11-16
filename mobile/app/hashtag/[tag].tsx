/**
 * Hashtag — every post carrying one `#tag`, newest first. Reached by tapping a
 * tag in any post body (components/linkified-text.tsx, ai-markdown.tsx), and
 * the native side of the web's /hashtag/[tag] page.
 *
 * Same shell as the single-post screen: glass header, pull to refresh, the
 * feed's own PostCard, and "Load more" for the next page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { PostCard } from "@/components/post-card";
import { Btn } from "@/components/ui/press";
import { fetchHashtagPosts } from "@/lib/feed";
import { normalizeHashtag } from "@/lib/hashtags";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import type { FeedPost } from "@/lib/types";

type State = "loading" | "ready" | "error";

function tagFrom(raw: unknown) {
  let v = String(raw ?? "");
  try {
    v = decodeURIComponent(v);
  } catch {
    /* already decoded */
  }
  return normalizeHashtag(v);
}

export default function HashtagScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tag: string }>();
  const tag = tagFrom(params.tag);
  const H = glassHeaderHeight(insets.top);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState<State>("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const gen = useRef(0);

  /* Rows that only matched a longer tag are dropped, so keep reading until a
     batch found something or the table ran out (a few pages at most). */
  const readFrom = useCallback(
    async (from: number) => {
      let at = from;
      let more = true;
      const found: FeedPost[] = [];
      for (let i = 0; i < 5 && more && found.length === 0; i++) {
        const page = await fetchHashtagPosts(tag, at);
        if (!page) return null;
        found.push(...page.posts);
        at = page.nextOffset;
        more = page.hasMore;
      }
      return { found, at, more };
    },
    [tag],
  );

  const load = useCallback(async () => {
    const my = ++gen.current;
    const r = await readFrom(0);
    if (my !== gen.current) return;
    if (!r) {
      setState("error");
      return;
    }
    setPosts(r.found);
    setOffset(r.at);
    setHasMore(r.more);
    setState("ready");
  }, [readFrom]);

  useEffect(() => {
    setState("loading");
    setPosts([]);
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    const my = gen.current;
    const r = await readFrom(offset);
    setLoadingMore(false);
    if (!r || my !== gen.current) return;
    setPosts((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      return [...prev, ...r.found.filter((p) => !seen.has(p.id))];
    });
    setOffset(r.at);
    setHasMore(r.more);
  }, [loadingMore, offset, readFrom]);

  const subtitle =
    state === "ready" ? `${posts.length}${hasMore ? "+" : ""} ${posts.length === 1 && !hasMore ? "post" : "posts"}` : undefined;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingTop: H,
          paddingBottom: Math.max(insets.bottom, 24) + 24,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.blue}
            colors={[colors.blue as string]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={H}
          />
        }
      >
        {state === "loading" ? (
          <ActivityIndicator color={colors.blue} style={s.spinner} />
        ) : state === "error" ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Couldn’t load posts</Text>
            <Text style={s.emptyCopy}>Check your connection and try again.</Text>
            <View style={s.emptyActions}>
              <Btn label="Try again" size="md" onPress={onRefresh} />
            </View>
          </View>
        ) : posts.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>No posts with #{tag} yet</Text>
            <Text style={s.emptyCopy}>Add #{tag} to a post and it will show up here.</Text>
          </View>
        ) : (
          <View style={s.list}>
            {posts.map((p, i) => (
              <PostCard key={p.id} post={p} index={i} variant="card" />
            ))}
            {hasMore ? (
              <View style={s.more}>
                <Btn
                  label={loadingMore ? "Loading…" : "Load more"}
                  size="md"
                  variant="tonal"
                  onPress={() => void loadMore()}
                />
              </View>
            ) : null}
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader title={`#${tag}`} subtitle={subtitle} back scrollY={scrollY} />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  spinner: { marginTop: 40 },
  list: { gap: 10 },
  more: { alignItems: "center", paddingTop: 8 },
  empty: { alignItems: "center", paddingHorizontal: 32, paddingTop: 56 },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  emptyCopy: {
    color: colors.muted,
    textAlign: "center",
    lineHeight: 21,
    marginTop: 8,
  },
  emptyActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
    alignItems: "center",
  },
}));
