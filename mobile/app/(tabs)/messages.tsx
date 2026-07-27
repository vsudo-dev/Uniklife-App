/**
 * Messages inbox — web ConversationList density (Messenger / IG).
 * Search · All / Unread filters · peer avatars · unread badges.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable, slopFor } from "@/components/ui/press";
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatRoundDots from "reicon-react-native/icons/ChatRoundDots";
import Search from "reicon-react-native/icons/Search";
import CloseCircle from "reicon-react-native/icons/CloseCircle";
import CheckCircle from "reicon-react-native/icons/CheckCircle";
import Plus from "reicon-react-native/icons/Plus";
import Sparkles from "reicon-react-native/icons/Sparkles";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  deleteConversationRemote,
  loadMyConversations,
  type LiveConv,
} from "@/lib/chat";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { profilePath } from "@/lib/profiles";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Filter = "all" | "unread";

/**
 * Which inbox you are looking at.
 *
 * Business threads (conversations.business_id) used to be impossible, so one flat
 * list was enough. Now a manager has two distinct inboxes — their own DMs and
 * enquiries addressed to their company — and mixing them means customer enquiries
 * get buried among personal chats. The tab only appears when the user actually has
 * a business side, so a normal member sees no change.
 */
type Scope = "personal" | "business";

export default function Messages() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [scope, setScope] = useState<Scope>("personal");

  /**
   * Conversations from the cache first.
   *
   * This screen re-fetched the whole conversation list on every mount behind a
   * spinner, so tabbing to Messages and back always cost a round trip before any
   * thread appeared. Now the previous list paints immediately and refreshes
   * underneath. Short TTL because a new message should show up quickly; realtime
   * still updates rows independently of this.
   */
  const convKey = myId ? key("conversations", myId) : null;
  const {
    data: payload,
    loading,
    refresh: load,
  } = useCached(
    convKey,
    async () => {
      const res = await loadMyConversations();
      return { convs: res.convs, error: res.error ?? null };
    },
    { ttl: 20_000, persist: true },
  );
  const convs = payload?.convs ?? [];
  const error = payload?.error ?? null;

  /**
   * Delete a whole conversation.
   *
   * There was no way to do this at all — deleteMessageRemote() removes a single
   * message and nothing removed a thread, so a chat stayed in the list forever
   * and its media stayed on R2 with it.
   *
   * Server-side this is per-participant and reference counted: my copy goes now,
   * the other person keeps theirs, and only when the last participant leaves are
   * the messages hard-deleted and their media queued off R2. The confirm copy says
   * exactly that, because "delete" meaning two different things depending on what
   * the other person has done is the kind of thing users deserve to be told.
   */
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

      // Drop it from the cached list first: the row is gone from the server the
      // moment the RPC lands, and waiting for a refetch leaves a dead row that
      // opens an empty thread if tapped.
      if (convKey) {
        update<{ convs: LiveConv[]; error: string | null }>(convKey, (prev) =>
          prev ? { ...prev, convs: prev.convs.filter((c) => c.id !== conv.id) } : prev,
        );
      }
      haptic("medium");

      const res = await deleteConversationRemote(conv.id);
      if (res.error) {
        toastError("Could not delete", res.error);
        void load();
        return;
      }
      toastSuccess(
        "Chat deleted",
        res.purged
          ? "Messages and media removed."
          : "Removed for you. The other person still has their copy.",
      );
    },
    [convKey, load],
  );

  /** Threads where I am answering ON BEHALF of a business I manage. */
  const businessConvs = useMemo(() => convs.filter((c) => c.iAmBusiness), [convs]);
  const personalConvs = useMemo(() => convs.filter((c) => !c.iAmBusiness), [convs]);
  const hasBusinessInbox = businessConvs.length > 0;
  const scoped = scope === "business" && hasBusinessInbox ? businessConvs : personalConvs;

  const unreadTotal = useMemo(
    () => scoped.reduce((n, c) => n + (c.unread || 0), 0),
    [scoped],
  );
  const businessUnread = useMemo(
    () => businessConvs.reduce((n, c) => n + (c.unread || 0), 0),
    [businessConvs],
  );
  const personalUnread = useMemo(
    () => personalConvs.reduce((n, c) => n + (c.unread || 0), 0),
    [personalConvs],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped.filter((c) => {
      if (filter === "unread" && !c.unread) return false;
      if (!q) return true;
      return (
        c.peer.name.toLowerCase().includes(q) ||
        (c.peer.company || "").toLowerCase().includes(q) ||
        (c.last || "").toLowerCase().includes(q)
      );
    });
  }, [convs, query, filter]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  return (
    <SwipeTabPager style={s.page}>
      <Animated.FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerH,
          paddingBottom: 96 + insets.bottom,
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
            progressViewOffset={headerH}
          />
        }
        ListHeaderComponent={
          <View style={s.listHeader}>
            <View style={s.searchWrap}>
              <Search size={16} color={colors.muted3 as string} weight="Outline" />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search messages"
                placeholderTextColor={colors.muted3}
                style={s.searchInput}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              {query.length > 0 ? (
                <Touchable onPress={() => setQuery("")} hitSlop={8} style={s.clearBtn}>
                  <CloseCircle size={16} color={colors.muted3 as string} weight="Filled" />
                </Touchable>
              ) : null}
            </View>

            {/* Personal | Business — only when there is a business inbox to show. */}
            {hasBusinessInbox ? (
              <View style={s.scopeRow}>
                {(
                  [
                    { id: "personal" as const, label: "Personal", n: personalUnread },
                    { id: "business" as const, label: "Business", n: businessUnread },
                  ] as const
                ).map((sc) => {
                  const on = scope === sc.id;
                  return (
                    <Touchable
                      key={sc.id}
                      onPress={() => {
                        if (scope === sc.id) return;
                        setScope(sc.id);
                      }}
                      style={[s.scopeBtn, on && s.scopeBtnOn]}
                      scaleTo={0.97}
                      haptics={on ? null : "segment"}
                      selected={on}
                      accessibilityRole="tab"
                      accessibilityLabel={
                        sc.n > 0 ? `${sc.label}, ${sc.n} unread` : sc.label
                      }
                    >
                      <Text style={[s.scopeText, on && s.scopeTextOn]}>{sc.label}</Text>
                      {sc.n > 0 ? (
                        <View style={s.scopeDot}>
                          <Text style={s.scopeDotText}>{sc.n > 99 ? "99+" : sc.n}</Text>
                        </View>
                      ) : null}
                    </Touchable>
                  );
                })}
              </View>
            ) : null}

            <View style={s.filters}>
              {(
                [
                  { id: "all" as const, label: "All" },
                  { id: "unread" as const, label: "Unread" },
                ] as const
              ).map((f) => {
                const on = filter === f.id;
                return (
                  <Touchable
                    key={f.id}
                    haptics={on ? null : "segment"}
                    selected={on}
                    scaleTo={0.94}
                    dimTo={on ? 1 : 0.65}
                    accessibilityRole="tab"
                    accessibilityLabel={f.label}
                    onPress={() => {
                      if (filter === f.id) return;
                      setFilter(f.id);
                    }}
                    style={[s.filterChip, on && s.filterChipOn]}
                  >
                    <Text style={[s.filterText, on && s.filterTextOn]}>
                      {f.label}
                      {f.id === "unread" && unreadTotal > 0 ? ` ${unreadTotal}` : ""}
                    </Text>
                  </Touchable>
                );
              })}
            </View>
          </View>
        }
        renderItem={({ item, index }) => (
          <ConvRow
            conv={item}
            index={index}
            onPress={() => router.push(`/chat/${item.id}` as never)}
            onLongPress={() => void deleteConv(item)}
            onAvatarPress={() => {
              if (!item.peer.id) return;
              router.push(
                profilePath({
                  id: item.peer.id,
                  handle: undefined,
                  selfId: myId,
                }) as never,
              );
            }}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={s.empty}>
              <ActivityIndicator color={colors.blue} />
              <Text style={s.emptySub}>Loading conversations…</Text>
            </View>
          ) : (
            <View style={s.empty}>
              <View
                style={[
                  s.emptyIcon,
                  {
                    backgroundColor: isDark ? "#142844" : "#E8F0FE",
                  },
                ]}
              >
                <ChatRoundDots size={30} color={colors.blue as string} weight="Filled" />
                <View style={s.emptySpark}>
                  <Sparkles size={11} color="#fff" weight="Filled" />
                </View>
              </View>
              <Text style={s.emptyTitle}>
                {query || filter !== "all" ? "No matches" : "Your messages"}
              </Text>
              <Text style={s.emptySub}>
                {error
                  ? error
                  : query || filter !== "all"
                    ? "Try a different search or filter."
                    : "Message contacts from profiles to share quotes, products and meeting invites."}
              </Text>
              {!query && filter === "all" ? (
                <Touchable
                  style={s.emptyCta}
                  onPress={() => router.push("/directory" as never)}
                >
                  <Text style={s.emptyCtaText}>Find people</Text>
                </Touchable>
              ) : null}
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={s.sep} />}
      />

      <GlassHeader
        title="Messages"
        subtitle={
          loading
            ? "Loading…"
            : `${shown.length} conversation${shown.length === 1 ? "" : "s"}${
                unreadTotal > 0 ? ` · ${unreadTotal} unread` : ""
              }`
        }
        back={false}
        icon={ChatRoundDots}
        tint="blue"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            icon={Plus}
            onPress={() => router.push("/directory" as never)}
            label="New message"
          />
        }
      />
    </SwipeTabPager>
  );
}

