/**
 * Notifications inbox — live Supabase rows.
 * Tap opens destination and deletes the notice.
 * Rows older than 15 days are purged automatically.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { clearNotificationBadge } from "@/lib/push";
import { useNotifications } from "@/providers/notifications-provider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import Bell from "reicon-react-native/icons/Bell";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { Avatar } from "@/components/avatar";
import {
  deleteNotice,
  loadMyNotifications,
  subscribeMyNotifications,
  markAllNoticesRead,
  noticeHref,
  type LiveNotice,
  type NoticeType,
} from "@/lib/notifications";
import { useSession } from "@/providers/session-provider";
import { useSurfaces, type Surfaces } from "@/lib/surfaces";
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

/** Bold first line when the notice has no human actor (reference shows a name). */
const TYPE_LABEL: Record<NoticeType, string> = {
  connection: "New connection",
  marketplace: "Marketplace",
  business: "Business",
  event: "Events",
  community: "Community",
  system: "Unikbiz",
  security: "Security alert",
  payment: "Payments",
  learning: "Learning",
  ai: "AI assistant",
};

type Filter = "all" | "unread";

/**
 * Does this notice still lead anywhere?
 *
 * Every row here is a link, and `noticeHref` routes several of them straight
 * into switchable sections — `product` to `/product/…`, `course` to
 * `/course/…`, and `rfq` to the marketplace, whose Requirements tab may be
 * gone. Those destinations now turn a visitor around, so leaving the notice in
 * the list offers a tap that bounces: worse than not showing it, because it
 * looks like something the member failed to open.
 *
 * Checked on `entityType` first because that is what `noticeHref` switches on,
 * with the path as a backstop for anything the switch grows later. The RFQ case
 * needs the entity check specifically — its href is `/marketplace`, which
 * survives, so the path alone would never catch it.
 */
function noticeLeadsSomewhere(n: LiveNotice, surfaces: Surfaces): boolean {
  const entity = (n.entityType || "").toLowerCase().trim();
  const href = noticeHref(n);

  if (
    !surfaces.learning &&
    (n.type === "learning" ||
      entity === "course" ||
      entity === "learning" ||
      href.startsWith("/course/"))
  ) {
    return false;
  }
  if (!surfaces.products && (entity === "product" || href.startsWith("/product/"))) {
    return false;
  }
  if (
    !surfaces.requirements &&
    (entity === "rfq" || entity === "requirement" || href.startsWith("/rfq/"))
  ) {
    return false;
  }
  return true;
}

