import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshControl,
  StyleSheet,
  Text,
  type ViewToken,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeOut,
  runOnJS,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type EntryAnimationsValues,
  type SharedValue,
} from "react-native-reanimated";
import { ArrowUp } from "@/components/ui/app-icon";
import {
  Calendar,
  Image as Image2,
  VideoPlay,
  ChartBar,} from "@/components/ui/app-icon";
import { SpringPress, type ReiconProps, type TintName } from "@/components/ui/tint-icon";
import { ScreenEmpty } from "@/components/ui/layout";
import { Touchable } from "@/components/ui/press";
import { SkeletonList } from "@/components/ui/skeleton";
import { useLocalSearchParams, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PostCard } from "@/components/post-card";
import { dismissReactionTrays } from "@/components/reaction-tray";
import { FeedFlipRail } from "@/components/feed-flip-rail";
import { PromoBanner } from "@/components/promo-banner";
import { PeopleRail, SuppliersRail } from "@/components/feed-rails";
import { Avatar } from "@/components/avatar";
import { PanePager } from "@/components/pane-pager";
import { ExplorePanel } from "@/components/explore-panel";
import {
  FeedFilterSheet,
  feedFilterMeta,
  type FeedFilter,
} from "@/components/feed-filter-sheet";
import type { HomePane } from "@/components/home-segment";
import { XTopBar, xTopBarHeight } from "@/components/x-top-bar";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { useSystemUI } from "@/providers/system-ui-provider";
import { useSession } from "@/providers/session-provider";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { useSurfaces } from "@/lib/surfaces";
import { supabase } from "@/lib/supabase";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { fetchFeedPosts, fetchUpcomingEvents } from "@/lib/feed";
import { engagedTopicsFrom, rankForYou, rankTrending } from "@/lib/feed-rank";
import { hydrateFeedSeen, markPostSeen } from "@/lib/feed-seen";
import { haptic } from "@/lib/haptics";
import { fetchFollowedBusinessIds } from "@/lib/business-social";
import { fetchConnectionIds, loadSavedPostIds } from "@/lib/profiles";
import { key, peek, put } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import type { FeedEvent, FeedPost } from "@/lib/types";
import { useMiniPlayerInset } from "@/components/lms-mini-player";

/** Open create tab with post type / media intent pre-selected. */
function openCreate(opts?: { kind?: string; media?: "image" | "video" | "photo" }) {
  const params: Record<string, string> = {};
  if (opts?.kind) params.kind = opts.kind;
  if (opts?.media) params.media = opts.media === "photo" ? "image" : opts.media;
  router.navigate({
    pathname: "/create/post",
    params,
  } as never);
}

