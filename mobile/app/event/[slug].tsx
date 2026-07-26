import type { ComponentType } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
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
import type { ReiconProps } from "@/components/ui/tint-icon";
import { shareIconFor } from "@/components/ui/share-icon";
import { Avatar } from "@/components/avatar";
import {
  EVENTS,
  deleteEventRemote,
  eventDateParts,
  fetchEventAttendees,
  fetchEventByKey,
  fetchMyEventRsvps,
  formatEventWhen,
  getEventCountdown,
  setEventRsvp,
  updateEventMedia,
  type EventAttendee,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import { PhotoField } from "@/components/photo-field";
import { ensureDmConversation } from "@/lib/chat";
import { useSession } from "@/providers/session-provider";
import { Touchable } from "@/components/ui/press";
import { sharePayload, shareUrls } from "@/lib/share-links";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastInfo, toastSuccess } from "@/lib/feedback";

/**
 * Two fixed tabs, down from four that changed shape.
 *
 * The old set was Overview · People · Gallery · Organizer, but People only existed
 * for the host and Gallery only when photos existed — so the tab bar had a
 * different shape depending on who you were and what the event happened to have.
 * There was even an effect resetting the active tab when the set changed, which is
 * the symptom rather than the fix: a layout you learn should not move.
 *
 * Two of the four also were not destinations:
 *
 *   Organizer  ~58 lines: host name, a Message button, a few stats, sponsors and
 *              partners. That is a card. Worse, who is hosting is the strongest
 *              trust signal for deciding whether to attend, so putting it behind a
 *              tab most people never open is backwards — and the hero already
 *              prints "by {host}" above the fold, so it partly repeated itself.
 *   Gallery    supporting media for the event, read while you read about it, not
 *              somewhere you navigate to.
 *
 * Both are now sections inside About. People becomes permanent and serves both
 * audiences: social proof for a visitor, the attendee list for the host.
 */
type Tab = "about" | "people";

/** Build a Google Calendar "add event" link (opens Calendar app / web). */
function googleCalendarUrl(event: UbEvent, place: string): string | null {
  if (!event.startsAt) return null;
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const q = (k: string, v: string) => `${k}=${encodeURIComponent(v)}`;
  return (
    "https://www.google.com/calendar/render?" +
    [
      q("action", "TEMPLATE"),
      q("text", event.title),
      q("dates", `${stamp(start)}/${stamp(end)}`),
      q("details", (event.about || "").slice(0, 400)),
      q("location", place),
    ].join("&")
  );
}

