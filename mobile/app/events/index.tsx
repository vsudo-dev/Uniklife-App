/**
 * Events — the calendar, on a phone.
 *
 * Upcoming and Past in the header; under each, a timeline: the day on the
 * left, that day's events on the right, in the order they start. Search and
 * three filters above it, for the rare time they are needed.
 *
 * Gone from the last version: a hero with three metrics, a spotlight card,
 * six counted filter chips, a city rail, and a section title that changed
 * wording six ways. None of it helped anyone find Thursday.
 */
import { useEffect, useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { PromoBanner } from "@/components/promo-banner";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { SkeletonList } from "@/components/ui/skeleton";
import { ScreenEmpty } from "@/components/ui/layout";
import { MapPin, Search, Users, Video, X } from "@/components/ui/app-icon";
import { alpha, onColor } from "@/lib/color";
import {
  eventDateParts,
  eventPath,
  fetchEvents,
  fetchMyEventRsvps,
  getEventCountdown,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import { groupEventsByDay, isPastEvent } from "@/lib/event-timeline";
import { haptic } from "@/lib/haptics";
import { key } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";
import { useMiniPlayerInset } from "@/components/lms-mini-player";

type Tab = "upcoming" | "past";
type Filter = "all" | "going" | "online" | "in-person";

const TABS = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
] as const;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "going", label: "Going" },
  { id: "online", label: "Online" },
  { id: "in-person", label: "In person" },
];