export default function Home() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { features } = useMobileConfig().config;
  /* Sections an admin has switched off never reach the feed header or the rails. */
  const surfaces = useSurfaces();

  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const scrollY = useSharedValue(0);
  const paneProgress = useSharedValue(0);
  const headerH = xTopBarHeight(insets.top);
  const { scrollY: sysScrollY } = useSystemUI();
  const { session, me } = useSession();
  const userId = session?.user?.id ?? null;
  const meName =
    me?.name ||
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "You";
  const meAvatarUrl = me?.avatarUrl;

  const [refreshing, setRefreshing] = useState(false);
  const { filter: filterParam, pane: paneParam } = useLocalSearchParams<{
    filter?: string;
    pane?: string;
  }>();
  const [filter, setFilter] = useState<FeedFilter>("foryou");
  /**
   * Which half of the capsule is showing.
   *
   * The FEED opens first, and sits first in the pager. Home is the feed — that
   * is what people open the app for — and Explore is one tap (or one swipe)
   * right when they want to go looking instead of reading.
   */
  const [pane, setPane] = useState<HomePane>("feed");
  const [filtersOpen, setFiltersOpen] = useState(false);

  /**
   * Apply ?filter=saved / ?pane=explore when they arrive, then clear them.
   *
   * My first attempt read the param into useState's initialiser, which never ran
   * again: the menu opens FROM home, so this screen is already mounted and initial
   * state is long settled — tapping "Saved posts" did nothing at all.
   *
   * The params are cleared straight after applying, for two reasons: they must not
   * pin the screen for the rest of the session (the user can still tap the
   * capsule), and a second tap has to be a real change for this effect to see it.
   * Clearing re-runs the effect once with the param undefined, which is a no-op,
   * so there is no loop.
   */
  useEffect(() => {
    if (filterParam !== "saved") return;
    setFilter("saved");
    // A filter is a way of reading the FEED, so asking for one implies the feed.
    setPane("feed");
    router.setParams({ filter: undefined });
  }, [filterParam]);

  useEffect(() => {
    if (paneParam !== "explore" && paneParam !== "feed") return;
    setPane(paneParam);
    router.setParams({ pane: undefined });
  }, [paneParam]);
  // Re-rolled on refresh + on re-entering Home so For You / Trending re-shuffle
  // gently (same ranking formula, new arrangement) — never feels frozen.
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 1e9));

  /**
   * The topics the member actually chose, plus the seen ledger.
   *
   * Personalization has been collected at onboarding and written to
   * user_onboarding.personalization all along, and the feed never read it —
   * For You inferred interests from the member's own profile text, so picking
   * "Exports" and "Logistics" on the way in changed nothing about what they
   * saw. The seen ledger is read from disk here too; ranking uses whatever is
   * in memory, so a cold start ranks without history and settles once it lands.
   */
  const [topics, setTopics] = useState<string[]>([]);
  useEffect(() => {
    void hydrateFeedSeen();
  }, []);
  useEffect(() => {
    if (!userId || !supabase) return;
    let active = true;
    void (async () => {
      const { data } = await supabase
        .from("user_onboarding")
        .select("personalization")
        .eq("user_id", userId)
        .maybeSingle();
      const hints = (data?.personalization ?? null) as Record<string, unknown> | null;
      if (!active || !hints) return;
      const pick = (k: string) => (Array.isArray(hints[k]) ? (hints[k] as string[]) : []);
      const raw = [...pick("feedTopics"), ...pick("communityTags"), ...pick("searchBoost")];
      setTopics([
        ...new Set(raw.map((t) => String(t).trim().toLowerCase()).filter((t) => t.length > 2)),
      ]);
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  /**
   * The whole feed payload behind one cache key.
   *
   * Previously this ran on every mount behind `loading = true`, so re-entering
   * Home meant a spinner and 7-8 serial round trips before any post appeared.
   * Now the last payload paints on the first render and a refresh runs underneath
   * — the same feel as X or Instagram, where returning to the timeline is instant
   * and new items settle in a moment later.
   *
   * `persist` keeps it across an app restart, so a cold launch also opens on
   * content rather than an empty screen.
   *
   * Sets are serialised as arrays: the persisted tier is JSON, and a Set would
   * come back as {} and silently break saved/following filtering.
   */
  const feedKey = userId ? key("home-feed", userId) : null;
  const {
    data: bundle,
    loading,
    refresh: refreshFeed,
  } = useCached(
    feedKey,
    async () => {
      const [feed, upcoming, saved, conns, followedBiz] = await Promise.all([
        /* The whole candidate pool — the ranker can only rank what it is
           given, so a small cap here silently caps the feed itself. */
        fetchFeedPosts(),
        fetchUpcomingEvents(8),
        loadSavedPostIds(),
        userId ? fetchConnectionIds(userId) : Promise.resolve(new Set<string>()),
        fetchFollowedBusinessIds(),
      ]);
      return {
        posts: feed,
        events: upcoming,
        savedIds: [...saved],
        connectionIds: [...conns],
        followedBusinessIds: followedBiz,
      };
    },
    { ttl: 45_000, persist: true },
  );

  const posts = bundle?.posts ?? [];
  const events = bundle?.events ?? [];
  const savedIds = useMemo(
    () => new Set(bundle?.savedIds ?? []),
    [bundle?.savedIds],
  );
  const connectionIds = useMemo(
    () => new Set(bundle?.connectionIds ?? []),
    [bundle?.connectionIds],
  );

  /* What they engage with, which is not always what they said they wanted.
     Keyed on the post-set so it settles rather than recomputing per reaction. */
  const engagedTopics = useMemo(
    () => engagedTopicsFrom(posts),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on post-set
    [posts.length, posts[0]?.id],
  );
  /** Businesses I follow — drives the business half of the Following feed. */
  const followedBusinessIds = useMemo(
    () => new Set(bundle?.followedBusinessIds ?? []),
    [bundle?.followedBusinessIds],
  );

  /**
   * Remove a deleted post from the cached payload.
   *
   * The list is served from the cache now, so filtering local state is not enough
   * — the row would reappear the next time this key is read. Writing back through
   * put() also notifies any other screen subscribed to the same key.
   */
  const dropCachedPost = useCallback(
    (postId: string) => {
      if (!feedKey) return;
      const current = peek<typeof bundle>(feedKey);
      if (!current) return;
      put(
        feedKey,
        { ...current, posts: current.posts.filter((p) => p.id !== postId) },
        { persist: true },
      );
    },
    [feedKey],
  );

  // New shuffle each time Home regains focus (tab re-enter / navigation back).
  useFocusEffect(
    useCallback(() => {
      setShuffleSeed(Math.floor(Math.random() * 1e9));
    }, []),
  );

  const filtered = useMemo(() => {
    const byTime = (a: FeedPost, b: FeedPost) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    switch (filter) {
      case "following":
        /**
         * Everything you chose to follow, newest first — people you are connected
         * to AND businesses you follow.
         *
         * Business posts were impossible before: posts had no business column, so
         * following a business changed nothing about this feed. A post published as
         * a business is matched on business_id rather than its author, so it appears
         * because you follow the company, not because you happen to know whoever
         * on the team pressed publish.
         */
        return posts
          .filter(
            (p) =>
              (p.business_id && followedBusinessIds.has(p.business_id)) ||
              (!p.business_id && p.author_id && connectionIds.has(p.author_id)),
          )
          .sort(byTime);
      case "trending":
        // Engagement heat — what's hot for everyone (gently re-shuffled).
        return rankTrending(posts, shuffleSeed);
      case "latest":
        return [...posts].sort(byTime);
      case "saved":
        return posts.filter((p) => savedIds.has(p.id));
      case "foryou":
      default:
        // Personalized blend — distinct from Trending/Latest.
        return rankForYou(posts, {
          connectionIds,
          topics,
          engagedTopics,
          seed: shuffleSeed,
        });
    }
  }, [
    posts,
    filter,
    connectionIds,
    followedBusinessIds,
    savedIds,
    shuffleSeed,
    topics,
    engagedTopics,
  ]);

  /**
   * The feed's video posts, in the order they appear.
   *
   * Handed to every PostCard so tapping a video opens a reel that pages through
   * all of them. Derived from `filtered` rather than `posts` so the reel order
   * matches what the viewer is actually scrolling.
   */
  const videoPosts = useMemo(
    () => filtered.filter((p) => (p.media ?? []).some((m) => m.kind === "video")),
    [filtered],
  );

  // Interleave the suggestion rails MID-feed (not pinned on top). Positions are
  // picked once per feed load and spaced apart, so they read as organic — like
  // top-tier apps drop "who to follow" a few posts in, then again further down.
  const railSlots = useMemo(() => {
    const rnd = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
    const suppliers = rnd(3, 5); // after the 4th–6th post
    return { suppliers, people: suppliers + rnd(4, 6) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts.length, posts[0]?.id]);

  /** Drives the capsule's right half — its label and glyph are the active mode. */
  const activeFilter = feedFilterMeta(filter);

  const [activePostId, setActivePostId] = useState<string | null>(null);
  const feedViewability = useRef({
    itemVisiblePercentThreshold: 65,
    minimumViewTime: 180,
  }).current;
  /**
   * Which post owns the video surface, and what counts as "seen".
   *
   * Dwell, not appearance: the list mounts several cards ahead of the scroll,
   * and a card flicked past is not a card that was read. Marking on first sight
   * would spend the whole feed in one visit and leave nothing to rotate to, so
   * a post only counts once it has held the viewport for a second.
   */
  const seenTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>()).current;
  const onFeedViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken<FeedPost>[] }) => {
      const next = viewableItems.find(
        (token) => token.isViewable && token.item.media?.some((media) => media.kind === "video"),
      );
      setActivePostId(next?.item.id ?? null);

      const visible = new Set(
        viewableItems.filter((t) => t.isViewable).map((t) => t.item.id),
      );
      for (const [id, timer] of seenTimers) {
        if (!visible.has(id)) {
          clearTimeout(timer);
          seenTimers.delete(id);
        }
      }
      for (const id of visible) {
        if (seenTimers.has(id)) continue;
        seenTimers.set(
          id,
          setTimeout(() => {
            markPostSeen(id);
            seenTimers.delete(id);
          }, 1000),
        );
      }
    },
  ).current;

  // Leaving Home mid-scroll must not mark whatever was on screen a second later.
  useEffect(
    () => () => {
      for (const timer of seenTimers.values()) clearTimeout(timer);
      seenTimers.clear();
    },
    [seenTimers],
  );

  const prevY = useSharedValue(0);
  const barHidden = useSharedValue(0);

  /**
   * Each pane owns its own offset, and only the VISIBLE one drives the chrome.
   *
   * Both panes stay mounted and both are real scrollers, so a single shared
   * handler meant the hidden pane kept writing the header's scroll value: leave
   * the feed scrolled down, switch to Explore at its top, and the moment the
   * feed emitted a scroll event — a row measuring, an image landing, the list
   * windowing — the glass veil darkened over a page that had not moved. That is
   * the shading that appeared "after some time" without touching anything.
   *
   * `activePane` is a shared value rather than the React one because the test
   * has to happen on the UI thread, inside the worklet, on every frame.
   */
  const feedY = useSharedValue(0);
  const exploreY = useSharedValue(0);
  /** 0 = feed, 1 = Explore — mirrors `pane` for the worklets. */
  const activePane = useSharedValue(0);
  useEffect(() => {
    activePane.value = pane === "feed" ? 0 : 1;
  }, [pane, activePane]);

  const applyChrome = (y: number) => {
    "worklet";
    const dy = y - prevY.value;
    // Hide going down past the header, reveal on any decisive up-scroll.
    if (y > 90 && dy > 4) barHidden.value = 1;
    else if (dy < -4 || y <= 90) barHidden.value = 0;
    prevY.value = y;
    scrollY.value = y;
    /**
     * Publish to the shared system value so the status-bar scrim firms up as
     * content starts passing under the clock. Clamped: iOS rubber-banding
     * reports negative offsets at the top, which would drive the scrim's
     * interpolation backwards past its resting point.
     */
    sysScrollY.value = Math.max(0, y);
  };

  const onFeedScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      feedY.value = y;
      if (activePane.value !== 0) return;
      applyChrome(y);
    },
  });

  const onExploreScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      exploreY.value = y;
      if (activePane.value !== 1) return;
      applyChrome(y);
    },
  });

  /**
   * Switching panes hands the chrome to the incoming pane.
   *
   * Both panes stay mounted, so coming back to the feed returns to the same post
   * rather than to the top — the one thing that makes a two-pane home feel worse
   * than two screens. The chrome therefore adopts that pane's REAL offset rather
   * than being zeroed: zeroing claimed the arriving pane was at its top when it
   * was not, so the glass came back clear over content sitting mid-scroll.
   *
   * The header itself is always revealed on a switch. A header hidden by
   * scrolling one pane must not stay hidden over the other, where there may be
   * no upward scroll available to bring it back.
   */
  const switchPane = useCallback(
    (next: HomePane) => {
      if (next === pane) return;
      const y = next === "feed" ? feedY.value : exploreY.value;
      activePane.value = next === "feed" ? 0 : 1;
      barHidden.value = 0;
      prevY.value = y;
      scrollY.value = y;
      sysScrollY.value = Math.max(0, y);
      setPane(next);
    },
    [pane, barHidden, prevY, scrollY, sysScrollY, feedY, exploreY, activePane],
  );

  /**
   * "New posts" pill. A background refresh (focus, TTL) can land posts the
   * reader has not seen while they are deep in the feed; instead of yanking the
   * list, a pill slides in under the header and jumps to the top on tap — the
   * X / Threads pattern. Seeded silently on the first payload; hides itself once
   * the reader is back near the top.
   */
  const listRef = useAnimatedRef<Animated.FlatList<FeedPost>>();
  const knownIds = useRef<Set<string> | null>(null);
  const [newCount, setNewCount] = useState(0);
  useEffect(() => {
    if (!posts.length) return;
    if (!knownIds.current) {
      knownIds.current = new Set(posts.map((p) => p.id));
      return;
    }
    let fresh = 0;
    for (const p of posts) {
      if (!knownIds.current.has(p.id)) {
        knownIds.current.add(p.id);
        fresh += 1;
      }
    }
    if (fresh > 0 && feedY.value > 600) setNewCount((n) => n + fresh);
  }, [posts, feedY]);
  useAnimatedReaction(
    () => feedY.value < 120,
    (nearTop, was) => {
      if (nearTop && was === false) runOnJS(setNewCount)(0);
    },
  );
  const jumpToTop = useCallback(() => {
    haptic("light");
    setNewCount(0);
    barHidden.value = 0;
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [barHidden, listRef]);

  return (
    <View style={styles.page}>
      <PanePager
        index={pane === "feed" ? 0 : 1}
        onIndexChange={(i) => switchPane(i === 0 ? "feed" : "explore")}
        progress={paneProgress}
        onOverscroll={(dir) => {
          // Communities is surface-gated off for now — see lib/surfaces.ts.
          // A swipe into a page that immediately bounces you back is worse
          // than the gesture doing nothing.
          if (dir === 1 && surfaces.communities) {
            haptic("page");
            router.navigate("/communities" as never);
          }
        }}
      >
      <Animated.FlatList
        ref={listRef}
        style={styles.paneFill}
        data={filtered}
        extraData={`${pane}:${filter}:${activePostId ?? "none"}`}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <>
            <PostCard
              post={item}
              index={index}
              variant="feed"
              /* Viewability stops firing while the feed is hidden, so without the
                 pane test a video would keep playing under the Explore pane —
                 audible, and holding a decoder the reel needs. */
              mediaActive={pane === "feed" && activePostId === item.id}
              // Tapping a video opens the reel over the whole feed's videos, so
              // it pages up/down like Shorts instead of being a single page.
              reelPosts={videoPosts}
              onDeleted={dropCachedPost}
            />
            {filter === "foryou" && features.suppliersRail && surfaces.products && index === railSlots.suppliers ? (
              <SuppliersRail />
            ) : null}
            {filter === "foryou" && features.peopleRail && index === railSlots.people ? (
              <PeopleRail />
            ) : null}
          </>
        )}
        onScroll={onFeedScroll}
        onScrollBeginDrag={dismissReactionTrays}
        onViewableItemsChanged={onFeedViewableItemsChanged}
        viewabilityConfig={feedViewability}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        // Tight window: every mounted video post holds a MediaCodec decoder —
        // the default 21-screen window exhausts Android's pool (black frames).
        windowSize={5}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        ListHeaderComponent={
          <>
            {filter === "foryou" ? (
              <>
              <PromoBanner placement="home" />
              {/* Feed showcase — flip cards, shared config with web (admin-editable) */}
              <FeedFlipRail />

              {/* X / IG composer entry */}
              {features.composer ? (
                <View style={styles.composerCard}>
                  <Touchable
                    onPress={() => openCreate()}
                    scaleTo={0.99}
                    dimTo={0.8}
                    style={styles.composer}
                    accessibilityLabel="Create a post"
                  >
                    <Avatar name={meName} uri={meAvatarUrl} size={40} />
                    <View style={styles.composerField}>
                      <Text style={styles.composerCopy}>What&apos;s happening?</Text>
                    </View>
                  </Touchable>
                  <View style={styles.composerActions}>
                    <ComposerAction icon={Image2} tint="emerald" label="Photo" onPress={() => openCreate({ media: "image" })} />
                    <ComposerAction icon={VideoPlay} tint="indigo" label="Video" onPress={() => openCreate({ media: "video" })} />
                    <ComposerAction icon={ChartBar} tint="cyan" label="Poll" onPress={() => openCreate({ kind: "poll" })} />
                  </View>
                </View>
              ) : null}

              {/* Events story rail */}
              {events.length > 0 && (
                <View style={styles.eventsBlock}>
                  <View style={styles.eventsHead}>
                    <Text style={styles.railTitle}>Upcoming events</Text>
                    <Touchable
                      hitSlop={12}
                      scaleTo={0.94}
                      onPress={() => router.push("/events" as never)}
                      accessibilityLabel="See all events"
                    >
                      <Text style={styles.railLink}>See all</Text>
                    </Touchable>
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

              {/* The four "network shortcuts" that used to sit here — Directory,
                  Clubs, Learning, Market — are gone. Every one of them is a
                  destination on the Explore pane, which is no longer a separate
                  tab you might never visit but the other half of THIS screen,
                  one swipe left. Keeping both meant the same four links were
                  offered twice within a thumb's reach, in two different visual
                  languages, and the feed paid for it in vertical space before a
                  single post. */}
              </>
            ) : null}
          </>
        }
        contentContainerStyle={{
          paddingTop: headerH,
          paddingBottom: glassTabBarHeight(insets.bottom) + 16 + miniInset,
        }}
        refreshControl={
          features.pullToRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                haptic("light");
                setNewCount(0);
                setRefreshing(true);
                setShuffleSeed(Math.floor(Math.random() * 1e9));
                await refreshFeed();
                setRefreshing(false);
              }}
              tintColor={colors.blue}
              colors={[colors.blue]}
              progressBackgroundColor={colors.surface}
              progressViewOffset={headerH}
            />
          ) : undefined
        }
        ListEmptyComponent={
          loading ? (
            // Skeleton cards keep the feed's height and rhythm while loading
            // instead of collapsing to a lone spinner and snapping back.
            <SkeletonList count={4} media style={{ paddingHorizontal: 12 }} />
          ) : (
            <View style={styles.emptyWrap}>
              <ScreenEmpty
                title="Nothing here yet"
                body={
                  filter === "saved"
                    ? "Tap the bookmark on any post to save it here."
                    : filter === "following"
                      ? "Connect with people to see their posts here."
                      : "Be the first to share an update with the network."
                }
                cta="Create a post"
                onCta={() => openCreate()}
              />
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.postGap} />}
      />

      <ExplorePanel
        style={styles.paneFill}
        paddingTop={headerH}
        paddingBottom={glassTabBarHeight(insets.bottom) + 16 + miniInset}
        onScroll={onExploreScroll}
        scrollY={exploreY}
      />
      </PanePager>

      {/* Right-edge tap target for Communities — makes the overscroll swipe
          discoverable without interfering with the gesture itself. Hidden
          along with the gesture above while surface.communities is off. */}
      {surfaces.communities ? (
        <SwipeAffordance onPress={() => router.navigate("/communities" as never)} />
      ) : null}

      {/* X-style collapsing top bar — menu · wordmark · search + bell · capsule */}
      <XTopBar
        meName={meName}
        meHandle={me?.handle}
        meAvatarUrl={meAvatarUrl}
        pane={pane}
        onPane={switchPane}
        feedLabel={activeFilter.label}
        feedIcon={activeFilter.icon}
        onOpenFilters={() => setFiltersOpen(true)}
        hidden={barHidden}
        scrollY={scrollY}
        paneProgress={paneProgress}
      />

      {newCount > 0 && pane === "feed" ? (
        <NewPostsPill
          count={newCount}
          top={headerH + 10}
          lift={headerH - insets.top}
          hidden={barHidden}
          onPress={jumpToTop}
        />
      ) : null}

      <FeedFilterSheet
        visible={filtersOpen}
        active={filter}
        savedCount={savedIds.size}
        onSelect={(id) => {
          setFilter(id);
          // Picking a mode is asking to read the feed, so it also commits the
          // pane — the picker is reachable from the feed half only, but a swipe
          // could have moved on since it opened.
          switchPane("feed");
        }}
        onClose={() => setFiltersOpen(false)}
      />
    </View>
  );
}

