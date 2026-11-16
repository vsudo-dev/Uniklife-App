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
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { AppIcon, X } from "@/components/ui/app-icon";
import { router, useFocusEffect } from "expo-router";
import { clearNotificationBadge } from "@/lib/push";
import { useNotifications } from "@/providers/notifications-provider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { GradientIcon, useVivid } from "@/components/ui/premium";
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
  noticeAgo,
  noticeHref,
  noticeMeta,
  type LiveNotice,
} from "@/lib/notifications";
import { useSession } from "@/providers/session-provider";
import { useSurfaces, type Surfaces } from "@/lib/surfaces";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo } from "@/lib/feedback";
import { useMiniPlayerInset } from "@/components/lms-mini-player";

type Filter = "all" | "unread";

/**
 * Does this notice still lead anywhere?
 *
 * Every row here is a link, and `noticeHref` routes several of them straight
 * into switchable sections — `course` to `/course/…`. Those destinations now
 * turn a visitor around, so leaving the notice in the list offers a tap that
 * bounces: worse than not showing it, because it looks like something the
 * member failed to open.
 *
 * Checked on `entityType` first because that is what `noticeHref` switches on,
 * with the path as a backstop for anything the switch grows later. Product and
 * requirement notices need the entity check specifically — the pages they used
 * to open no longer exist, so the path alone would never catch them.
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
  /* Product and requirement pages are gone, so their notifications have
     nowhere to open. Hidden outright rather than gated on a switch. */
  if (
    entity === "product" ||
    entity === "rfq" ||
    entity === "requirement" ||
    /* trg_notify_quote writes entity_type quote; that page went with the
       marketplace too, and noticeHref has no case for it. */
    entity === "quote"
  ) {
    return false;
  }
  return true;
}

export default function Notifications() {
  const { colors } = useTheme();
  const s = useStyles();
  const vivid = useVivid("blue");
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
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

  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  /* Clean up the notification that was opened for navigation. The old code
     deleted the row before calling router.push, so a backgrounded app or a
     failed navigation lost the notice permanently. We navigate first and
     remove it only when the user returns to this screen. */
  useFocusEffect(
    useCallback(() => {
      if (!pendingDelete || !myId) return;
      const id = pendingDelete;
      setPendingDelete(null);
      void (async () => {
        setItems((prev) => prev.filter((x) => x.id !== id));
        const res = await deleteNotice(myId, id);
        if (res.error) {
          toastError("Could not clear notification", res.error);
          void load();
          return;
        }
        refreshUnread();
      })();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingDelete, myId]),
  );

  async function openNotice(n: LiveNotice) {
    if (!myId) return;
    const dest = noticeHref(n);
    if (!dest) {
      void removeNotice(n);
      return;
    }
    setPendingDelete(n.id);
    refreshUnread();
    router.push(dest as never);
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

  /* Flatten into section headers + rows so the list stays one virtualised
     Animated.FlatList (the glass header reads its scroll). */
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    let last: Group | null = null;
    for (const n of shown) {
      const g = groupOf(n.createdAt);
      if (g !== last) {
        out.push({ kind: "header", id: `h-${g}`, label: GROUP_LABEL[g] });
        last = g;
      }
      out.push({ kind: "notice", id: n.id, notice: n });
    }
    return out;
  }, [shown]);

  const filterRow = (
    <View style={s.topBar}>
      <View style={s.segment}>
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
              haptics="segment"
              onPress={() => setFilter(f.id)}
              style={[s.segBtn, on && s.segBtnOn]}
              accessibilityRole="tab"
            >
              <Text style={[s.segText, on && s.segTextOn]}>{f.label}</Text>
              {f.id === "unread" && unread > 0 ? (
                <View style={[s.countPill, { backgroundColor: vivid[0] }]}>
                  <Text style={s.countText}>{unread > 99 ? "99+" : unread}</Text>
                </View>
              ) : null}
            </Touchable>
          );
        })}
      </View>
      {unreadAll > 0 ? (
        <Touchable onPress={() => void markAll()} style={s.markAll} accessibilityLabel="Mark all as read">
          <AppIcon name="checkmark-done-outline" size={15} color={colors.blue} strokeWidth={2.2} />
          <Text style={s.markAllText}>Mark all read</Text>
        </Touchable>
      ) : null}
    </View>
  );

  const empty = (
    <View style={s.emptyWrap}>
      <View style={s.emptyRing}>
        <View style={s.emptyRingInner}>
          <GradientIcon name={filter === "unread" ? "checkmark-done" : "notifications"} tone="blue" size={64} />
        </View>
      </View>
      <Text style={s.emptyTitle}>
        {filter === "unread" ? "No unread notifications" : "You’re all caught up"}
      </Text>
      <Text style={s.emptySub}>
        {error
          ? "We couldn’t load your notifications. Pull down to try again."
          : "Messages, connections, events and learning updates will show up here. Alerts older than 15 days are cleared automatically."}
      </Text>
      {filter === "unread" && visibleItems.length > 0 ? (
        <Touchable onPress={() => setFilter("all")} style={s.emptyCta}>
          <Text style={s.emptyCtaText}>Show all</Text>
        </Touchable>
      ) : null}
    </View>
  );

  return (
    <View style={s.page}>
      {loading && items.length === 0 ? (
        <View style={{ paddingTop: H }}>
          {filterRow}
          <NoticeSkeleton />
        </View>
      ) : (
        <Animated.FlatList
          contentInsetAdjustmentBehavior="never"
          data={rows}
          keyExtractor={(r) => r.id}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={9}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: Math.max(insets.bottom, 24) + 16 + miniInset,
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
              colors={[colors.blue]}
              progressBackgroundColor={colors.surface}
              progressViewOffset={H}
            />
          }
          ListEmptyComponent={empty}
          renderItem={({ item: r }) =>
            r.kind === "header" ? (
              <Text style={s.groupLabel} accessibilityRole="header">
                {r.label}
              </Text>
            ) : (
              <NoticeRow
                n={r.notice}
                onOpen={() => void openNotice(r.notice)}
                onRemove={() => void removeNotice(r.notice)}
              />
            )
          }
        />
      )}

      <GlassHeader
        title="Notifications"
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

