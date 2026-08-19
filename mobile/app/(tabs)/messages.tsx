import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import Plus from "reicon-react-native/icons/Plus";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { NewMessageSheet } from "@/components/new-message-sheet";
import { SwipeDeleteRow, closeOpenSwipeRow } from "@/components/swipe-delete-row";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import { IdentityLine, ScreenEmpty, ScreenSearch } from "@/components/ui/layout";
import { Touchable } from "@/components/ui/press";
import {
  deleteConversationRemote,
  loadMyConversations,
  subscribeMyConversationActivity,
  type LiveConv,
} from "@/lib/chat";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { profilePath } from "@/lib/profiles";
import { isAgentConv, loadAgentConversations } from "@/lib/agent-chat";
import { key, update } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

type Filter = "all" | "unread";
type Scope = "personal" | "business";
type InboxPayload = { convs: LiveConv[] };

const EMPTY_CONVERSATIONS: LiveConv[] = [];

export default function Messages() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerHeight = glassHeaderHeight(insets.top);
  const tabBarHeight = glassTabBarHeight(insets.bottom);
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [scope, setScope] = useState<Scope>("personal");
  const [composeOpen, setComposeOpen] = useState(false);

  const convKey = myId ? key("conversations", myId) : null;
  const {
    data: payload,
    loading,
    refresh: load,
  } = useCached<InboxPayload>(
    convKey,
    async () => {
      const result = await loadMyConversations();
      return { convs: result.convs };
    },
    { ttl: 20_000, persist: true },
  );

  const convs = payload?.convs ?? EMPTY_CONVERSATIONS;

  const deleteConv = useCallback(
    async (conv: LiveConv) => {
      const who = conv.business?.name || conv.peer.name || "this chat";
      const ok = await confirm({
        title: `Delete chat with ${who}?`,
        message:
          "It disappears from your inbox along with its photos and files. The other person keeps their own copy until they delete it too.",
        confirmLabel: "Delete",
        cancelLabel: "Keep",
        tone: "danger",
      });
      if (!ok) return false;

      if (convKey) {
        update<InboxPayload>(
          convKey,
          (previous) => ({
            ...previous,
            convs: previous.convs.filter((item) => item.id !== conv.id),
          }),
          { persist: true },
        );
      }
      haptic("medium");

      const result = await deleteConversationRemote(conv.id);
      if (result.error) {
        toastError("Could not delete", result.error);
        void load();
        return false;
      }
      toastSuccess(
        "Chat deleted",
        result.purged
          ? "Messages and media removed."
          : "Removed for you. The other person still has their copy.",
      );
      return true;
    },
    [convKey, load],
  );

  const businessConvs = useMemo(
    () => convs.filter((conv) => conv.iAmBusiness),
    [convs],
  );
  const personalConvs = useMemo(
    () => convs.filter((conv) => !conv.iAmBusiness),
    [convs],
  );
  const hasBusinessInbox = businessConvs.length > 0;

  useEffect(() => {
    if (!hasBusinessInbox && scope === "business") {
      setScope("personal");
      return;
    }
    if (
      hasBusinessInbox &&
      personalConvs.length === 0 &&
      scope === "personal"
    ) {
      setScope("business");
    }
  }, [hasBusinessInbox, personalConvs.length, scope]);

  const scoped =
    scope === "business" && hasBusinessInbox
      ? businessConvs
      : personalConvs;
  const unreadTotal = useMemo(
    () => scoped.reduce((total, conv) => total + (conv.unread || 0), 0),
    [scoped],
  );
  const businessUnread = useMemo(
    () =>
      businessConvs.reduce(
        (total, conv) => total + (conv.unread || 0),
        0,
      ),
    [businessConvs],
  );
  const personalUnread = useMemo(
    () =>
      personalConvs.reduce(
        (total, conv) => total + (conv.unread || 0),
        0,
      ),
    [personalConvs],
  );

  // `scoped` is deliberately the dependency. The previous implementation used
  // `convs`, so switching Personal → Business could leave the personal rows on
  // screen until some unrelated search or network change forced recomputation.
  /* Named agents (Venu Kalyan today) ride at the top of the personal inbox.
     They are synthetic rows — see lib/agent-chat — but they are LiveConv, so
     the row renderer, the search filter and the memo comparator below need no
     idea that an agent exists. */
  const [agentConvs, setAgentConvs] = useState<LiveConv[]>([]);
  const loadAgents = useCallback(() => {
    void loadAgentConversations().then(setAgentConvs);
  }, []);
  useEffect(loadAgents, [loadAgents]);

  const shown = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const matches = (conv: LiveConv) => {
      if (filter === "unread" && conv.unread <= 0) return false;
      if (!normalized) return true;
      return (
        conv.peer.name.toLowerCase().includes(normalized) ||
        (conv.peer.company || "").toLowerCase().includes(normalized) ||
        (conv.business?.name || "").toLowerCase().includes(normalized) ||
        (conv.last || "").toLowerCase().includes(normalized)
      );
    };
    /* Pinned to the head of the personal inbox regardless of recency — a
       mentor one tap away is only useful if it is always in the same place.
       Search and the Unread filter still apply, so a pinned row that does not
       match the query does not survive it. */
    const pinned =
      scope === "business" && hasBusinessInbox ? [] : agentConvs.filter(matches);
    return [...pinned, ...scoped.filter(matches)];
  }, [scoped, query, filter, agentConvs, scope, hasBusinessInbox]);

  const suggested = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; name: string; avatarUrl?: string | null; subtitle?: string }[] = [];
    for (const conv of scoped) {
      if (isAgentConv(conv.id) || !conv.peer.id || seen.has(conv.peer.id)) continue;
      seen.add(conv.peer.id);
      out.push({
        id: conv.peer.id,
        name: conv.peer.name,
        avatarUrl: conv.peer.avatarUrl,
        subtitle: conv.last || undefined,
      });
      if (out.length >= 12) break;
    }
    return out;
  }, [scoped]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  // Returning from a thread should clear its unread state immediately. Cached
  // content remains visible while this refresh happens, so focus never produces a
  // loading flash.
  const lastFocusRefresh = useRef(0);
  useFocusEffect(
    useCallback(() => {
      const now = Date.now();
      if (now - lastFocusRefresh.current > 1_500) {
        lastFocusRefresh.current = now;
        void load();
        loadAgents();
      }
    }, [load, loadAgents]),
  );

  // Incoming messages update this user's participant row. That gives the inbox a
  // user-scoped realtime signal without remounting or replacing the list.
  //
  /**
   * Coalesced, not one refetch per event.
   *
   * conversation_participants updates on every unread_count change, so a burst of
   * messages — or one thread being read while another arrives — fired load() several
   * times in a row. Each refetch re-derives the list and the unread focus card, and
   * that card mounts on `unreadTotal > 0` with a 320ms FadeInDown, so it replayed its
   * entrance on each pass. That is the flicker.
   *
   * 350ms is long enough to fold a burst into one refetch and short enough that the
   * inbox still feels live.
   */
  useEffect(() => {
    if (!myId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = subscribeMyConversationActivity(myId, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void load();
      }, 350);
    });
    return () => {
      // Clear the pending timer as well as the channel, or a refetch can land after
      // the screen is gone and set state on an unmounted tree.
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [myId, load]);

  const openChat = useCallback((conversationId: string) => {
    /* Encoded because the agent rows use a synthetic id with a colon in it
       (`agent:venu-kalyan`). A UUID is unchanged by this. */
    router.push(`/chat/${encodeURIComponent(conversationId)}` as never);
  }, []);

  const openProfile = useCallback(
    (peerId: string) => {
      if (!peerId) return;
      router.push(
        profilePath({
          id: peerId,
          handle: undefined,
          selfId: myId,
        }) as never,
      );
    },
    [myId],
  );

  const renderConversation = useCallback(
    ({ item }: ListRenderItemInfo<LiveConv>) => (
      <ConversationRow
        conv={item}
        onOpen={openChat}
        onAvatarPress={openProfile}
        onDelete={deleteConv}
      />
    ),
    [deleteConv, openChat, openProfile],
  );

  const clearFilters = useCallback(() => {
    setQuery("");
    setFilter("all");
  }, []);

  return (
    <SwipeTabPager style={s.page}>
      <Animated.FlatList
        data={shown}
        keyExtractor={(conv) => conv.id}
        renderItem={renderConversation}
        onScroll={onScroll}
        onScrollBeginDrag={closeOpenSwipeRow}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        // Android's default clipping detaches image rows inside the animated pager.
        // Reattaching them re-decodes avatars and looks like a white flicker.
        removeClippedSubviews={false}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        contentContainerStyle={{
          paddingTop: headerHeight,
          paddingBottom: tabBarHeight + 80,
          flexGrow: 1,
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
            progressViewOffset={headerHeight}
          />
        }
        ListHeaderComponent={
          <InboxHeader
            query={query}
            onQueryChange={setQuery}
            onClearQuery={() => setQuery("")}
            filter={filter}
            onFilterChange={setFilter}
            scope={scope}
            onScopeChange={setScope}
            hasBusinessInbox={hasBusinessInbox}
            personalUnread={personalUnread}
            businessUnread={businessUnread}
            unreadTotal={unreadTotal}
          />
        }
        ListEmptyComponent={
          loading ? (
            <InboxSkeleton />
          ) : (
            <InboxEmpty
              filtered={query.length > 0 || filter !== "all"}
              onReset={clearFilters}
              onCompose={() => setComposeOpen(true)}
            />
          )
        }
      />

      <Animated.View
        entering={FadeInDown.delay(220).duration(360)}
        style={[s.composeFabWrap, { bottom: tabBarHeight + 12 }]}
      >
        <Touchable
          style={s.composeFab}
          onPress={() => setComposeOpen(true)}
          haptics="medium"
          accessibilityLabel="Start a new conversation"
        >
          <LinearGradient
            colors={["#2563EB", "#4F46E5"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Plus size={22} color="#FFFFFF" weight="Outline" />
        </Touchable>
      </Animated.View>

      <NewMessageSheet
        visible={composeOpen}
        onClose={() => setComposeOpen(false)}
        selfId={myId}
        suggested={suggested}
      />

      <GlassHeader
        title="Messages"
        back={false}
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            name="create-outline"
            onPress={() => setComposeOpen(true)}
            label="New message"
          />
        }
      />
    </SwipeTabPager>
  );
}

function InboxHeader({
  query,
  onQueryChange,
  onClearQuery,
  filter,
  onFilterChange,
  scope,
  onScopeChange,
  hasBusinessInbox,
  personalUnread,
  businessUnread,
  unreadTotal,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onClearQuery: () => void;
  filter: Filter;
  onFilterChange: (filter: Filter) => void;
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  hasBusinessInbox: boolean;
  personalUnread: number;
  businessUnread: number;
  unreadTotal: number;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.listHeader}>
      <ScreenSearch
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search Direct Messages"
        onClear={onClearQuery}
      />

      {hasBusinessInbox ? (
        <View style={s.scopeRow}>
          {(
            [
              {
                id: "personal" as const,
                label: "Personal",
                unread: personalUnread,
              },
              {
                id: "business" as const,
                label: "Business",
                unread: businessUnread,
              },
            ] as const
          ).map((item) => {
            const active = scope === item.id;
            return (
              <Touchable
                key={item.id}
                onPress={() => {
                  if (!active) onScopeChange(item.id);
                }}
                style={[s.scopeBtn, active && s.scopeBtnOn]}
                scaleTo={0.98}
                haptics={active ? null : "segment"}
                selected={active}
                accessibilityRole="tab"
                accessibilityLabel={
                  item.unread > 0
                    ? `${item.label}, ${item.unread} unread`
                    : item.label
                }
              >
                <Text style={[s.scopeText, active && s.scopeTextOn]}>
                  {item.label}
                </Text>
                {item.unread > 0 ? <View style={s.scopePip} /> : null}
              </Touchable>
            );
          })}
        </View>
      ) : null}

      <View style={s.filterRow}>
        {(
          [
            { id: "all" as const, label: "All" },
            {
              id: "unread" as const,
              label: unreadTotal > 0 ? `Unread (${unreadTotal})` : "Unread",
            },
          ] as const
        ).map((item) => {
          const active = filter === item.id;
          return (
            <Touchable
              key={item.id}
              haptics={active ? null : "segment"}
              selected={active}
              scaleTo={0.97}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              onPress={() => onFilterChange(item.id)}
              style={[s.filterChip, active && s.filterChipOn]}
            >
              <Text style={[s.filterText, active && s.filterTextOn]}>
                {item.label}
              </Text>
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

const ConversationRow = memo(
  function ConversationRow({
    conv,
    onOpen,
    onAvatarPress,
    onDelete,
  }: {
    conv: LiveConv;
    onOpen: (id: string) => void;
    onAvatarPress: (peerId: string) => void;
    onDelete: (conv: LiveConv) => boolean | void | Promise<boolean | void>;
  }) {
    const unread = conv.unread > 0;
    const isBusinessIdentity = !!conv.businessId && !conv.iAmBusiness;
    const isAgent = isAgentConv(conv.id);
    const preview =
      conv.iAmBusiness && conv.business
        ? `via ${conv.business.name} · ${conv.last || "Start the conversation"}`
        : conv.last || "Start the conversation";

    return (
      <SwipeDeleteRow enabled={!isAgent} onDelete={() => onDelete(conv)}>
        <IdentityLine
          name={conv.peer.name}
          preview={preview}
          time={conv.time}
          avatarUri={conv.peer.avatarUrl}
          avatarName={conv.peer.name}
          rounded={isBusinessIdentity}
          verified={conv.peer.verified}
          unread={unread}
          onPress={() => onOpen(conv.id)}
          onAvatarPress={
            isAgent ? undefined : () => onAvatarPress(conv.peer.id)
          }
          onLongPress={isAgent ? undefined : () => void onDelete(conv)}
          accessibilityLabel={`Conversation with ${conv.peer.name}`}
          accessibilityHint={
            isAgent
              ? "Double tap to open."
              : "Double tap to open. Swipe left to delete."
          }
        />
      </SwipeDeleteRow>
    );
  },
  (previous, next) =>
    previous.onOpen === next.onOpen &&
    previous.onAvatarPress === next.onAvatarPress &&
    previous.onDelete === next.onDelete &&
    sameConversation(previous.conv, next.conv),
);

function sameConversation(a: LiveConv, b: LiveConv): boolean {
  return (
    a.id === b.id &&
    a.last === b.last &&
    a.time === b.time &&
    a.unread === b.unread &&
    a.lastMessageAt === b.lastMessageAt &&
    a.businessId === b.businessId &&
    a.iAmBusiness === b.iAmBusiness &&
    a.business?.name === b.business?.name &&
    a.peer.id === b.peer.id &&
    a.peer.name === b.peer.name &&
    a.peer.avatarUrl === b.peer.avatarUrl &&
    a.peer.verified === b.peer.verified
  );
}

function InboxSkeleton() {
  const s = useStyles();
  return (
    <View style={s.skeletonList} accessibilityLabel="Loading conversations">
      {Array.from({ length: 5 }, (_, index) => (
        <View key={index} style={s.skeletonRow}>
          <View style={s.skeletonAvatar} />
          <View style={s.skeletonBody}>
            <View style={[s.skeletonLine, s.skeletonName]} />
            <View style={[s.skeletonLine, s.skeletonPreview]} />
          </View>
          <View style={[s.skeletonLine, s.skeletonTime]} />
        </View>
      ))}
    </View>
  );
}

function InboxEmpty({
  filtered,
  onReset,
  onCompose,
}: {
  filtered: boolean;
  onReset: () => void;
  onCompose: () => void;
}) {
  if (filtered) {
    return (
      <ScreenEmpty
        title="Nothing matches yet"
        body="Try another name, message, or filter."
        cta="Clear filters"
        onCta={onReset}
      />
    );
  }
  return (
    <ScreenEmpty
      title="Welcome to your inbox"
      body="Drop a line to a founder, buyer, or partner. Conversations stay between you."
      cta="New message"
      onCta={onCompose}
    />
  );
}

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.bg,
  },
  listHeader: {
    paddingTop: 10,
    paddingBottom: 8,
  },
  searchWrap: {
    marginHorizontal: 14,
    minHeight: 50,
    paddingHorizontal: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: "0 4px 14px rgba(15,23,42,0.06)",
  },
  searchInput: {
    flex: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "600" as const,
    letterSpacing: -0.15,
    paddingVertical: 12,
  },
  clearBtn: {
    width: 28,
    height: 28,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  searchHint: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  errorBanner: {
    marginHorizontal: 14,
    marginTop: 10,
    minHeight: 54,
    padding: 9,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    borderRadius: 16,
    backgroundColor: c.softOrange,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: `${c.orange}40`,
  },
  errorIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: `${c.orange}18`,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  errorCopy: {
    flex: 1,
    minWidth: 0,
  },
  errorTitle: {
    color: c.text,
    fontSize: 12,
    fontWeight: "900" as const,
  },
  errorText: {
    marginTop: 2,
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "600" as const,
  },
  retryText: {
    color: c.orange,
    fontSize: 11,
    fontWeight: "900" as const,
  },
  scopeRow: {
    marginHorizontal: 14,
    marginTop: 10,
    padding: 4,
    flexDirection: "row" as const,
    gap: 4,
    borderRadius: 17,
    backgroundColor: c.card2,
  },
  scopeBtn: {
    flex: 1,
    minHeight: 43,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    borderRadius: 14,
    borderCurve: "continuous" as const,
  },
  scopeBtnOn: {
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: "0 3px 9px rgba(15,23,42,0.08)",
  },
  scopeText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "800" as const,
  },
  scopeTextOn: {
    color: c.text,
  },
  scopePip: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.blue,
  },
  filterRow: {
    marginTop: 8,
    paddingHorizontal: 16,
    flexDirection: "row" as const,
    gap: 8,
  },
  scopeDot: {
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  scopeDotText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900" as const,
  },
  focusCardTouch: {
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 24,
    boxShadow: "0 10px 24px rgba(30,58,138,0.22)",
  },
  focusCard: {
    minHeight: 154,
    padding: 16,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
  },
  focusOrb: {
    position: "absolute" as const,
    width: 190,
    height: 190,
    borderRadius: 999,
    right: -78,
    top: -96,
    backgroundColor: "rgba(129,140,248,0.22)",
  },
  focusTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  focusBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  focusLiveDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#A5B4FC",
    boxShadow: "0 0 8px rgba(165,180,252,0.9)",
  },
  focusBadgeText: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 8,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  focusCountPill: {
    minWidth: 28,
    minHeight: 28,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.13)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  focusCountPillText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900" as const,
  },
  focusTitle: {
    marginTop: 20,
    color: "#FFFFFF",
    fontSize: 21,
    lineHeight: 25,
    fontWeight: "900" as const,
    letterSpacing: -0.6,
  },
  focusBottom: {
    marginTop: 15,
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  focusAvatars: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  focusAvatar: {
    width: 34,
    height: 34,
    padding: 2,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
  },
  focusAvatarOverlap: {
    marginLeft: -10,
  },
  focusSub: {
    flex: 1,
    marginLeft: 10,
    color: "rgba(255,255,255,0.64)",
    fontSize: 11,
    fontWeight: "700" as const,
  },
  focusArrow: {
    width: 30,
    height: 30,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.13)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  recentSection: {
    marginTop: 24,
  },
  recentHead: {
    paddingHorizontal: 16,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
  },
  sectionEyebrow: {
    color: c.blue,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  recentTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
  },
  syncChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: c.blueSoft,
  },
  syncText: {
    color: c.blue,
    fontSize: 8.5,
    fontWeight: "800" as const,
  },
  recentRail: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 2,
    gap: 7,
  },
  recentPerson: {
    width: 69,
    alignItems: "center" as const,
    gap: 6,
  },
  recentAvatarRing: {
    width: 60,
    height: 60,
    borderRadius: 21,
    padding: 3,
    borderWidth: 1.5,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  recentAvatarRingUnread: {
    borderColor: c.blue,
    backgroundColor: c.blueSoft,
  },
  recentUnread: {
    position: "absolute" as const,
    top: -4,
    right: -4,
    minWidth: 19,
    minHeight: 19,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: c.blue,
    borderWidth: 2,
    borderColor: c.bg,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  recentUnreadText: {
    color: "#FFFFFF",
    fontSize: 8,
    fontWeight: "900" as const,
  },
  businessMarker: {
    position: "absolute" as const,
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 8,
    backgroundColor: c.blue,
    borderWidth: 2,
    borderColor: c.bg,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  recentName: {
    width: 66,
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
    textAlign: "center" as const,
  },
  conversationHead: {
    marginTop: 25,
    marginBottom: 11,
    paddingHorizontal: 16,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  conversationTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.45,
  },
  filters: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    padding: 3,
    borderRadius: 13,
    backgroundColor: c.card2,
  },
  filterChip: {
    minHeight: 31,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  filterChipOn: {
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  filterText: {
    color: c.muted3,
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  filterTextOn: {
    color: c.text,
  },
  row: {
    minHeight: 74,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    backgroundColor: c.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowUnread: {
    backgroundColor: c.bg,
  },
  avatarHalo: {
    width: 59,
    height: 59,
    padding: 2,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  avatarHaloUnread: {
    backgroundColor: c.blueSoft,
  },
  rowBusinessMarker: {
    position: "absolute" as const,
    right: -1,
    bottom: -1,
    width: 20,
    height: 20,
    borderRadius: 8,
    backgroundColor: c.blue,
    borderWidth: 2,
    borderColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  /* Top-left, opposite the storefront marker, so an agent row is legible at a
     glance without reading the name. */
  rowAgentMarker: {
    position: "absolute" as const,
    left: -1,
    top: -1,
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: c.ai,
    borderWidth: 2,
    borderColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  timeWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
  },
  nameWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  name: {
    flexShrink: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "700" as const,
    letterSpacing: -0.25,
  },
  nameUnread: {
    fontWeight: "900" as const,
  },
  time: {
    color: c.muted3,
    fontSize: 11,
    fontWeight: "700" as const,
    fontVariant: ["tabular-nums"] as const,
  },
  timeUnread: {
    color: c.blue,
    fontWeight: "900" as const,
  },
  viaRow: {
    alignSelf: "flex-start" as const,
    maxWidth: "95%",
    marginTop: 3,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  viaText: {
    color: c.blue,
    fontSize: 8.5,
    fontWeight: "800" as const,
  },
  rowBottom: {
    marginTop: 5,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  previewWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  preview: {
    flex: 1,
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500" as const,
  },
  previewUnread: {
    color: c.text,
    fontWeight: "700" as const,
  },
  unreadBadge: {
    minWidth: 21,
    minHeight: 21,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    boxShadow: "0 2px 7px rgba(29,78,216,0.3)",
  },
  unreadBadgeText: {
    color: "#FFFFFF",
    fontSize: 8.5,
    fontWeight: "900" as const,
  },
  skeletonList: {
    paddingTop: 2,
    gap: 6,
  },
  skeletonRow: {
    minHeight: 82,
    marginHorizontal: 12,
    paddingHorizontal: 11,
    paddingVertical: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  skeletonAvatar: {
    width: 55,
    height: 55,
    borderRadius: 20,
    backgroundColor: c.card2,
  },
  skeletonBody: {
    flex: 1,
    gap: 9,
  },
  skeletonLine: {
    height: 10,
    borderRadius: 5,
    backgroundColor: c.card2,
  },
  skeletonName: {
    width: "48%",
  },
  skeletonPreview: {
    width: "78%",
    opacity: 0.72,
  },
  skeletonTime: {
    width: 28,
    height: 8,
    alignSelf: "flex-start" as const,
    marginTop: 4,
  },
  empty: {
    marginHorizontal: 14,
    minHeight: 270,
    paddingHorizontal: 28,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 24,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 25,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 15,
  },
  emptySpark: {
    position: "absolute" as const,
    right: -4,
    bottom: -4,
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: "#0F172A",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: c.card,
  },
  emptyTitle: {
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.35,
    textAlign: "center" as const,
  },
  emptySub: {
    maxWidth: 285,
    marginTop: 7,
    color: c.muted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500" as const,
    textAlign: "center" as const,
  },
  emptyCta: {
    minHeight: 45,
    marginTop: 15,
    paddingHorizontal: 17,
    borderRadius: 15,
    backgroundColor: c.blue,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
  },
  emptyCtaText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900" as const,
  },
  composeFabWrap: {
    position: "absolute" as const,
    right: 16,
    borderRadius: 28,
    boxShadow: "0 8px 22px rgba(37,99,235,0.32)",
  },
  composeFab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: "hidden" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