export default function EventDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const H = glassHeaderHeight(insets.top);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  /**
   * Event + my RSVP + (host only) attendees.
   *
   * The old loader ran three waves: event, then the RSVP map, then attendees. The
   * RSVP map is keyed by user and does not depend on the event, so it now goes out
   * alongside it; only the attendee list genuinely needs the resolved hostId.
   * Three waves become two, and a revisit paints from cache.
   */
  const EVENT_KEY = slug ? key("event", String(slug), userId) : null;
  const {
    data: detail,
    loading,
    refresh: load,
  } = useCached(
    EVENT_KEY,
    async () => {
      const [res, rsvpMap] = await Promise.all([
        fetchEventByKey(String(slug)),
        userId
          ? fetchMyEventRsvps(userId)
          : Promise.resolve({} as Record<string, EventRsvpStatus>),
      ]);
      const ev = res.event;
      const att =
        ev && userId && userId === ev.hostId
          ? (await fetchEventAttendees(ev.id)).attendees
          : [];
      return { event: ev, myRsvp: ev ? rsvpMap[ev.id] ?? null : null, attendees: att };
    },
    { ttl: 45_000 },
  );
  const event = detail?.event ?? null;
  const myRsvp = detail?.myRsvp ?? null;

  /** RSVP and cover/logo edits write through the cache so a re-read keeps them. */
  const setMyRsvp = useCallback(
    (next: EventRsvpStatus | null) => {
      if (!EVENT_KEY) return;
      update<typeof detail>(EVENT_KEY, (cur) => (cur ? { ...cur, myRsvp: next } : cur));
    },
    [EVENT_KEY],
  );
  const setEvent = useCallback(
    (fn: (prev: UbEvent | null) => UbEvent | null) => {
      if (!EVENT_KEY) return;
      update<typeof detail>(EVENT_KEY, (cur) =>
        cur ? { ...cur, event: fn(cur.event) } : cur,
      );
    },
    [EVENT_KEY],
  );
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("about");
  // Comes from the cached payload now — it was left as dead local state that
  // nothing wrote, which would have rendered the host attendee list permanently
  // empty.
  const attendees = detail?.attendees ?? [];
  // Slow page tick for the hero status chip + header headline.
  const [now, setNow] = useState(Date.now());


  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);

  async function rsvp(status: EventRsvpStatus | null) {
    if (!event) return;
    if (!userId) {
      toastInfo("Sign in required", "Sign in to RSVP to this event.");
      return;
    }
    setBusy(true);
    const next = myRsvp === status ? null : status;
    const res = await setEventRsvp(event.id, next);
    setBusy(false);
    if (res.error) {
      toastError("Could not update RSVP", res.error);
      return;
    }
    setMyRsvp(next);
    if (status === "going" || next === null || myRsvp === "going") {
      setEvent((prev) => {
        if (!prev) return prev;
        let delta = 0;
        if (myRsvp === "going" && next !== "going") delta = -1;
        if (myRsvp !== "going" && next === "going") delta = 1;
        const count = Math.max(0, (prev.attendeeCount || 0) + delta);
        return {
          ...prev,
          attendeeCount: count,
          attendees: count.toLocaleString("en-IN"),
        };
      });
    }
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
      /* cancelled */
    }
  }

  async function addToCalendar() {
    if (!event) return;
    const place = event.mode === "Online" ? "Online event" : event.venue || event.city || "Venue TBA";
    const url = googleCalendarUrl(event, place);
    if (!url) {
      toastInfo("No date set", "This event doesn’t have a start time yet.");
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      toastError("Couldn’t open calendar");
    }
  }

  async function contactOrganizer() {
    if (!event) return;
    if (!userId) {
      toastInfo("Sign in required", "Sign in to message the organizer.");
      return;
    }
    if (!event.hostId || !/^[0-9a-f-]{36}$/i.test(event.hostId)) {
      toastInfo("Organizer unavailable", "This host can’t be messaged yet.");
      return;
    }
    if (event.hostId === userId) {
      router.push("/(tabs)/messages" as never);
      return;
    }
    setBusy(true);
    const res = await ensureDmConversation(event.hostId);
    setBusy(false);
    if (res.error || !res.conversationId) {
      toastError("Couldn’t open chat", res.error);
      return;
    }
    router.push(`/chat/${res.conversationId}` as never);
  }

  async function onDelete() {
    if (!event) return;
    const ok = await confirm({
      title: "Delete your event?",
      message: "This removes the event from the public list. Registrations will no longer apply.",
      confirmLabel: "Delete event",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteEventRemote(event.id);
    setBusy(false);
    if (res.error) {
      toastError("Could not delete", res.error);
      return;
    }
    toastSuccess("Event deleted");
    if (router.canGoBack()) router.back();
    else router.replace("/events" as never);
  }

  const cd = getEventCountdown(event?.startsAt, now);

  const online = event?.mode === "Online";
  const isHost = !!(userId && event?.hostId && userId === event.hostId);
  const gallery = event?.gallery ?? [];
  /**
   * Attendee total for the tab label and the People panel.
   *
   * Non-hosts cannot read event_attendees, so they get the denormalised count on
   * the event row; the host gets the real length. Using max() means the label never
   * shows a smaller number than the list beneath it.
   */
  const attendeeTotal = Math.max(event?.attendeeCount ?? 0, attendees.length);

  // Fixed. No effect is needed to repair the active tab any more, because the set
  // no longer changes underneath the user.
  const tabs = useMemo<{ id: Tab; label: string }[]>(
    () => [
      { id: "about", label: "About" },
      {
        id: "people",
        // The count is the social proof, so it belongs on the label itself.
        label: attendeeTotal > 0 ? `People ${attendeeTotal}` : "People",
      },
    ],
    [attendeeTotal],
  );

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.centered, s.fill, { paddingTop: H }]}>
          <ActivityIndicator color={EVENTS.solid} size="large" />
          <Text style={s.loadingText}>Loading event…</Text>
        </View>
        <GlassHeader title="Event" icon={CalendarDays} tint="emerald" />
      </View>
    );
  }

  if (!event) {
    return (
      <View style={s.page}>
        <View style={[s.centered, s.fill, { paddingTop: H }]}>
          <Ionicons name="calendar-outline" size={40} color={colors.muted} />
          <Text style={s.emptyTitle}>Event not found</Text>
          <Touchable onPress={() => backOr("/events")} style={s.primaryBtn}>
            <Text style={s.primaryBtnText}>Go back</Text>
          </Touchable>
        </View>
        <GlassHeader title="Event" icon={CalendarDays} tint="emerald" />
      </View>
    );
  }

  const place = online ? "Online event" : event.venue || event.city || "Venue TBA";
  const parts = eventDateParts(event);
  const free = !event.price || /^free$/i.test(event.price);
  const suspended = event.adminStatus === "suspended" || event.adminStatus === "rejected";

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 120 + insets.bottom }}
      >
        {/* Hero */}
        <View style={s.hero}>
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
                ? ["rgba(8,20,30,0.15)", "rgba(8,20,30,0.9)"]
                : [EVENTS.solid, "#0E7490"]
            }
            style={StyleSheet.absoluteFill}
          />
          <View style={s.heroInner}>
            <View style={s.heroBadges}>
              {event.logoUrl ? (
                <Image source={{ uri: event.logoUrl }} style={s.heroLogo} contentFit="cover" />
              ) : (
                <View style={s.dateBadgeLg}>
                  <Text style={s.dateDayLg}>{parts.day}</Text>
                  <Text style={s.dateMonthLg}>{parts.month}</Text>
                </View>
              )}
              <View style={s.heroChipCol}>
                {event.category ? (
                  <View style={[s.chip, s.chipSolid]}>
                    <Text style={[s.chipText, { color: EVENTS.text }]}>{event.category}</Text>
                  </View>
                ) : null}
                {cd.status === "live" ? (
                  <View style={[s.chip, s.chipLive]}>
                    <Text style={s.chipText}>● Live now</Text>
                  </View>
                ) : cd.status === "upcoming" ? (
                  <View style={s.chip}>
                    <Text style={s.chipText}>{cd.label} left</Text>
                  </View>
                ) : cd.status === "ended" ? (
                  <View style={s.chip}>
                    <Text style={s.chipText}>Ended</Text>
                  </View>
                ) : null}
                <View style={s.chip}>
                  <Text style={s.chipText}>{online ? "Online" : "In person"}</Text>
                </View>
                {myRsvp === "going" ? (
                  <View style={[s.chip, s.chipGoing]}>
                    <Text style={s.chipText}>You’re going</Text>
                  </View>
                ) : null}
              </View>
            </View>
            <Text style={s.heroTitle}>{event.title}</Text>
            <View style={s.heroHostRow}>
              <Avatar name={event.host} size={20} />
              <Text style={s.heroHost} numberOfLines={1}>
                by <Text style={s.heroHostName}>{event.host}</Text>
                {isHost ? " (you)" : ""}
              </Text>
              {event.hostId ? (
                <Ionicons name="checkmark-circle" size={14} color="#fff" />
              ) : null}
            </View>
            <Text style={s.heroWhen}>{formatEventWhen(event)}</Text>
          </View>
        </View>

        {/* Host: edit event photos — crop + upload, exact web sizes */}
        {isHost ? (
          <View style={[s.section, { gap: 12 }]}>
            <PhotoField
              slot="event_cover"
              kind="cover"
              label="Event cover"
              url={event.coverUrl}
              onChange={(url) => {
                setEvent((p) => (p ? { ...p, coverUrl: url } : p));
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
                setEvent((p) => (p ? { ...p, logoUrl: url } : p));
                void updateEventMedia(event.id, { logoUrl: url });
              }}
            />
          </View>
        ) : null}

        {/* Suspended / rejected banner */}
        {suspended ? (
          <View style={s.banner}>
            <Ionicons name="alert-circle" size={18} color="#DC2626" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.bannerTitle}>
                {event.adminStatus === "rejected" ? "Rejected by platform" : "Suspended by platform"}
              </Text>
              <Text style={s.bannerBody}>
                {event.adminNote ||
                  "This event is hidden from public discovery while under review."}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Live countdown grid */}
        <View style={s.section}>
          <CountdownBlock startsAt={event.startsAt} />
        </View>

        {/* Fact grid */}
        <View style={s.factGrid}>
          <Fact icon="calendar-outline" label="When" value={formatEventWhen(event)} />
          <Fact
            icon={online ? "globe-outline" : "location-outline"}
            label={online ? "Format" : "Where"}
            value={place}
          />
          <Fact
            icon="people-outline"
            label="Going"
            value={`${event.attendees || "0"}${event.capacity ? ` / ${event.capacity}` : ""}`}
          />
          <Fact icon="pricetag-outline" label="Price" value={free ? "Free" : event.price} />
        </View>

        {/* RSVP actions */}
        {!suspended ? (
          <View style={s.actionsWrap}>
            <View style={s.rsvpRow}>
              <Touchable
                style={[s.rsvpPrimary, myRsvp === "going" && s.rsvpPrimaryOn]}
                onPress={() => void rsvp("going")}
                disabled={busy}
              >
                <Ionicons
                  name={myRsvp === "going" ? "checkmark-circle" : "ticket-outline"}
                  size={18}
                  color="#fff"
                />
                <Text style={s.rsvpPrimaryText}>
                  {busy ? "Saving…" : myRsvp === "going" ? "Going" : free ? "RSVP free" : "I’m going"}
                </Text>
              </Touchable>
              <Touchable
                style={[s.rsvpSecondary, myRsvp === "interested" && s.rsvpSecondaryOn]}
                onPress={() => void rsvp("interested")}
                disabled={busy}
              >
                <Ionicons
                  name={myRsvp === "interested" ? "bookmark" : "bookmark-outline"}
                  size={18}
                  color={myRsvp === "interested" ? EVENTS.solid : colors.text}
                />
                <Text
                  style={[
                    s.rsvpSecondaryText,
                    myRsvp === "interested" && { color: EVENTS.solid },
                  ]}
                >
                  Interested
                </Text>
              </Touchable>
            </View>

            {/* Secondary actions */}
            <View style={s.quickRow}>
              <QuickAction icon="calendar" label="Calendar" onPress={() => void addToCalendar()} />
              <QuickAction icon="chatbubble-outline" label="Contact" onPress={() => void contactOrganizer()} />
              <QuickAction glyph={shareIconFor("entity")} label="Share" onPress={() => void shareEvent()} />
            </View>

            {/* Host tools */}
            {isHost ? (
              <Touchable style={s.deleteBtn} onPress={() => void onDelete()} disabled={busy}>
                <Ionicons name="trash-outline" size={16} color="#DC2626" />
                <Text style={s.deleteText}>Delete event</Text>
              </Touchable>
            ) : null}
          </View>
        ) : null}

        {/* Tabs */}
        <View style={s.tabs}>
          {tabs.map((t) => (
            <Touchable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[s.tab, tab === t.id && s.tabOn]}
            >
              <Text style={[s.tabText, tab === t.id && s.tabTextOn]}>{t.label}</Text>
            </Touchable>
          ))}
        </View>

        {tab === "about" ? (
          <>
            <Overview event={event} isHost={isHost} online={online} place={place} />
            {/* Organizer was a tab; it is a trust signal, so it reads here where
                someone is actually deciding whether to attend. */}
            <Organizer
              event={event}
              isHost={isHost}
              online={online}
              onContact={() => void contactOrganizer()}
            />
            {/* Gallery was a tab that only appeared when photos existed. As a strip
                it is context for the event rather than a destination, and its
                absence no longer changes the navigation. */}
            <GalleryStrip gallery={gallery} />
          </>
        ) : null}

        {tab === "people" ? (
          <View style={s.panel}>
            <Text style={s.panelTitle}>Who's coming</Text>
            <Text style={s.panelSub}>
              {attendeeTotal > 0
                ? `${attendeeTotal} registered${isHost ? " · host view" : ""}`
                : "No registrations yet"}
            </Text>
            {/* A visitor cannot read event_attendees (RLS restricts the rows to the
                host), so instead of an empty list they get the count and an honest
                statement of it. Previously non-hosts had no People tab at all, which
                meant no social proof anywhere — the thing that actually drives an
                RSVP decision. */}
            {!isHost ? (
              attendeeTotal > 0 ? (
                <View style={s.socialProof}>
                  <Ionicons name="people" size={18} color={EVENTS.solid} />
                  <Text style={s.socialProofText}>
                    {attendeeTotal} {attendeeTotal === 1 ? "person is" : "people are"} going
                    {event.seatsLeft ? ` · ${event.seatsLeft} seats left` : ""}
                  </Text>
                </View>
              ) : (
                <View style={s.peopleEmpty}>
                  <Ionicons name="people-outline" size={28} color={colors.muted} />
                  <Text style={s.peopleEmptyText}>
                    Be the first to register for this event.
                  </Text>
                </View>
              )
            ) : attendees.length > 0 ? (
              attendees.map((a) => (
                <View key={a.userId} style={s.personRow}>
                  <Avatar name={a.name} uri={a.avatarUrl} size={40} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.personName} numberOfLines={1}>
                      {a.name}
                    </Text>
                    <Text style={s.personMeta} numberOfLines={1}>
                      {[a.company, a.city].filter(Boolean).join(" · ") || a.status}
                    </Text>
                  </View>
                  <View
                    style={[
                      s.statusPill,
                      a.status === "going" ? s.statusGoing : s.statusInterest,
                    ]}
                  >
                    <Text
                      style={[
                        s.statusPillText,
                        a.status === "going" ? { color: EVENTS.text } : { color: "#7C3AED" },
                      ]}
                    >
                      {a.status === "going" ? "Going" : "Interested"}
                    </Text>
                  </View>
                </View>
              ))
            ) : (
              <View style={s.peopleEmpty}>
                <Ionicons name="people-outline" size={28} color={colors.muted} />
                <Text style={s.peopleEmptyText}>
                  No registrations yet — share the event to fill seats.
                </Text>
              </View>
            )}
          </View>
        ) : null}


      </Animated.ScrollView>

      <GlassHeader
        title="Event"
        subtitle={cd.headline}
        icon={CalendarDays}
        tint="emerald"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            icon={shareIconFor("entity")}
            onPress={() => void shareEvent()}
            label="Share event"
          />
        }
      />

      {/* Sticky bottom RSVP */}
      {!suspended ? (
        <View style={[s.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.stickyPrice}>{free ? "Free" : event.price}</Text>
            <Text style={s.stickyMeta} numberOfLines={1}>
              {cd.status === "upcoming" ? `${cd.label} left · ` : cd.status === "live" ? "Live now · " : ""}
              {formatEventWhen(event)}
            </Text>
          </View>
          <Touchable
            style={[s.stickyCta, myRsvp === "going" && s.stickyCtaOn]}
            onPress={() => void rsvp("going")}
            disabled={busy}
          >
            <Text style={s.stickyCtaText}>
              {myRsvp === "going" ? "You’re going" : "RSVP"}
            </Text>
          </Touchable>
        </View>
      ) : null}
    </View>
  );
}

