/**
 * Notifications inbox — live Supabase rows.
 * Tap opens destination and deletes the notice.
 * Rows older than 15 days are purged automatically.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  deleteNotice,
  loadMyNotifications,
  markAllNoticesRead,
  noticeHref,
  type LiveNotice,
  type NoticeType,
} from "@/lib/notifications";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo } from "@/lib/feedback";

const ICON: Record<
  NoticeType,
  { name: keyof typeof Ionicons.glyphMap; colorKey: "blue" | "market" | "events" | "green" | "ai" | "danger" | "orange" | "muted" }
> = {
  connection: { name: "person-add-outline", colorKey: "blue" },
  marketplace: { name: "storefront-outline", colorKey: "market" },
  business: { name: "briefcase-outline", colorKey: "orange" },
  event: { name: "calendar-outline", colorKey: "events" },
  community: { name: "people-outline", colorKey: "green" },
  system: { name: "shield-checkmark-outline", colorKey: "muted" },
  security: { name: "warning-outline", colorKey: "danger" },
  payment: { name: "card-outline", colorKey: "blue" },
  learning: { name: "school-outline", colorKey: "ai" },
  ai: { name: "sparkles-outline", colorKey: "ai" },
};

type Filter = "all" | "unread";

export default function Notifications() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [items, setItems] = useState<LiveNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!myId) {
      setItems([]);
      setLoading(false);
      return;
    }
    const res = await loadMyNotifications(myId);
    if (res.error) setError(res.error);
    else setError(null);
    setItems(res.notices);
    setLoading(false);
  }, [myId]);

  useEffect(() => {
    void load();
  }, [load]);

  const unread = useMemo(() => items.filter((n) => !n.read).length, [items]);
  const shown = useMemo(() => {
    if (filter === "unread") return items.filter((n) => !n.read);
    return items;
  }, [items, filter]);

  async function openNotice(n: LiveNotice) {
    if (!myId) return;
    const dest = noticeHref(n);
    // Optimistic remove + DB delete, then navigate
    setItems((prev) => prev.filter((x) => x.id !== n.id));
    const res = await deleteNotice(myId, n.id);
    if (res.error) {
      toastError("Could not clear notification", res.error);
      void load();
      return;
    }
    if (dest) {
      router.push(dest as never);
    }
  }

  async function removeNotice(n: LiveNotice) {
    if (!myId) return;
    setItems((prev) => prev.filter((x) => x.id !== n.id));
    const res = await deleteNotice(myId, n.id);
    if (res.error) {
      toastError("Could not remove", res.error);
      void load();
    }
  }

  async function markAll() {
    if (!myId || unread === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    const res = await markAllNoticesRead(myId);
    if (res.error) {
      toastError("Could not mark all read", res.error);
      void load();
      return;
    }
    toastInfo("All caught up", "Marked all as read");
  }

  function iconFor(type: NoticeType) {
    const meta = ICON[type] ?? ICON.system;
    const colorMap: Record<string, string> = {
      blue: colors.blue,
      market: colors.market,
      events: colors.events,
      green: colors.green,
      ai: colors.ai,
      danger: colors.danger,
      orange: colors.orange,
      muted: colors.muted,
    };
    return {
      name: meta.name,
      color: colorMap[meta.colorKey] || colors.blue,
      bg:
        meta.colorKey === "muted"
          ? colors.card2
          : meta.colorKey === "danger"
            ? colors.softRed
            : meta.colorKey === "ai"
              ? colors.softPurple
              : colors.blueSoft,
    };
  }

  return (
    <View style={s.page}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Notifications",
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerRight: () =>
            unread > 0 ? (
              <Pressable onPress={() => void markAll()} hitSlop={10} style={{ marginRight: 4 }}>
                <Text style={s.markAll}>Mark all</Text>
              </Pressable>
            ) : null,
        }}
      />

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
              onPress={() => setFilter(f.id)}
              style={[s.chip, on && s.chipOn]}
            >
              <Text style={[s.chipText, on && s.chipTextOn]}>
                {f.label}
                {f.id === "unread" && unread > 0 ? ` ${unread}` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 24) + 16,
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
            />
          }
          ListEmptyComponent={
            <View style={s.emptyWrap}>
              <View style={s.emptyOrb}>
                <Ionicons name="notifications-outline" size={28} color={colors.blue} />
              </View>
              <Text style={s.emptyTitle}>
                {error ? "Couldn’t load alerts" : "You’re all caught up"}
              </Text>
              <Text style={s.emptySub}>
                {error
                  ? error
                  : "Tap a notification to open it — that clears it. Alerts older than 15 days are removed automatically."}
              </Text>
            </View>
          }
          renderItem={({ item: n }) => {
            const ic = iconFor(n.type in ICON ? n.type : "system");
            return (
              <Pressable
                style={[s.row, !n.read && s.rowUnread]}
                onPress={() => void openNotice(n)}
              >
                <View style={[s.iconWrap, { backgroundColor: ic.bg }]}>
                  <Ionicons name={ic.name} size={18} color={ic.color} />
                </View>
                <View style={s.body}>
                  <Text style={[s.text, !n.read && s.textUnread]} numberOfLines={3}>
                    {n.text || "Notification"}
                  </Text>
                  <Text style={s.time}>
                    {n.time ? `${n.time} ago` : ""}
                  </Text>
                </View>
                <View style={s.trailing}>
                  {!n.read ? <View style={s.dot} /> : null}
                  <Pressable
                    onPress={() => void removeNotice(n)}
                    hitSlop={10}
                    style={s.dismiss}
                  >
                    <Ionicons name="close" size={18} color={colors.muted3} />
                  </Pressable>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  markAll: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.blue,
  },
  filters: {
    flexDirection: "row" as const,
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border + "88",
    backgroundColor: c.surface,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  chipOn: {
    backgroundColor: c.blue,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  chipTextOn: {
    color: "#fff",
  },
  center: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emptyWrap: {
    alignItems: "center" as const,
    paddingHorizontal: 32,
    paddingTop: 72,
    gap: 8,
  },
  emptyOrb: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    textAlign: "center" as const,
  },
  emptySub: {
    fontSize: 13,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
    maxWidth: 280,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border + "66",
  },
  rowUnread: {
    backgroundColor: c.blueSoft + "55",
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  body: { flex: 1, minWidth: 0 },
  text: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "400" as const,
    color: c.text,
    letterSpacing: -0.1,
  },
  textUnread: {
    fontWeight: "600" as const,
  },
  time: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  trailing: {
    alignItems: "center" as const,
    gap: 8,
    paddingTop: 2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.blue,
  },
  dismiss: {
    width: 28,
    height: 28,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