/* ------------------------------- grouping -------------------------------- */

type Group = "today" | "yesterday" | "week" | "earlier";
const GROUP_LABEL: Record<Group, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  earlier: "Earlier",
};
type Row =
  | { kind: "header"; id: string; label: string }
  | { kind: "notice"; id: string; notice: LiveNotice };

function groupOf(iso: string): Group {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "earlier";
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  if (t >= start.getTime()) return "today";
  if (t >= start.getTime() - day) return "yesterday";
  if (t >= start.getTime() - 6 * day) return "week";
  return "earlier";
}

/* --------------------------------- row ----------------------------------- */

function NoticeRow({
  n,
  onOpen,
  onRemove,
}: {
  n: LiveNotice;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const meta = noticeMeta(n);
  const tone = useVivid(meta.tone);
  const title = n.actor || meta.label;
  const ago = noticeAgo(n.createdAt);

  return (
    <View style={s.rowWrap}>
      <Swipeable
        friction={1.6}
        rightThreshold={56}
        overshootRight={false}
        onSwipeableOpen={() => onRemove()}
        renderRightActions={() => (
          <View style={s.swipeDelete}>
            <AppIcon name="trash-outline" size={20} color="#fff" strokeWidth={2.2} />
            <Text style={s.swipeDeleteText}>Clear</Text>
          </View>
        )}
      >
        <Touchable
          style={[s.card, !n.read && { backgroundColor: tone[0] + "12", borderColor: tone[0] + "33" }]}
          onPress={onOpen}
          accessibilityLabel={`${n.read ? "" : "Unread. "}${title}. ${n.text}. ${ago}`}
        >
          <View>
            {n.actor ? (
              <>
                <Avatar name={n.actor} uri={n.actorAvatar} size={48} />
                <View style={s.typeBadge}>
                  <GradientIcon name={meta.icon as never} tone={meta.tone} size={22} />
                </View>
              </>
            ) : (
              <GradientIcon name={meta.icon as never} tone={meta.tone} size={48} />
            )}
          </View>

          <View style={s.body}>
            <View style={s.headLine}>
              <Text style={[s.name, !n.read && s.nameUnread]} numberOfLines={1}>
                {title}
              </Text>
              <Text style={[s.time, !n.read && { color: tone[0] }]}>{ago}</Text>
            </View>
            <Text style={[s.text, !n.read && s.textUnread]} numberOfLines={2}>
              {n.text || "Notification"}
            </Text>
          </View>

          {!n.read ? (
            <View style={[s.unreadDot, { backgroundColor: tone[0] }]} />
          ) : (
            <Touchable
              onPress={onRemove}
              hitSlop={10}
              style={s.dismiss}
              accessibilityLabel="Clear notification"
            >
              <X size={15} color={colors.muted3} strokeWidth={2.4} />
            </Touchable>
          )}
        </Touchable>
      </Swipeable>
    </View>
  );
}

/* ------------------------------- skeleton -------------------------------- */

function NoticeSkeleton() {
  const s = useStyles();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(0.55);
  useEffect(() => {
    if (reduce) return;
    pulse.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
    return () => cancelAnimation(pulse);
  }, [reduce]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View style={style} accessibilityLabel="Loading notifications">
      <View style={[s.skelBar, { width: 70, marginLeft: 20, marginTop: 14, marginBottom: 10 }]} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={s.rowWrap}>
          <View style={s.card}>
            <View style={[s.skelBar, { width: 48, height: 48, borderRadius: 24 }]} />
            <View style={{ flex: 1, gap: 8 }}>
              <View style={[s.skelBar, { width: "45%" }]} />
              <View style={[s.skelBar, { width: i % 2 ? "85%" : "70%" }]} />
            </View>
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  topBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  segment: {
    flexDirection: "row" as const,
    padding: 3,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  segBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  segBtnOn: {
    backgroundColor: c.card,
    boxShadow: shadow(0, 1, 4, "#0F172A", 0.12),
  },
  segText: { fontSize: 13, fontWeight: "700" as const, color: c.muted },
  segTextOn: { color: c.text },
  countPill: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  countText: { color: "#fff", fontSize: 10.5, fontWeight: "800" as const },
  markAll: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: c.blueSoft,
  },
  markAllText: { fontSize: 12.5, fontWeight: "700" as const, color: c.blue },
  groupLabel: {
    fontSize: 12.5,
    fontWeight: "800" as const,
    color: c.muted,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 8,
  },
  rowWrap: { marginHorizontal: 14, marginBottom: 8 },
  card: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  typeBadge: {
    position: "absolute" as const,
    right: -4,
    bottom: -4,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: c.card,
  },
  body: { flex: 1, minWidth: 0 },
  headLine: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  name: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: "700" as const,
    color: c.text,
    letterSpacing: -0.25,
  },
  nameUnread: { fontWeight: "800" as const },
  text: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "500" as const,
    color: c.muted,
    letterSpacing: -0.1,
  },
  textUnread: { color: c.text },
  time: { fontSize: 11.5, fontWeight: "700" as const, color: c.muted3 },
  unreadDot: { width: 9, height: 9, borderRadius: 5 },
  dismiss: {
    width: 24,
    height: 24,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  swipeDelete: {
    width: 96,
    marginLeft: 8,
    borderRadius: 20,
    backgroundColor: c.danger,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 3,
  },
  swipeDeleteText: { color: "#fff", fontSize: 12, fontWeight: "800" as const },
  emptyWrap: {
    alignItems: "center" as const,
    paddingHorizontal: 32,
    paddingTop: 64,
    gap: 10,
  },
  emptyRing: {
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  emptyRingInner: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: c.text,
    textAlign: "center" as const,
    letterSpacing: -0.3,
  },
  emptySub: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 20,
    maxWidth: 300,
  },
  emptyCta: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: c.blue,
  },
  emptyCtaText: { color: "#fff", fontSize: 13.5, fontWeight: "800" as const },
  skelBar: { height: 12, borderRadius: 6, backgroundColor: c.card2 },
}));
