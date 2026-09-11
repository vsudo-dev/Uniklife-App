/**
 * The inbox — direct messages, groups and channels in one list.
 *
 * WHY ONE LIST AND NOT THREE TABS
 *
 * A person opening Messages is looking for a conversation, not for a category
 * of conversation. So everything sits in one recency-ordered list and the
 * filter above it narrows rather than navigates: All, Direct, Groups,
 * Channels, Unread. The kind is carried on the row itself — a marker on the
 * avatar and, for a cohort, the programme pill — because a BOSS cohort group
 * and a BOSS announcements channel have nearly the same name and the list is
 * useless if it cannot tell them apart.
 *
 * WHAT LEFT
 *
 * The Personal / Business split went with business chat. It existed to keep a
 * storefront's threads out of a member's own inbox; there are no storefront
 * threads any more, and the two conversations that had one are now ordinary
 * ones with their titles intact.
 */
import { Bullhorn, Plus, UsersGroup } from "@/components/ui/app-icon";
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
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { NewMessageSheet } from "@/components/new-message-sheet";
import { NewGroupSheet } from "@/components/chat/new-group-sheet";
import { ConversationKindMarker, ProgrammeBadge } from "@/components/chat/badges";
import { SwipeDeleteRow, closeOpenSwipeRow } from "@/components/swipe-delete-row";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import { Avatar } from "@/components/avatar";
import { ScreenEmpty, ScreenSearch } from "@/components/ui/layout";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { Touchable } from "@/components/ui/press";
import {
  deleteConversationRemote,
  leaveConversation,
  loadMyConversations,
  subscribeMyConversationActivity,
  type LiveConv,
} from "@/lib/chat";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";
import { gradientFor, onColor } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import { profilePath } from "@/lib/profiles";
import { isAgentConv, loadAgentConversations } from "@/lib/agent-chat";
import { key, update } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

type Scope = "all" | "direct" | "group" | "channel";
type InboxPayload = { convs: LiveConv[] };

const EMPTY_CONVERSATIONS: LiveConv[] = [];

