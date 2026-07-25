import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import CalendarDays from "reicon-react-native/icons/CalendarDays";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  EVENTS,
  eventDateParts,
  eventPath,
  fetchEvents,
  fetchMyEventRsvps,
  formatEventWhenShort,
  getEventCountdown,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import { useSession } from "@/providers/session-provider";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Filter = "all" | "registered" | "hosting" | "community" | "online" | "in-person";

const FILTERS: { id: Filter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "all", label: "All", icon: "calendar-outline" },
  { id: "registered", label: "Going", icon: "ticket-outline" },
  { id: "hosting", label: "Hosting", icon: "business-outline" },
  { id: "community", label: "Community", icon: "people-outline" },
  { id: "online", label: "Online", icon: "videocam-outline" },
  { id: "in-person", label: "In person", icon: "location-outline" },
];

const SUBTITLE: Record<Filter, string> = {
  all: "Summits, expos, meetups and webinars — RSVP in one tap.",
  registered: "Events you’ve marked as going.",
  hosting: "Events you publish and manage.",
  community: "Events hosted inside communities.",
  online: "Webinars and virtual sessions.",
  "in-person": "Meetups, expos and on-ground summits.",
};

function eventTime(e: UbEvent): number {
  if (!e.startsAt) return Number.POSITIVE_INFINITY;
  const t = new Date(e.startsAt).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

export default function EventsScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const insets = useSafeAreaInsets();
  const H = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  // Events + my RSVPs in one cached bundle, so re-entering the hub is instant.
  const EVENTS_KEY = key("events", userId);
  const {
    data: bundle,
    loading,
    refresh: load,
  } = useCached(
    EVENTS_KEY,
    async () => {
      // Both were awaited in sequence; the RSVP map does not depend on the list.
      const [list, map] = await Promise.all([
        fetchEvents(80),
        userId
          ? fetchMyEventRsvps(userId)
          : Promise.resolve({} as Record<string, EventRsvpStatus>),
      ]);
      return { events: list, rsvp: map };
    },
    { ttl: 60_000, persist: true },
  );
  const events = bundle?.events ?? [];
  const rsvp = bundle?.rsvp ?? {};
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Live tick so countdown chips ("3d 4h" / "Live") refresh while browsing.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);


  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const registeredCount = events.filter((e) => rsvp[e.id] === "going").length;
  const hostingCount = events.filter((e) => userId && e.hostId === userId).length;
  const communityCount = events.filter((e) => !!e.communityId).length;
  const onlineCount = events.filter((e) => e.mode === "Online").length;
  const inPersonCount = events.filter((e) => e.mode === "In-person").length;

  const cities = useMemo(
    () => [...new Set(events.map((e) => e.city).filter(Boolean) as string[])].slice(0, 8),
    [events],
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return events
      .filter((e) => {
        if (filter === "registered" && rsvp[e.id] !== "going") return false;
        if (filter === "hosting" && !(userId && e.hostId === userId)) return false;
        if (filter === "community" && !e.communityId) return false;
        if (filter === "online" && e.mode !== "Online") return false;
        if (filter === "in-person" && e.mode !== "In-person") return false;
        if (!query) return true;
        return (
          e.title.toLowerCase().includes(query) ||
          e.host.toLowerCase().includes(query) ||
          (e.city || "").toLowerCase().includes(query) ||
          (e.category || "").toLowerCase().includes(query) ||
          (e.venue || "").toLowerCase().includes(query)
        );
      })
      .slice()
      .sort((a, b) => {
        const ta = eventTime(a);
        const tb = eventTime(b);
        if (ta !== tb) return ta - tb;
        return a.title.localeCompare(b.title);
      });
  }, [events, rsvp, filter, q, userId]);

  const featured =
    filter === "all" && !q.trim() && filtered.length >= 2 ? filtered[0] : null;
  const grid = featured ? filtered.slice(1) : filtered;

  const sectionTitle =
    filter === "registered"
      ? "Your registrations"
      : filter === "hosting"
        ? "Events you host"
        : filter === "online"
          ? "Online events"
          : filter === "in-person"
            ? "In-person events"
            : featured
              ? "More upcoming"
              : "Upcoming";

  function open(e: UbEvent) {
    router.push(eventPath(e) as never);
  }

  return (
    <View style={s.page}>
      {loading ? (
        <ActivityIndicator color={EVENTS.solid} style={{ marginTop: H + 48 }} />
      ) : (
        <Animated.ScrollView
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: 40 + insets.bottom,
            paddingHorizontal: 14,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={EVENTS.solid}
              progressViewOffset={H}
            />
          }
        >
          {/* Search */}
          <View style={s.searchBlock}>
            <View style={s.search}>
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search events, hosts, cities…"
                placeholderTextColor={colors.muted}
                style={s.searchInput}
              />
              {q ? (
                <Touchable onPress={() => setQ("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Touchable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.filterRow}
            >
              {FILTERS.map((f) => {
                const on = filter === f.id;
                const count =
                  f.id === "all"
                    ? events.length
                    : f.id === "registered"
                      ? registeredCount
                      : f.id === "hosting"
                        ? hostingCount
                        : f.id === "community"
                          ? communityCount
                          : f.id === "online"
                            ? onlineCount
                            : inPersonCount;
                return (
                  <Touchable
                    key={f.id}
                    onPress={() => setFilter(f.id)}
                    style={[s.filter, on && s.filterOn]}
                  >
                    <Ionicons
                      name={f.icon}
                      size={14}
                      color={on ? "#fff" : colors.muted}
                    />
                    <Text style={[s.filterText, on && s.filterTextOn]}>
                      {f.label}
                      {count > 0 ? ` ${count}` : ""}
                    </Text>
                  </Touchable>
                );
              })}
            </ScrollView>

            {/* City quick-chips — default browse only (matches web) */}
            {filter === "all" && !q.trim() && cities.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.cityRow}
              >
                <View style={s.cityLead}>
                  <Ionicons name="location" size={12} color={EVENTS.solid} />
                  <Text style={s.cityLeadText}>Cities</Text>
                </View>
                {cities.map((c) => (
                  <Touchable key={c} onPress={() => setQ(c)} style={s.cityChip}>
                    <Text style={s.cityChipText}>{c}</Text>
                  </Touchable>
                ))}
              </ScrollView>
            ) : filter !== "all" || q.trim() ? (
              <View style={s.resultRow}>
                <Text style={s.resultCount}>
                  <Text style={s.resultCountNum}>{filtered.length}</Text>
                  {" · event"}
                  {filtered.length === 1 ? "" : "s"}
                </Text>
                <Touchable
                  onPress={() => {
                    setQ("");
                    setFilter("all");
                  }}
                  hitSlop={8}
                  style={s.clearBtn}
                >
                  <Ionicons name="close" size={12} color={colors.muted} />
                  <Text style={s.clearText}>Clear</Text>
                </Touchable>
              </View>
            ) : null}
          </View>

          {/* Featured hero */}
          {featured ? (
            <FeaturedCard
              event={featured}
              going={rsvp[featured.id] === "going"}
              interested={rsvp[featured.id] === "interested"}
              now={now}
              onPress={() => open(featured)}
            />
          ) : null}

          {/* Grid */}
          <View style={s.sectionHead}>
            <Text style={s.sectionTitle}>{sectionTitle}</Text>
            <Text style={s.sectionSub}>
              {grid.length} event{grid.length === 1 ? "" : "s"}
            </Text>
          </View>

          {grid.length === 0 ? (
            <View style={s.empty}>
              <Ionicons name="calendar-outline" size={36} color={colors.muted} />
              <Text style={s.emptyTitle}>No events found</Text>
              <Text style={s.emptyCopy}>
                {filter === "registered"
                  ? "RSVP to events to see them here."
                  : "Try another filter or host the first meetup."}
              </Text>
              <Touchable
                style={s.emptyBtn}
                onPress={() =>
                  filter !== "all" ? setFilter("all") : router.push("/(tabs)/create" as never)
                }
              >
                <Text style={s.emptyBtnText}>
                  {filter !== "all" ? "Browse all" : "Host an event"}
                </Text>
              </Touchable>
            </View>
          ) : (
            <View style={s.list}>
              {grid.map((e) => (
                <EventRow
                  key={e.id}
                  event={e}
                  going={rsvp[e.id] === "going"}
                  interested={rsvp[e.id] === "interested"}
                  now={now}
                  onPress={() => open(e)}
                />
              ))}
            </View>
          )}
        </Animated.ScrollView>
      )}

      <GlassHeader
        title="Events"
        subtitle={SUBTITLE[filter]}
        icon={CalendarDays}
        tint="emerald"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            name="add"
            label="Host an event"
            onPress={() => router.push("/(tabs)/create" as never)}
          />
        }
      />
    </View>
  );
}

