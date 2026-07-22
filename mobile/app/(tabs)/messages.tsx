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
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatRoundDots from "reicon-react-native/icons/ChatRoundDots";
import { Avatar } from "@/components/avatar";
import { SwipeTabPager } from "@/components/swipe-tab-pager";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { loadMyConversations, type LiveConv } from "@/lib/chat";
import { haptic } from "@/lib/haptics";
import { profilePath } from "@/lib/profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Filter = "all" | "unread";

export default function Messages() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [convs, setConvs] = useState<LiveConv[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!myId) {
      setConvs([]);
      setLoading(false);
      return;
    }
    const res = await loadMyConversations();
    if (res.error) setError(res.error);
    else setError(null);
    setConvs(res.convs);
    setLoading(false);
  }, [myId]);

  useEffect(() => {
    void load();
  }, [load]);

  const unreadTotal = useMemo(
    () => convs.reduce((n, c) => n + (c.unread || 0), 0),
    [convs],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return convs.filter((c) => {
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
              <Ionicons name="search" size={16} color={colors.muted3} style={s.searchIcon} />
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
                <Pressable onPress={() => setQuery("")} hitSlop={8} style={s.clearBtn}>
                  <Ionicons name="close-circle" size={16} color={colors.muted3} />
                </Pressable>
              ) : null}
            </View>

            <View style={s.filters}>
              {(
                [
                  { id: "all" as const, label: "All" },
                  { id: "unread" as const, label: "Unread" },
                ] as const
              ).map((f) => {
                const on = filter === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => { haptic("selection"); setFilter(f.id); }}
                    style={[s.filterChip, on && s.filterChipOn]}
                  >
                    <Text style={[s.filterText, on && s.filterTextOn]}>
                      {f.label}
                      {f.id === "unread" && unreadTotal > 0 ? ` ${unreadTotal}` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Quick tips strip */}
            <View style={s.tipStrip}>
              {["Quotes", "Products", "Invoices", "Meetings"].map((tag) => (
                <View key={tag} style={s.tipChip}>
                  <Text style={s.tipChipText}>{tag}</Text>
                </View>
              ))}
            </View>
          </View>
        }
        renderItem={({ item, index }) => (
          <ConvRow
            conv={item}
            index={index}
            onPress={() => { haptic("selection"); router.push(`/chat/${item.id}` as never); }}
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
                <Ionicons name="chatbubbles-outline" size={28} color={colors.blue} />
                <View style={s.emptySpark}>
                  <Ionicons name="sparkles" size={12} color="#fff" />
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
                <Pressable
                  style={s.emptyCta}
                  onPress={() => router.push("/directory" as never)}
                >
                  <Text style={s.emptyCtaText}>Find people</Text>
                </Pressable>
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
            name="create-outline"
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
}: {
  conv: LiveConv;
  index: number;
  onPress: () => void;
  onAvatarPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const unread = conv.unread > 0;

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index * 24, 180)).duration(200)}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [s.row, pressed && s.rowPressed]}
      >
        <Pressable onPress={onAvatarPress} hitSlop={4}>
          <View style={s.avatarWrap}>
            <Avatar name={conv.peer.name} uri={conv.peer.avatarUrl} size={52} />
          </View>
        </Pressable>

        <View style={s.rowBody}>
          <View style={s.rowTop}>
            <View style={s.nameWrap}>
              <Text style={[s.name, unread && s.nameUnread]} numberOfLines={1}>
                {conv.peer.name}
              </Text>
              {conv.peer.verified ? (
                <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
              ) : null}
            </View>
            <Text style={[s.time, unread && s.timeUnread]}>{conv.time}</Text>
          </View>

          {conv.peer.company ? (
            <Text style={s.company} numberOfLines={1}>
              {conv.peer.company}
            </Text>
          ) : null}

          <View style={s.rowBottom}>
            <Text style={[s.preview, unread && s.previewUnread]} numberOfLines={1}>
              {conv.last || "Start the conversation"}
            </Text>
            {unread ? (
              <View style={s.unreadBadge}>
                <Text style={s.unreadBadgeText}>
                  {conv.unread > 99 ? "99+" : conv.unread}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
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
    backgroundColor: c.card,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchIcon: { marginRight: 8 },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
    paddingVertical: 10,
  },
  clearBtn: { padding: 4 },

  filters: {
    flexDirection: "row" as const,
    gap: 8,
    marginTop: 12,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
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
    fontSize: 12.5,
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

  sep: { height: 2, backgroundColor: "transparent" },

  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    marginHorizontal: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: c.card,
  },
  rowPressed: {
    backgroundColor: c.card2,
  },
  avatarWrap: {
    position: "relative" as const,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  nameWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 15.5,
    fontWeight: "700" as const,
    color: c.text,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  nameUnread: {
    fontWeight: "900" as const,
  },
  time: {
    fontSize: 11.5,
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
    gap: 8,
    marginTop: 3,
  },
  preview: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 18,
  },
  previewUnread: {
    color: c.text,
    fontWeight: "600" as const,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 6,
  },
  unreadBadgeText: {
    color: "#fff",
    fontSize: 10.5,
    fontWeight: "800" as const,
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
