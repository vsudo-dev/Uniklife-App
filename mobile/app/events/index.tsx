import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  Search,
  X,
  Sparkles,
  Navigation,
  RotateCw,
  Mic,
  Plus,
  Calendar,
  Video,
  MapPin,
  ArrowRight,
  Clock,
  ChevronRight,
} from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CalendarDays from "reicon-react-native/icons/CalendarDays";

import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import { alpha, onColor, shade } from "@/lib/color";
import {
  eventDateParts,
  eventPath,
  fetchEvents,
  fetchMyEventRsvps,
  formatEventWhenShort,
  getEventCountdown,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import { key } from "@/lib/query-cache";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

type Filter =
  | "all"
  | "schedule"
  | "hosting"
  | "community"
  | "online"
  | "in-person";

const FILTERS: {
  id: Filter;
  label: string;
  icon: string;
}[] = [
  { id: "all", label: "Discover", icon: "sparkles-outline" },
  { id: "schedule", label: "My schedule", icon: "calendar-clear-outline" },
  { id: "hosting", label: "Hosting", icon: "mic-outline" },
  { id: "community", label: "Community", icon: "people-outline" },
  { id: "online", label: "Online", icon: "videocam-outline" },
  { id: "in-person", label: "In person", icon: "location-outline" },
];

function eventTime(event: UbEvent): number {
  if (!event.startsAt) return Number.POSITIVE_INFINITY;
  const time = new Date(event.startsAt).getTime();
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

function statusOrder(event: UbEvent, now: number) {
  const status = getEventCountdown(event.startsAt, now).status;
  if (status === "live") return 0;
  if (status === "upcoming") return 1;
  if (status === "tba") return 2;
  return 3;
}

export default function EventsScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const headerHeight = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const eventsKey = key("events", userId);
  const {
    data: bundle,
    loading,
    refresh: load,
  } = useCached(
    eventsKey,
    async () => {
      const [events, registrations] = await Promise.all([
        fetchEvents(80),
        userId
          ? fetchMyEventRsvps(userId)
          : Promise.resolve({} as Record<string, EventRsvpStatus>),
      ]);
      return { events, rsvp: registrations };
    },
    { ttl: 60_000, persist: true },
  );

  const events = bundle?.events ?? [];
  const registrations = bundle?.rsvp ?? {};

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const cities = useMemo(
    () =>
      [
        ...new Set(
          events.map((event) => event.city).filter(Boolean) as string[],
        ),
      ].slice(0, 8),
    [events],
  );

  const counts = useMemo(
    () => ({
      all: events.length,
      schedule: events.filter(
        (event) => registrations[event.id] === "going",
      ).length,
      hosting: events.filter(
        (event) => userId != null && event.hostId === userId,
      ).length,
      community: events.filter((event) => event.communityId != null).length,
      online: events.filter((event) => event.mode === "Online").length,
      "in-person": events.filter((event) => event.mode === "In-person").length,
    }),
    [events, registrations, userId],
  );

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return events
      .filter((event) => {
        if (
          filter === "schedule" &&
          registrations[event.id] !== "going"
        ) {
          return false;
        }
        if (
          filter === "hosting" &&
          !(userId != null && event.hostId === userId)
        ) {
          return false;
        }
        if (filter === "community" && !event.communityId) return false;
        if (filter === "online" && event.mode !== "Online") return false;
        if (filter === "in-person" && event.mode !== "In-person") return false;
        if (!normalizedQuery) return true;
        return (
          event.title.toLowerCase().includes(normalizedQuery) ||
          event.host.toLowerCase().includes(normalizedQuery) ||
          (event.city || "").toLowerCase().includes(normalizedQuery) ||
          (event.category || "").toLowerCase().includes(normalizedQuery) ||
          (event.venue || "").toLowerCase().includes(normalizedQuery)
        );
      })
      .slice()
      .sort((a, b) => {
        const statusDelta = statusOrder(a, now) - statusOrder(b, now);
        if (statusDelta !== 0) return statusDelta;
        const timeDelta = eventTime(a) - eventTime(b);
        return timeDelta !== 0 ? timeDelta : a.title.localeCompare(b.title);
      });
  }, [events, filter, now, query, registrations, userId]);

  const featured =
    filter === "all" && !query.trim()
      ? filtered.find(
          (event) =>
            getEventCountdown(event.startsAt, now).status !== "ended",
        ) ?? null
      : null;
  const list = featured
    ? filtered.filter((event) => event.id !== featured.id)
    : filtered;
  const activeCount = events.filter(
    (event) => getEventCountdown(event.startsAt, now).status !== "ended",
  ).length;
  const onlineCount = events.filter((event) => event.mode === "Online").length;

  const sectionTitle =
    filter === "schedule"
      ? "Your event schedule"
      : filter === "hosting"
        ? "Events you host"
        : filter === "community"
          ? "Community events"
          : filter === "online"
            ? "Online sessions"
            : filter === "in-person"
              ? "In-person events"
              : featured
                ? "More to explore"
                : "Upcoming events";

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function resetBrowse() {
    setQuery("");
    setFilter("all");
  }

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: headerHeight,
          paddingBottom: 40 + insets.bottom,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.events}
            progressViewOffset={headerHeight}
          />
        }
      >
        <EventsHero
          active={activeCount}
          online={onlineCount}
          cities={cities.length}
          isDark={isDark}
        />

        <View style={s.discovery}>
          <View style={s.search}>
            <Search size={18} color={colors.muted3} strokeWidth={2.2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search events, hosts, or cities"
              placeholderTextColor={colors.muted3}
              style={s.searchInput}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search events"
            />
            {query ? (
              <Touchable
                onPress={() => setQuery("")}
                style={s.clearSearch}
                hitSlop={8}
                accessibilityLabel="Clear event search"
              >
                <X size={16} color={colors.muted} strokeWidth={2.2} />
              </Touchable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filterRow}
          >
            {FILTERS.map((item) => {
              const selected = filter === item.id;
              const count = counts[item.id];
              return (
                <Touchable
                  key={item.id}
                  onPress={() => setFilter(item.id)}
                  style={[s.filter, selected && s.filterOn]}
                  haptics="selection"
                  selected={selected}
                  accessibilityLabel={`Show ${item.label} events`}
                >
                  <AppIcon
                    name={item.icon}
                    size={14}
                    color={
                      selected ? onColor(colors.events) : colors.muted
                    }
                    strokeWidth={2}
                  />
                  <Text
                    style={[s.filterText, selected && s.filterTextOn]}
                  >
                    {item.label}
                  </Text>
                  {count > 0 ? (
                    <View
                      style={[
                        s.filterCount,
                        selected && s.filterCountOn,
                      ]}
                    >
                      <Text
                        style={[
                          s.filterCountText,
                          selected && s.filterCountTextOn,
                        ]}
                      >
                        {count}
                      </Text>
                    </View>
                  ) : null}
                </Touchable>
              );
            })}
          </ScrollView>

          {filter === "all" && !query.trim() && cities.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.cityRow}
            >
              <View style={s.cityLead}>
                <Navigation size={13} color={colors.events} strokeWidth={2} />
                <Text style={s.cityLeadText}>Explore cities</Text>
              </View>
              {cities.map((city) => (
                <Touchable
                  key={city}
                  onPress={() => setQuery(city)}
                  style={s.cityChip}
                  haptics="selection"
                >
                  <Text style={s.cityChipText}>{city}</Text>
                </Touchable>
              ))}
            </ScrollView>
          ) : (
            <View style={s.resultSummary}>
              <Text style={s.resultText}>
                <Text style={s.resultValue}>{filtered.length}</Text>{" "}
                {filtered.length === 1 ? "event" : "events"}
              </Text>
              {(query || filter !== "all") && (
                <Touchable
                  onPress={resetBrowse}
                  style={s.resetButton}
                  haptics="selection"
                >
                  <RotateCw size={13} color={colors.muted} strokeWidth={2} />
                  <Text style={s.resetText}>Reset</Text>
                </Touchable>
              )}
            </View>
          )}
        </View>

        {loading ? (
          <LoadingEvents />
        ) : filtered.length === 0 ? (
          <EmptyEvents
            scheduled={filter === "schedule"}
            filtered={filter !== "all" || !!query}
            onReset={resetBrowse}
          />
        ) : (
          <>
            {featured ? (
              <View style={s.section}>
                <SectionHeading
                  eyebrow="NEXT UP"
                  title="In the spotlight"
                  trailing="Featured"
                />
                <FeaturedEvent
                  event={featured}
                  now={now}
                  onPress={() => router.push(eventPath(featured) as never)}
                />
              </View>
            ) : null}

            <View style={s.section}>
              <SectionHeading
                eyebrow={
                  filter === "all" ? "DISCOVER" : "YOUR EVENT VIEW"
                }
                title={sectionTitle}
                trailing={`${list.length} ${list.length === 1 ? "event" : "events"}`}
              />
              {list.length > 0 ? (
                <View style={s.eventList}>
                  {list.map((event, index) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      now={now}
                      index={index}
                      onPress={() =>
                        router.push(eventPath(event) as never)
                      }
                    />
                  ))}
                </View>
              ) : (
                <View style={s.featuredOnly}>
                  <Sparkles
                    size={18}
                    color={colors.events}
                    strokeWidth={2}
                  />
                  <Text style={s.featuredOnlyText}>
                    This featured event is the next experience on the calendar.
                  </Text>
                </View>
              )}
            </View>
          </>
        )}

        <Animated.View entering={FadeInUp.delay(160).duration(360)}>
          <Touchable
            style={s.hostCta}
            onPress={() => router.push("/create/event" as never)}
            haptics="medium"
            accessibilityLabel="Host a new event"
          >
            <LinearGradient
              colors={
                isDark
                  ? [alpha(colors.events, 0.18), colors.card]
                  : [colors.softTeal, colors.card]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={s.hostIcon}>
              <Mic size={21} color={colors.events} strokeWidth={2} />
            </View>
            <View style={s.hostCopy}>
              <Text style={s.hostEyebrow}>CREATE A MOMENT</Text>
              <Text style={s.hostTitle}>Bring people together</Text>
              <Text style={s.hostSub}>
                Publish a meetup, webinar, expo, or community session.
              </Text>
            </View>
            <View style={s.hostArrow}>
              <Plus size={20} color={colors.text} strokeWidth={2.2} />
            </View>
          </Touchable>
        </Animated.View>
      </Animated.ScrollView>

      <GlassHeader
        title="Events"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            name="add"
            label="Host an event"
            onPress={() => router.push("/create/event" as never)}
          />
        }
      />
    </View>
  );
}

