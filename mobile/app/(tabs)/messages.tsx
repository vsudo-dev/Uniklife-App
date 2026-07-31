import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import ChatRoundDots from "reicon-react-native/icons/ChatRoundDots";
import Search from "reicon-react-native/icons/Search";
import CloseCircle from "reicon-react-native/icons/CloseCircle";
import Plus from "reicon-react-native/icons/Plus";
import Sparkles from "reicon-react-native/icons/Sparkles";

import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  glassHeaderHeight,
} from "@/components/glass-header";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import { Touchable } from "@/components/ui/press";
import { VerifiedBadge } from "@/components/ui/verified-badge";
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

  const convKey = myId ? key("conversations", myId) : null;
  const {
    data: payload,
    loading,
    revalidating,
    error: cacheError,
    refresh: load,
  } = useCached<InboxPayload>(
    convKey,
    async () => {
      const result = await loadMyConversations();
      // A network or Supabase error is not an empty inbox. Throwing lets the SWR
      // cache retain the last known list instead of flashing to zero rows.
      if (result.error) throw new Error(result.error);
      return { convs: result.convs };
    },
    { ttl: 20_000, persist: true },
  );

  const convs = payload?.convs ?? EMPTY_CONVERSATIONS;
  const errorText =
    cacheError instanceof Error
      ? cacheError.message
      : cacheError
        ? "Messages could not be refreshed."
        : null;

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
      if (!ok) return;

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
        return;
      }
      toastSuccess(
        "Chat deleted",
        result.purged
          ? "Messages and media removed."
          : "Removed for you. The other person still has their copy.",
      );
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
  const unreadThreads = useMemo(
    () => scoped.filter((conv) => conv.unread > 0),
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
          paddingBottom: tabBarHeight + 94,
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
            unreadThreads={unreadThreads}
            recent={scoped.slice(0, 8)}
            revalidating={revalidating}
            error={convs.length > 0 ? errorText : null}
            onRetry={() => void load()}
            onOpenChat={openChat}
          />
        }
        ListEmptyComponent={
          loading ? (
            <InboxSkeleton />
          ) : (
            <InboxEmpty
              filtered={query.length > 0 || filter !== "all"}
              error={errorText}
              onReset={clearFilters}
              onRetry={() => void load()}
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
          onPress={() => router.push("/directory" as never)}
          haptics="medium"
          accessibilityLabel="Start a new conversation"
        >
          <LinearGradient
            colors={["#2563EB", "#4F46E5"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Plus size={20} color="#FFFFFF" weight="Outline" />
          <Text style={s.composeFabText}>New chat</Text>
        </Touchable>
      </Animated.View>

      <GlassHeader
        title="Messages"
        subtitle={
          revalidating && convs.length > 0
            ? "Syncing your inbox…"
            : `${scoped.length} conversation${scoped.length === 1 ? "" : "s"}${
                unreadTotal > 0 ? ` · ${unreadTotal} unread` : ""
              }`
        }
        back={false}
        icon={ChatRoundDots}
        tint="blue"
        scrollY={scrollY}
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
  unreadThreads,
  recent,
  revalidating,
  error,
  onRetry,
  onOpenChat,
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
  unreadThreads: LiveConv[];
  recent: LiveConv[];
  revalidating: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenChat: (id: string) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.listHeader}>
      <View style={s.searchWrap}>
        <Search
          size={17}
          color={colors.muted3 as string}
          weight="Outline"
        />
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          placeholder="Search people or messages"
          placeholderTextColor={colors.muted3}
          style={s.searchInput}
          returnKeyType="search"
          clearButtonMode="never"
          selectionColor={colors.blue}
        />
        {query.length > 0 ? (
          <Touchable
            onPress={onClearQuery}
            hitSlop={8}
            style={s.clearBtn}
            haptics="selection"
            accessibilityLabel="Clear message search"
          >
            <CloseCircle
              size={17}
              color={colors.muted3 as string}
              weight="Filled"
            />
          </Touchable>
        ) : (
          <View style={s.searchHint}>
            <Ionicons name="options-outline" size={14} color={colors.muted3} />
          </View>
        )}
      </View>

      {error ? (
        <Touchable
          style={s.errorBanner}
          onPress={onRetry}
          haptics="selection"
          accessibilityLabel="Retry syncing messages"
        >
          <View style={s.errorIcon}>
            <Ionicons
              name="cloud-offline-outline"
              size={16}
              color={colors.orange}
            />
          </View>
          <View style={s.errorCopy}>
            <Text style={s.errorTitle}>Inbox is offline</Text>
            <Text style={s.errorText} numberOfLines={1}>
              {error}
            </Text>
          </View>
          <Text style={s.retryText}>Retry</Text>
        </Touchable>
      ) : null}

      {hasBusinessInbox ? (
        <View style={s.scopeRow}>
          {(
            [
              {
                id: "personal" as const,
                label: "Personal",
                icon: "person-outline" as const,
                unread: personalUnread,
              },
              {
                id: "business" as const,
                label: "Business",
                icon: "storefront-outline" as const,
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
                scaleTo={0.97}
                haptics={active ? null : "segment"}
                selected={active}
                accessibilityRole="tab"
                accessibilityLabel={
                  item.unread > 0
                    ? `${item.label}, ${item.unread} unread`
                    : item.label
                }
              >
                <Ionicons
                  name={item.icon}
                  size={16}
                  color={active ? colors.blue : colors.muted}
                />
                <Text style={[s.scopeText, active && s.scopeTextOn]}>
                  {item.label}
                </Text>
                {item.unread > 0 ? (
                  <View style={s.scopeDot}>
                    <Text style={s.scopeDotText}>
                      {item.unread > 99 ? "99+" : item.unread}
                    </Text>
                  </View>
                ) : null}
              </Touchable>
            );
          })}
        </View>
      ) : null}

      {unreadTotal > 0 ? (
        <Animated.View entering={FadeInDown.duration(320)}>
          <Touchable
            style={s.focusCardTouch}
            onPress={() => onFilterChange("unread")}
            haptics="selection"
            accessibilityLabel={`Show ${unreadTotal} unread messages`}
          >
            <LinearGradient
              colors={["#172554", "#1E3A8A", "#4338CA"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.focusCard}
            >
              <View pointerEvents="none" style={s.focusOrb} />
              <View style={s.focusTop}>
                <View style={s.focusBadge}>
                  <View style={s.focusLiveDot} />
                  <Text style={s.focusBadgeText}>CATCH UP</Text>
                </View>
                <View style={s.focusCountPill}>
                  <Text style={s.focusCountPillText}>{unreadTotal}</Text>
                </View>
              </View>
              <Text style={s.focusTitle}>
                {unreadTotal === 1
                  ? "One message is waiting."
                  : `${unreadTotal} messages are waiting.`}
              </Text>
              <View style={s.focusBottom}>
                <View style={s.focusAvatars}>
                  {unreadThreads.slice(0, 3).map((conv, index) => (
                    <View
                      key={conv.id}
                      style={[
                        s.focusAvatar,
                        index > 0 && s.focusAvatarOverlap,
                      ]}
                    >
                      <Avatar
                        name={conv.peer.name}
                        uri={conv.peer.avatarUrl}
                        size={30}
                        rounded={!!conv.businessId && !conv.iAmBusiness}
                      />
                    </View>
                  ))}
                </View>
                <Text style={s.focusSub}>
                  Across {unreadThreads.length}{" "}
                  {unreadThreads.length === 1 ? "conversation" : "conversations"}
                </Text>
                <View style={s.focusArrow}>
                  <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
                </View>
              </View>
            </LinearGradient>
          </Touchable>
        </Animated.View>
      ) : null}

      {recent.length > 0 ? (
        <View style={s.recentSection}>
          <View style={s.recentHead}>
            <View>
              <Text style={s.sectionEyebrow}>QUICK CONNECT</Text>
              <Text style={s.recentTitle}>Recent people</Text>
            </View>
            {revalidating ? (
              <View style={s.syncChip}>
                <ActivityIndicator size={10} color={colors.blue} />
                <Text style={s.syncText}>Syncing</Text>
              </View>
            ) : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.recentRail}
          >
            {recent.map((conv) => (
              <Touchable
                key={conv.id}
                style={s.recentPerson}
                onPress={() => onOpenChat(conv.id)}
                haptics="selection"
                accessibilityLabel={`Open chat with ${conv.peer.name}`}
              >
                <View
                  style={[
                    s.recentAvatarRing,
                    conv.unread > 0 && s.recentAvatarRingUnread,
                  ]}
                >
                  <Avatar
                    name={conv.peer.name}
                    uri={conv.peer.avatarUrl}
                    size={52}
                    rounded={!!conv.businessId && !conv.iAmBusiness}
                  />
                  {conv.unread > 0 ? (
                    <View style={s.recentUnread}>
                      <Text style={s.recentUnreadText}>
                        {conv.unread > 9 ? "9+" : conv.unread}
                      </Text>
                    </View>
                  ) : null}
                  {conv.businessId ? (
                    <View style={s.businessMarker}>
                      <Ionicons
                        name="storefront"
                        size={9}
                        color="#FFFFFF"
                      />
                    </View>
                  ) : null}
                </View>
                <Text style={s.recentName} numberOfLines={1}>
                  {firstName(conv.peer.name)}
                </Text>
              </Touchable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={s.conversationHead}>
        <View>
          <Text style={s.sectionEyebrow}>INBOX</Text>
          <Text style={s.conversationTitle}>Conversations</Text>
        </View>
        <View style={s.filters}>
          {(
            [
              { id: "all" as const, label: "All" },
              {
                id: "unread" as const,
                label: unreadTotal > 0 ? `Unread ${unreadTotal}` : "Unread",
              },
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <Touchable
                key={item.id}
                haptics={active ? null : "segment"}
                selected={active}
                scaleTo={0.94}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                onPress={() => {
                  if (!active) onFilterChange(item.id);
                }}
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
    onDelete: (conv: LiveConv) => void;
  }) {
    const { colors } = useTheme();
    const s = useStyles();
    const unread = conv.unread > 0;
    const previewIcon = previewIconFor(conv.last);
    const isBusinessIdentity = !!conv.businessId && !conv.iAmBusiness;
    /* An agent is not a member: no profile to open, and nothing to delete —
       the row is part of the app, not something the member created. */
    const isAgent = isAgentConv(conv.id);

    return (
      <Touchable
        onPress={() => onOpen(conv.id)}
        onLongPress={isAgent ? undefined : () => onDelete(conv)}
        scaleTo={0.985}
        dimTo={0.72}
        accessibilityLabel={`Conversation with ${conv.peer.name}`}
        accessibilityHint={
          isAgent ? "Double tap to open." : "Double tap to open. Long press to delete."
        }
        style={[s.row, unread && s.rowUnread]}
      >
        {unread ? <View style={s.unreadStripe} /> : null}
        <Touchable
          onPress={() => (isAgent ? onOpen(conv.id) : onAvatarPress(conv.peer.id))}
          hitSlop={4}
          scaleTo={0.92}
          accessibilityLabel={isAgent ? conv.peer.name : `${conv.peer.name} profile`}
          style={[s.avatarHalo, unread && s.avatarHaloUnread]}
        >
          <Avatar
            name={conv.peer.name}
            uri={conv.peer.avatarUrl}
            size={55}
            rounded={isBusinessIdentity}
          />
          {conv.businessId ? (
            <View style={s.rowBusinessMarker}>
              <Ionicons name="storefront" size={10} color="#FFFFFF" />
            </View>
          ) : null}
          {isAgent ? (
            <View style={s.rowAgentMarker}>
              <Ionicons name="sparkles" size={9} color="#FFFFFF" />
            </View>
          ) : null}
        </Touchable>

        <View style={s.rowBody}>
          <View style={s.rowTop}>
            <View style={s.nameWrap}>
              <Text style={[s.name, unread && s.nameUnread]} numberOfLines={1}>
                {conv.peer.name}
              </Text>
              {conv.peer.verified ? <VerifiedBadge size={13} /> : null}
            </View>
            <View style={s.timeWrap}>
              {isAgent ? (
                <Ionicons name="pin" size={11} color={colors.muted} />
              ) : null}
              <Text style={[s.time, unread && s.timeUnread]}>{conv.time}</Text>
            </View>
          </View>

          {conv.iAmBusiness && conv.business ? (
            <View style={s.viaRow}>
              <Ionicons
                name="return-down-forward-outline"
                size={10}
                color={colors.blue}
              />
              <Text style={s.viaText} numberOfLines={1}>
                via {conv.business.name}
              </Text>
            </View>
          ) : null}

          <View style={s.rowBottom}>
            <View style={s.previewWrap}>
              {previewIcon ? (
                <Ionicons
                  name={previewIcon}
                  size={13}
                  color={unread ? colors.text : colors.muted}
                />
              ) : null}
              <Text
                style={[s.preview, unread && s.previewUnread]}
                numberOfLines={1}
              >
                {conv.last || "Start the conversation"}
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
  error,
  onReset,
  onRetry,
}: {
  filtered: boolean;
  error: string | null;
  onReset: () => void;
  onRetry: () => void;
}) {
  const s = useStyles();
  return (
    <View style={s.empty}>
      <LinearGradient
        colors={
          error
            ? ["#F59E0B", "#EA580C"]
            : ["#2563EB", "#4F46E5"]
        }
        style={s.emptyIcon}
      >
        <ChatRoundDots size={31} color="#FFFFFF" weight="Filled" />
        {!error ? (
          <View style={s.emptySpark}>
            <Sparkles size={11} color="#FFFFFF" weight="Filled" />
          </View>
        ) : null}
      </LinearGradient>
      <Text style={s.emptyTitle}>
        {error
          ? "Messages are temporarily offline"
          : filtered
            ? "Nothing matches yet"
            : "Start something valuable"}
      </Text>
      <Text style={s.emptySub}>
        {error
          ? error
          : filtered
            ? "Try another name, message, or inbox filter."
            : "Connect with founders, customers, and partners from the Unikbiz directory."}
      </Text>
      <Touchable
        style={s.emptyCta}
        onPress={
          error
            ? onRetry
            : filtered
              ? onReset
              : () => router.push("/directory" as never)
        }
        haptics="medium"
      >
        <Text style={s.emptyCtaText}>
          {error ? "Try again" : filtered ? "Clear filters" : "Find people"}
        </Text>
        <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
      </Touchable>
    </View>
  );
}

function previewIconFor(
  preview: string,
): keyof typeof Ionicons.glyphMap | null {
  const text = preview.trim().toLowerCase();
  if (text.includes("voice message")) return "mic-outline";
  if (text.includes("photo")) return "image-outline";
  if (text.startsWith("quotation")) return "document-text-outline";
  if (text.startsWith("invoice")) return "receipt-outline";
  if (text.startsWith("meeting")) return "calendar-outline";
  if (text.startsWith("product")) return "cube-outline";
  if (text.startsWith("location")) return "location-outline";
  if (text.includes("business card")) return "id-card-outline";
  if (text.startsWith("ai note")) return "sparkles-outline";
  if (text.startsWith("file") || text.includes("attachment")) {
    return "attach-outline";
  }
  return null;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "Chat";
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
    minHeight: 82,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 11,
    paddingVertical: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  rowUnread: {
    borderColor: `${c.blue}38`,
    boxShadow: "0 5px 16px rgba(29,78,216,0.08)",
  },
  unreadStripe: {
    position: "absolute" as const,
    left: 0,
    top: 18,
    bottom: 18,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: c.blue,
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
    right: 15,
    borderRadius: 18,
    boxShadow: "0 8px 22px rgba(37,99,235,0.3)",
  },
  composeFab: {
    minHeight: 50,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
  },
  composeFabText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900" as const,
  },
}));