function DateBadge({ event }: { event: UbEvent }) {
  const { colors } = useTheme();
  const s = useStyles();

  const parts = eventDateParts(event);
  return (
    <View style={s.dateBadge}>
      <Text style={s.dateDay}>{parts.day}</Text>
      <Text style={s.dateMonth}>{parts.month}</Text>
    </View>
  );
}

function FeaturedCard({
  event,
  going,
  interested,
  now,
  onPress,
}: {
  event: UbEvent;
  going: boolean;
  interested: boolean;
  now: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const cd = getEventCountdown(event.startsAt, now);
  const online = event.mode === "Online";

  return (
    <Touchable onPress={onPress} style={s.hero}>
      {event.coverUrl ? (
        <Image source={{ uri: event.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <LinearGradient
        colors={
          event.coverUrl
            ? ["rgba(8,20,30,0.25)", "rgba(8,20,30,0.92)"]
            : [EVENTS.solid, "#0E7490", "#164E63"]
        }
        style={StyleSheet.absoluteFill}
      />
      <View style={s.heroInner}>
        <View style={s.heroChips}>
          <View style={s.heroChip}>
            <Text style={s.heroChipText}>Up next</Text>
          </View>
          {event.category ? (
            <View style={s.heroChip}>
              <Text style={s.heroChipText}>{event.category}</Text>
            </View>
          ) : null}
          {cd.status === "live" ? (
            <View style={[s.heroChip, s.liveChip]}>
              <Text style={s.heroChipText}>● Live</Text>
            </View>
          ) : cd.status === "upcoming" ? (
            <View style={s.heroChip}>
              <Text style={s.heroChipText}>{cd.label}</Text>
            </View>
          ) : null}
          {going ? (
            <View style={[s.heroChip, s.goingChip]}>
              <Text style={s.heroChipText}>Going</Text>
            </View>
          ) : interested ? (
            <View style={[s.heroChip, s.interestChip]}>
              <Text style={s.heroChipText}>Interested</Text>
            </View>
          ) : null}
        </View>
        <Text style={s.heroTitle} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={s.heroMeta} numberOfLines={1}>
          {formatEventWhenShort(event)}
          {" · "}
          {online ? "Online" : event.city || "In person"}
          {" · "}
          {event.host}
        </Text>
        <View style={s.heroFooter}>
          <Text style={s.heroAttendees}>
            {event.attendeeCount || 0} going · {event.price || "Free"}
          </Text>
          <View style={s.heroCta}>
            <Text style={s.heroCtaText}>View event</Text>
            <Ionicons name="arrow-forward" size={14} color={EVENTS.solid} />
          </View>
        </View>
      </View>
    </Touchable>
  );
}

function EventRow({
  event,
  going,
  interested,
  now,
  onPress,
}: {
  event: UbEvent;
  going: boolean;
  interested: boolean;
  now: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const online = event.mode === "Online";
  const cd = getEventCountdown(event.startsAt, now);

  return (
    <Touchable onPress={onPress} style={s.card}>
      {event.coverUrl ? (
        <Image source={{ uri: event.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : (
        <View style={[s.cardCover, s.cardCoverFallback]}>
          <Ionicons name="calendar" size={28} color={EVENTS.solid} />
        </View>
      )}
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <DateBadge event={event} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.cardTitle} numberOfLines={2}>
              {event.title}
            </Text>
            <Text style={s.cardWhen} numberOfLines={1}>
              {formatEventWhenShort(event)}
              {cd.status === "upcoming" ? ` · ${cd.label}` : ""}
              {cd.status === "live" ? " · Live" : ""}
            </Text>
          </View>
        </View>
        <View style={s.metaRow}>
          <View style={s.metaChip}>
            <Ionicons
              name={online ? "videocam-outline" : "location-outline"}
              size={12}
              color={colors.muted}
            />
            <Text style={s.metaChipText} numberOfLines={1}>
              {online ? "Online" : event.city || "In person"}
            </Text>
          </View>
          <View style={s.metaChip}>
            <Ionicons name="people-outline" size={12} color={colors.muted} />
            <Text style={s.metaChipText}>{event.attendees || "0"}</Text>
          </View>
          <View style={s.metaChip}>
            <Ionicons name="pricetag-outline" size={12} color={colors.muted} />
            <Text style={s.metaChipText}>{event.price || "Free"}</Text>
          </View>
        </View>
        <View style={s.cardFooter}>
          <Text style={s.cardHost} numberOfLines={1}>
            {event.host}
            {event.category ? ` · ${event.category}` : ""}
          </Text>
          {going ? (
            <View style={s.badgeGoing}>
              <Text style={s.badgeGoingText}>Going</Text>
            </View>
          ) : interested ? (
            <View style={s.badgeInterest}>
              <Text style={s.badgeInterestText}>Interested</Text>
            </View>
          ) : (
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          )}
        </View>
      </View>
    </Touchable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },

  searchBlock: { marginTop: 14, gap: 10 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14.5, fontWeight: "500" },
  filterRow: { gap: 8, paddingVertical: 2 },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  filterOn: { backgroundColor: EVENTS.solid, borderColor: EVENTS.solid },
  filterText: { fontSize: 12.5, fontWeight: "700", color: colors.muted },
  filterTextOn: { color: "#fff" },

  cityRow: { gap: 7, alignItems: "center", paddingVertical: 2 },
  cityLead: { flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 2 },
  cityLeadText: { fontSize: 11, fontWeight: "800", color: colors.muted },
  cityChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cityChipText: { fontSize: 11.5, fontWeight: "700", color: colors.text },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  resultCount: { fontSize: 12.5, fontWeight: "600", color: colors.muted },
  resultCountNum: { color: colors.text, fontWeight: "800" },
  clearBtn: { flexDirection: "row", alignItems: "center", gap: 3 },
  clearText: { fontSize: 12, fontWeight: "700", color: colors.muted },

  hero: {
    marginTop: 16,
    borderRadius: 18,
    overflow: "hidden",
    minHeight: 200,
    backgroundColor: EVENTS.solid,
  },
  heroInner: { padding: 16, justifyContent: "flex-end", minHeight: 200 },
  heroChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  heroChip: {
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveChip: { backgroundColor: "rgba(239,68,68,0.9)" },
  goingChip: { backgroundColor: "rgba(16,185,129,0.9)" },
  interestChip: { backgroundColor: "rgba(124,58,237,0.85)" },
  heroChipText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  heroTitle: {
    marginTop: 12,
    color: "#fff",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.5,
    lineHeight: 28,
  },
  heroMeta: {
    marginTop: 8,
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "600",
  },
  heroFooter: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  heroAttendees: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12.5,
    fontWeight: "700",
    flex: 1,
  },
  heroCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
  },
  heroCtaText: { color: EVENTS.solid, fontWeight: "900", fontSize: 13 },

  sectionHead: {
    marginTop: 20,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  sectionSub: { fontSize: 12.5, fontWeight: "600", color: colors.muted },

  list: { gap: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cardCover: { height: 120, width: "100%", backgroundColor: EVENTS.soft },
  cardCoverFallback: { alignItems: "center", justifyContent: "center" },
  cardBody: { padding: 12, gap: 10 },
  cardTop: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  dateBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: EVENTS.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  dateDay: {
    fontSize: 16,
    fontWeight: "900",
    color: EVENTS.solid,
    letterSpacing: -0.3,
  },
  dateMonth: {
    fontSize: 9,
    fontWeight: "800",
    color: EVENTS.text,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    marginTop: 1,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.2,
    lineHeight: 20,
  },
  cardWhen: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: "48%",
  },
  metaChipText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardHost: { flex: 1, fontSize: 12.5, fontWeight: "600", color: colors.muted },
  badgeGoing: {
    backgroundColor: EVENTS.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeGoingText: { fontSize: 11, fontWeight: "800", color: EVENTS.text },
  badgeInterest: {
    backgroundColor: colors.softPurple,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeInterestText: { fontSize: 11, fontWeight: "800", color: "#7C3AED" },

  empty: {
    alignItems: "center",
    paddingVertical: 40,
    paddingHorizontal: 24,
    backgroundColor: colors.card,
    borderRadius: 16,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  emptyCopy: {
    marginTop: 6,
    fontSize: 13.5,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 19,
  },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: EVENTS.solid,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 13.5 },
}));