function EventsHero({
  active,
  online,
  cities,
  isDark,
}: {
  active: number;
  online: number;
  cities: number;
  isDark: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Animated.View entering={FadeInDown.duration(420)} style={s.heroWrap}>
      <LinearGradient
        colors={
          isDark
            ? [
                shade(colors.events, -0.72),
                colors.card,
                shade(colors.blue, -0.76),
              ]
            : [colors.softTeal, colors.card, colors.softBlue]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.hero}
      >
        <View
          style={[
            s.heroOrb,
            { backgroundColor: alpha(colors.events, 0.18) },
          ]}
        />
        <View
          style={[
            s.heroOrbBlue,
            { backgroundColor: alpha(colors.blue, 0.1) },
          ]}
        />
        <View style={s.heroLive}>
          <View style={s.heroLiveDot} />
          <Text style={s.heroLiveText}>UNIKBIZ EVENTS</Text>
        </View>
        <Text style={s.heroTitle}>Make room for{"\n"}what’s next</Text>
        <Text style={s.heroDescription}>
          Useful rooms, real people, and business conversations worth showing
          up for.
        </Text>
        <View style={s.heroMetrics}>
          <HeroMetric value={active} label="Active" />
          <View style={s.heroDivider} />
          <HeroMetric value={online} label="Online" />
          <View style={s.heroDivider} />
          <HeroMetric value={cities} label="Cities" />
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function HeroMetric({ value, label }: { value: number; label: string }) {
  const s = useStyles();
  return (
    <View style={s.heroMetric}>
      <Text style={s.heroMetricValue}>{value > 0 ? value : "—"}</Text>
      <Text style={s.heroMetricLabel}>{label}</Text>
    </View>
  );
}

function SectionHeading({
  eyebrow,
  title,
  trailing,
}: {
  eyebrow: string;
  title: string;
  trailing: string;
}) {
  const s = useStyles();
  return (
    <View style={s.sectionHeading}>
      <View style={s.sectionHeadingCopy}>
        <Text style={s.sectionEyebrow}>{eyebrow}</Text>
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      <View style={s.sectionPill}>
        <Text style={s.sectionPillText}>{trailing}</Text>
      </View>
    </View>
  );
}

function FeaturedEvent({
  event,
  now,
  onPress,
}: {
  event: UbEvent;
  now: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const countdown = getEventCountdown(event.startsAt, now);
  const online = event.mode === "Online";
  const parts = eventDateParts(event);

  return (
    <Animated.View entering={FadeInUp.delay(80).duration(420)}>
      <Touchable
        onPress={onPress}
        style={s.featured}
        scaleTo={0.985}
        haptics="selection"
        accessibilityLabel={`Open ${event.title}`}
      >
        {event.coverUrl ? (
          <Image
            source={{ uri: event.coverUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : null}
        <LinearGradient
          colors={
            event.coverUrl
              ? ["rgba(2,12,18,0.1)", "rgba(2,12,18,0.94)"]
              : [shade(colors.events, -0.15), shade(colors.events, -0.58)]
          }
          locations={[0, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={s.featuredTop}>
          <View style={s.featuredDate}>
            <Text style={s.featuredDay}>{parts.day}</Text>
            <Text style={s.featuredMonth}>{parts.month}</Text>
          </View>
          <View style={s.featuredTags}>
            {event.category ? (
              <View style={s.featuredTag}>
                <Text style={s.featuredTagText}>{event.category}</Text>
              </View>
            ) : null}
            <View
              style={[
                s.featuredTag,
                countdown.status === "live" && s.featuredLiveTag,
              ]}
            >
              <Text style={s.featuredTagText}>
                {countdown.status === "live"
                  ? "Live now"
                  : countdown.status === "upcoming"
                    ? `In ${countdown.label}`
                    : countdown.status === "ended"
                      ? "Past event"
                      : "Date TBA"}
              </Text>
            </View>
          </View>
        </View>

        <View style={s.featuredContent}>
          <Text style={s.featuredTitle} numberOfLines={3}>
            {event.title}
          </Text>
          <Text style={s.featuredHost} numberOfLines={1}>
            Hosted by {event.host}
          </Text>
          <View style={s.featuredMeta}>
            <View style={s.featuredMetaItem}>
              <Calendar
                size={14}
                color="rgba(255,255,255,0.82)"
                strokeWidth={2}
              />
              <Text style={s.featuredMetaText} numberOfLines={1}>
                {formatEventWhenShort(event)}
              </Text>
            </View>
            <View style={s.featuredMetaItem}>
              {online ? (
                <Video
                  size={14}
                  color="rgba(255,255,255,0.82)"
                  strokeWidth={2}
                />
              ) : (
                <MapPin
                  size={14}
                  color="rgba(255,255,255,0.82)"
                  strokeWidth={2}
                />
              )}
              <Text style={s.featuredMetaText} numberOfLines={1}>
                {online ? "Online" : event.city || "In person"}
              </Text>
            </View>
          </View>
          <View style={s.featuredFooter}>
            <Text style={s.featuredProof}>
              {event.attendeeCount || 0} participants · {event.price || "Free"}
            </Text>
            <View style={s.featuredAction}>
              <Text style={s.featuredActionText}>Open overview</Text>
              <ArrowRight
                size={14}
                color={colors.events}
                strokeWidth={2.2}
              />
            </View>
          </View>
        </View>
      </Touchable>
    </Animated.View>
  );
}

function EventRow({
  event,
  now,
  index,
  onPress,
}: {
  event: UbEvent;
  now: number;
  index: number;
  onPress: () => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const countdown = getEventCountdown(event.startsAt, now);
  const online = event.mode === "Online";
  const parts = eventDateParts(event);

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index * 32, 300)).duration(300)}
    >
      <Touchable
        onPress={onPress}
        style={s.eventRow}
        scaleTo={0.985}
        haptics="selection"
        accessibilityLabel={`Open ${event.title}`}
      >
        <View style={s.eventMedia}>
          {event.coverUrl ? (
            <Image
              source={{ uri: event.coverUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : (
            <LinearGradient
              colors={
                isDark
                  ? [shade(colors.events, -0.48), shade(colors.blue, -0.68)]
                  : [colors.softTeal, colors.softBlue]
              }
              style={StyleSheet.absoluteFill}
            />
          )}
          <LinearGradient
            colors={["transparent", "rgba(0,0,0,0.38)"]}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.eventDate}>
            <Text style={s.eventDateDay}>{parts.day}</Text>
            <Text style={s.eventDateMonth}>{parts.month}</Text>
          </View>
          <View style={s.eventModeIcon}>
            {online ? (
              <Video
                size={13}
                color="#fff"
                strokeWidth={2}
              />
            ) : (
              <MapPin
                size={13}
                color="#fff"
                strokeWidth={2}
              />
            )}
          </View>
        </View>

        <View style={s.eventBody}>
          <View style={s.eventStatusRow}>
            <Text
              style={[
                s.eventStatus,
                countdown.status === "live" && { color: colors.green },
              ]}
            >
              {countdown.status === "live"
                ? "LIVE NOW"
                : countdown.status === "upcoming"
                  ? `${countdown.label.toUpperCase()} AWAY`
                  : countdown.status === "ended"
                    ? "PAST EVENT"
                    : "DATE TBA"}
            </Text>
            {event.category ? (
              <Text style={s.eventCategory} numberOfLines={1}>
                {event.category}
              </Text>
            ) : null}
          </View>
          <Text style={s.eventTitle} numberOfLines={2}>
            {event.title}
          </Text>
          <Text style={s.eventHost} numberOfLines={1}>
            {event.host}
          </Text>
          <View style={s.eventMetaRow}>
            <Clock
              size={13}
              color={colors.muted}
              strokeWidth={2}
            />
            <Text style={s.eventMeta} numberOfLines={1}>
              {formatEventWhenShort(event)}
            </Text>
          </View>
          <View style={s.eventFooter}>
            <Text style={s.eventPlace} numberOfLines={1}>
              {online ? "Online event" : event.city || "In person"}
            </Text>
            <Text style={s.eventPrice}>{event.price || "Free"}</Text>
            <ChevronRight
              size={15}
              color={colors.muted3}
              strokeWidth={2.2}
            />
          </View>
        </View>
      </Touchable>
    </Animated.View>
  );
}

function LoadingEvents() {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.loading}>
      <ActivityIndicator color={colors.events} />
      <Text style={s.loadingText}>Finding what’s happening...</Text>
    </View>
  );
}

function EmptyEvents({
  scheduled,
  filtered,
  onReset,
}: {
  scheduled: boolean;
  filtered: boolean;
  onReset: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(260)} style={s.empty}>
      <View style={s.emptyIcon}>
        {scheduled ? (
          <Calendar
            size={28}
            color={colors.events}
            strokeWidth={1.8}
          />
        ) : (
          <Search
            size={28}
            color={colors.events}
            strokeWidth={1.8}
          />
        )}
      </View>
      <Text style={s.emptyTitle}>
        {scheduled ? "Your schedule is open" : "No events match"}
      </Text>
      <Text style={s.emptyCopy}>
        {scheduled
          ? "Reserve a spot from any event overview and it will appear here."
          : "Try another city, host, or event format."}
      </Text>
      {filtered ? (
        <Touchable style={s.emptyButton} onPress={onReset}>
          <Text style={s.emptyButtonText}>Explore all events</Text>
        </Touchable>
      ) : null}
    </Animated.View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.bg,
  },
  heroWrap: {
    marginHorizontal: 14,
    marginTop: 12,
  },
  hero: {
    minHeight: 260,
    padding: 20,
    borderRadius: 28,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 14, 30, "#000", 0.08),
  },
  heroOrb: {
    position: "absolute" as const,
    width: 190,
    height: 190,
    borderRadius: 95,
    top: -102,
    right: -42,
  },
  heroOrbBlue: {
    position: "absolute" as const,
    width: 170,
    height: 170,
    borderRadius: 85,
    bottom: -105,
    left: -58,
  },
  heroLive: {
    alignSelf: "flex-start" as const,
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
    backgroundColor: alpha(c.card, 0.76),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  heroLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.events,
    boxShadow: shadow(0, 0, 8, c.events, 0.7),
  },
  heroLiveText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "900" as const,
    letterSpacing: 0.85,
  },
  heroTitle: {
    marginTop: 18,
    color: c.text,
    fontSize: 30,
    lineHeight: 33,
    fontWeight: "900" as const,
    letterSpacing: -1.15,
  },
  heroDescription: {
    marginTop: 8,
    maxWidth: 304,
    color: c.muted,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600" as const,
  },
  heroMetrics: {
    marginTop: 22,
    paddingTop: 15,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  heroMetric: {
    flex: 1,
  },
  heroMetricValue: {
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  heroMetricLabel: {
    marginTop: 2,
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  heroDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
    marginHorizontal: 12,
    backgroundColor: c.border,
  },
  discovery: {
    marginTop: 18,
    gap: 10,
  },
  search: {
    marginHorizontal: 14,
    minHeight: 49,
    paddingHorizontal: 13,
    borderRadius: 17,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  searchInput: {
    flex: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "600" as const,
    paddingVertical: 11,
  },
  clearSearch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  filterRow: {
    paddingHorizontal: 14,
    gap: 8,
  },
  filter: {
    minHeight: 37,
    paddingHorizontal: 12,
    borderRadius: 19,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  filterOn: {
    backgroundColor: c.events,
    borderColor: c.events,
    boxShadow: shadow(0, 4, 10, c.events, 0.18),
  },
  filterText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "700" as const,
  },
  filterTextOn: {
    color: onColor(c.events),
    fontWeight: "800" as const,
  },
  filterCount: {
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  filterCountOn: {
    backgroundColor: alpha(onColor(c.events), 0.18),
  },
  filterCountText: {
    color: c.muted,
    fontSize: 8.5,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  filterCountTextOn: {
    color: onColor(c.events),
  },
  cityRow: {
    paddingHorizontal: 14,
    gap: 7,
    alignItems: "center" as const,
  },
  cityLead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingRight: 2,
  },
  cityLeadText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "800" as const,
  },
  cityChip: {
    minHeight: 31,
    paddingHorizontal: 11,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  cityChipText: {
    color: c.text,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  resultSummary: {
    marginHorizontal: 16,
    minHeight: 30,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  resultText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  resultValue: {
    color: c.text,
    fontWeight: "900" as const,
  },
  resetButton: {
    minHeight: 28,
    paddingHorizontal: 9,
    borderRadius: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: c.card2,
  },
  resetText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  section: {
    marginTop: 28,
  },
  sectionHeading: {
    marginHorizontal: 16,
    marginBottom: 12,
    minHeight: 48,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
    gap: 12,
  },
  sectionHeadingCopy: {
    flex: 1,
    minWidth: 0,
  },
  sectionEyebrow: {
    color: c.events,
    fontSize: 9.5,
    fontWeight: "900" as const,
    letterSpacing: 1.15,
  },
  sectionTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 21,
    fontWeight: "900" as const,
    letterSpacing: -0.55,
  },
  sectionPill: {
    minHeight: 27,
    paddingHorizontal: 9,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  sectionPillText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "800" as const,
  },
  featured: {
    marginHorizontal: 14,
    minHeight: 284,
    borderRadius: 28,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    backgroundColor: c.events,
    boxShadow: shadow(0, 14, 28, "#000", 0.16),
  },
  featuredTop: {
    minHeight: 94,
    padding: 15,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  featuredDate: {
    width: 54,
    minHeight: 61,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(255,255,255,0.94)",
  },
  featuredDay: {
    color: c.events,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.5,
  },
  featuredMonth: {
    marginTop: -1,
    color: shade(c.events, -0.18),
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 0.65,
    textTransform: "uppercase" as const,
  },
  featuredTags: {
    flex: 1,
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    justifyContent: "flex-end" as const,
    gap: 6,
  },
  featuredTag: {
    minHeight: 27,
    paddingHorizontal: 9,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.26)",
  },
  featuredLiveTag: {
    backgroundColor: "rgba(16,185,129,0.92)",
  },
  featuredTagText: {
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  featuredContent: {
    minHeight: 190,
    padding: 16,
    paddingTop: 8,
    justifyContent: "flex-end" as const,
  },
  featuredTitle: {
    color: "#fff",
    fontSize: 23,
    lineHeight: 31,
    fontWeight: "900" as const,
    letterSpacing: -0.65,
  },
  featuredHost: {
    marginTop: 6,
    color: "rgba(255,255,255,0.74)",
    fontSize: 12,
    fontWeight: "700" as const,
  },
  featuredMeta: {
    marginTop: 12,
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  featuredMetaItem: {
    maxWidth: "48%",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  featuredMetaText: {
    flexShrink: 1,
    color: "rgba(255,255,255,0.84)",
    fontSize: 11,
    fontWeight: "600" as const,
  },
  featuredFooter: {
    marginTop: 15,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.22)",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  featuredProof: {
    flex: 1,
    color: "rgba(255,255,255,0.76)",
    fontSize: 11,
    fontWeight: "700" as const,
  },
  featuredAction: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 17,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    backgroundColor: "#fff",
  },
  featuredActionText: {
    color: c.events,
    fontSize: 11,
    fontWeight: "900" as const,
  },
  eventList: {
    marginHorizontal: 14,
    gap: 9,
  },
  eventRow: {
    minHeight: 132,
    padding: 8,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    gap: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  eventMedia: {
    width: 106,
    minHeight: 116,
    borderRadius: 17,
    overflow: "hidden" as const,
    backgroundColor: c.softTeal,
  },
  eventDate: {
    position: "absolute" as const,
    top: 8,
    left: 8,
    width: 41,
    minHeight: 47,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(255,255,255,0.94)",
  },
  eventDateDay: {
    color: c.events,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  eventDateMonth: {
    marginTop: -1,
    color: shade(c.events, -0.18),
    fontSize: 7.5,
    fontWeight: "900" as const,
    letterSpacing: 0.45,
    textTransform: "uppercase" as const,
  },
  eventModeIcon: {
    position: "absolute" as const,
    right: 8,
    bottom: 8,
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  eventBody: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 3,
  },
  eventStatusRow: {
    minHeight: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 6,
  },
  eventStatus: {
    color: c.events,
    fontSize: 7.8,
    fontWeight: "900" as const,
    letterSpacing: 0.7,
  },
  eventCategory: {
    flexShrink: 1,
    color: c.muted3,
    fontSize: 8.5,
    fontWeight: "700" as const,
  },
  eventTitle: {
    marginTop: 4,
    color: c.text,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800" as const,
    letterSpacing: -0.2,
  },
  eventHost: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  eventMetaRow: {
    marginTop: 7,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  eventMeta: {
    flexShrink: 1,
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  eventFooter: {
    marginTop: "auto" as const,
    paddingTop: 7,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  eventPlace: {
    flex: 1,
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "600" as const,
  },
  eventPrice: {
    color: c.text,
    fontSize: 11,
    fontWeight: "900" as const,
  },
  featuredOnly: {
    marginHorizontal: 14,
    minHeight: 68,
    paddingHorizontal: 16,
    borderRadius: 19,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  featuredOnlyText: {
    flexShrink: 1,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  loading: {
    minHeight: 220,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
  },
  loadingText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  empty: {
    marginHorizontal: 14,
    marginTop: 28,
    minHeight: 230,
    padding: 26,
    borderRadius: 25,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softTeal,
  },
  emptyTitle: {
    marginTop: 14,
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
  },
  emptyCopy: {
    marginTop: 6,
    maxWidth: 280,
    color: c.muted,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500" as const,
    textAlign: "center" as const,
  },
  emptyButton: {
    marginTop: 16,
    minHeight: 41,
    paddingHorizontal: 18,
    borderRadius: 21,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.events,
  },
  emptyButtonText: {
    color: onColor(c.events),
    fontSize: 12,
    fontWeight: "800" as const,
  },
  hostCta: {
    marginHorizontal: 14,
    marginTop: 28,
    minHeight: 124,
    padding: 16,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  hostIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.events, 0.12),
  },
  hostCopy: {
    flex: 1,
    minWidth: 0,
  },
  hostEyebrow: {
    color: c.events,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  hostTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  hostSub: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  hostArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.card, 0.76),
  },
}));
