import type { ComponentType } from "react";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Share,
  ScrollView,
  StyleSheet,
  Text,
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
  Calendar,
  AlertCircle,
  Trash2,
  CheckCircle2,
  Ticket,
  Video,
  MapPin,
  Clock,
  Hourglass,
  Check,
  MessageSquare,
  ExternalLink,
  Users,
  UserMinus,
  Plus,
} from "@/components/ui/app-icon";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CalendarDays from "reicon-react-native/icons/CalendarDays";

import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { PhotoField } from "@/components/photo-field";
import { Touchable } from "@/components/ui/press";
import { shareIconFor } from "@/components/ui/share-icon";
import type { ReiconProps } from "@/components/ui/tint-icon";
import { ensureDmConversation } from "@/lib/chat";
import { purgeAfterDelete } from "@/lib/purge";
import { alpha, onColor, shade } from "@/lib/color";
import {
  confirm,
  toastError,
  toastInfo,
  toastSuccess,
} from "@/lib/feedback";
import {
  deleteEventRemote,
  eventDateParts,
  fetchEventAttendees,
  removeEventAttendee,
  fetchEventByKey,
  fetchMyEventRsvps,
  formatEventWhen,
  formatEventWhenShort,
  getEventCountdown,
  setEventRsvp,
  updateEventMedia,
  type EventAttendee,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import { backOr } from "@/lib/navigation";
import { key, update } from "@/lib/query-cache";
import { sharePayload, shareUrls } from "@/lib/share-links";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

function googleCalendarUrl(event: UbEvent, place: string): string | null {
  if (!event.startsAt) return null;
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const stamp = (date: Date) =>
    date
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const query = (name: string, value: string) =>
    `${name}=${encodeURIComponent(value)}`;
  return (
    "https://www.google.com/calendar/render?" +
    [
      query("action", "TEMPLATE"),
      query("text", event.title),
      query("dates", `${stamp(start)}/${stamp(end)}`),
      query("details", (event.about || "").slice(0, 400)),
      query("location", place),
    ].join("&")
  );
}

export default function EventDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const headerHeight = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const eventKey = slug ? key("event", String(slug), userId) : null;
  const {
    data: detail,
    loading,
  } = useCached(
    eventKey,
    async () => {
      const [result, registrationMap] = await Promise.all([
        fetchEventByKey(String(slug)),
        userId
          ? fetchMyEventRsvps(userId)
          : Promise.resolve({} as Record<string, EventRsvpStatus>),
      ]);
      const event = result.event;
      const attendees =
        event && userId && userId === event.hostId
          ? (await fetchEventAttendees(event.id)).attendees
          : [];
      return {
        event,
        registration: event
          ? registrationMap[event.id] ?? null
          : null,
        attendees,
      };
    },
    { ttl: 45_000 },
  );

  const event = detail?.event ?? null;
  const registration = detail?.registration ?? null;
  const attendees = detail?.attendees ?? [];
  const registeredAttendees = attendees.filter(
    (attendee) => attendee.status === "going",
  );

  const setRegistration = useCallback(
    (next: EventRsvpStatus | null) => {
      if (!eventKey) return;
      update<typeof detail>(eventKey, (current) =>
        current ? { ...current, registration: next } : current,
      );
    },
    [eventKey],
  );

  /**
   * Mirror an RSVP change into the events-list cache.
   *
   * The list screen derives "My schedule" from its OWN cached rsvp map, keyed
   * `events:<userId>`, with a 60s TTL and persisted to disk. Reserving here only
   * ever patched `event:<slug>:<userId>`, so you could reserve a place, walk to
   * the events tab, and find My schedule still empty — the list was answering
   * from a map recorded before the reservation existed.
   *
   * update() preserves the entry's original timestamp, so this patches what is on
   * screen without pretending the whole list is freshly fetched.
   */
  const syncScheduleCache = useCallback(
    (eventId: string, next: EventRsvpStatus | null) => {
      if (!userId) return;
      update<{ events: UbEvent[]; rsvp: Record<string, EventRsvpStatus> }>(
        key("events", userId),
        (current) => {
          const rsvp = { ...current.rsvp };
          if (next) rsvp[eventId] = next;
          else delete rsvp[eventId];
          return { ...current, rsvp };
        },
        { persist: true },
      );
    },
    [userId],
  );

  const setEvent = useCallback(
    (transform: (previous: UbEvent | null) => UbEvent | null) => {
      if (!eventKey) return;
      update<typeof detail>(eventKey, (current) =>
        current
          ? { ...current, event: transform(current.event) }
          : current,
      );
    },
    [eventKey],
  );

  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);

  async function changeReservation(reserve: boolean) {
    if (!event) return;
    if (!userId) {
      toastInfo(
        "Sign in required",
        "Sign in to reserve a place at this event.",
      );
      return;
    }

    setBusy(true);
    const nextStatus: EventRsvpStatus | null = reserve ? "going" : null;
    const result = await setEventRsvp(event.id, nextStatus);
    setBusy(false);
    if (result.error) {
      toastError("Could not update your reservation", result.error);
      return;
    }

    const wasReserved = registration === "going";
    setRegistration(nextStatus);
    // Keep the events list honest, or My schedule lags behind by up to a minute.
    syncScheduleCache(event.id, nextStatus);
    setEvent((previous) => {
      if (!previous) return previous;
      const delta = reserve && !wasReserved ? 1 : !reserve && wasReserved ? -1 : 0;
      const attendeeCount = Math.max(
        0,
        (previous.attendeeCount || 0) + delta,
      );
      return {
        ...previous,
        attendeeCount,
        attendees: attendeeCount.toLocaleString("en-IN"),
      };
    });
    toastSuccess(reserve ? "Your spot is reserved" : "Reservation cancelled");
  }

  async function cancelReservation() {
    const accepted = await confirm({
      title: "Cancel your reservation?",
      message:
        "Your place will be released and this event will leave your schedule.",
      confirmLabel: "Cancel reservation",
      tone: "danger",
    });
    if (accepted) await changeReservation(false);
  }

  /**
   * Host removes someone from their own event.
   *
   * Confirmed first, because it acts on another person and the host cannot undo
   * it — only the attendee can reserve again. The roster and the visible count
   * are patched locally so the row goes at once, and removeEventAttendee treats a
   * zero-row delete as a failure, so a permission problem surfaces as an error
   * instead of looking like success.
   */
  async function removeAttendee(attendee: EventAttendee) {
    if (!event || !eventKey) return;
    const accepted = await confirm({
      title: `Remove ${attendee.name}?`,
      message:
        "They lose their place and this event leaves their schedule. They can reserve again if there is room.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!accepted) return;

    setBusy(true);
    const result = await removeEventAttendee(event.id, attendee.userId);
    setBusy(false);
    if (result.error) {
      toastError("Could not remove them", result.error);
      return;
    }

    const wasGoing = attendee.status === "going";
    update<typeof detail>(eventKey, (current) => {
      if (!current) return current;
      const nextAttendees = current.attendees.filter(
        (row) => row.userId !== attendee.userId,
      );
      const nextEvent =
        current.event && wasGoing
          ? {
              ...current.event,
              attendeeCount: Math.max(0, (current.event.attendeeCount || 0) - 1),
            }
          : current.event;
      return { ...current, attendees: nextAttendees, event: nextEvent };
    });
    toastSuccess("Removed", `${attendee.name} no longer has a place.`);
  }

  async function shareEvent() {
    if (!event) return;
    try {
      await Share.share(
        sharePayload({
          title: event.title,
          lines: [
            event.title,
            formatEventWhen(event),
            event.host ? `Hosted by ${event.host}` : null,
          ],
          url: shareUrls.event(event.slug || event.id),
        }),
      );
    } catch {
      // Native share cancellation is not an error.
    }
  }

  async function addToCalendar() {
    if (!event) return;
    const place =
      event.mode === "Online"
        ? "Online event"
        : event.venue || event.city || "Venue TBA";
    const url = googleCalendarUrl(event, place);
    if (!url) {
      toastInfo("No date set", "This event does not have a start time yet.");
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      toastError("Could not open calendar");
    }
  }

  async function contactOrganizer() {
    if (!event) return;
    if (!userId) {
      toastInfo("Sign in required", "Sign in to message the organizer.");
      return;
    }
    if (!event.hostId || !/^[0-9a-f-]{36}$/i.test(event.hostId)) {
      toastInfo("Organizer unavailable", "This host cannot be messaged yet.");
      return;
    }
    if (event.hostId === userId) {
      router.push("/(tabs)/messages" as never);
      return;
    }
    setBusy(true);
    const result = await ensureDmConversation(event.hostId);
    setBusy(false);
    if (result.error || !result.conversationId) {
      toastError("Could not open chat", result.error);
      return;
    }
    router.push(`/chat/${result.conversationId}` as never);
  }

  async function deleteEvent() {
    if (!event) return;
    const accepted = await confirm({
      title: "Delete your event?",
      message:
        "This removes the event from public discovery and releases its registrations.",
      confirmLabel: "Delete event",
      tone: "danger",
    });
    if (!accepted) return;

    setBusy(true);
    const result = await deleteEventRemote(event.id);
    setBusy(false);
    if (result.error) {
      toastError("Could not delete event", result.error);
      return;
    }
    // The events list caches its rows for 60s AND persists them, so without
    // this the screen we are about to return to repaints the event that was
    // just deleted — and still shows it after an app restart.
    purgeAfterDelete("event");
    toastSuccess("Event deleted");
    if (router.canGoBack()) router.back();
    else router.replace("/events" as never);
  }

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: headerHeight }]}>
          <ActivityIndicator color={colors.events} size="large" />
          <Text style={s.loadingText}>Preparing event overview...</Text>
        </View>
        <GlassHeader title="Event" />
      </View>
    );
  }

  if (!event) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: headerHeight }]}>
          <View style={s.notFoundIcon}>
            <Calendar
              size={30}
              color={colors.events}
              strokeWidth={1.8}
            />
          </View>
          <Text style={s.notFoundTitle}>Event not found</Text>
          <Text style={s.notFoundCopy}>
            It may have been removed or is no longer available.
          </Text>
          <Touchable
            onPress={() => backOr("/events")}
            style={s.backButton}
          >
            <Text style={s.backButtonText}>Browse events</Text>
          </Touchable>
        </View>
        <GlassHeader title="Event" />
      </View>
    );
  }

  const countdown = getEventCountdown(event.startsAt, now);
  const online = event.mode === "Online";
  const isHost = !!(userId && event.hostId && userId === event.hostId);
  const isReserved = registration === "going";
  const free = !event.price || /^free$/i.test(event.price);
  const suspended =
    event.adminStatus === "suspended" ||
    event.adminStatus === "rejected";
  const place = online
    ? "Online event"
    : event.venue || event.city || "Venue TBA";
  const attendeeTotal = Math.max(
    event.attendeeCount ?? 0,
    registeredAttendees.length,
  );
  const canReserve =
    !suspended && !isHost && countdown.status !== "ended";
  const showSticky = canReserve;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: headerHeight,
          paddingBottom: showSticky
            ? 116 + insets.bottom
            : 40 + insets.bottom,
        }}
      >
        <EventHero
          event={event}
          countdown={countdown}
          online={online}
          isHost={isHost}
        />

        <Animated.View
          entering={FadeInUp.delay(80).duration(420)}
          style={s.summaryCard}
        >
          <SummaryRow
            icon="calendar-outline"
            label="Date and time"
            value={formatEventWhen(event)}
          />
          <View style={s.summaryDivider} />
          <SummaryRow
            icon={online ? "videocam-outline" : "location-outline"}
            label={online ? "Format" : "Location"}
            value={place}
          />
          <View style={s.summaryDivider} />
          <SummaryRow
            icon="ticket-outline"
            label="Access"
            value={`${free ? "Free" : event.price}${event.capacity ? ` · ${event.capacity} capacity` : ""}`}
          />
        </Animated.View>

        {suspended ? (
          <View style={s.alertBanner}>
            <View style={s.alertIcon}>
              <AlertCircle size={20} color={colors.danger} strokeWidth={2} />
            </View>
            <View style={s.alertCopy}>
              <Text style={s.alertTitle}>
                {event.adminStatus === "rejected"
                  ? "Not approved by the platform"
                  : "Temporarily unavailable"}
              </Text>
              <Text style={s.alertBody}>
                {event.adminNote ||
                  "This event is hidden from public discovery while it is reviewed."}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={s.section}>
          <CountdownBlock startsAt={event.startsAt} />
        </View>

        {!suspended && !isHost && countdown.status !== "ended" ? (
          <View style={s.section}>
            <ParticipationCard
              event={event}
              reserved={isReserved}
              busy={busy}
              free={free}
              onReserve={() => void changeReservation(true)}
              onCancel={() => void cancelReservation()}
              onCalendar={() => void addToCalendar()}
            />
          </View>
        ) : null}

        <View style={s.section}>
          <View style={s.actionStrip}>
            <QuickAction
              icon="calendar-outline"
              label="Calendar"
              onPress={() => void addToCalendar()}
            />
            {!isHost ? (
              <QuickAction
                icon="chatbubble-outline"
                label="Organizer"
                onPress={() => void contactOrganizer()}
              />
            ) : null}
            <QuickAction
              glyph={shareIconFor("entity")}
              label="Share"
              onPress={() => void shareEvent()}
            />
          </View>
        </View>

        {isHost ? (
          <View style={s.section}>
            <SectionHeading
              eyebrow="HOST STUDIO"
              title="Manage presentation"
              copy="Update the visuals people see across event discovery."
            />
            <View style={s.hostTools}>
              <PhotoField
                slot="event_cover"
                kind="cover"
                label="Event cover"
                url={event.coverUrl}
                onChange={(url) => {
                  setEvent((previous) =>
                    previous ? { ...previous, coverUrl: url } : previous,
                  );
                  void updateEventMedia(event.id, { coverUrl: url });
                }}
              />
              <PhotoField
                slot="event_logo"
                kind="avatar-rounded"
                label="Event logo"
                url={event.logoUrl}
                name={event.title}
                onChange={(url) => {
                  setEvent((previous) =>
                    previous ? { ...previous, logoUrl: url } : previous,
                  );
                  void updateEventMedia(event.id, { logoUrl: url });
                }}
              />
              <Touchable
                style={s.deleteButton}
                onPress={() => void deleteEvent()}
                disabled={busy}
              >
                <Trash2
                  size={16}
                  color={colors.danger}
                  strokeWidth={2}
                />
                <Text style={s.deleteButtonText}>Delete event</Text>
              </Touchable>
            </View>
          </View>
        ) : null}

        <View style={s.section}>
          <SectionHeading
            eyebrow="OVERVIEW"
            title="About this event"
            copy="What to expect before you make space in your calendar."
          />
          <View style={s.contentCard}>
            <Text style={s.aboutText}>
              {event.about ||
                (isHost
                  ? "Add a description from the web dashboard so people know what to expect."
                  : "The organizer has not added a description yet.")}
            </Text>
          </View>
        </View>

        <View style={s.section}>
          <SectionHeading
            eyebrow="ESSENTIALS"
            title="Plan your visit"
            copy="Everything practical, kept in one place."
          />
          <DetailsList
            event={event}
            online={online}
            place={place}
            attendeeTotal={attendeeTotal}
            reserved={isReserved}
            isHost={isHost}
          />
        </View>

        <View style={s.section}>
          <SectionHeading
            eyebrow="TRUST"
            title="Your organizer"
            copy="The person or business bringing this experience together."
          />
          <OrganizerCard
            event={event}
            isHost={isHost}
            onContact={() => void contactOrganizer()}
          />
        </View>

        {event.gallery.length > 0 ? (
          <View style={s.section}>
            <SectionHeading
              eyebrow="GALLERY"
              title="A look inside"
              copy={`${event.gallery.length} ${event.gallery.length === 1 ? "photo" : "photos"} from the organizer.`}
            />
            <GalleryStrip gallery={event.gallery} />
          </View>
        ) : null}

        <OrgBlock title="Sponsors" rows={event.sponsors} />
        <OrgBlock title="Partners" rows={event.partners} />

        <View style={s.section}>
          <SectionHeading
            eyebrow="COMMUNITY"
            title="People and capacity"
            copy={
              attendeeTotal > 0
                ? `${attendeeTotal} ${attendeeTotal === 1 ? "place is" : "places are"} currently reserved.`
                : "The room is ready for its first participants."
            }
          />
          {/* attendees, not registeredAttendees: a host managing a room needs to
              see who is merely interested as well, which the web panel already
              showed. registeredAttendees stays for the seat maths. */}
          <PeopleSection
            isHost={isHost}
            attendees={attendees}
            attendeeTotal={attendeeTotal}
            seatsLeft={event.seatsLeft}
            busy={busy}
            onRemove={removeAttendee}
          />
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title={event.title || "Event"}
        subtitle={countdown.headline}
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            icon={shareIconFor("entity")}
            onPress={() => void shareEvent()}
            label="Share event"
          />
        }
      />

      {showSticky ? (
        <View
          style={[
            s.stickyBar,
            { paddingBottom: Math.max(insets.bottom, 10) },
          ]}
        >
          <View style={s.stickyCopy}>
            <Text style={s.stickyPrice}>
              {free ? "Free access" : event.price}
            </Text>
            <Text style={s.stickyMeta} numberOfLines={1}>
              {formatEventWhenShort(event)} ·{" "}
              {online ? "Online" : event.city || "In person"}
            </Text>
          </View>
          {/* Reserving used to be a one-way door here: this button was
              disabled={busy || isReserved} and its onPress did nothing when
              reserved, so the primary control became a dead label. The cancel
              affordance existed only further up the page, inside
              ParticipationCard, which is easy to miss once the sticky bar is
              covering the bottom of the screen. It now toggles. */}
          <Touchable
            style={[
              s.stickyAction,
              isReserved && s.stickyActionReserved,
            ]}
            onPress={() => {
              if (isReserved) void cancelReservation();
              else void changeReservation(true);
            }}
            disabled={busy}
            haptics="medium"
            accessibilityLabel={
              isReserved
                ? "Reserved — tap to cancel your reservation"
                : "Reserve a spot"
            }
          >
            {isReserved ? (
              <CheckCircle2
                size={17}
                color={colors.events}
                strokeWidth={2.2}
              />
            ) : (
              <Ticket
                size={17}
                color={onColor(colors.events)}
                strokeWidth={2}
              />
            )}
            <Text
              style={[
                s.stickyActionText,
                isReserved && s.stickyActionTextReserved,
              ]}
            >
              {busy
                ? "Saving..."
                : isReserved
                  ? "Reserved · Tap to cancel"
                  : "Reserve a spot"}
            </Text>
          </Touchable>
        </View>
      ) : null}
    </View>
  );
}