function ConvRow({
  conv,
  index,
  onPress,
  onAvatarPress,
  onLongPress,
}: {
  conv: LiveConv;
  index: number;
  onPress: () => void;
  onAvatarPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const unread = conv.unread > 0;

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index * 20, 160)).duration(180)}>
      <Touchable
        onPress={onPress}
        onLongPress={onLongPress}
        // Full-width list row: dim rather than scale so it stays flush with its
        // neighbours. Touchable supplies the press feedback, so the Android
        // ripple that used to be here is redundant.
        scaleTo={1}
        dimTo={0.6}
        accessibilityLabel={`Conversation with ${conv.peer.name}`}
        style={s.row}
      >
        <Touchable
          onPress={onAvatarPress}
          hitSlop={slopFor(56)}
          scaleTo={0.92}
          accessibilityLabel={`${conv.peer.name} profile`}
        >
          <Avatar
            name={conv.peer.name}
            uri={conv.peer.avatarUrl}
            size={56}
            rounded={!!conv.businessId && !conv.iAmBusiness}
          />
        </Touchable>

        <View style={s.rowBody}>
          <View style={s.rowTop}>
            <View style={s.nameWrap}>
              <Text style={[s.name, unread && s.nameUnread]} numberOfLines={1}>
                {conv.peer.name}
              </Text>
              {conv.peer.verified ? (
                <VerifiedBadge size={13} />
              ) : null}
              {/* On the business side the counterparty is a customer, so the thread
                  is labelled with the company it came in through — otherwise a
                  manager cannot tell a work enquiry from a personal chat. */}
              {conv.iAmBusiness && conv.business ? (
                <View style={s.viaChip}>
                  <Text style={s.viaChipText} numberOfLines={1}>
                    {conv.business.name}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[s.time, unread && s.timeUnread]}>{conv.time}</Text>
          </View>

          <View style={s.rowBottom}>
            <Text style={[s.preview, unread && s.previewUnread]} numberOfLines={1}>
              {conv.last || "Start the conversation"}
            </Text>
            {unread ? (
              conv.unread > 1 ? (
                <View style={s.unreadBadge}>
                  <Text style={s.unreadBadgeText}>{conv.unread > 99 ? "99+" : conv.unread}</Text>
                </View>
              ) : (
                <View style={s.unreadDot} />
              )
            ) : null}
          </View>
        </View>
      </Touchable>
    </Animated.View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },

  listHeader: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
  },

  searchWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    backgroundColor: c.card2,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500" as const,
    color: c.text,
    paddingVertical: 11,
    letterSpacing: -0.15,
  },
  clearBtn: { padding: 4 },

  /* Personal | Business inbox switch */
  /* "via <business>" marker on the business side of a thread */
  viaChip: {
    maxWidth: 110,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: c.blueSoft,
  },
  viaChipText: { fontSize: 10, fontWeight: "800" as const, color: c.blue },
  scopeRow: {
    flexDirection: "row" as const,
    gap: 6,
    backgroundColor: c.card2,
    borderRadius: 12,
    padding: 3,
    marginBottom: 10,
  },
  scopeBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    minHeight: 36,
    borderRadius: 9,
    borderCurve: "continuous" as const,
  },
  scopeBtnOn: { backgroundColor: c.surface },
  scopeText: { fontSize: 14, fontWeight: "700" as const, color: c.muted },
  scopeTextOn: { color: c.text },
  scopeDot: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  scopeDotText: { color: "#fff", fontSize: 10, fontWeight: "900" as const },
  filters: {
    flexDirection: "row" as const,
    gap: 8,
    marginTop: 14,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  filterChipOn: {
    backgroundColor: c.blue,
    borderColor: c.blue,
  },
  filterText: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.muted,
  },
  filterTextOn: {
    color: "#fff",
    fontWeight: "800" as const,
  },

  tipStrip: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    marginTop: 12,
  },
  tipChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  tipChipText: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },

  // Inset hairline like Messenger/IG — starts after the avatar column.
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: 88 },

  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: c.bg,
  },
  rowPressed: {
    backgroundColor: c.card2,
  },
  avatarWrap: {
    position: "relative" as const,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  nameWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: c.text,
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  nameUnread: {
    fontWeight: "900" as const,
  },
  time: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  timeUnread: {
    color: c.blue,
    fontWeight: "800" as const,
  },
  company: {
    marginTop: 1,
    fontSize: 11.5,
    fontWeight: "500" as const,
    color: c.muted3,
  },
  rowBottom: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginTop: 3,
  },
  preview: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
  },
  previewUnread: {
    color: c.text,
    fontWeight: "600" as const,
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 6,
    boxShadow: "0 2px 6px rgba(29,78,216,0.35)",
  },
  unreadBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: c.blue,
  },

  empty: {
    alignItems: "center" as const,
    paddingTop: 48,
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  emptySpark: {
    position: "absolute" as const,
    right: -4,
    bottom: -4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: c.bg,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  emptySub: {
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
    maxWidth: 280,
  },
  emptyCta: {
    marginTop: 12,
    backgroundColor: c.blue,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  emptyCtaText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
}));
