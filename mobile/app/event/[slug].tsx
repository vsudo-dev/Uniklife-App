/**
 * The event page, on a phone.
 *
 * Cover, title, host, when, where, then the one registration card — the order
 * a person asks the questions in. Then who is going, what it is about, the
 * pictures. Hosts get their tools at the bottom, not in the way.
 *
 * Registration is the same rule as the web: if the event sells tickets, the
 * ticket flow IS registration (a free ticket confirms on the spot and the QR
 * is right here); otherwise it is an RSVP. Either way there is one button, and
 * once you are in it says so.
 */
import { eventCheckoutUrl } from "@/lib/enrol";
import { useEnrolCheckout, useOnAppForeground } from "@/lib/use-enrol";
import { EnrolSheet, type EnrolOutcome } from "@/components/enrol/enrol-sheet";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import QRCode from "react-native-qrcode-svg";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { RichText } from "@/components/rich-text";
import { ChatMediaViewer, type ChatMediaItem } from "@/components/chat-media-viewer";
import { GlassHeader, GlassHeaderAction, glassHeaderHeight } from "@/components/glass-header";
import { PhotoField } from "@/components/photo-field";
import { Btn, Touchable } from "@/components/ui/press";
import { shareIconFor } from "@/components/ui/share-icon";
import {
  AppIcon,
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  MapPin,
  MessageSquare,
  Play,
  Ticket,
  Trash2,
  UserMinus,
  Users,
  Video,
} from "@/components/ui/app-icon";
import { ensureDmConversation } from "@/lib/chat";
import { alpha, onColor } from "@/lib/color";
import { confirm, toastError, toastInfo, toastSuccess } from "@/lib/feedback";
import {
  deleteEventRemote,
  eventDateParts,
  fetchEventAttendees,
  fetchEventByKey,
  fetchEventGoingPreview,
  fetchMyEventRsvps,
  formatEventWhen,
  galleryItemKind,
  getEventCountdown,
  removeEventAttendee,
  setEventRsvp,
  updateEventMedia,
  type EventAttendee,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import {
  cancelOrder,
  fetchEventSale,
  fetchMyTickets,
  formatPaise,
  isEventScanner,
  registerForOccurrence,
  registerProblem,
  type EventTicket,
  type PublicOccurrence,
  type PublicTicketType,
} from "@/lib/event-tickets";
import { backOr } from "@/lib/navigation";
import { purgeAfterDelete } from "@/lib/purge";
import { key, update } from "@/lib/query-cache";
import { sharePayload, shareUrls } from "@/lib/share-links";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";
import { LinearGradient } from "expo-linear-gradient";
import { AccentChip, GradientIcon, useVivid } from "@/components/ui/premium";

function whenLabel(iso: string | null): string {
  if (!iso) return "Date to be announced";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date to be announced";
  return d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function googleCalendarUrl(event: UbEvent, place: string): string | null {
  if (!event.startsAt) return null;
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const q = (k: string, v: string) => `${k}=${encodeURIComponent(v)}`;
  return (
    "https://www.google.com/calendar/render?" +
    [q("action", "TEMPLATE"), q("text", event.title), q("dates", `${stamp(start)}/${stamp(end)}`), q("details", (event.about || "").slice(0, 400)), q("location", place)].join("&")
  );
}

type Held = { orderId: string; amount: number; link: string | null; expires?: string };

type Detail = {
  event: UbEvent | null;
  registration: EventRsvpStatus | null;
  attendees: EventAttendee[];
  going: Awaited<ReturnType<typeof fetchEventGoingPreview>>;
  sale: { occurrences: PublicOccurrence[]; ticketTypes: PublicTicketType[] };
  tickets: EventTicket[];
  scanner: boolean;
};

export default function EventDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const coral = useVivid("coral");
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const headerHeight = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const eventKey = slug ? key("event", String(slug), userId) : null;
  const { data: detail, loading, refresh } = useCached<Detail>(
    eventKey,
    async () => {
      const [result, rsvpMap] = await Promise.all([
        fetchEventByKey(String(slug)),
        userId ? fetchMyEventRsvps(userId) : Promise.resolve({} as Record<string, EventRsvpStatus>),
      ]);
      const event = result.event;
      if (!event) return { event: null, registration: null, attendees: [], going: [], sale: { occurrences: [], ticketTypes: [] }, tickets: [], scanner: false };
      const isHost = !!(userId && event.hostId === userId);
      const [attendeesRes, going, sale, tickets, scanner] = await Promise.all([
        isHost ? fetchEventAttendees(event.id) : Promise.resolve({ attendees: [] as EventAttendee[] }),
        fetchEventGoingPreview(event.id),
        fetchEventSale(event.id),
        userId ? fetchMyTickets(event.id) : Promise.resolve([] as EventTicket[]),
        userId ? isEventScanner(event.id) : Promise.resolve(false),
      ]);
      return {
        event,
        registration: rsvpMap[event.id] ?? null,
        attendees: attendeesRes.attendees,
        going,
        sale,
        tickets: tickets.filter((t) => t.state !== "void" && t.occurrenceStatus !== "cancelled"),
        scanner,
      };
    },
    { ttl: 45_000 },
  );

  const event = detail?.event ?? null;
  const registration = detail?.registration ?? null;
  const attendees = detail?.attendees ?? [];
  const goingPreview = detail?.going ?? [];
  const sale = detail?.sale ?? { occurrences: [], ticketTypes: [] };
  const tickets = detail?.tickets ?? [];
  const isScanner = detail?.scanner ?? false;

  const [busy, setBusy] = useState(false);
  const [registerSheet, setRegisterSheet] = useState(false);
  const [held, setHeld] = useState<Held | null>(null);
  const [showTicket, setShowTicket] = useState(false);
  const [viewing, setViewing] = useState<ChatMediaItem | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  /* The list screen answers "Going" from its own cached map — keep it honest. */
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

  const patchDetail = useCallback(
    (fn: (d: Detail) => Detail) => {
      if (!eventKey) return;
      update<Detail | undefined>(eventKey, (current) => (current ? fn(current) : current));
    },
    [eventKey],
  );

  const bumpGoing = useCallback(
    (delta: number, next: EventRsvpStatus | null) => {
      if (!event) return;
      patchDetail((d) => ({
        ...d,
        registration: next,
        event: d.event
          ? {
              ...d.event,
              attendeeCount: Math.max(0, (d.event.attendeeCount || 0) + delta),
              attendees: Math.max(0, (d.event.attendeeCount || 0) + delta).toLocaleString("en-IN"),
            }
          : d.event,
      }));
      syncScheduleCache(event.id, next);
    },
    [event, patchDetail, syncScheduleCache],
  );

  /* ── Registration ────────────────────────────────────────────────────── */

  const openDates = useMemo(() => sale.occurrences.filter((o) => o.status !== "cancelled"), [sale.occurrences]);
  const ticketed = sale.ticketTypes.length > 0 && openDates.length > 0;
  const [occId, setOccId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [qty, setQty] = useState(1);
  useEffect(() => {
    const next = openDates.find((o) => new Date(o.startsAt).getTime() > Date.now()) ?? openDates[0];
    if (next) setOccId((cur) => cur || next.id);
    if (sale.ticketTypes[0]) setTypeId((cur) => cur || sale.ticketTypes[0].id);
  }, [openDates, sale.ticketTypes]);
  const type = sale.ticketTypes.find((t) => t.id === typeId);
  const { enrol: openCheckout } = useEnrolCheckout(async () => {
    await refresh();
  });
  useOnAppForeground(() => void refresh());

  /* `quiet`: called from the register sheet, which shows the outcome itself. */
  async function registerWithTicket(quiet = false): Promise<EnrolOutcome> {
    if (!event) return { kind: "handoff" };
    if (!userId) {
      if (!quiet) toastInfo("Sign in required", "Sign in to register for this event.");
      return { kind: "error", message: "Sign in to register for this event." };
    }
    if (!occId || !typeId) return { kind: "error", message: "Pick a date and ticket first." };
    /* Paid tickets: web checkout in the system browser (no gateway SDK in the
       app). The return deep link lands on /enrol-return, then back here. */
    if (type && type.priceAmount > 0) {
      setBusy(true);
      try {
        await openCheckout({ url: eventCheckoutUrl({ ticketTypeId: typeId, qty, occurrenceId: occId, eventSlug: String(slug) }) });
      } finally {
        setBusy(false);
      }
      return { kind: "handoff" };
    }
    setBusy(true);
    const res = await registerForOccurrence({ occurrenceId: occId, ticketTypeId: typeId, quantity: qty });
    setBusy(false);
    if (!res.ok) {
      const message = registerProblem(res.reason, res);
      if (!quiet) toastError("Could not register", message);
      return { kind: "error", message };
    }
    if (res.state === "confirmed") {
      if (registration !== "going") bumpGoing(1, "going");
      setHeld(null);
      setShowTicket(true);
      if (!quiet) toastSuccess("You're in", "Your ticket is ready below.");
      await refresh();
      return { kind: "done" };
    }
    setHeld({ orderId: res.orderId, amount: res.amountTotal, link: type?.paymentLinkUrl ?? null, expires: res.holdExpiresAt });
    return { kind: "handoff" };
  }

  async function registerRsvp(quiet = false): Promise<EnrolOutcome> {
    if (!event) return { kind: "handoff" };
    if (!userId) {
      if (!quiet) toastInfo("Sign in required", "Sign in to register for this event.");
      return { kind: "error", message: "Sign in to register for this event." };
    }
    setBusy(true);
    const res = await setEventRsvp(event.id, "going");
    setBusy(false);
    if (res.error) {
      if (!quiet) toastError("Could not register", res.error);
      return { kind: "error", message: res.error };
    }
    bumpGoing(registration === "going" ? 0 : 1, "going");
    if (!quiet) toastSuccess("You're in");
    return { kind: "done" };
  }

  async function cancelRegistration() {
    if (!event) return;
    const ticket = tickets.find((t) => t.orderId);
    const ok = await confirm({
      title: "Cancel your registration?",
      message: ticket
        ? "Your ticket stops working and your place goes back to the room. You can register again if there is space."
        : "This event leaves your schedule. You can register again any time.",
      confirmLabel: "Cancel registration",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    if (ticket?.orderId) {
      const res = await cancelOrder(ticket.orderId);
      setBusy(false);
      if (res.error) return toastError("Could not cancel", res.error === "not_authorised" ? "Contact the host to cancel a paid ticket." : res.error);
    } else if (tickets.length) {
      setBusy(false);
      return toastInfo("Contact the host", "They can cancel this registration for you.");
    } else {
      const res = await setEventRsvp(event.id, null);
      setBusy(false);
      if (res.error) return toastError("Could not cancel", res.error);
    }
    bumpGoing(-1, null);
    setShowTicket(false);
    toastInfo("Registration cancelled");
    await refresh();
  }

  /* ── Host / share / calendar ─────────────────────────────────────────── */

  async function removeAttendee(a: EventAttendee) {
    if (!event) return;
    const ok = await confirm({
      title: `Remove ${a.name}?`,
      message: "They lose their place and this event leaves their schedule.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const res = await removeEventAttendee(event.id, a.userId);
    setBusy(false);
    if (res.error) return toastError("Could not remove them", res.error);
    patchDetail((d) => ({
      ...d,
      attendees: d.attendees.filter((r) => r.userId !== a.userId),
      event: d.event && a.status === "going" ? { ...d.event, attendeeCount: Math.max(0, (d.event.attendeeCount || 0) - 1) } : d.event,
    }));
    toastSuccess("Removed");
  }

  async function shareEvent() {
    if (!event) return;
    try {
      await Share.share(
        sharePayload({
          title: event.title,
          lines: [event.title, formatEventWhen(event), event.host ? `Hosted by ${event.host}` : null],
          url: shareUrls.event(event.slug || event.id),
        }),
      );
    } catch {
      /* cancelled */
    }
  }

  async function addToCalendar() {
    if (!event) return;
    const place = event.mode === "Online" ? "Online" : [event.venue, event.city].filter(Boolean).join(", ");
    const url = googleCalendarUrl(event, place);
    if (!url) return toastInfo("No date set", "This event does not have a start time yet.");
    try {
      await Linking.openURL(url);
    } catch {
      toastError("Could not open calendar");
    }
  }

  async function contactHost() {
    if (!event) return;
    if (!userId) return toastInfo("Sign in required", "Sign in to message the host.");
    if (!event.hostId || !/^[0-9a-f-]{36}$/i.test(event.hostId)) return toastInfo("Host unavailable");
    setBusy(true);
    const res = await ensureDmConversation(event.hostId);
    setBusy(false);
    if (res.error || !res.conversationId) return toastError("Could not open chat", res.error);
    router.push(`/chat/${res.conversationId}` as never);
  }

  async function deleteEvent() {
    if (!event) return;
    const ok = await confirm({ title: "Delete this event?", message: "It disappears for members and registrations stop applying.", confirmLabel: "Delete event", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    const res = await deleteEventRemote(event.id);
    setBusy(false);
    if (res.error) return toastError("Could not delete", res.error);
    purgeAfterDelete("event");
    toastSuccess("Event deleted");
    backOr("/events");
  }

  /* ── Render ──────────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: headerHeight }]}>
          <ActivityIndicator color={colors.events} size="large" />
        </View>
        <GlassHeader title="Event" back />
      </View>
    );
  }

  if (!event) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: headerHeight }]}>
          <Text style={s.notFoundTitle}>Event not found</Text>
          <Text style={s.notFoundCopy}>It may have been removed or is no longer available.</Text>
          <Btn label="Browse events" variant="tonal" onPress={() => backOr("/events")} style={{ marginTop: 16 }} />
        </View>
        <GlassHeader title="Event" back />
      </View>
    );
  }

  const countdown = getEventCountdown(event.startsAt, now);
  const online = event.mode === "Online";
  const isHost = !!(userId && event.hostId && userId === event.hostId);
  const suspended = event.adminStatus === "suspended" || event.adminStatus === "rejected";
  const ended = countdown.status === "ended";
  const parts = eventDateParts(event);
  const goingCount = Math.max(event.attendeeCount ?? 0, 0);
  const hasTicket = tickets.length > 0;
  const isIn = hasTicket || (!ticketed && registration === "going");
  const weekday = event.startsAt ? new Date(event.startsAt).toLocaleDateString("en-IN", { weekday: "long" }) : "";
  const canRegister = !suspended && !ended && !isIn;
  const goingNames = goingPreview.slice(0, 2).map((g) => g.name.split(" ")[0]);
  const goingLine =
    goingCount === 0 ? "" : goingNames.length === 0 ? `${goingCount} going` : goingCount > goingNames.length ? `${goingNames.join(", ")} and ${goingCount - goingNames.length} other${goingCount - goingNames.length === 1 ? "" : "s"}` : goingNames.join(" and ");

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: headerHeight + 6, paddingBottom: (canRegister ? 96 : 32) + insets.bottom }}
      >
        <Animated.View entering={FadeIn.duration(300)} style={s.cover}>
          {event.coverUrl ? (
            <Image source={{ uri: event.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient colors={coral} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.coverFallback}>
              <Text style={s.coverDay}>{parts.day}</Text>
              <Text style={s.coverMonth}>{parts.month}</Text>
            </LinearGradient>
          )}
          <LinearGradient
            pointerEvents="none"
            colors={["rgba(0,0,0,0.25)", "rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]}
            locations={[0, 0.4, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.coverTop}>
            {countdown.status === "live" ? <AccentChip label="Live now" tone="coral" icon="radio" solid /> : <View />}
            {event.coverUrl ? (
              <View style={s.coverBadge}>
                <Text style={s.coverBadgeDay}>{parts.day}</Text>
                <Text style={s.coverBadgeMonth}>{parts.month}</Text>
              </View>
            ) : null}
          </View>
          <View style={s.coverChips}>
            {event.category ? <AccentChip label={event.category} tone="violet" solid /> : null}
            <AccentChip label={online ? "Online" : "In person"} tone="blue" icon={online ? "videocam" : "location"} solid />
            {countdown.status !== "live" && countdown.status !== "ended" && countdown.headline ? (
              <AccentChip label={countdown.headline} tone="amber" icon="time" solid />
            ) : null}
          </View>
        </Animated.View>

        <View style={s.body}>
          <Text style={s.title}>{event.title}</Text>

          <View style={s.hostRow}>
            <Avatar name={event.host} uri={event.logoUrl} size={30} rounded={!!event.logoUrl} />
            <Text style={s.hostText} numberOfLines={1}>
              Hosted by <Text style={s.hostStrong}>{event.host}</Text>
              {isHost ? " (you)" : ""}
            </Text>
            {!isHost && event.hostId ? (
              <Touchable onPress={() => void contactHost()} hitSlop={8} style={s.hostMsg} accessibilityLabel="Message the host">
                <MessageSquare size={17} color={colors.events} strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>

          {suspended ? (
            <View style={s.alert}>
              <AlertCircle size={18} color={colors.danger} strokeWidth={2} />
              <View style={{ flex: 1 }}>
                <Text style={s.alertTitle}>{event.adminStatus === "rejected" ? "Not approved" : "Suspended"}</Text>
                <Text style={s.alertBody}>{event.adminNote || "Hidden from members while it is reviewed."}</Text>
              </View>
            </View>
          ) : null}

          <View style={s.facts}>
            <View style={s.fact}>
              <LinearGradient colors={coral} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.dateSquare}>
                <Text style={s.dateMonth}>{parts.month || "TBA"}</Text>
                <Text style={s.dateDay}>{parts.day}</Text>
              </LinearGradient>
              <View style={s.factCopy}>
                <Text style={s.factTitle}>
                  {weekday ? `${weekday}, ` : ""}
                  {parts.day !== "—" ? `${parts.day} ${parts.month}` : "Date to be announced"}
                </Text>
                <Text style={s.factSub}>{event.time ? `${event.time}${event.timezone ? ` ${event.timezone}` : ""}` : "Time to be announced"}</Text>
              </View>
            </View>
            <View style={s.factDivider} />
            <View style={s.fact}>
              <GradientIcon name={online ? "videocam" : "location"} tone="blue" size={48} />
              <View style={s.factCopy}>
                <Text style={s.factTitle}>{online ? "Online event" : event.venue || event.city || "Venue to be announced"}</Text>
                <Text style={s.factSub}>{online ? "The joining link is on your ticket once you register." : event.venue && event.city ? event.city : event.category || ""}</Text>
              </View>
            </View>
          </View>

          {!suspended ? (
            <RegisterCard
              ended={ended}
              isIn={isIn}
              busy={busy}
              ticketed={ticketed}
              held={held}
              tickets={tickets}
              showTicket={showTicket}
              onToggleTicket={() => setShowTicket((v) => !v)}
              openDates={openDates}
              types={sale.ticketTypes}
              occId={occId}
              typeId={typeId}
              qty={qty}
              onOcc={setOccId}
              onType={setTypeId}
              onQty={setQty}
              onRegister={() => setRegisterSheet(true)}
              onCancel={() => void cancelRegistration()}
              onReleaseHold={async () => {
                if (!held) return;
                const r = await cancelOrder(held.orderId);
                if (r.error) return toastError("Could not cancel", r.error);
                setHeld(null);
                toastInfo("Hold released");
              }}
              onCalendar={() => void addToCalendar()}
            />
          ) : null}

          {goingCount > 0 ? (
            <View style={s.card}>
              <Text style={s.eyebrow}>{goingCount.toLocaleString("en-IN")} going</Text>
              <View style={s.goingRow}>
                {goingPreview.length > 0 ? (
                  <View style={s.faces}>
                    {goingPreview.slice(0, 6).map((g) => (
                      <View key={g.userId} style={s.face}>
                        <Avatar name={g.name} uri={g.avatarUrl} size={28} />
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={s.goingLine}>{goingLine}</Text>
              </View>
            </View>
          ) : null}

          <View style={s.section}>
            <Text style={s.sectionTitle}>About</Text>
            {event.about ? (
              <RichText text={event.about} />
            ) : (
              <Text style={s.about}>
                {isHost
                  ? "Add a description from Manage on the web so people know what to expect."
                  : "No description yet."}
              </Text>
            )}
          </View>

          {event.gallery.length > 0 ? (
            <View style={s.section}>
              <Text style={s.sectionTitle}>Photos & videos</Text>
              <View style={s.grid}>
                {event.gallery.map((item, i) => {
                  const video = galleryItemKind(item) === "video";
                  const preview = item.thumb || (!video ? item.url : undefined);
                  return (
                    <Touchable
                      key={`${item.url}-${i}`}
                      style={s.gridItem}
                      haptics="selection"
                      accessibilityLabel={item.label || (video ? "Play video" : "Open photo")}
                      onPress={() => {
                        if (video) void Linking.openURL(item.url);
                        else setViewing({ url: item.url, isImage: true, name: item.label });
                      }}
                    >
                      {preview ? (
                        <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : (
                        <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(colors.events, 0.25) }]} />
                      )}
                      {video ? (
                        <View style={s.play}>
                          <Play size={16} color="#fff" strokeWidth={2.2} />
                        </View>
                      ) : null}
                    </Touchable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={s.links}>
            <Touchable onPress={() => void shareEvent()} style={s.link} haptics="selection">
              <Text style={s.linkText}>Share</Text>
            </Touchable>
            <Touchable onPress={() => void addToCalendar()} style={s.link} haptics="selection">
              <Text style={s.linkText}>Add to calendar</Text>
            </Touchable>
          </View>

          {isScanner ? (
            <Touchable style={s.scanBtn} onPress={() => router.push("/events/scan" as never)} haptics="medium">
              <AppIcon name="qr-code-outline" size={18} color={onColor(colors.events)} strokeWidth={2} />
              <Text style={s.scanBtnText}>Scan tickets at the door</Text>
            </Touchable>
          ) : null}

          {isHost ? (
            <View style={s.section}>
              <Text style={s.sectionTitle}>Guests · {attendees.length}</Text>
              {attendees.length === 0 ? (
                <Text style={s.about}>Nobody yet. Share the event to start filling the room.</Text>
              ) : (
                <View style={s.card}>
                  {attendees.map((a, i) => (
                    <View key={a.userId}>
                      <View style={s.guestRow}>
                        <Avatar name={a.name} uri={a.avatarUrl} size={38} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={s.guestName} numberOfLines={1}>{a.name}</Text>
                          <Text style={s.guestMeta} numberOfLines={1}>{[a.company, a.city].filter(Boolean).join(" · ") || "Member"}</Text>
                        </View>
                        <View style={[s.pill, a.status !== "going" && s.pillMuted]}>
                          <Text style={[s.pillText, a.status !== "going" && s.pillTextMuted]}>{a.status === "going" ? "Going" : "Interested"}</Text>
                        </View>
                        <Touchable onPress={() => void removeAttendee(a)} disabled={busy} hitSlop={8} accessibilityLabel={`Remove ${a.name}`}>
                          <UserMinus size={16} color={colors.danger} strokeWidth={2} />
                        </Touchable>
                      </View>
                      {i < attendees.length - 1 ? <View style={s.factDivider} /> : null}
                    </View>
                  ))}
                </View>
              )}
              <Text style={s.hint}>Tickets, dates and imports are managed on the web: Admin → Events.</Text>

              <Text style={[s.sectionTitle, { marginTop: 18 }]}>Pictures</Text>
              <View style={s.card}>
                <PhotoField
                  slot="event_cover"
                  kind="cover"
                  label="Cover"
                  url={event.coverUrl}
                  onChange={(url) => {
                    patchDetail((d) => ({ ...d, event: d.event ? { ...d.event, coverUrl: url } : d.event }));
                    void updateEventMedia(event.id, { coverUrl: url });
                  }}
                />
                <PhotoField
                  slot="event_logo"
                  kind="avatar-rounded"
                  label="Host logo"
                  url={event.logoUrl}
                  name={event.title}
                  onChange={(url) => {
                    patchDetail((d) => ({ ...d, event: d.event ? { ...d.event, logoUrl: url } : d.event }));
                    void updateEventMedia(event.id, { logoUrl: url });
                  }}
                />
              </View>
              <Touchable style={s.deleteBtn} onPress={() => void deleteEvent()} disabled={busy}>
                <Trash2 size={15} color={colors.danger} strokeWidth={2} />
                <Text style={s.deleteText}>Delete event</Text>
              </Touchable>
            </View>
          ) : null}
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title={event.title || "Event"}
        subtitle={countdown.headline}
        scrollY={scrollY}
        back
        actions={<GlassHeaderAction icon={shareIconFor("entity")} onPress={() => void shareEvent()} label="Share event" />}
      />

      {canRegister ? (
        <View style={[s.sticky, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.stickyPrice}>{ticketed && type && type.priceAmount > 0 ? formatPaise(type.priceAmount * qty) : "Free"}</Text>
            <Text style={s.stickyMeta} numberOfLines={1}>{whenLabel(event.startsAt ?? null)}</Text>
          </View>
          <Touchable style={s.stickyBtn} onPress={() => setRegisterSheet(true)} disabled={busy} haptics="medium" accessibilityLabel="Register">
            <LinearGradient colors={coral} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Check size={17} color="#FFFFFF" strokeWidth={2.4} />}
            <Text style={s.stickyBtnText}>{busy ? "Saving…" : "Register"}</Text>
          </Touchable>
        </View>
      ) : null}

      <EnrolSheet
        visible={registerSheet}
        onClose={() => setRegisterSheet(false)}
        item={{
          title: event.title || "Event",
          eyebrow: ticketed && type ? `Ticket · ${type.name}` : "Event",
          coverUrl: event.coverUrl || null,
          icon: "calendar",
          tone: "coral",
          priceLabel:
            ticketed && type && type.priceAmount > 0
              ? `${qty > 1 ? `${qty} × ` : ""}${formatPaise(type.priceAmount * qty)}`
              : qty > 1 && ticketed ? `${qty} × Free` : "Free",
          meta: whenLabel((ticketed ? openDates.find((o) => o.id === occId)?.startsAt : null) ?? event.startsAt ?? null),
          perks: [
            { icon: online ? "videocam" : "location", label: online ? "Joining link on your ticket" : event.venue || event.city || "Venue to be announced" },
            ...(ticketed ? [{ icon: "qr-code" as const, label: "QR ticket to show at the door" }] : []),
            { icon: "calendar-outline", label: "Add it to your calendar in one tap" },
          ],
        }}
        ctaLabel={ticketed && type && type.priceAmount > 0 ? `Continue to payment · ${formatPaise(type.priceAmount * qty)}` : "Confirm registration"}
        paid={!!(ticketed && type && type.priceAmount > 0)}
        run={() => (ticketed ? registerWithTicket(true) : registerRsvp(true))}
        blocked={!userId ? { title: "Sign in required", body: "Sign in to register for this event.", icon: "person-circle" } : null}
        success={{
          title: "You're in!",
          body: ticketed ? "Your ticket is ready on the event page." : "This event is on your schedule.",
          ctaLabel: ticketed ? "View ticket" : "Add to calendar",
          onCta: () => {
            if (ticketed) setShowTicket(true);
            else void addToCalendar();
          },
        }}
      />

      <ChatMediaViewer item={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

/* ── Registration card ─────────────────────────────────────────────────── */

function RegisterCard({
  ended,
  isIn,
  busy,
  ticketed,
  held,
  tickets,
  showTicket,
  onToggleTicket,
  openDates,
  types,
  occId,
  typeId,
  qty,
  onOcc,
  onType,
  onQty,
  onRegister,
  onCancel,
  onReleaseHold,
  onCalendar,
}: {
  ended: boolean;
  isIn: boolean;
  busy: boolean;
  ticketed: boolean;
  held: Held | null;
  tickets: EventTicket[];
  showTicket: boolean;
  onToggleTicket: () => void;
  openDates: PublicOccurrence[];
  types: PublicTicketType[];
  occId: string;
  typeId: string;
  qty: number;
  onOcc: (id: string) => void;
  onType: (id: string) => void;
  onQty: (n: number) => void;
  onRegister: () => void;
  onCancel: () => void;
  onReleaseHold: () => void;
  onCalendar: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const type = types.find((t) => t.id === typeId);
  const first = tickets[0];

  return (
    <View style={[s.card, isIn && s.cardIn]}>
      <Text style={s.eyebrow}>Registration</Text>

      {isIn ? (
        <View style={{ gap: 12 }}>
          <View style={s.inRow}>
            <View style={s.inIcon}>
              <CheckCircle2 size={22} color={colors.events} strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.inTitle}>You&rsquo;re in</Text>
              <Text style={s.inSub}>{first ? `${whenLabel(first.startsAt)}. Show the QR at the door.` : "Your place is saved. See you there."}</Text>
            </View>
          </View>
          {first ? (
            <Btn
              label={showTicket ? "Hide ticket" : tickets.length > 1 ? `Show ${tickets.length} tickets` : "Show ticket"}
              variant="primary"
              block
              icon={(c, sz) => <Ticket size={sz} color={c} strokeWidth={2} />}
              onPress={onToggleTicket}
            />
          ) : null}
          {first && showTicket
            ? tickets.map((t) => (
                <View key={t.ticketId} style={s.ticket}>
                  <View style={s.qrWrap}>
                    <QRCode value={t.qrToken} size={150} backgroundColor="#FFFFFF" color="#000000" />
                    {t.state === "checked_in" ? (
                      <View style={s.qrVeil}>
                        <Text style={s.qrVeilText}>Checked in</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.ticketName}>{t.attendeeName || "Member"}</Text>
                  {t.attendeeBusiness ? <Text style={s.ticketMeta}>{t.attendeeBusiness}</Text> : null}
                  <Text style={s.ticketCode}>{t.ticketCode}</Text>
                  {t.mode === "online" && t.onlineUrl ? (
                    <Touchable onPress={() => void Linking.openURL(t.onlineUrl!)} style={s.joinLink}>
                      <ExternalLink size={14} color={colors.events} strokeWidth={2} />
                      <Text style={s.joinLinkText}>Join link</Text>
                    </Touchable>
                  ) : null}
                </View>
              ))
            : null}
          <View style={s.inActions}>
            <Touchable onPress={onCalendar} haptics="selection" style={s.inAction}>
              <Calendar size={14} color={colors.events} strokeWidth={2} />
              <Text style={s.inActionText}>Add to calendar</Text>
            </Touchable>
            {!ended ? (
              <Touchable onPress={onCancel} disabled={busy} hitSlop={8}>
                <Text style={s.cancelText}>Cancel registration</Text>
              </Touchable>
            ) : null}
          </View>
        </View>
      ) : ended ? (
        <Text style={s.mutedCopy}>This event has ended. Registration is closed.</Text>
      ) : held ? (
        <View style={{ gap: 10 }}>
          <Text style={s.inTitle}>Your seat is held</Text>
          <Text style={s.mutedCopy}>
            {formatPaise(held.amount)}
            {held.expires ? ` · held until ${whenLabel(held.expires)}` : ""}. Pay with the link, then the host confirms it and your ticket appears here.
          </Text>
          {held.link ? (
            <Btn label={`Pay ${formatPaise(held.amount)}`} variant="primary" block icon={(c, sz) => <ExternalLink size={sz} color={c} strokeWidth={2} />} onPress={() => void Linking.openURL(held.link!)} />
          ) : null}
          <Btn label="Cancel" variant="neutral" block onPress={onReleaseHold} />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <Text style={s.mutedCopy}>Welcome! To join the event, please register below.</Text>

          {ticketed && openDates.length > 1 ? (
            <View style={{ gap: 6 }}>
              <Text style={s.fieldLabel}>Date</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {openDates.map((o) => (
                  <Touchable key={o.id} onPress={() => onOcc(o.id)} style={[s.choice, occId === o.id && s.choiceOn]} haptics="selection">
                    <Text style={[s.choiceText, occId === o.id && s.choiceTextOn]}>{whenLabel(o.startsAt)}</Text>
                  </Touchable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {ticketed && types.length > 1 ? (
            <View style={{ gap: 6 }}>
              <Text style={s.fieldLabel}>Ticket</Text>
              {types.map((t) => (
                <Touchable key={t.id} onPress={() => onType(t.id)} style={[s.typeRow, typeId === t.id && s.typeRowOn]} haptics="selection">
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.typeName}>{t.name}</Text>
                    {t.description ? <Text style={s.typeDesc} numberOfLines={2}>{t.description}</Text> : null}
                  </View>
                  <Text style={s.typePrice}>{formatPaise(t.priceAmount)}</Text>
                </Touchable>
              ))}
            </View>
          ) : ticketed && type && type.priceAmount > 0 ? (
            <View style={s.priceLine}>
              <Text style={s.typeName}>{type.name}</Text>
              <Text style={s.typePrice}>
                {formatPaise(type.priceAmount)}
                {type.gstRate > 0 ? <Text style={s.typeDesc}> {type.gstInclusive ? "incl." : "plus"} GST</Text> : null}
              </Text>
            </View>
          ) : null}

          {ticketed && type && type.maxPerOrder > 1 ? (
            <View style={s.qtyRow}>
              <Text style={s.fieldLabel}>How many</Text>
              <View style={s.stepper}>
                <Touchable onPress={() => onQty(Math.max(1, qty - 1))} style={s.step} hitSlop={6} accessibilityLabel="Fewer">
                  <Text style={s.stepText}>−</Text>
                </Touchable>
                <Text style={s.qtyText}>{qty}</Text>
                <Touchable onPress={() => onQty(Math.min(type.maxPerOrder, qty + 1))} style={s.step} hitSlop={6} accessibilityLabel="More">
                  <Text style={s.stepText}>+</Text>
                </Touchable>
              </View>
            </View>
          ) : null}

          <Btn
            label={ticketed && type && type.priceAmount > 0 ? `Register · ${formatPaise(type.priceAmount * qty)}` : "Register"}
            variant="primary"
            block
            loading={busy}
            icon={(c, sz) => <Check size={sz} color={c} strokeWidth={2.4} />}
            onPress={onRegister}
          />
        </View>
      )}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, padding: 28 },
  notFoundTitle: { color: c.text, fontSize: 18, fontWeight: "900" as const },
  notFoundCopy: { marginTop: 6, color: c.muted, fontSize: 14, textAlign: "center" as const },

  cover: {
    marginHorizontal: 12,
    /* 16:9 — the one event-cover ratio shared with the web hero and cards,
       so the single uploaded banner crops identically everywhere. */
    aspectRatio: 16 / 9,
    borderRadius: 28,
    padding: 14,
    justifyContent: "space-between" as const,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
  },
  coverFallback: { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0, alignItems: "center" as const, justifyContent: "center" as const },
  coverTop: { flexDirection: "row" as const, justifyContent: "space-between" as const, alignItems: "flex-start" as const },
  coverChips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
  coverBadge: { width: 56, paddingVertical: 6, borderRadius: 16, alignItems: "center" as const, backgroundColor: "rgba(255,255,255,0.95)" },
  coverBadgeDay: { color: "#0B1626", fontSize: 22, lineHeight: 24, fontWeight: "900" as const },
  coverBadgeMonth: { color: "#F43F5E", fontSize: 10, fontWeight: "900" as const, letterSpacing: 1, textTransform: "uppercase" as const },
  coverDay: { color: "#FFFFFF", fontSize: 64, fontWeight: "900" as const, letterSpacing: -2 },
  coverMonth: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" as const, letterSpacing: 2, textTransform: "uppercase" as const },

  body: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },
  title: { color: c.text, fontSize: 27, lineHeight: 32, fontWeight: "900" as const, letterSpacing: -0.7 },
  hostRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
  hostText: { flex: 1, color: c.muted, fontSize: 14, fontWeight: "600" as const },
  hostStrong: { color: c.text, fontWeight: "800" as const },
  hostMsg: { width: 34, height: 34, borderRadius: 17, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: alpha(c.events, 0.1) },

  alert: { flexDirection: "row" as const, gap: 10, padding: 12, borderRadius: 14, backgroundColor: alpha(c.danger, 0.08), borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(c.danger, 0.3) },
  alertTitle: { color: c.danger, fontSize: 13, fontWeight: "800" as const },
  alertBody: { color: c.muted, fontSize: 12, marginTop: 2, lineHeight: 16 },

  facts: { borderRadius: 20, borderCurve: "continuous" as const, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, shadowColor: "#0B1626", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.06, shadowRadius: 14, elevation: 2 },
  fact: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, padding: 12 },
  factDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginHorizontal: 12 },
  factCopy: { flex: 1, minWidth: 0 },
  factTitle: { color: c.text, fontSize: 15, fontWeight: "800" as const },
  factSub: { color: c.muted3, fontSize: 12.5, marginTop: 2 },
  dateSquare: { width: 48, height: 48, borderRadius: 15, overflow: "hidden" as const },
  dateMonth: { backgroundColor: "rgba(0,0,0,0.12)", color: "#FFFFFF", fontSize: 9, fontWeight: "800" as const, letterSpacing: 1, textAlign: "center" as const, paddingVertical: 2, textTransform: "uppercase" as const },
  dateDay: { flex: 1, color: "#FFFFFF", fontSize: 17, fontWeight: "900" as const, textAlign: "center" as const, textAlignVertical: "center" as const, paddingTop: 3 },
  iconSquare: { width: 48, height: 48, borderRadius: 12, alignItems: "center" as const, justifyContent: "center" as const, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.card },

  card: { padding: 16, borderRadius: 20, borderCurve: "continuous" as const, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, gap: 10, shadowColor: "#0B1626", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.06, shadowRadius: 14, elevation: 2 },
  /* No shadow on the tinted state: Android paints an elevation shadow THROUGH a
     translucent fill, which showed as a grey box inside the green border. */
  cardIn: { borderColor: alpha(c.green, 0.5), borderWidth: 1.5, backgroundColor: alpha(c.green, 0.04), elevation: 0, shadowOpacity: 0 },
  eyebrow: { color: c.muted3, fontSize: 11, fontWeight: "800" as const, letterSpacing: 0.6, textTransform: "uppercase" as const },
  mutedCopy: { color: c.muted, fontSize: 13.5, lineHeight: 19 },
  fieldLabel: { color: c.muted3, fontSize: 11.5, fontWeight: "800" as const },
  choice: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: c.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  choiceOn: { backgroundColor: alpha(c.events, 0.1), borderColor: c.events },
  choiceText: { color: c.muted, fontSize: 12.5, fontWeight: "700" as const },
  choiceTextOn: { color: c.events },
  typeRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, padding: 12, borderRadius: 14, backgroundColor: c.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  typeRowOn: { borderColor: c.events, backgroundColor: alpha(c.events, 0.06) },
  typeName: { color: c.text, fontSize: 14, fontWeight: "800" as const },
  typeDesc: { color: c.muted3, fontSize: 11.5, marginTop: 2 },
  typePrice: { color: c.text, fontSize: 14, fontWeight: "900" as const },
  priceLine: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, padding: 12, borderRadius: 14, backgroundColor: c.card2 },
  qtyRow: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const },
  stepper: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12 },
  step: { width: 32, height: 32, borderRadius: 16, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: c.card2 },
  stepText: { color: c.text, fontSize: 18, fontWeight: "800" as const, lineHeight: 20 },
  qtyText: { color: c.text, fontSize: 15, fontWeight: "900" as const, minWidth: 18, textAlign: "center" as const },

  inRow: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 12 },
  inIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: alpha(c.green, 0.14) },
  inTitle: { color: c.text, fontSize: 17, fontWeight: "900" as const, letterSpacing: -0.3 },
  inSub: { color: c.muted, fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  inActions: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, flexWrap: "wrap" as const, gap: 10 },
  inAction: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
  inActionText: { color: c.events, fontSize: 13, fontWeight: "800" as const },
  cancelText: { color: c.muted3, fontSize: 12.5, fontWeight: "700" as const, textDecorationLine: "underline" as const },
  ticket: { alignItems: "center" as const, gap: 4, padding: 14, borderRadius: 16, backgroundColor: c.card2 },
  qrWrap: { padding: 8, borderRadius: 14, backgroundColor: "#fff", marginBottom: 6 },
  qrVeil: { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: "rgba(255,255,255,0.82)", borderRadius: 14 },
  qrVeilText: { color: "#fff", backgroundColor: "#0B1626", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, fontSize: 11, fontWeight: "900" as const },
  ticketName: { color: c.text, fontSize: 14, fontWeight: "900" as const },
  ticketMeta: { color: c.muted3, fontSize: 12 },
  ticketCode: { color: c.text, fontSize: 13, fontWeight: "900" as const, letterSpacing: 1.2, marginTop: 4 },
  joinLink: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, marginTop: 6 },
  joinLinkText: { color: c.events, fontSize: 13, fontWeight: "800" as const },

  goingRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
  faces: { flexDirection: "row" as const },
  face: { marginLeft: -10, borderRadius: 18, borderWidth: 2.5, borderColor: c.card },
  goingLine: { flex: 1, color: c.muted, fontSize: 13, lineHeight: 17 },

  section: { gap: 8 },
  sectionTitle: { color: c.text, fontSize: 17, fontWeight: "900" as const, letterSpacing: -0.3 },
  about: { color: c.text, fontSize: 14.5, lineHeight: 21 },
  grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
  gridItem: { width: "32%" as const, aspectRatio: 1, borderRadius: 12, overflow: "hidden" as const, backgroundColor: c.card2 },
  play: { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: "rgba(0,0,0,0.25)" },

  links: { flexDirection: "row" as const, gap: 10 },
  link: { flex: 1, minHeight: 44, alignItems: "center" as const, justifyContent: "center" as const, borderRadius: 14, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  linkText: { color: c.text, fontSize: 13.5, fontWeight: "800" as const },

  scanBtn: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 8, minHeight: 46, borderRadius: 14, backgroundColor: c.events },
  scanBtnText: { color: onColor(c.events), fontSize: 14, fontWeight: "900" as const },

  guestRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, paddingVertical: 6 },
  guestName: { color: c.text, fontSize: 13.5, fontWeight: "800" as const },
  guestMeta: { color: c.muted3, fontSize: 11.5 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: alpha(c.events, 0.12) },
  pillMuted: { backgroundColor: c.card2 },
  pillText: { color: c.events, fontSize: 10.5, fontWeight: "800" as const },
  pillTextMuted: { color: c.muted },
  hint: { color: c.muted3, fontSize: 12, lineHeight: 16 },
  deleteBtn: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 6, minHeight: 42, marginTop: 8 },
  deleteText: { color: c.danger, fontSize: 13, fontWeight: "800" as const },

  sticky: {
    position: "absolute" as const,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: c.tabBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    shadowColor: "#0B1626",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 12,
  },
  stickyPrice: { color: c.text, fontSize: 18, fontWeight: "900" as const, letterSpacing: -0.3 },
  stickyMeta: { color: c.muted3, fontSize: 11.5, marginTop: 1 },
  stickyBtn: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 8, minHeight: 50, paddingHorizontal: 26, borderRadius: 16, overflow: "hidden" as const },
  stickyBtnText: { color: "#FFFFFF", fontSize: 15.5, fontWeight: "900" as const },
}));
