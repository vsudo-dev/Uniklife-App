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
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { colors } from "@/lib/theme";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Filter = "all" | "registered" | "hosting" | "online" | "in-person";

const FILTERS: { id: Filter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "all", label: "All", icon: "calendar-outline" },
  { id: "registered", label: "Going", icon: "ticket-outline" },
  { id: "hosting", label: "Hosting", icon: "business-outline" },
  { id: "online", label: "Online", icon: "videocam-outline" },
  { id: "in-person", label: "In person", icon: "location-outline" },
];

const SUBTITLE: Record<Filter, string> = {
  all: "Summits, expos, meetups and webinars — RSVP in one tap.",
  registered: "Events you’ve marked as going.",
  hosting: "Events you publish and manage.",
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
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [events, setEvents] = useState<UbEvent[]>([]);
  const [rsvp, setRsvp] = useState<Record<string, EventRsvpStatus>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    const list = await fetchEvents(80);
    setEvents(list);
    if (userId) {
      const map = await fetchMyEventRsvps(userId);
      setRsvp(map);
    } else {
      setRsvp({});
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const registeredCount = events.filter((e) => rsvp[e.id] === "going").length;
  const hostingCount = events.filter((e) => userId && e.hostId === userId).length;
  const onlineCount = events.filter((e) => e.mode === "Online").length;
  const inPersonCount = events.filter((e) => e.mode === "In-person").length;

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return events
      .filter((e) => {
        if (filter === "registered" && rsvp[e.id] !== "going") return false;
        if (filter === "hosting" && !(userId && e.hostId === userId)) return false;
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
    <View style={[s.page, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={s.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={s.headerTitleWrap}>
          <View style={s.headerIcon}>
            <Ionicons name="calendar" size={18} color={EVENTS.solid} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.headerTitle}>Events</Text>
            <Text style={s.headerSub} numberOfLines={1}>
              {SUBTITLE[filter]}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => router.push("/(tabs)/create" as never)}
          style={s.hostBtn}
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={s.hostBtnText}>Host</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color={EVENTS.solid} style={{ marginTop: 48 }} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: 40 + insets.bottom,
            paddingHorizontal: 14,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={EVENTS.solid}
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
                <Pressable onPress={() => setQ("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Pressable>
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
                        : f.id === "online"
                          ? onlineCount
                          : inPersonCount;
                return (
                  <Pressable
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
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Featured hero */}
          {featured ? (
            <FeaturedCard
              event={featured}
              going={rsvp[featured.id] === "going"}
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
              <Pressable
                style={s.emptyBtn}
                onPress={() =>
                  filter !== "all" ? setFilter("all") : router.push("/(tabs)/create" as never)
                }
              >
                <Text style={s.emptyBtnText}>
                  {filter !== "all" ? "Browse all" : "Host an event"}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.list}>
              {grid.map((e) => (
                <EventRow
                  key={e.id}
                  event={e}
                  going={rsvp[e.id] === "going"}
                  interested={rsvp[e.id] === "interested"}
                  onPress={() => open(e)}
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}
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
  onPress,
}: {
  event: UbEvent;
  going: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const cd = getEventCountdown(event.startsAt);
  const online = event.mode === "Online";

  return (
    <Pressable onPress={onPress} style={s.hero}>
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
            <Text style={s.heroChipText}>Featured</Text>
          </View>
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
    </Pressable>
  );
}

function EventRow({
  event,
  going,
  interested,
  onPress,
}: {
  event: UbEvent;
  going: boolean;
  interested: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const online = event.mode === "Online";
  const cd = getEventCountdown(event.startsAt);

  return (
    <Pressable onPress={onPress} style={s.card}>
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
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 6,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: EVENTS.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
    marginTop: 1,
  },
  hostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: EVENTS.solid,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
  },
  hostBtnText: { color: "#fff", fontWeight: "800", fontSize: 13 },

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
