/**
 * Single post — the destination for a shared /post/<id> link.
 *
 * This route did not exist. Because the Android App Link intent filter claims
 * every unikbiz.com path with no pathPrefix, tapping a shared post link opened
 * the app and fell through to the app/[feature]/[id] catch-all, which rendered a
 * scaffold placeholder titled with the raw uuid. The link "worked" — it just
 * landed nowhere real.
 *
 * Renders the same PostCard the feed uses, so a linked post is the post the
 * sharer saw: identical media, reactions, poll, RFQ and comment behaviour.
 * `reelPosts` is deliberately omitted — there is no surrounding feed here, so a
 * tapped video opens as a single-page reel (PostCard's documented fallback).
 */
import { useCallback, useEffect, useState } from "react";
import { Document } from "@/components/ui/app-icon";
import { ActivityIndicator, RefreshControl, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { PostCard } from "@/components/post-card";
import { Btn } from "@/components/ui/press";
import { fetchPostById } from "@/lib/feed";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import type { FeedPost } from "@/lib/types";

type State = "loading" | "ready" | "missing" | "error";

export default function PostDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const H = glassHeaderHeight(insets.top);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const [post, setPost] = useState<FeedPost | null>(null);
  const [state, setState] = useState<State>("loading");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) {
      setState("missing");
      return;
    }
    try {
      const row = await fetchPostById(String(id));
      setPost(row);
      setState(row ? "ready" : "missing");
    } catch {
      setState("error");
    }
  }, [id]);

  useEffect(() => {
    let alive = true;
    setState("loading");
    void (async () => {
      if (!alive) return;
      await load();
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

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
        ) : state === "ready" && post ? (
          <PostCard post={post} index={0} variant="card" mediaActive />
        ) : (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>
              {state === "error" ? "Couldn’t load this post" : "Post unavailable"}
            </Text>
            <Text style={s.emptyCopy}>
              {state === "error"
                ? "Check your connection and try again."
                : "It may have been deleted, or it isn’t shared publicly."}
            </Text>
            <View style={s.emptyActions}>
              {state === "error" ? (
                <Btn label="Try again" size="md" onPress={onRefresh} />
              ) : null}
              <Btn
                label="Go to feed"
                size="md"
                variant={state === "error" ? "tonal" : "primary"}
                onPress={() => router.replace("/home" as never)}
              />
            </View>
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader
        title="Post"
        subtitle={post?.author?.name ?? undefined}
        back
        scrollY={scrollY}
      />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  spinner: { marginTop: 40 },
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