export default function EventsScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const headerHeight = glassHeaderHeight(insets.top, { tabs: true });
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [tab, setTab] = useState<Tab>("upcoming");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const { data: bundle, loading, refresh: load } = useCached(
    key("events", userId),
    async () => {
      const [events, rsvp] = await Promise.all([
        fetchEvents(120),
        userId ? fetchMyEventRsvps(userId) : Promise.resolve({} as Record<string, EventRsvpStatus>),
      ]);
      return { events, rsvp };
    },
    { ttl: 60_000, persist: true },
  );
  const events = bundle?.events ?? [];
  const rsvp = bundle?.rsvp ?? {};

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((e) => {
      if (isPastEvent(e, now) !== (tab === "past")) return false;
      if (filter === "going" && rsvp[e.id] !== "going") return false;
      if (filter === "online" && e.mode !== "Online") return false;
      if (filter === "in-person" && e.mode !== "In-person") return false;
      if (!q) return true;
      return [e.title, e.host, e.city, e.venue, e.category].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [events, tab, filter, query, rsvp, now]);

  const groups = useMemo(
    () => groupEventsByDay(filtered, { direction: tab === "past" ? "desc" : "asc" }),
    [filtered, tab],
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const narrowing = filter !== "all" || query.trim().length > 0;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: headerHeight + 8, paddingBottom: 40 + insets.bottom + miniInset }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.events}
            colors={[colors.events]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={headerHeight}
          />
        }
      >
        <PromoBanner placement="events" />

        <View style={s.controls}>
          <View style={s.search}>
            <Search size={17} color={colors.muted3} strokeWidth={2.2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search events"
              placeholderTextColor={colors.muted3}
              style={s.searchInput}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search events"
            />
            {query ? (
              <Touchable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
                <X size={16} color={colors.muted} strokeWidth={2.2} />
              </Touchable>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
            {FILTERS.map((f) => {
              const on = filter === f.id;
              return (
                <Touchable
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  style={[s.filter, on && s.filterOn]}
                  haptics="selection"
                  accessibilityRole="tab"
                  accessibilityLabel={`${f.label} events`}
                >
                  <Text style={[s.filterText, on && s.filterTextOn]}>{f.label}</Text>
                </Touchable>
              );
            })}
          </ScrollView>
        </View>

        {loading && events.length === 0 ? (
          <SkeletonList count={4} media style={s.skeleton} />
        ) : groups.length === 0 ? (
          <ScreenEmpty
            title={narrowing ? "Nothing matches" : tab === "past" ? "No past events yet" : "Nothing scheduled yet"}
            body={
              narrowing
                ? "Try another filter or clear the search."
                : tab === "past"
                  ? "Events you can see will appear here once they have happened."
                  : "When an event is published for your level it will show up here."
            }
            cta={narrowing ? "Clear" : undefined}
            onCta={
              narrowing
                ? () => {
                    setQuery("");
                    setFilter("all");
                  }
                : undefined
            }
          />
        ) : (
          <View style={s.timeline}>
            {groups.map((g, gi) => (
              <Animated.View key={g.key} entering={FadeInDown.delay(Math.min(gi, 6) * 40).duration(320)} style={s.day}>
                <View style={s.dayHead}>
                  <View style={s.dayDot} />
                  <Text style={s.dayLabel}>{g.label}</Text>
                  {g.sub ? <Text style={s.daySub}>{g.sub}</Text> : null}
                </View>
                <View style={s.dayBody}>
                  {g.items.map((e) => (
                    <EventRow key={e.id} event={e} going={rsvp[e.id] === "going"} now={now} />
                  ))}
                </View>
              </Animated.View>
            ))}
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader
        title="Events"
        scrollY={scrollY}
        tabs={TABS}
        activeTab={tab}
        onTabChange={(id) => {
          haptic("selection");
          scrollY.value = 0;
          setTab(id as Tab);
        }}
      />
    </View>
  );
}

function EventRow({ event, going, now }: { event: UbEvent; going: boolean; now: number }) {
  const { colors } = useTheme();
  const s = useStyles();
  const online = event.mode === "Online";
  const place = online ? "Online" : [event.venue, event.city].filter(Boolean).join(", ") || "In person";
  const countdown = getEventCountdown(event.startsAt, now);
  const parts = eventDateParts(event);
  const goingCount = event.attendeeCount ?? 0;

  return (
    <Touchable
      onPress={() => router.push(eventPath(event) as never)}
      style={s.row}
      scaleTo={0.985}
      haptics="selection"
      accessibilityLabel={`Open ${event.title}`}
    >
      <View style={s.rowBody}>
        <Text style={s.rowTime}>{event.time || (countdown.status === "tba" ? "Time to be announced" : "")}</Text>
        <Text style={s.rowTitle} numberOfLines={2}>
          {event.title}
        </Text>
        <View style={s.rowLine}>
          <Avatar name={event.host} uri={event.logoUrl} size={16} rounded={!!event.logoUrl} />
          <Text style={s.rowHost} numberOfLines={1}>
            By {event.host}
          </Text>
        </View>
        <View style={s.rowLine}>
          {online ? (
            <Video size={13} color={colors.muted3} strokeWidth={2} />
          ) : (
            <MapPin size={13} color={colors.muted3} strokeWidth={2} />
          )}
          <Text style={s.rowPlace} numberOfLines={1}>
            {place}
          </Text>
        </View>
        <View style={s.rowChips}>
          {goingCount > 0 ? (
            <View style={s.rowLine}>
              <Users size={13} color={colors.events} strokeWidth={2.2} />
              <Text style={s.rowGoing}>{goingCount.toLocaleString("en-IN")} going</Text>
            </View>
          ) : null}
          {countdown.status === "live" ? (
            <View style={[s.chip, s.chipLive]}>
              <Text style={[s.chipText, s.chipLiveText]}>Live</Text>
            </View>
          ) : null}
          {going ? (
            <View style={s.chip}>
              <Text style={s.chipText}>Going</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={s.thumb}>
        {event.coverUrl ? (
          <Image source={{ uri: event.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={s.thumbFallback}>
            <Text style={s.thumbDay}>{parts.day}</Text>
            <Text style={s.thumbMonth}>{parts.month}</Text>
          </View>
        )}
      </View>
    </Touchable>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  controls: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  search: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    backgroundColor: c.inputBg,
  },
  searchInput: { flex: 1, color: c.text, fontSize: 14.5, fontWeight: "600" as const, paddingVertical: 8 },
  filterRow: { flexDirection: "row" as const, gap: 6 },
  filter: {
    minHeight: 32,
    paddingHorizontal: 13,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  filterOn: { backgroundColor: c.events, borderColor: c.events },
  filterText: { color: c.muted, fontSize: 12.5, fontWeight: "800" as const },
  filterTextOn: { color: onColor(c.events) },
  skeleton: { paddingHorizontal: 16, paddingTop: 16 },
  timeline: { paddingHorizontal: 16, paddingTop: 18, gap: 22 },
  day: { gap: 10 },
  dayHead: { flexDirection: "row" as const, alignItems: "baseline" as const, gap: 8 },
  dayDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.events, alignSelf: "center" as const },
  dayLabel: { color: c.text, fontSize: 15, fontWeight: "900" as const, letterSpacing: -0.2 },
  daySub: { color: c.muted3, fontSize: 12, fontWeight: "600" as const },
  dayBody: {
    gap: 10,
    marginLeft: 3.5,
    paddingLeft: 14,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: c.border,
  },
  row: {
    flexDirection: "row" as const,
    gap: 12,
    padding: 12,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 4 },
  rowTime: { color: c.muted3, fontSize: 12, fontWeight: "700" as const },
  rowTitle: { color: c.text, fontSize: 16, lineHeight: 21, fontWeight: "900" as const, letterSpacing: -0.3 },
  rowLine: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
  rowHost: { flex: 1, color: c.muted, fontSize: 12.5, fontWeight: "600" as const },
  rowPlace: { flex: 1, color: c.muted3, fontSize: 12.5, fontWeight: "600" as const },
  rowChips: { flexDirection: "row" as const, alignItems: "center" as const, flexWrap: "wrap" as const, gap: 8, marginTop: 2 },
  rowGoing: { color: c.muted, fontSize: 12, fontWeight: "700" as const },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: alpha(c.events, 0.12) },
  chipText: { color: c.events, fontSize: 10.5, fontWeight: "800" as const },
  chipLive: { backgroundColor: alpha(c.green, 0.14) },
  chipLiveText: { color: c.green },
  thumb: { width: 84, height: 84, borderRadius: 14, overflow: "hidden" as const, backgroundColor: c.card2 },
  thumbFallback: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: alpha(c.events, 0.1) },
  thumbDay: { color: c.events, fontSize: 22, fontWeight: "900" as const, letterSpacing: -0.5 },
  thumbMonth: { color: c.events, fontSize: 10, fontWeight: "800" as const, letterSpacing: 1, textTransform: "uppercase" as const },
}));