export default function Notifications() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const surfaces = useSurfaces();

  const { refreshUnread, clearUnread } = useNotifications();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  /**
   * Cached list. Short TTL — this screen is specifically about new things — but a
   * revisit still paints the last list immediately rather than spinning.
   *
   * Every mutation below writes through setItems, which patches the cache, so an
   * optimistic delete or mark-all is not undone by the next cache read.
   */
  const NOTICES_KEY = myId ? key("notifications", myId) : null;
  const {
    data: payload,
    loading,
    refresh: load,
  } = useCached(
    NOTICES_KEY,
    async () => {
      const res = await loadMyNotifications(myId!);
      return { notices: res.notices, error: res.error ?? null };
    },
    { ttl: 15_000 },
  );
  const items = payload?.notices ?? [];
  const error = payload?.error ?? null;

  /** Patch the cached list — the local-state equivalent this screen used to have. */
  const setItems = useCallback(
    (fn: (prev: LiveNotice[]) => LiveNotice[]) => {
      if (!NOTICES_KEY) return;
      update<{ notices: LiveNotice[]; error: string | null }>(NOTICES_KEY, (cur) => ({
        ...cur,
        notices: fn(cur.notices),
      }));
    },
    [NOTICES_KEY],
  );

  // Opening the screen is the user seeing them: drop the OS badge, and keep the
  // in-app count in step with what this screen does to the rows.
  useEffect(() => {
    void clearNotificationBadge();
  }, []);

  // Live arrivals land at the top instead of only on the next visit.
  useEffect(() => {
    if (!myId) return;
    return subscribeMyNotifications(myId, (notice) => {
      setItems((prev) => (prev.some((n) => n.id === notice.id) ? prev : [notice, ...prev]));
    });
  }, [myId]);

  const visibleItems = useMemo(
    () => items.filter((n) => noticeLeadsSomewhere(n, surfaces)),
    [items, surfaces],
  );
  const unread = useMemo(() => visibleItems.filter((n) => !n.read).length, [visibleItems]);
  /**
   * What the bell is actually counting.
   *
   * The badge comes from `countUnreadNotices`, a server count that knows nothing
   * about surface flags — so it includes the rows hidden above. Guarding "mark
   * all read" on the *visible* count would strand it: with Learning off and only
   * learning notices unread, the screen shows an empty list, the button never
   * appears, and the badge sits there for good with nothing behind it and no way
   * to clear it. The action works on everything, which is right — a notice about
   * a section that no longer exists is not something anyone can act on.
   */
  const unreadAll = useMemo(() => items.filter((n) => !n.read).length, [items]);
  const shown = useMemo(() => {
    if (filter === "unread") return visibleItems.filter((n) => !n.read);
    return visibleItems;
  }, [visibleItems, filter]);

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
    refreshUnread();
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
      return;
    }
    refreshUnread();
  }

  async function markAll() {
    if (!myId || unreadAll === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    const res = await markAllNoticesRead(myId);
    if (res.error) {
      toastError("Could not mark all read", res.error);
      void load();
      return;
    }
    clearUnread();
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

  const filterRow = (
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
            onPress={() => setFilter(f.id)}
            style={[s.chip, on && s.chipOn]}
          >
            <Text style={[s.chipText, on && s.chipTextOn]}>
              {f.label}
              {f.id === "unread" && unread > 0 ? ` ${unread}` : ""}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );

  return (
    <View style={s.page}>
      {loading ? (
        <View style={[s.center, { paddingTop: H }]}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : (
        <Animated.FlatList
          contentInsetAdjustmentBehavior="never"
          data={shown}
          keyExtractor={(n) => n.id}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
            flexGrow: 1,
          }}
          ListHeaderComponent={filterRow}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
              tintColor={colors.blue}
              progressViewOffset={H}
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
              {/* An error with no way to act on it is just bad news. */}
              {error ? (
                <Touchable
                  onPress={() => void load()}
                  haptics="light"
                  accessibilityLabel="Try loading alerts again"
                  style={{
                    marginTop: 14,
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: 999,
                    backgroundColor: colors.blue,
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>
                    Try again
                  </Text>
                </Touchable>
              ) : null}
            </View>
          }
          renderItem={({ item: n }) => {
            const ic = iconFor(n.type in ICON ? n.type : "system");
            const title = n.actor || TYPE_LABEL[n.type] || "Unikbiz";
            return (
              <Touchable
                style={[s.card, !n.read && s.cardUnread]}
                onPress={() => void openNotice(n)}
              >
                {/* Avatar (actor) or tinted type icon, with unread status dot */}
                <View style={s.avatarWrap}>
                  {n.actor ? (
                    <Avatar name={n.actor} uri={n.actorAvatar} size={46} />
                  ) : (
                    <View style={[s.iconCircle, { backgroundColor: ic.bg }]}>
                      <Ionicons name={ic.name} size={19} color={ic.color} />
                    </View>
                  )}
                  {!n.read ? <View style={s.statusDot} /> : null}
                </View>

                <View style={s.body}>
                  <Text style={s.name} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={[s.text, !n.read && s.textUnread]} numberOfLines={2}>
                    {n.text || "Notification"}
                  </Text>
                </View>

                <View style={s.trailing}>
                  <Text style={s.time}>{n.time ? `${n.time} ago` : ""}</Text>
                  <Touchable
                    onPress={() => void removeNotice(n)}
                    hitSlop={10}
                    style={s.dismiss}
                  >
                    <Ionicons name="close" size={17} color={colors.muted3} />
                  </Touchable>
                </View>
              </Touchable>
            );
          }}
        />
      )}

      <GlassHeader
        title="Notifications"
        subtitle={unread > 0 ? `${unread} unread` : undefined}
        icon={Bell}
        tint="rose"
        scrollY={scrollY}
        actions={
          unreadAll > 0 ? (
            <GlassHeaderAction
              name="checkmark-done-outline"
              onPress={() => void markAll()}
              label="Mark all as read"
            />
          ) : null
        }
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  filters: {
    flexDirection: "row" as const,
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    // Sits on the page inside the scroller — a surface fill here would read as
    // a seam between the glass bar and the content.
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
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
    maxWidth: 280,
  },
  /* Floating rounded card per notice (reference style) */
  card: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 3, 10, "#0F172A", 0.05),
  },
  cardUnread: {
    borderColor: c.blue + "44",
    backgroundColor: c.card,
  },
  avatarWrap: {
    position: "relative" as const,
  },
  iconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  /* Green presence-style dot on the avatar for unread (reference) */
  statusDot: {
    position: "absolute" as const,
    top: 0,
    left: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.green,
    borderWidth: 2,
    borderColor: c.card,
  },
  body: { flex: 1, minWidth: 0 },
  name: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.25,
  },
  text: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500" as const,
    color: c.muted,
    letterSpacing: -0.1,
  },
  textUnread: {
    color: c.text,
    fontWeight: "600" as const,
  },
  time: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  trailing: {
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
    alignSelf: "stretch" as const,
    paddingVertical: 2,
    gap: 6,
  },
  dismiss: {
    width: 26,
    height: 26,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
