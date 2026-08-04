import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {  RefreshControl,
  StyleSheet,
  Text,
  type ViewToken,
  View,
} from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import Image2 from "reicon-react-native/icons/Image";
import VideoPlay from "reicon-react-native/icons/VideoPlay";
import ChartBar from "reicon-react-native/icons/ChartBar";
import Briefcase from "reicon-react-native/icons/Briefcase";
import Buildings from "reicon-react-native/icons/Buildings";
import Users from "reicon-react-native/icons/Users";
import GraduationCap from "reicon-react-native/icons/GraduationCap";
import Shop from "reicon-react-native/icons/Shop";
import Sparkles from "reicon-react-native/icons/Sparkles";
import UsersIcon from "reicon-react-native/icons/Users";
import ChartBarTrendUp from "reicon-react-native/icons/ChartBarTrendUp";
import Clock from "reicon-react-native/icons/Clock";
import Bookmark from "reicon-react-native/icons/Bookmark";
import { IconChip, SpringPress, TINTS, type ReiconProps, type TintName } from "@/components/ui/tint-icon";
import { Btn, Touchable } from "@/components/ui/press";
import { SkeletonList } from "@/components/ui/skeleton";
import { onColor } from "@/lib/color";
import { useLocalSearchParams, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PostCard } from "@/components/post-card";
import { FeedFlipRail } from "@/components/feed-flip-rail";
import { FreeAccessBanner } from "@/components/free-access-banner";
import { PeopleRail, SuppliersRail } from "@/components/feed-rails";
import { Avatar } from "@/components/avatar";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import { XTopBar, xTopBarHeight } from "@/components/x-top-bar";
import { useSystemUI } from "@/providers/system-ui-provider";
import { PersonalizeSheet } from "@/components/personalize-sheet";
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

type FeedFilter = "foryou" | "following" | "trending" | "latest" | "saved";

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