const pillIn = (_v: EntryAnimationsValues) => {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ translateY: -18 }, { scale: 0.92 }] },
    animations: {
      opacity: withTiming(1, { duration: 180 }),
      transform: [
        { translateY: withTiming(0, { duration: 340, easing: Easing.bezier(0.2, 0.9, 0.25, 1.15) }) },
        { scale: withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }) },
      ],
    },
  };
};

/** Floating "N new posts" pill — follows the header as it slides away. */
function NewPostsPill({
  count,
  top,
  lift,
  hidden,
  onPress,
}: {
  count: number;
  top: number;
  lift: number;
  hidden: SharedValue<number>;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const follow = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: withTiming(hidden.value ? -lift : 0, {
          duration: reduce ? 0 : 260,
          easing: Easing.bezier(0.2, 0.8, 0.2, 1),
        }),
      },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[pillStyles.wrap, { top }, follow]}
      entering={reduce ? undefined : pillIn}
      exiting={reduce ? undefined : FadeOut.duration(160)}
    >
      <Touchable
        onPress={onPress}
        scaleTo={0.94}
        style={[pillStyles.pill, { backgroundColor: colors.blue }]}
        accessibilityLabel={`${count} new post${count === 1 ? "" : "s"}. Jump to top.`}
      >
        <ArrowUp size={15} color="#fff" strokeWidth={2.4} />
        <Text style={pillStyles.label}>
          {count > 9 ? "9+" : count} new post{count === 1 ? "" : "s"}
        </Text>
      </Touchable>
    </Animated.View>
  );
}