/* ── Live countdown grid (self-contained 1s tick) ─────────────────────────── */

function CountdownBlock({ startsAt }: { startsAt?: string }) {
  const s = useStyles();
  const [tick, setTick] = useState(Date.now());
  const cd = getEventCountdown(startsAt, tick);

  useEffect(() => {
    if (cd.status !== "upcoming") return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [cd.status]);

  if (cd.status === "live") {
    return (
      <View style={[s.cdBar, s.cdLive]}>
        <View style={s.cdLiveDot} />
        <View style={{ minWidth: 0 }}>
          <Text style={s.cdLiveEyebrow}>LIVE</Text>
          <Text style={s.cdLiveText}>Happening now</Text>
        </View>
      </View>
    );
  }

  if (cd.status === "ended" || cd.status === "tba") {
    return (
      <View style={s.cdBar}>
        <Ionicons name="time-outline" size={18} color="#94A3B8" />
        <View style={{ minWidth: 0 }}>
          <Text style={s.cdMutedEyebrow}>COUNTDOWN</Text>
          <Text style={s.cdMutedText}>
            {cd.status === "ended" ? "This event has ended" : "Date to be announced"}
          </Text>
        </View>
      </View>
    );
  }

  const units = [
    { k: "Days", v: cd.days },
    { k: "Hours", v: cd.hours },
    { k: "Mins", v: cd.minutes },
    { k: "Secs", v: cd.seconds },
  ];

  return (
    <View style={s.cdGridWrap}>
      <View style={s.cdHead}>
        <Text style={s.cdHeadEyebrow}>TIME REMAINING</Text>
        <Text style={s.cdHeadline}>{cd.headline}</Text>
      </View>
      <View style={s.cdGrid}>
        {units.map((u) => (
          <View key={u.k} style={s.cdCell}>
            <Text style={s.cdNum}>{String(u.v).padStart(2, "0")}</Text>
            <Text style={s.cdUnit}>{u.k}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/* ── Overview tab ─────────────────────────────────────────────────────────── */

function Overview({
  event,
  isHost,
  online,
  place,
}: {
  event: UbEvent;
  isHost: boolean;
  online: boolean;
  place: string;
}) {
  const s = useStyles();
  const gallery = event.gallery ?? [];

  const details: { icon: keyof typeof Ionicons.glyphMap; k: string; v: string }[] = [
    { icon: "calendar-outline", k: "Date & time", v: formatEventWhen(event) },
    {
      icon: online ? "globe-outline" : "location-outline",
      k: online ? "Online" : "Venue",
      v: online ? "Link shared after registration" : event.venue || event.city || "TBA",
    },
    {
      icon: "people-outline",
      k: "Attendance",
      v: `${event.attendees || "0"} going${event.seatsLeft ? ` · ${event.seatsLeft} seats left` : ""}${event.capacity ? ` · cap ${event.capacity}` : ""}`,
    },
    {
      icon: "ticket-outline",
      k: "Ticket",
      v: `${event.price || "Free"}${event.category ? ` · ${event.category}` : ""}`,
    },
    { icon: "business-outline", k: "Organizer", v: isHost ? `${event.host} (you)` : event.host },
    {
      icon: "time-outline",
      k: "Status",
      v:
        event.adminStatus && event.adminStatus !== "active"
          ? event.adminStatus
          : "Open for registration",
    },
  ];

  return (
    <View style={{ gap: 10 }}>
      <View style={s.panel}>
        <Text style={s.panelTitle}>About this event</Text>
        <Text style={s.panelBody}>
          {event.about ||
            (isHost
              ? "Add a description via the web dashboard so attendees know what to expect."
              : "No description yet.")}
        </Text>
      </View>

      {gallery.length > 0 ? (
        <View style={s.panel}>
          <Text style={s.panelTitle}>Photos</Text>
          <Text style={s.panelSub}>From the host</Text>
          <View style={s.photoGrid}>
            {gallery.slice(0, 6).map((g, i) => (
              <Image
                key={`${g.url}-${i}`}
                source={{ uri: g.url }}
                style={s.photoImg}
                contentFit="cover"
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={s.panel}>
        <Text style={s.panelTitle}>Details</Text>
        <View style={s.detailList}>
          {details.map((d) => (
            <View key={d.k} style={s.detailRow}>
              <View style={s.detailIcon}>
                <Ionicons name={d.icon} size={16} color={EVENTS.solid} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.detailKey}>{d.k}</Text>
                <Text style={s.detailVal}>{d.v}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <OrgBlock title="Sponsors" rows={event.sponsors} isHost={isHost} />
      <OrgBlock title="Partners" rows={event.partners} isHost={isHost} />
    </View>
  );
}

function OrgBlock({
  title,
  rows,
  isHost,
}: {
  title: string;
  rows: UbEvent["sponsors"];
  isHost: boolean;
}) {
  const s = useStyles();
  if (rows.length === 0 && !isHost) return null;
  return (
    <View style={s.panel}>
      <Text style={s.panelTitle}>{title}</Text>
      {rows.length === 0 ? (
        <Text style={s.panelSub}>
          {isHost ? `Add ${title.toLowerCase()} from the web dashboard.` : `No ${title.toLowerCase()} listed yet.`}
        </Text>
      ) : (
        <View style={{ marginTop: 10, gap: 8 }}>
          {rows.map((p, i) => (
            <Touchable
              key={`${p.name}-${i}`}
              style={s.orgRow}
              onPress={() => p.website && void Linking.openURL(p.website)}
              disabled={!p.website}
            >
              {p.logoUrl ? (
                <Image source={{ uri: p.logoUrl }} style={s.orgLogo} contentFit="contain" />
              ) : (
                <View style={[s.orgLogo, s.orgLogoFallback]}>
                  <Text style={s.orgInitial}>{p.name[0]?.toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.orgName} numberOfLines={1}>{p.name}</Text>
                <Text style={s.orgMeta} numberOfLines={1}>
                  {[p.tier, p.blurb].filter(Boolean).join(" · ") || title.slice(0, -1)}
                </Text>
              </View>
              {p.website ? <Ionicons name="open-outline" size={16} color="#94A3B8" /> : null}
            </Touchable>
          ))}
        </View>
      )}
    </View>
  );
}

/* ── Organizer tab ────────────────────────────────────────────────────────── */

/**
 * Event photos as a horizontal strip inside About.
 *
 * Was a whole tab that only existed when the event had photos, so its presence
 * changed the navigation. Renders nothing when empty — a section can be absent
 * without the user noticing, which is not true of a tab.
 *
 * Horizontal rather than the old wrapping grid: it sits mid-scroll among other
 * sections, and a grid there would push everything below it off the screen.
 */
function GalleryStrip({ gallery }: { gallery: { url: string }[] }) {
  const s = useStyles();
  if (!gallery.length) return null;
  return (
    <View style={s.panel}>
      <Text style={s.panelTitle}>Photos</Text>
      <Text style={s.panelSub}>
        {gallery.length} photo{gallery.length === 1 ? "" : "s"} from the host
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.stripRow}
      >
        {gallery.map((g, i) => (
          <Image
            key={`${g.url}-${i}`}
            source={{ uri: g.url }}
            style={s.stripImg}
            contentFit="cover"
          />
        ))}
      </ScrollView>
    </View>
  );
}

function Organizer({
  event,
  isHost,
  online,
  onContact,
}: {
  event: UbEvent;
  isHost: boolean;
  online: boolean;
  onContact: () => void;
}) {
  const s = useStyles();
  const cards = [
    { label: "Registrations", value: event.attendees || "0" },
    { label: "Price", value: event.price || "Free" },
    { label: "Capacity", value: event.capacity || "—" },
    { label: "Format", value: event.mode },
    { label: "City", value: event.city || (online ? "Online" : "—") },
    { label: "Category", value: event.category || "Event" },
  ];
  return (
    <View style={{ gap: 10 }}>
      <View style={s.panel}>
        <View style={s.hostRow}>
          {event.logoUrl ? (
            <Image source={{ uri: event.logoUrl }} style={s.hostLogo} contentFit="cover" />
          ) : (
            <Avatar name={event.host} size={52} />
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.hostName} numberOfLines={1}>
              {event.host}
              {isHost ? " (you)" : ""}
            </Text>
            <Text style={s.hostMeta}>Event organizer · Unikbiz</Text>
          </View>
          {!isHost ? (
            <Touchable style={s.messageBtn} onPress={onContact}>
              <Ionicons name="chatbubble-outline" size={16} color={EVENTS.solid} />
            </Touchable>
          ) : null}
        </View>
      </View>

      <View style={s.statGrid}>
        {cards.map((c) => (
          <View key={c.label} style={s.statCard}>
            <Text style={s.statLabel}>{c.label}</Text>
            <Text style={s.statValue} numberOfLines={1}>{c.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/* ── Small pieces ─────────────────────────────────────────────────────────── */

function Fact({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  const s = useStyles();
  return (
    <View style={s.fact}>
      <View style={s.factHead}>
        <Ionicons name={icon} size={13} color={EVENTS.solid} />
        <Text style={s.factLabel}>{label}</Text>
      </View>
      <Text style={s.factValue} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

/** Accepts an Ionicons name or a reicon component (see components/ui/share-icon). */
function QuickAction({
  icon,
  glyph: Glyph,
  label,
  onPress,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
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
      {Glyph ? (
        <Glyph size={17} color={colors.text} weight="Outline" />
      ) : icon ? (
        <Ionicons name={icon} size={17} color={colors.text} />
      ) : null}
      <Text style={s.quickActionText}>{label}</Text>
    </Touchable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  centered: { alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  loadingText: { color: colors.muted, fontWeight: "600", marginTop: 8 },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: colors.text },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: EVENTS.solid,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800" },

  hero: {
    minHeight: 230,
    backgroundColor: EVENTS.solid,
    justifyContent: "flex-end",
  },
  heroInner: { padding: 16, paddingTop: 52 },
  heroBadges: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  heroLogo: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.15)",
  },
  dateBadgeLg: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  dateDayLg: { fontSize: 18, fontWeight: "900", color: EVENTS.solid },
  dateMonthLg: {
    fontSize: 10,
    fontWeight: "800",
    color: EVENTS.text,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  heroChipCol: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  chipSolid: { backgroundColor: "rgba(255,255,255,0.92)" },
  chipLive: { backgroundColor: "rgba(239,68,68,0.95)" },
  chipGoing: { backgroundColor: "rgba(16,185,129,0.95)" },
  chipText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  heroTitle: {
    marginTop: 14,
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: -0.5,
    lineHeight: 30,
  },
  heroHostRow: { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 7 },
  heroHost: { flex: 1, color: "rgba(255,255,255,0.9)", fontSize: 12.5, fontWeight: "600" },
  heroHostName: { color: "#fff", fontWeight: "800" },
  heroWhen: {
    marginTop: 8,
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "600",
  },

  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    margin: 14,
    marginBottom: 0,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "rgba(220,38,38,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(220,38,38,0.3)",
  },
  bannerTitle: { fontSize: 13, fontWeight: "800", color: "#DC2626" },
  bannerBody: { marginTop: 2, fontSize: 12, fontWeight: "500", color: colors.muted, lineHeight: 17 },

  section: { paddingHorizontal: 14, paddingTop: 14 },

  /* Countdown */
  cdBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cdLive: {
    backgroundColor: "rgba(16,185,129,0.08)",
    borderColor: "rgba(16,185,129,0.3)",
  },
  cdLiveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.green },
  cdLiveEyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6, color: "#059669" },
  cdLiveText: { fontSize: 14, fontWeight: "900", color: colors.text, marginTop: 1 },
  cdMutedEyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6, color: colors.muted },
  cdMutedText: { fontSize: 13, fontWeight: "700", color: colors.muted, marginTop: 1 },
  cdGridWrap: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: EVENTS.soft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: EVENTS.border,
  },
  cdHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    gap: 8,
  },
  cdHeadEyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.6, color: EVENTS.text },
  cdHeadline: { fontSize: 11, fontWeight: "700", color: EVENTS.text, opacity: 0.8, flexShrink: 1 },
  cdGrid: { flexDirection: "row", gap: 8 },
  cdCell: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cdNum: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"],
  },
  cdUnit: {
    marginTop: 3,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
    color: colors.muted,
    textTransform: "uppercase",
  },

  /* Facts */
  factGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  fact: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  factHead: { flexDirection: "row", alignItems: "center", gap: 5 },
  factLabel: { fontSize: 10, fontWeight: "700", color: colors.muted, textTransform: "uppercase", letterSpacing: 0.3 },
  factValue: { marginTop: 5, fontSize: 12.5, fontWeight: "700", color: colors.text, lineHeight: 17 },

  /* Actions */
  actionsWrap: { padding: 14, gap: 10 },
  rsvpRow: { flexDirection: "row", gap: 10 },
  rsvpPrimary: {
    flex: 1.2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: EVENTS.solid,
    paddingVertical: 13,
    borderRadius: 14,
  },
  rsvpPrimaryOn: { backgroundColor: colors.events },
  rsvpPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  rsvpSecondary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.card,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  rsvpSecondaryOn: { backgroundColor: EVENTS.soft, borderColor: EVENTS.border },
  rsvpSecondaryText: { color: colors.text, fontWeight: "800", fontSize: 13.5 },

  quickRow: { flexDirection: "row", gap: 8 },
  quickAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.card,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  quickActionText: { fontSize: 12.5, fontWeight: "700", color: colors.text },

  deleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: "rgba(220,38,38,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(220,38,38,0.25)",
  },
  deleteText: { fontSize: 13, fontWeight: "800", color: "#DC2626" },

  /* Tabs */
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  tabOn: { backgroundColor: EVENTS.soft, borderColor: EVENTS.border },
  tabText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  tabTextOn: { color: EVENTS.solid },

  panel: {
    marginHorizontal: 14,
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  panelTitle: { fontSize: 15, fontWeight: "800", color: colors.text, letterSpacing: -0.2 },
  panelSub: { marginTop: 3, fontSize: 12.5, fontWeight: "600", color: colors.muted },
  panelBody: { marginTop: 10, fontSize: 14, lineHeight: 21, color: colors.muted, fontWeight: "500" },

  photoGrid: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photoImg: { width: "31%", flexGrow: 1, aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: colors.bg },

  detailList: { marginTop: 12, gap: 14 },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
  detailIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: EVENTS.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  detailKey: { fontSize: 11, fontWeight: "600", color: colors.muted },
  detailVal: { marginTop: 2, fontSize: 13.5, fontWeight: "700", color: colors.text, lineHeight: 18 },

  orgRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  orgLogo: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.card },
  orgLogoFallback: { alignItems: "center", justifyContent: "center" },
  orgInitial: { fontWeight: "900", color: EVENTS.solid, fontSize: 16 },
  orgName: { fontSize: 14, fontWeight: "800", color: colors.text },
  orgMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },

  hostRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  hostLogo: { width: 52, height: 52, borderRadius: 14, backgroundColor: EVENTS.soft },
  hostName: { fontSize: 15.5, fontWeight: "800", color: colors.text },
  hostMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },
  messageBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: EVENTS.soft,
    alignItems: "center",
    justifyContent: "center",
  },

  statGrid: {
    marginHorizontal: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statCard: {
    width: "31%",
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  statLabel: { fontSize: 10, fontWeight: "600", color: colors.muted },
  statValue: { marginTop: 4, fontSize: 14, fontWeight: "800", color: colors.text },

  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  personName: { fontSize: 14.5, fontWeight: "800", color: colors.text },
  personMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusGoing: { backgroundColor: EVENTS.soft },
  statusInterest: { backgroundColor: colors.softPurple },
  statusPillText: { fontSize: 11, fontWeight: "800" },
  peopleEmpty: { alignItems: "center", paddingVertical: 28, gap: 8 },
  peopleEmptyText: {
    textAlign: "center",
    color: colors.muted,
    fontSize: 13.5,
    fontWeight: "600",
    lineHeight: 19,
    paddingHorizontal: 16,
  },


  stripRow: { gap: 8, paddingTop: 10, paddingRight: 4 },
  stripImg: {
    width: 132,
    height: 99,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    backgroundColor: colors.card2,
  },
  /** Visitor-facing social proof, in place of a list they cannot read. */
  socialProof: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 13,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: EVENTS.soft,
  },
  socialProofText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700" as const,
    color: colors.text,
  },
  stickyBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    ...({ boxShadow: shadow(0, -4, 12, "#0F172A", 0.08) } as const),
  },
  stickyPrice: { fontSize: 16, fontWeight: "900", color: colors.text },
  stickyMeta: { marginTop: 2, fontSize: 11.5, fontWeight: "600", color: colors.muted },
  stickyCta: {
    backgroundColor: EVENTS.solid,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
  },
  stickyCtaOn: { backgroundColor: colors.events },
  stickyCtaText: { color: "#fff", fontWeight: "900", fontSize: 14 },
}));