const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "All" },
  { id: "direct", label: "Direct" },
  { id: "group", label: "Groups" },
  { id: "channel", label: "Channels" },
];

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
  const [scope, setScope] = useState<Scope>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);

  const convKey = myId ? key("conversations", myId) : null;
  const {
    data: payload,
    loading,
    refresh: load,
  } = useCached<InboxPayload>(
    convKey,
    async () => {
      const result = await loadMyConversations();
      /* A community's room belongs to the community, not to the inbox.
         Community chat lives on the community page — its Chat tab opens the
         room directly — so listing the same conversation here made the inbox
         mostly other people's clubs: 59 of the 87 live conversations carry a
         community_id. Programme cohorts and announcement channels have no
         community and stay, because there is nowhere else to reach them. */
      return { convs: result.convs.filter((c) => !c.communityId) };
    },
    { ttl: 20_000, persist: true },
  );

  const convs = payload?.convs ?? EMPTY_CONVERSATIONS;

  /**
   * Swipe left does the right thing for the kind of thread it is.
   *
   * A direct chat is deleted for me alone. A group or a channel is LEFT — the
   * membership is retired rather than removed, so what I said stays
   * attributable and the trail in the thread still explains who was there. They
   * are different acts with different consequences, and the confirmation says
   * which one is about to happen.
   */
  const removeConv = useCallback(
    async (conv: LiveConv) => {
      const room = conv.kind !== "direct";
      const who = conv.peer.name || "this chat";

      const ok = await confirm(
        room
          ? {
              title: `Leave ${who}?`,
              message:
                "You stop receiving messages here. What you already posted stays, and an admin can add you back.",
              confirmLabel: "Leave",
              cancelLabel: "Stay",
              tone: "danger",
            }
          : {
              title: `Delete chat with ${who}?`,
              message:
                "It disappears from your inbox along with its photos and files. The other person keeps their own copy until they delete it too.",
              confirmLabel: "Delete",
              cancelLabel: "Keep",
              tone: "danger",
            },
      );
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

      if (room) {
        const res = await leaveConversation(conv.id);
        if (!res.ok) {
          /* The sole owner is refused, with the reason — repeat it verbatim,
             because the reason is also the next step. */
          toastError("Could not leave", res.error);
          void load();
          return false;
        }
        toastSuccess("You left", who);
        return true;
      }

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

  /* Named agents (Venu Kalyan today) ride at the top of the inbox. They are
     synthetic rows — see lib/agent-chat — but they are LiveConv, so the row
     renderer, the search filter and the memo comparator need no idea that an
     agent exists. */
  const [agentConvs, setAgentConvs] = useState<LiveConv[]>([]);
  const loadAgents = useCallback(() => {
    void loadAgentConversations().then(setAgentConvs);
  }, []);
  useEffect(loadAgents, [loadAgents]);

  const counts = useMemo(() => {
    const out = { all: 0, direct: 0, group: 0, channel: 0 } as Record<Scope, number>;
    for (const conv of convs) {
      if (conv.unread <= 0) continue;
      out.all += conv.unread;
      out[conv.kind] += conv.unread;
    }
    return out;
  }, [convs]);

  const shown = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const matches = (conv: LiveConv) => {
      if (scope !== "all" && conv.kind !== scope) return false;
      if (unreadOnly && conv.unread <= 0) return false;
      if (!normalized) return true;
      return (
        conv.peer.name.toLowerCase().includes(normalized) ||
        (conv.title || "").toLowerCase().includes(normalized) ||
        (conv.peer.company || "").toLowerCase().includes(normalized) ||
        (conv.last || "").toLowerCase().includes(normalized)
      );
    };
    /* Pinned to the head regardless of recency — a mentor one tap away is only
       useful if it is always in the same place. Search and the filters still
       apply, so a pinned row that does not match does not survive. */
    const pinned = agentConvs.filter(matches);
    return [...pinned, ...convs.filter(matches)];
  }, [convs, query, scope, unreadOnly, agentConvs]);

  const suggested = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; name: string; avatarUrl?: string | null; subtitle?: string }[] = [];
    for (const conv of convs) {
      if (conv.kind !== "direct" || isAgentConv(conv.id)) continue;
      if (!conv.peer.id || seen.has(conv.peer.id)) continue;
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
  }, [convs]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  // Returning from a thread should clear its unread state immediately. Cached
  // content stays visible while this happens, so focus never flashes a spinner.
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

  /**
   * Coalesced, not one refetch per event.
   *
   * conversation_participants updates on every unread_count change, so a burst
   * of messages — or one thread being read while another arrives — fired load()
   * several times in a row and replayed the list's entrance animation on each
   * pass. 350ms folds a burst into one refetch and still feels live.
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
      // Clear the pending timer as well as the channel, or a refetch can land
      // after the screen is gone and set state on an unmounted tree.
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
      router.push(profilePath({ id: peerId, handle: undefined, selfId: myId }) as never);
    },
    [myId],
  );

  const renderConversation = useCallback(
    ({ item }: ListRenderItemInfo<LiveConv>) => (
      <ConversationRow
        conv={item}
        onOpen={openChat}
        onAvatarPress={openProfile}
        onRemove={removeConv}
      />
    ),
    [removeConv, openChat, openProfile],
  );

  const clearFilters = useCallback(() => {
    setQuery("");
    setScope("all");
    setUnreadOnly(false);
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
        // Android's default clipping detaches image rows inside the animated
        // pager. Reattaching re-decodes avatars and looks like a white flicker.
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
            colors={[colors.blue]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={headerHeight}
          />
        }
        ListHeaderComponent={
          <InboxHeader
            query={query}
            onQueryChange={setQuery}
            onClearQuery={() => setQuery("")}
            scope={scope}
            onScopeChange={setScope}
            unreadOnly={unreadOnly}
            onUnreadOnlyChange={setUnreadOnly}
            counts={counts}
          />
        }
        ListEmptyComponent={
          loading ? (
            <InboxSkeleton />
          ) : (
            <InboxEmpty
              filtered={query.length > 0 || scope !== "all" || unreadOnly}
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
            colors={gradientFor(colors.blue)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Plus size={22} color={onColor(colors.blue)} weight="Outline" />
        </Touchable>
      </Animated.View>

      <NewMessageSheet
        visible={composeOpen}
        onClose={() => setComposeOpen(false)}
        selfId={myId}
        suggested={suggested}
      />

      <NewGroupSheet
        visible={groupOpen}
        onClose={() => setGroupOpen(false)}
        selfId={myId}
        onCreated={() => void load()}
      />

      <GlassHeader
        title="Messages"
        back={false}
        scrollY={scrollY}
        actions={
          <View style={s.headerActions}>
            <GlassHeaderAction
              name="people-outline"
              onPress={() => setGroupOpen(true)}
              label="New group"
            />
            <GlassHeaderAction
              name="create-outline"
              onPress={() => setComposeOpen(true)}
              label="New message"
            />
          </View>
        }
      />
    </SwipeTabPager>
  );
}

function InboxHeader({
  query,
  onQueryChange,
  onClearQuery,
  scope,
  onScopeChange,
  unreadOnly,
  onUnreadOnlyChange,
  counts,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onClearQuery: () => void;
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  unreadOnly: boolean;
  onUnreadOnlyChange: (value: boolean) => void;
  counts: Record<Scope, number>;
}) {
  const s = useStyles();

  return (
    <View style={s.listHeader}>
      <ScreenSearch
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search messages, groups and channels"
        onClear={onClearQuery}
      />

      <View style={s.scopeRow}>
        {SCOPES.map((item) => {
          const active = scope === item.id;
          const unread = counts[item.id];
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
                unread > 0 ? `${item.label}, ${unread} unread` : item.label
              }
            >
              <Text style={[s.scopeText, active && s.scopeTextOn]}>{item.label}</Text>
              {unread > 0 ? <View style={s.scopePip} /> : null}
            </Touchable>
          );
        })}
      </View>

      <View style={s.filterRow}>
        <Touchable
          haptics="segment"
          selected={unreadOnly}
          scaleTo={0.97}
          accessibilityRole="switch"
          accessibilityLabel="Show unread only"
          onPress={() => onUnreadOnlyChange(!unreadOnly)}
          style={[s.filterChip, unreadOnly && s.filterChipOn]}
        >
          <Text style={[s.filterText, unreadOnly && s.filterTextOn]}>
            {counts.all > 0 ? `Unread (${counts.all})` : "Unread"}
          </Text>
        </Touchable>
      </View>
    </View>
  );
}

const ConversationRow = memo(
  function ConversationRow({
    conv,
    onOpen,
    onAvatarPress,
    onRemove,
  }: {
    conv: LiveConv;
    onOpen: (id: string) => void;
    onAvatarPress: (peerId: string) => void;
    onRemove: (conv: LiveConv) => boolean | void | Promise<boolean | void>;
  }) {
    const { colors } = useTheme();
    const s = useStyles();
    const unread = conv.unread > 0;
    const isAgent = isAgentConv(conv.id);
    const room = conv.kind !== "direct";
    const preview = conv.last || "Start the conversation";

    return (
      <SwipeDeleteRow
        enabled={!isAgent}
        action={room ? "leave" : "delete"}
        onDelete={() => onRemove(conv)}
      >
        <Touchable
          style={s.row}
          onPress={() => onOpen(conv.id)}
          onLongPress={isAgent ? undefined : () => void onRemove(conv)}
          scaleTo={1}
          dimTo={0.72}
          accessibilityLabel={
            room
              ? `${conv.kind === "channel" ? "Channel" : "Group"} ${conv.peer.name}`
              : `Conversation with ${conv.peer.name}`
          }
          accessibilityHint={
            isAgent
              ? "Double tap to open."
              : room
                ? "Double tap to open. Swipe left to leave."
                : "Double tap to open. Swipe left to delete."
          }
        >
          <Touchable
            onPress={
              room || isAgent || !conv.peer.id
                ? () => onOpen(conv.id)
                : () => onAvatarPress(conv.peer.id)
            }
            hitSlop={4}
            scaleTo={0.94}
            accessibilityLabel={room ? conv.peer.name : `${conv.peer.name} profile`}
          >
            <View style={[s.avatarHalo, unread && s.avatarHaloUnread]}>
              <Avatar
                name={conv.peer.name}
                uri={conv.peer.avatarUrl}
                size={52}
                rounded={room}
              />
              <ConversationKindMarker kind={conv.kind} size={20} />
            </View>
          </Touchable>

          <View style={s.rowBody}>
            <View style={s.rowTop}>
              <View style={s.nameWrap}>
                <Text style={[s.name, unread && s.nameUnread]} numberOfLines={1}>
                  {conv.peer.name}
                </Text>
                {conv.peer.verified && !room ? <VerifiedBadge size={14} /> : null}
                <ProgrammeBadge programme={conv.programme} />
              </View>
              <Text style={[s.time, unread && s.timeUnread]}>{conv.time}</Text>
            </View>

            <View style={s.rowBottom}>
              <View style={s.previewWrap}>
                {/* The kind, said once in words, for the row that a small
                    avatar marker is not enough to explain. */}
                {conv.kind === "channel" && !conv.canPost ? (
                  <Bullhorn size={12} color={colors.muted3 as string} weight="Outline" />
                ) : conv.kind === "group" ? (
                  <UsersGroup size={12} color={colors.muted3 as string} weight="Outline" />
                ) : null}
                <Text
                  style={[s.preview, unread && s.previewUnread]}
                  numberOfLines={1}
                >
                  {preview}
                </Text>
              </View>
              {unread ? (
                <View style={s.unreadBadge}>
                  <Text style={s.unreadBadgeText}>
                    {conv.unread > 99 ? "99+" : conv.unread}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </Touchable>
      </SwipeDeleteRow>
    );
  },
  (previous, next) =>
    previous.onOpen === next.onOpen &&
    previous.onAvatarPress === next.onAvatarPress &&
    previous.onRemove === next.onRemove &&
    sameConversation(previous.conv, next.conv),
);

function sameConversation(a: LiveConv, b: LiveConv): boolean {
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    a.last === b.last &&
    a.time === b.time &&
    a.unread === b.unread &&
    a.lastMessageAt === b.lastMessageAt &&
    a.canPost === b.canPost &&
    a.programme === b.programme &&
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
  headerActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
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
    gap: 5,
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
    fontSize: 11.5,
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
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  filterChipOn: {
    backgroundColor: c.blueSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  filterText: {
    color: c.muted3,
    fontSize: 10.5,
    fontWeight: "800" as const,
  },
  filterTextOn: {
    color: c.blue,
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
  avatarHalo: {
    width: 58,
    height: 58,
    padding: 3,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  avatarHaloUnread: {
    backgroundColor: c.blueSoft,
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
    boxShadow: "0 2px 7px rgba(20, 64, 110,0.3)",
  },
  unreadBadgeText: {
    color: c.white,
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
  composeFabWrap: {
    position: "absolute" as const,
    right: 16,
    borderRadius: 28,
    boxShadow: "0 8px 22px rgba(20, 64, 110,0.32)",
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