const pillStyles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 20 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  label: { color: "#fff", fontSize: 13, fontWeight: "700" },
});

function ComposerAction({
  icon: Icon,
  label,
  tint,
  onPress,
}: {
  icon: React.ComponentType<ReiconProps>;
  label: string;
  tint: TintName;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  /* One accent, from the theme.
     This used to read TINTS[tint][0], behind a dark-mode branch that could not
     work: `isDark ? undefined : TINTS[tint][0]` followed by
     `glyph ?? TINTS[tint][0]` returns the same value either way. So the dark
     feed drew these in their light-mode colour — #14406E for most of them,
     which is 1.5:1 on that background. */
  return (
    <SpringPress onPress={onPress} style={styles.composerAct}>
      <View style={styles.composerActInner}>
        <Icon size={18} weight="Outline" color={colors.blue} strokeWidth={1.8} />
        <Text style={styles.composerActLabel}>{label}</Text>
      </View>
    </SpringPress>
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
    <Touchable
      style={styles.eventCard}
      onPress={() => router.push(href as never)}
      scaleTo={0.96}
      accessibilityLabel={`Event: ${event.title}`}
    >
      {event.cover_url ? (
        <Image source={{ uri: event.cover_url }} style={styles.eventCover} contentFit="cover" transition={120} cachePolicy="memory-disk" recyclingKey={event.cover_url} />
      ) : (
        <View style={[styles.eventCover, styles.eventCoverFallback]}>
          <Calendar size={26} color={colors.blue} strokeWidth={1.8} />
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
    </Touchable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  paneFill: { flex: 1 },
  postGap: { height: 8, backgroundColor: colors.bg },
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

  /* Composer — X: sits on the canvas, hairline under it. */
  composerCard: {
    backgroundColor: colors.bg,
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
    backgroundColor: colors.inputBg,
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
  },
  composerActInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  composerActLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
  },

  /* Events rail */
  eventsBlock: {
    backgroundColor: colors.bg,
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
  railLink: { color: colors.blue, fontSize: 14, fontWeight: "700" },
  eventRow: { paddingHorizontal: 12, gap: 10 },
  eventCard: {
    width: 200,
    backgroundColor: colors.card,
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
    fontSize: 14,
    lineHeight: 19,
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

  /* The old in-feed filter chips lived here. They are a capsule in the top bar
     now — see components/home-segment. */

  emptyWrap: {
    alignItems: "center",
    paddingTop: 48,
    paddingHorizontal: 32,
    backgroundColor: colors.bg,
    minHeight: 280,
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 16,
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
}));

/* ── Swipe affordance ─────────────────────────────────────────────────────
   A narrow right-edge touch target that navigates to Communities. The
   overscroll gesture is invisible; this makes the destination discoverable
   without interfering with the pager's gesture detector. */
function SwipeAffordance({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Touchable
      onPress={onPress}
      hitSlop={{ top: 20, bottom: 20, left: 12, right: 12 }}
      style={sAffordance.affordance}
      accessibilityLabel="Communities — swipe or tap here"
      accessibilityHint="Swipe right to open Communities"
    >
      <View style={sAffordance.affordanceTrack}>
        <View style={[sAffordance.affordanceDot, { backgroundColor: colors.muted }]} />
        <View style={[sAffordance.affordanceDot, { backgroundColor: colors.muted }]} />
        <View style={[sAffordance.affordanceDot, { backgroundColor: colors.muted }]} />
      </View>
    </Touchable>
  );
}

const sAffordance = StyleSheet.create({
  affordance: {
    position: "absolute",
    right: 0,
    top: "50%",
    transform: [{ translateY: -24 }],
    width: 20,
    zIndex: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  affordanceTrack: {
    width: 4,
    gap: 4,
    alignItems: "center",
    borderRadius: 2,
    paddingVertical: 12,
  },
  affordanceDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