const FILTERS: { id: FeedFilter; label: string; icon: React.ComponentType<ReiconProps> }[] = [
  { id: "foryou", label: "For You", icon: Sparkles },
  { id: "following", label: "Following", icon: UsersIcon },
  { id: "trending", label: "Trending", icon: ChartBarTrendUp },
  { id: "latest", label: "Latest", icon: Clock },
  /* "Saved" used to sit here as a fifth chip. It is a personal shelf rather than
     a way of reading the feed, so it competed for attention with the four filters
     that are about discovery. It now lives in the menu and arrives as ?filter=saved,
     which keeps all the filtering logic below unchanged. */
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

export default function Home() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { features } = useMobileConfig().config;
  /* Sections an admin has switched off never reach the feed header or the rails. */
  const surfaces = useSurfaces();

  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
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
  const [needsPersonalize, setNeedsPersonalize] = useState(false);
  const { filter: filterParam } = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<FeedFilter>("foryou");

  /**
   * Apply ?filter=saved when it arrives, then clear it.
   *
   * My first attempt read the param into useState's initialiser, which never ran
   * again: the menu opens FROM home, so this screen is already mounted and initial
   * state is long settled — tapping "Saved posts" did nothing at all.
   *
   * The param is cleared straight after applying, for two reasons: it must not
   * pin the feed to Saved for the rest of the session (the user can still tap any
   * chip), and a second tap has to be a real change for this effect to see it.
   * Clearing re-runs the effect once with filterParam undefined, which is a no-op,
   * so there is no loop.
   */
  useEffect(() => {
    if (filterParam !== "saved") return;
    setFilter("saved");
    router.setParams({ filter: undefined });
  }, [filterParam]);
  // Re-rolled on refresh + on re-entering Home so For You / Trending re-shuffle
  // gently (same ranking formula, new arrangement) — never feels frozen.
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 1e9));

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

  const posts = bundle?.posts?.length ? bundle.posts : [welcome];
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

  const tabs = useMemo(
    () =>
      FILTERS.map((f) =>
        f.id === "saved" && savedIds.size > 0
          ? { ...f, label: `Saved ${savedIds.size}` }
          : f,
      ),
    [savedIds],
  );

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
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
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
    },
  });

  const filterIndex = Math.max(0, FILTERS.findIndex((f) => f.id === filter));

  return (
    <SwipeTabPager
      style={styles.page}
      pages={{
        index: filterIndex,
        count: FILTERS.length,
        onChange: (i) => setFilter(FILTERS[i].id),
      }}
    >
      <PersonalizeSheet
        visible={needsPersonalize}
        userId={userId}
        onDone={() => setNeedsPersonalize(false)}
      />

      <Animated.FlatList
        data={filtered}
        extraData={`${filter}:${activePostId ?? "none"}`}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <>
            <PostCard
              post={item}
              index={index}
              variant="feed"
              mediaActive={activePostId === item.id}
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
        onScroll={onScroll}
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
            {/* Outside the For-you branch: a giveaway the member is already
                receiving should not be hidden by which tab they left the feed on. */}
            <FreeAccessBanner />
            {filter === "foryou" ? (
              <>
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
                    {surfaces.requirements ? (
                      <ComposerAction icon={Briefcase} tint="amber" label="RFQ" onPress={() => router.push("/create/requirement" as never)} />
                    ) : null}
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

              {/* Network shortcuts — LinkedIn “grow” density */}
              <View style={styles.shortcuts}>
                <Shortcut
                  icon={Buildings}
                  tint="blue"
                  label="Directory"
                  onPress={() => router.push("/directory" as never)}
                />
                <Shortcut
                  icon={Users}
                  tint="emerald"
                  label="Communities"
                  onPress={() => router.push("/communities" as never)}
                />
                {surfaces.learning ? (
                  <Shortcut
                    icon={GraduationCap}
                    tint="orange"
                    label="Learning"
                    onPress={() => router.push("/learning" as never)}
                  />
                ) : null}
                <Shortcut
                  icon={Shop}
                  tint="amber"
                  label="Market"
                  onPress={() => router.push("/explore" as never)}
                />
              </View>
              </>
            ) : null}
          </>
        }
        contentContainerStyle={{
          paddingTop: headerH,
          paddingBottom: 96 + insets.bottom,
        }}
        refreshControl={
          features.pullToRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                haptic("light");
                setRefreshing(true);
                setShuffleSeed(Math.floor(Math.random() * 1e9));
                await refreshFeed();
                setRefreshing(false);
              }}
              tintColor={colors.blue}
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
              <Ionicons name="newspaper-outline" size={36} color={colors.muted} />
              <Text style={styles.emptyTitle}>Nothing here yet</Text>
              <Text style={styles.empty}>
                {filter === "saved"
                  ? "Tap the bookmark on any post to save it here."
                  : filter === "following"
                    ? "Connect with people to see their posts here."
                    : "Be the first to share an update with the network."}
              </Text>
              <Btn
                label="Create a post"
                onPress={() => openCreate()}
                size="md"
                style={{ marginTop: 4 }}
              />
            </View>
          )
        }
        ItemSeparatorComponent={null}
      />

      {/* X-style collapsing top bar — avatar · wordmark · Upgrade · tabs */}
      <XTopBar
        meName={meName}
        meHandle={me?.handle}
        meAvatarUrl={meAvatarUrl}
        tabs={tabs}
        active={filter}
        onChange={setFilter}
        hidden={barHidden}
        scrollY={scrollY}
      />
    </SwipeTabPager>
  );
}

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
  const { isDark } = useTheme();
  const styles = useStyles();
  const glyph = isDark ? undefined : TINTS[tint][0];

  return (
    <SpringPress onPress={onPress} style={styles.composerAct}>
      <View style={styles.composerActInner}>
        <Icon size={18} weight="Outline" color={glyph ?? TINTS[tint][0]} strokeWidth={1.8} />
        <Text style={styles.composerActLabel}>{label}</Text>
      </View>
    </SpringPress>
  );
}

function Shortcut({
  icon,
  label,
  tint,
  onPress,
}: {
  icon: React.ComponentType<ReiconProps>;
  label: string;
  tint: TintName;
  onPress: () => void;
}) {
  const { isDark } = useTheme();
  const styles = useStyles();

  return (
    <SpringPress onPress={onPress} style={styles.shortcut}>
      <View style={styles.shortcutInner}>
        <IconChip icon={icon} tint={tint} size={44} isDark={isDark} />
        <Text style={styles.shortcutLabel}>{label}</Text>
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
    </Touchable>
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
  railLink: { color: colors.blue, fontSize: 14, fontWeight: "700" },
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
  },
  shortcutInner: {
    alignItems: "center",
    gap: 7,
    paddingVertical: 4,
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
  segText: { fontSize: 14, fontWeight: "700", color: colors.muted },
  // Derived, not assumed white — a light published brand needs dark ink here.
  segTextOn: { color: onColor(colors.blue), fontWeight: "800" },

  emptyWrap: {
    alignItems: "center",
    paddingTop: 48,
    paddingHorizontal: 32,
    backgroundColor: colors.card,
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