function EventHero({
  event,
  countdown,
  online,
  isHost,
}: {
  event: UbEvent;
  countdown: ReturnType<typeof getEventCountdown>;
  online: boolean;
  isHost: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const parts = eventDateParts(event);
  return (
    <Animated.View entering={FadeInDown.duration(420)} style={s.hero}>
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
            ? ["rgba(1,10,15,0.08)", "rgba(1,10,15,0.96)"]
            : [shade(colors.events, -0.08), shade(colors.events, -0.62)]
        }
        locations={[0, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.heroTop}>
        {event.logoUrl ? (
          <Image
            source={{ uri: event.logoUrl }}
            style={s.heroLogo}
            contentFit="cover"
          />
        ) : (
          <View style={s.heroDate}>
            <Text style={s.heroDateDay}>{parts.day}</Text>
            <Text style={s.heroDateMonth}>{parts.month}</Text>
          </View>
        )}
        <View style={s.heroTags}>
          {event.category ? (
            <View style={s.heroTag}>
              <Text style={s.heroTagText}>{event.category}</Text>
            </View>
          ) : null}
          <View style={s.heroTag}>
            {online ? (
              <Video
                size={12}
                color="#fff"
                strokeWidth={2}
              />
            ) : (
              <MapPin
                size={12}
                color="#fff"
                strokeWidth={2}
              />
            )}
            <Text style={s.heroTagText}>
              {online ? "Online" : "In person"}
            </Text>
          </View>
          <View
            style={[
              s.heroTag,
              countdown.status === "live" && s.heroLiveTag,
            ]}
          >
            <Text style={s.heroTagText}>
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

      <View style={s.heroContent}>
        <Text style={s.heroTitle}>{event.title}</Text>
        <View style={s.heroHostRow}>
          <Avatar name={event.host} size={23} />
          <Text style={s.heroHost} numberOfLines={1}>
            Hosted by <Text style={s.heroHostStrong}>{event.host}</Text>
            {isHost ? " · You" : ""}
          </Text>
          {event.hostId ? (
            <CheckCircle2 size={14} color="#fff" strokeWidth={2.2} />
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
}

function SummaryRow({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.summaryRow}>
      <View style={s.summaryIcon}>
        <AppIcon name={icon} size={17} color={colors.events} strokeWidth={2} />
      </View>
      <View style={s.summaryCopy}>
        <Text style={s.summaryLabel}>{label}</Text>
        <Text style={s.summaryValue}>{value}</Text>
      </View>
    </View>
  );
}

function SectionHeading({
  eyebrow,
  title,
  copy,
}: {
  eyebrow: string;
  title: string;
  copy?: string;
}) {
  const s = useStyles();
  return (
    <View style={s.sectionHeading}>
      <Text style={s.sectionEyebrow}>{eyebrow}</Text>
      <Text style={s.sectionTitle}>{title}</Text>
      {copy ? <Text style={s.sectionCopy}>{copy}</Text> : null}
    </View>
  );
}

function CountdownBlock({ startsAt }: { startsAt?: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const [tick, setTick] = useState(Date.now());
  const countdown = getEventCountdown(startsAt, tick);

  useEffect(() => {
    if (countdown.status !== "upcoming") return;
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [countdown.status]);

  if (countdown.status === "live") {
    return (
      <View style={[s.countdown, s.countdownLive]}>
        <View style={s.countdownLiveIcon}>
          <View style={s.countdownLiveDot} />
        </View>
        <View style={s.countdownCopy}>
          <Text style={s.countdownEyebrow}>HAPPENING NOW</Text>
          <Text style={s.countdownTitle}>This event is live</Text>
          <Text style={s.countdownDescription}>
            Open the overview details or contact the organizer for access.
          </Text>
        </View>
      </View>
    );
  }

  if (countdown.status === "ended" || countdown.status === "tba") {
    return (
      <View style={s.countdown}>
        <View style={s.countdownMutedIcon}>
          <Clock size={20} color={colors.muted} strokeWidth={2} />
        </View>
        <View style={s.countdownCopy}>
          <Text style={s.countdownMutedEyebrow}>EVENT TIMING</Text>
          <Text style={s.countdownTitle}>
            {countdown.status === "ended"
              ? "This event has ended"
              : "Date to be announced"}
          </Text>
          <Text style={s.countdownDescription}>
            {countdown.status === "ended"
              ? "The overview remains available for context and organizer details."
              : "Check back when the organizer confirms the schedule."}
          </Text>
        </View>
      </View>
    );
  }

  const units = [
    { label: "Days", value: countdown.days },
    { label: "Hours", value: countdown.hours },
    { label: "Mins", value: countdown.minutes },
  ];
  return (
    <LinearGradient
      colors={[alpha(colors.events, 0.16), colors.card]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.countdownUpcoming}
    >
      <View style={s.countdownHeader}>
        <View>
          <Text style={s.countdownEyebrow}>STARTS IN</Text>
          <Text style={s.countdownTitle}>{countdown.headline}</Text>
        </View>
        <Hourglass size={22} color={colors.events} strokeWidth={2} />
      </View>
      <View style={s.countdownUnits}>
        {units.map((unit) => (
          <View key={unit.label} style={s.countdownUnit}>
            <Text style={s.countdownNumber}>
              {String(unit.value).padStart(2, "0")}
            </Text>
            <Text style={s.countdownUnitLabel}>{unit.label}</Text>
          </View>
        ))}
      </View>
    </LinearGradient>
  );
}

function ParticipationCard({
  event,
  reserved,
  busy,
  free,
  onReserve,
  onCancel,
  onCalendar,
}: {
  event: UbEvent;
  reserved: boolean;
  busy: boolean;
  free: boolean;
  onReserve: () => void;
  onCancel: () => void;
  onCalendar: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  if (reserved) {
    return (
      <Animated.View entering={FadeIn.duration(260)} style={s.reservedCard}>
        <View style={s.reservedIcon}>
          {/* Was colors.green on a softMint fill. Every other accent on this
              screen is colors.events, so the confirmed state was the one place
              the page changed colour scheme mid-flow. */}
          <Check size={24} color={colors.events} strokeWidth={2.4} />
        </View>
        <View style={s.reservedCopy}>
          <Text style={s.reservedEyebrow}>RESERVATION COMPLETE</Text>
          <Text style={s.reservedTitle}>Your spot is saved</Text>
          <Text style={s.reservedDescription}>
            Keep the date nearby and contact the organizer if plans change.
          </Text>
          <View style={s.reservedActions}>
            <Touchable
              style={s.calendarButton}
              onPress={onCalendar}
              haptics="selection"
            >
              <Calendar
                size={15}
                color={colors.events}
                strokeWidth={2}
              />
              <Text style={s.calendarButtonText}>Add to calendar</Text>
            </Touchable>
            <Touchable
              onPress={onCancel}
              disabled={busy}
              hitSlop={8}
            >
              <Text style={s.cancelText}>Cancel reservation</Text>
            </Touchable>
          </View>
        </View>
      </Animated.View>
    );
  }

  return (
    <View style={s.joinCard}>
      <LinearGradient
        colors={[alpha(colors.events, 0.16), colors.card]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.joinTop}>
        <View style={s.joinIcon}>
          <Ticket size={21} color={colors.events} strokeWidth={2} />
        </View>
        <View style={s.joinCopy}>
          <Text style={s.joinEyebrow}>JOIN THE ROOM</Text>
          <Text style={s.joinTitle}>Reserve your spot</Text>
          <Text style={s.joinDescription}>
            {free
              ? "Free access. Your event schedule updates immediately."
              : `${event.price}. The organizer will share any payment or access details.`}
          </Text>
        </View>
      </View>
      <Touchable
        style={s.reserveButton}
        onPress={onReserve}
        disabled={busy}
        haptics="medium"
      >
        <Ticket
          size={17}
          color={onColor(colors.events)}
          strokeWidth={2}
        />
        <Text style={s.reserveButtonText}>
          {busy ? "Saving..." : "Reserve a spot"}
        </Text>
      </Touchable>
    </View>
  );
}

function DetailsList({
  event,
  online,
  place,
  attendeeTotal,
  reserved,
  isHost,
}: {
  event: UbEvent;
  online: boolean;
  place: string;
  attendeeTotal: number;
  reserved: boolean;
  isHost: boolean;
}) {
  const details: {
    icon: string;
    label: string;
    value: string;
  }[] = [
    {
      icon: "calendar-outline",
      label: "Schedule",
      value: formatEventWhen(event),
    },
    {
      icon: online ? "videocam-outline" : "location-outline",
      label: online ? "Online access" : "Venue",
      value: online
        ? reserved || isHost
          ? "Access details are provided by the organizer"
          : "Access details follow your reservation"
        : place,
    },
    {
      icon: "ticket-outline",
      label: "Event access",
      value: `${event.price || "Free"}${event.category ? ` · ${event.category}` : ""}`,
    },
    {
      icon: "people-outline",
      label: "Room",
      value: `${attendeeTotal} reserved${event.seatsLeft ? ` · ${event.seatsLeft} seats left` : ""}${event.capacity ? ` · ${event.capacity} capacity` : ""}`,
    },
    {
      icon: "business-outline",
      label: "Organizer",
      value: isHost ? `${event.host} · You` : event.host,
    },
  ];
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.detailsCard}>
      {details.map((detail, index) => (
        <View key={detail.label}>
          <View style={s.detailRow}>
            <View style={s.detailIcon}>
              <AppIcon
                name={detail.icon}
                size={17}
                color={colors.events}
                strokeWidth={2}
              />
            </View>
            <View style={s.detailCopy}>
              <Text style={s.detailLabel}>{detail.label}</Text>
              <Text style={s.detailValue}>{detail.value}</Text>
            </View>
          </View>
          {index < details.length - 1 ? (
            <View style={s.detailDivider} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function OrganizerCard({
  event,
  isHost,
  onContact,
}: {
  event: UbEvent;
  isHost: boolean;
  onContact: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.organizerCard}>
      {event.logoUrl ? (
        <Image
          source={{ uri: event.logoUrl }}
          style={s.organizerLogo}
          contentFit="cover"
        />
      ) : (
        <Avatar name={event.host} size={58} />
      )}
      <View style={s.organizerCopy}>
        <View style={s.organizerNameRow}>
          <Text style={s.organizerName} numberOfLines={1}>
            {event.host}
          </Text>
          {event.hostId ? (
            <CheckCircle2
              size={15}
              color={colors.blue}
              strokeWidth={2.2}
            />
          ) : null}
        </View>
        <Text style={s.organizerMeta}>
          Event organizer · Unikbiz{isHost ? " · You" : ""}
        </Text>
        <Text style={s.organizerTrust}>
          Contact the organizer for venue, access, or schedule questions.
        </Text>
      </View>
      {!isHost ? (
        <Touchable
          style={s.messageButton}
          onPress={onContact}
          haptics="selection"
          accessibilityLabel="Message organizer"
        >
          <MessageSquare
            size={18}
            color={colors.events}
            strokeWidth={2}
          />
        </Touchable>
      ) : null}
    </View>
  );
}

function GalleryStrip({ gallery }: { gallery: UbEvent["gallery"] }) {
  const s = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={s.galleryRow}
    >
      {gallery.map((item, index) => (
        <View key={`${item.url}-${index}`} style={s.galleryItem}>
          <Image
            source={{ uri: item.url }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          {item.label ? (
            <LinearGradient
              colors={["transparent", "rgba(0,0,0,0.7)"]}
              style={s.galleryLabelScrim}
            >
              <Text style={s.galleryLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </LinearGradient>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

function OrgBlock({
  title,
  rows,
}: {
  title: string;
  rows: UbEvent["sponsors"];
}) {
  const { colors } = useTheme();
  const s = useStyles();
  if (!rows.length) return null;
  return (
    <View style={s.section}>
      <SectionHeading
        eyebrow="EVENT NETWORK"
        title={title}
        copy={`Organizations supporting this event.`}
      />
      <View style={s.orgList}>
        {rows.map((partner, index) => (
          <Touchable
            key={`${partner.name}-${index}`}
            style={s.orgRow}
            onPress={() =>
              partner.website && void Linking.openURL(partner.website)
            }
            disabled={!partner.website}
          >
            {partner.logoUrl ? (
              <Image
                source={{ uri: partner.logoUrl }}
                style={s.orgLogo}
                contentFit="contain"
              />
            ) : (
              <View style={[s.orgLogo, s.orgLogoFallback]}>
                <Text style={s.orgInitial}>
                  {partner.name[0]?.toUpperCase()}
                </Text>
              </View>
            )}
            <View style={s.orgCopy}>
              <Text style={s.orgName} numberOfLines={1}>
                {partner.name}
              </Text>
              <Text style={s.orgMeta} numberOfLines={1}>
                {[partner.tier, partner.blurb].filter(Boolean).join(" · ") ||
                  title.slice(0, -1)}
              </Text>
            </View>
            {partner.website ? (
              <ExternalLink
                size={16}
                color={colors.muted3}
                strokeWidth={2}
              />
            ) : null}
          </Touchable>
        ))}
      </View>
    </View>
  );
}

function PeopleSection({
  isHost,
  attendees,
  attendeeTotal,
  seatsLeft,
  busy,
  onRemove,
}: {
  isHost: boolean;
  attendees: EventAttendee[];
  attendeeTotal: number;
  seatsLeft?: string;
  busy: boolean;
  onRemove: (attendee: EventAttendee) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  if (!isHost) {
    return (
      <View style={s.peopleSummary}>
        <View style={s.peopleIcon}>
          <Users size={22} color={colors.events} strokeWidth={2} />
        </View>
        <View style={s.peopleSummaryCopy}>
          <Text style={s.peopleCount}>
            {attendeeTotal > 0
              ? `${attendeeTotal} ${attendeeTotal === 1 ? "participant" : "participants"}`
              : "The room is open"}
          </Text>
          <Text style={s.peopleDescription}>
            {attendeeTotal > 0
              ? `Places are reserved${seatsLeft ? ` · ${seatsLeft} seats left` : ""}.`
              : "Reserve the first place and help this room take shape."}
          </Text>
        </View>
      </View>
    );
  }

  if (!attendees.length) {
    return (
      <View style={s.peopleEmpty}>
        <Users
          size={28}
          color={colors.muted3}
          strokeWidth={1.8}
        />
        <Text style={s.peopleEmptyTitle}>No reservations yet</Text>
        <Text style={s.peopleEmptyCopy}>
          Share the event to start filling the room.
        </Text>
      </View>
    );
  }

  return (
    <View style={s.peopleList}>
      {attendees.map((attendee, index) => (
        <View key={attendee.userId}>
          <View style={s.personRow}>
            <Avatar
              name={attendee.name}
              uri={attendee.avatarUrl}
              size={42}
            />
            <View style={s.personCopy}>
              <Text style={s.personName} numberOfLines={1}>
                {attendee.name}
              </Text>
              <Text style={s.personMeta} numberOfLines={1}>
                {[attendee.company, attendee.city]
                  .filter(Boolean)
                  .join(" · ") || "Unikbiz member"}
              </Text>
            </View>
            {/* The pill read "Reserved" on every row, including people who had
                only marked themselves interested. */}
            <View
              style={[
                s.reservedPill,
                attendee.status !== "going" && s.interestedPill,
              ]}
            >
              <Text
                style={[
                  s.reservedPillText,
                  attendee.status !== "going" && s.interestedPillText,
                ]}
              >
                {attendee.status === "going" ? "Reserved" : "Interested"}
              </Text>
            </View>
            <Touchable
              style={s.removeAttendee}
              onPress={() => onRemove(attendee)}
              disabled={busy}
              hitSlop={8}
              haptics="selection"
              accessibilityLabel={`Remove ${attendee.name} from this event`}
            >
              <UserMinus
                size={16}
                color={colors.danger}
                strokeWidth={2}
              />
            </Touchable>
          </View>
          {index < attendees.length - 1 ? (
            <View style={s.personDivider} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function QuickAction({
  icon,
  glyph: Glyph,
  label,
  onPress,
}: {
  icon?: string;
  glyph?: ComponentType<ReiconProps>;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable
      style={s.quickAction}
      onPress={onPress}
      haptics="selection"
      accessibilityLabel={label}
    >
      <View style={s.quickActionIcon}>
        {Glyph ? (
          <Glyph size={18} color={colors.text} weight="Outline" />
        ) : icon ? (
          <AppIcon name={icon} size={18} color={colors.text} strokeWidth={2} />
        ) : null}
      </View>
      <Text style={s.quickActionText}>{label}</Text>
    </Touchable>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.bg,
  },
  centered: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    padding: 28,
  },
  loadingText: {
    marginTop: 12,
    color: c.muted,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  notFoundIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softTeal,
  },
  notFoundTitle: {
    marginTop: 16,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
  },
  notFoundCopy: {
    marginTop: 6,
    color: c.muted,
    fontSize: 14,
    lineHeight: 18,
    textAlign: "center" as const,
  },
  backButton: {
    marginTop: 18,
    minHeight: 42,
    paddingHorizontal: 18,
    borderRadius: 21,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.events,
  },
  backButtonText: {
    color: onColor(c.events),
    fontSize: 12,
    fontWeight: "800" as const,
  },
  hero: {
    minHeight: 310,
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: 30,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    backgroundColor: c.events,
    boxShadow: shadow(0, 16, 32, "#000", 0.18),
  },
  heroTop: {
    minHeight: 110,
    padding: 16,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
  },
  heroLogo: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
  },
  heroDate: {
    width: 60,
    minHeight: 66,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(255,255,255,0.95)",
  },
  heroDateDay: {
    color: c.events,
    fontSize: 21,
    fontWeight: "900" as const,
    letterSpacing: -0.55,
  },
  heroDateMonth: {
    marginTop: -1,
    color: shade(c.events, -0.18),
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 0.65,
    textTransform: "uppercase" as const,
  },
  heroTags: {
    flex: 1,
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    justifyContent: "flex-end" as const,
    gap: 6,
  },
  heroTag: {
    minHeight: 28,
    paddingHorizontal: 9,
    borderRadius: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.17)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
  },
  heroLiveTag: {
    backgroundColor: "rgba(16,185,129,0.9)",
  },
  heroTagText: {
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  heroContent: {
    flex: 1,
    minHeight: 200,
    padding: 18,
    paddingTop: 20,
    justifyContent: "flex-end" as const,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 27,
    lineHeight: 36,
    fontWeight: "900" as const,
    letterSpacing: -0.9,
  },
  heroHostRow: {
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
  },
  heroHost: {
    flex: 1,
    color: "rgba(255,255,255,0.76)",
    fontSize: 12,
    fontWeight: "600" as const,
  },
  heroHostStrong: {
    color: "#fff",
    fontWeight: "800" as const,
  },
  summaryCard: {
    marginHorizontal: 22,
    marginTop: -22,
    padding: 14,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 12, 26, "#000", 0.13),
  },
  summaryRow: {
    minHeight: 52,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
  },
  summaryIcon: {
    width: 39,
    height: 39,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softTeal,
  },
  summaryCopy: {
    flex: 1,
    minWidth: 0,
  },
  summaryLabel: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
  },
  summaryValue: {
    marginTop: 3,
    color: c.text,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700" as const,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 50,
    backgroundColor: c.border,
  },
  alertBanner: {
    marginHorizontal: 14,
    marginTop: 16,
    padding: 13,
    borderRadius: 18,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 10,
    backgroundColor: c.softRed,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.danger, 0.3),
  },
  alertIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.danger, 0.1),
  },
  alertCopy: {
    flex: 1,
    minWidth: 0,
  },
  alertTitle: {
    color: c.danger,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  alertBody: {
    marginTop: 3,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500" as const,
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 14,
  },
  sectionHeading: {
    marginHorizontal: 2,
    marginBottom: 12,
  },
  sectionEyebrow: {
    color: c.events,
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 1.15,
  },
  sectionTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 20,
    fontWeight: "900" as const,
    letterSpacing: -0.5,
  },
  sectionCopy: {
    marginTop: 4,
    maxWidth: 320,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  countdown: {
    minHeight: 104,
    padding: 15,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  countdownLive: {
    backgroundColor: c.softMint,
    borderColor: alpha(c.green, 0.28),
  },
  countdownLiveIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.green, 0.12),
  },
  countdownLiveDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.green,
    boxShadow: shadow(0, 0, 10, c.green, 0.62),
  },
  countdownMutedIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  countdownCopy: {
    flex: 1,
    minWidth: 0,
  },
  countdownEyebrow: {
    color: c.events,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  countdownMutedEyebrow: {
    color: c.muted,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  countdownTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
    letterSpacing: -0.2,
  },
  countdownDescription: {
    marginTop: 4,
    color: c.muted,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "600" as const,
  },
  countdownUpcoming: {
    padding: 15,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.events, 0.24),
  },
  countdownHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  countdownUnits: {
    marginTop: 13,
    flexDirection: "row" as const,
    gap: 8,
  },
  countdownUnit: {
    flex: 1,
    minHeight: 58,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.card, 0.78),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  countdownNumber: {
    color: c.text,
    fontSize: 20,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  countdownUnitLabel: {
    marginTop: -1,
    color: c.muted,
    fontSize: 8,
    fontWeight: "900" as const,
    letterSpacing: 0.55,
    textTransform: "uppercase" as const,
  },
  joinCard: {
    padding: 16,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.events, 0.26),
  },
  joinTop: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
  },
  joinIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.events, 0.12),
  },
  joinCopy: {
    flex: 1,
    minWidth: 0,
  },
  joinEyebrow: {
    color: c.events,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  joinTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.3,
  },
  joinDescription: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  reserveButton: {
    marginTop: 15,
    minHeight: 45,
    borderRadius: 23,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
    backgroundColor: c.events,
  },
  reserveButtonText: {
    color: onColor(c.events),
    fontSize: 14,
    fontWeight: "900" as const,
  },
  reservedCard: {
    padding: 16,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
    backgroundColor: alpha(c.events, 0.09),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.events, 0.3),
  },
  reservedIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.events, 0.15),
  },
  reservedCopy: {
    flex: 1,
    minWidth: 0,
  },
  reservedEyebrow: {
    color: c.events,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  reservedTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
  },
  reservedDescription: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  reservedActions: {
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  calendarButton: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    backgroundColor: c.card,
  },
  calendarButtonText: {
    color: c.events,
    fontSize: 11,
    fontWeight: "800" as const,
  },
  cancelText: {
    color: c.danger,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  actionStrip: {
    flexDirection: "row" as const,
    gap: 8,
  },
  quickAction: {
    flex: 1,
    minHeight: 72,
    padding: 8,
    borderRadius: 19,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  quickActionIcon: {
    width: 32,
    height: 32,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  quickActionText: {
    color: c.text,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  hostTools: {
    padding: 13,
    borderRadius: 22,
    gap: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  deleteButton: {
    minHeight: 42,
    borderRadius: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
    backgroundColor: c.softRed,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.danger, 0.25),
  },
  deleteButtonText: {
    color: c.danger,
    fontSize: 12,
    fontWeight: "800" as const,
  },
  contentCard: {
    padding: 16,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  aboutText: {
    color: c.muted,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "500" as const,
  },
  detailsCard: {
    paddingHorizontal: 14,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  detailRow: {
    minHeight: 66,
    paddingVertical: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
  },
  detailIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softTeal,
  },
  detailCopy: {
    flex: 1,
    minWidth: 0,
  },
  detailLabel: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "800" as const,
    letterSpacing: 0.35,
    textTransform: "uppercase" as const,
  },
  detailValue: {
    marginTop: 3,
    color: c.text,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700" as const,
  },
  detailDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 51,
    backgroundColor: c.border,
  },
  organizerCard: {
    minHeight: 94,
    padding: 14,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  organizerLogo: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: c.softTeal,
  },
  organizerCopy: {
    flex: 1,
    minWidth: 0,
  },
  organizerNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  organizerName: {
    flexShrink: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  organizerMeta: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  organizerTrust: {
    marginTop: 5,
    color: c.muted,
    fontSize: 9.5,
    lineHeight: 13,
    fontWeight: "500" as const,
  },
  messageButton: {
    width: 40,
    minHeight: 40,
    borderRadius: 15,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softTeal,
  },
  galleryRow: {
    gap: 9,
    paddingRight: 14,
  },
  galleryItem: {
    width: 210,
    height: 142,
    borderRadius: 20,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
  },
  galleryLabelScrim: {
    ...StyleSheet.absoluteFill,
    padding: 12,
    justifyContent: "flex-end" as const,
  },
  galleryLabel: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  orgList: {
    borderRadius: 22,
    overflow: "hidden" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  orgRow: {
    minHeight: 68,
    padding: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  orgLogo: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: c.card2,
  },
  orgLogoFallback: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  orgInitial: {
    color: c.events,
    fontSize: 16,
    fontWeight: "900" as const,
  },
  orgCopy: {
    flex: 1,
    minWidth: 0,
  },
  orgName: {
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  orgMeta: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  peopleSummary: {
    minHeight: 94,
    padding: 15,
    borderRadius: 22,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  peopleIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softTeal,
  },
  peopleSummaryCopy: {
    flex: 1,
    minWidth: 0,
  },
  peopleCount: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  peopleDescription: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  peopleEmpty: {
    minHeight: 150,
    padding: 24,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  peopleEmptyTitle: {
    marginTop: 9,
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  peopleEmptyCopy: {
    marginTop: 4,
    color: c.muted,
    fontSize: 12,
    textAlign: "center" as const,
  },
  peopleList: {
    paddingHorizontal: 13,
    borderRadius: 22,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  personRow: {
    minHeight: 66,
    paddingVertical: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  personCopy: {
    flex: 1,
    minWidth: 0,
  },
  personName: {
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  personMeta: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  interestedPill: { backgroundColor: alpha(c.blue, 0.12) },
  interestedPillText: { color: c.blue },
  removeAttendee: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.danger, 0.1),
  },
  reservedPill: {
    minHeight: 26,
    paddingHorizontal: 9,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: alpha(c.events, 0.12),
  },
  reservedPillText: {
    color: c.events,
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  personDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 52,
    backgroundColor: c.border,
  },
  stickyBar: {
    position: "absolute" as const,
    left: 10,
    right: 10,
    bottom: 0,
    minHeight: 78,
    paddingHorizontal: 13,
    paddingTop: 11,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, -10, 28, "#000", 0.16),
  },
  stickyCopy: {
    flex: 1,
    minWidth: 0,
  },
  stickyPrice: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  stickyMeta: {
    marginTop: 3,
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "600" as const,
  },
  stickyAction: {
    minWidth: 128,
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: 22,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    backgroundColor: c.events,
  },
  stickyActionReserved: {
    // A tinted, outlined pill rather than a solid slab: it reads as a state you
    // can still act on, which is now true — tapping it cancels.
    backgroundColor: alpha(c.events, 0.14),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.events, 0.45),
  },
  stickyActionTextReserved: { color: c.events },
  stickyActionText: {
    color: onColor(c.events),
    fontSize: 12,
    fontWeight: "900" as const,
  },
}));
