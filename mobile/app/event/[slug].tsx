import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import {
  EVENTS,
  eventDateParts,
  fetchEventAttendees,
  fetchEventByKey,
  fetchMyEventRsvps,
  formatEventWhen,
  getEventCountdown,
  setEventRsvp,
  type EventAttendee,
  type EventRsvpStatus,
  type UbEvent,
} from "@/lib/events";
import { useSession } from "@/providers/session-provider";
import { colors } from "@/lib/theme";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo } from "@/lib/feedback";

type Tab = "overview" | "people" | "gallery";

export default function EventDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [event, setEvent] = useState<UbEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [myRsvp, setMyRsvp] = useState<EventRsvpStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    const res = await fetchEventByKey(String(slug));
    setEvent(res.event);
    if (res.event && userId) {
      const map = await fetchMyEventRsvps(userId);
      setMyRsvp(map[res.event.id] ?? null);
      if (userId === res.event.hostId) {
        const att = await fetchEventAttendees(res.event.id);
        setAttendees(att.attendees);
      }
    } else {
      setMyRsvp(null);
      setAttendees([]);
    }
    setLoading(false);
  }, [slug, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live countdown tick
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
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
    // Optimistic attendee count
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
      await Share.share({
        message: `${event.title}\n${formatEventWhen(event)}\nHosted by ${event.host}\nOpen on Unikbiz`,
        title: event.title,
      });
    } catch {
      /* cancelled */
    }
  }

  if (loading) {
    return (
      <View style={[s.page, s.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator color={EVENTS.solid} size="large" />
        <Text style={s.loadingText}>Loading event…</Text>
      </View>
    );
  }

  if (!event) {
    return (
      <View style={[s.page, s.centered, { paddingTop: insets.top }]}>
        <Ionicons name="calendar-outline" size={40} color={colors.muted} />
        <Text style={s.emptyTitle}>Event not found</Text>
        <Pressable onPress={() => router.back()} style={s.primaryBtn}>
          <Text style={s.primaryBtnText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const online = event.mode === "Online";
  const place = online ? "Online event" : event.venue || event.city || "Venue TBA";
  const parts = eventDateParts(event);
  const cd = getEventCountdown(event.startsAt, now);
  const isHost = !!(userId && event.hostId && userId === event.hostId);
  const free = !event.price || /^free$/i.test(event.price);

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      {/* Top bar */}
      <View style={s.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={s.iconBtn}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.topTitle} numberOfLines={1}>
            {event.title}
          </Text>
          <Text style={s.topSub} numberOfLines={1}>
            {cd.headline}
          </Text>
        </View>
        <Pressable onPress={() => void shareEvent()} hitSlop={10} style={s.iconBtn}>
          <Ionicons name="share-outline" size={20} color="#fff" />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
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
                ? ["rgba(8,20,30,0.15)", "rgba(8,20,30,0.88)"]
                : [EVENTS.solid, "#0E7490"]
            }
            style={StyleSheet.absoluteFill}
          />
          <View style={s.heroInner}>
            <View style={s.heroBadges}>
              <View style={s.dateBadgeLg}>
                <Text style={s.dateDayLg}>{parts.day}</Text>
                <Text style={s.dateMonthLg}>{parts.month}</Text>
              </View>
              <View style={s.heroChipCol}>
                {cd.status === "live" ? (
                  <View style={[s.chip, s.chipLive]}>
                    <Text style={s.chipText}>● Live now</Text>
                  </View>
                ) : cd.status === "upcoming" ? (
                  <View style={s.chip}>
                    <Text style={s.chipText}>{cd.label}</Text>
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
            <Text style={s.heroWhen}>{formatEventWhen(event)}</Text>
          </View>
        </View>

        {/* Fact strip */}
        <View style={s.facts}>
          <Fact icon="location-outline" label={place} />
          <Fact icon="people-outline" label={`${event.attendeeCount || 0} going`} />
          <Fact icon="pricetag-outline" label={event.price || "Free"} />
          {event.category ? <Fact icon="grid-outline" label={event.category} /> : null}
        </View>

        {/* RSVP actions */}
        <View style={s.rsvpRow}>
          <Pressable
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
          </Pressable>
          <Pressable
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
          </Pressable>
        </View>

        {/* Tabs */}
        <View style={s.tabs}>
          {(
            [
              { id: "overview" as const, label: "Overview" },
              { id: "people" as const, label: "People" },
              { id: "gallery" as const, label: "Gallery" },
            ] as const
          ).map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[s.tab, tab === t.id && s.tabOn]}
            >
              <Text style={[s.tabText, tab === t.id && s.tabTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === "overview" && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>About</Text>
            <Text style={s.panelBody}>
              {event.about ||
                "Join this Unikbiz event to meet operators, founders and partners in your industry."}
            </Text>

            <Text style={[s.panelTitle, { marginTop: 18 }]}>Host</Text>
            <View style={s.hostRow}>
              {event.logoUrl ? (
                <Image source={{ uri: event.logoUrl }} style={s.hostLogo} contentFit="cover" />
              ) : (
                <Avatar name={event.host} size={48} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.hostName}>{event.host}</Text>
                <Text style={s.hostMeta}>
                  {isHost ? "You are hosting" : "Event organizer"}
                </Text>
              </View>
              {!isHost && (
                <Pressable
                  style={s.messageBtn}
                  onPress={() => router.push("/(tabs)/messages" as never)}
                >
                  <Ionicons name="chatbubble-outline" size={16} color={EVENTS.solid} />
                </Pressable>
              )}
            </View>

            {event.sponsors.length > 0 ? (
              <>
                <Text style={[s.panelTitle, { marginTop: 18 }]}>Sponsors</Text>
                {event.sponsors.map((p) => (
                  <OrgRow key={p.name} name={p.name} tier={p.tier} blurb={p.blurb} logo={p.logoUrl} website={p.website} />
                ))}
              </>
            ) : null}

            {event.partners.length > 0 ? (
              <>
                <Text style={[s.panelTitle, { marginTop: 18 }]}>Partners</Text>
                {event.partners.map((p) => (
                  <OrgRow key={p.name} name={p.name} tier={p.tier} blurb={p.blurb} logo={p.logoUrl} website={p.website} />
                ))}
              </>
            ) : null}
          </View>
        )}

        {tab === "people" && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>
              {isHost ? "Attendees" : "Who’s going"}
            </Text>
            <Text style={s.panelSub}>
              {event.attendeeCount || 0} registered
              {isHost ? " · host view" : " · public count"}
            </Text>
            {isHost && attendees.length > 0 ? (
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
                  {isHost
                    ? "No registrations yet — share the event to fill seats."
                    : "RSVP to join the community at this event."}
                </Text>
              </View>
            )}
          </View>
        )}

        {tab === "gallery" && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>Gallery</Text>
            {event.gallery.length === 0 ? (
              <Text style={s.panelBody}>No gallery images yet.</Text>
            ) : (
              <View style={s.galleryGrid}>
                {event.gallery.map((g, i) => (
                  <Image
                    key={`${g.url}-${i}`}
                    source={{ uri: g.url }}
                    style={s.galleryImg}
                    contentFit="cover"
                  />
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Sticky bottom RSVP */}
      <View style={[s.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.stickyPrice}>{event.price || "Free"}</Text>
          <Text style={s.stickyMeta} numberOfLines={1}>
            {formatEventWhen(event)}
          </Text>
        </View>
        <Pressable
          style={[s.stickyCta, myRsvp === "going" && s.stickyCtaOn]}
          onPress={() => void rsvp("going")}
          disabled={busy}
        >
          <Text style={s.stickyCtaText}>
            {myRsvp === "going" ? "You’re going" : "RSVP"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Fact({ icon, label }: { icon: keyof typeof Ionicons.glyphMap; label: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.fact}>
      <Ionicons name={icon} size={14} color={EVENTS.solid} />
      <Text style={s.factText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function OrgRow({
  name,
  tier,
  blurb,
  logo,
  website,
}: {
  name: string;
  tier?: string;
  blurb?: string;
  logo?: string;
  website?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Pressable
      style={s.orgRow}
      onPress={() => website && void Linking.openURL(website)}
      disabled={!website}
    >
      {logo ? (
        <Image source={{ uri: logo }} style={s.orgLogo} contentFit="contain" />
      ) : (
        <View style={[s.orgLogo, s.orgLogoFallback]}>
          <Text style={s.orgInitial}>{name[0]?.toUpperCase()}</Text>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.orgName}>{name}</Text>
        <Text style={s.orgMeta} numberOfLines={1}>
          {[tier, blurb].filter(Boolean).join(" · ") || "Partner"}
        </Text>
      </View>
      {website ? <Ionicons name="open-outline" size={16} color={colors.muted} /> : null}
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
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

  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: "#0A0A0B",
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  topTitle: { fontSize: 15, fontWeight: "800", color: "#fff", letterSpacing: -0.2 },
  topSub: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "rgba(255,255,255,0.55)",
    marginTop: 1,
  },

  hero: {
    minHeight: 220,
    backgroundColor: EVENTS.solid,
    justifyContent: "flex-end",
  },
  heroInner: { padding: 16, paddingTop: 48 },
  heroBadges: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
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
  heroWhen: {
    marginTop: 8,
    color: "rgba(255,255,255,0.88)",
    fontSize: 13.5,
    fontWeight: "600",
  },

  facts: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    padding: 14,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: EVENTS.soft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    maxWidth: "48%",
  },
  factText: { fontSize: 12, fontWeight: "700", color: EVENTS.text, maxWidth: 140 },

  rsvpRow: {
    flexDirection: "row",
    gap: 10,
    padding: 14,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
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
  rsvpPrimaryOn: { backgroundColor: "#0E7490" },
  rsvpPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  rsvpSecondary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.bg,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  rsvpSecondaryOn: {
    backgroundColor: EVENTS.soft,
    borderColor: EVENTS.border,
  },
  rsvpSecondaryText: { color: colors.text, fontWeight: "800", fontSize: 13.5 },

  tabs: {
    flexDirection: "row",
    backgroundColor: colors.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    marginTop: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
  },
  tabOn: { backgroundColor: EVENTS.soft },
  tabText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  tabTextOn: { color: EVENTS.solid },

  panel: {
    backgroundColor: colors.card,
    padding: 14,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.2,
  },
  panelSub: {
    marginTop: 4,
    fontSize: 12.5,
    fontWeight: "600",
    color: colors.muted,
    marginBottom: 10,
  },
  panelBody: {
    marginTop: 10,
    fontSize: 14.5,
    lineHeight: 22,
    color: colors.muted,
    fontWeight: "500",
  },

  hostRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  hostLogo: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: EVENTS.soft,
  },
  hostName: { fontSize: 15, fontWeight: "800", color: colors.text },
  hostMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },
  messageBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: EVENTS.soft,
    alignItems: "center",
    justifyContent: "center",
  },

  orgRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  orgLogo: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.bg,
  },
  orgLogoFallback: { alignItems: "center", justifyContent: "center" },
  orgInitial: { fontWeight: "900", color: EVENTS.solid, fontSize: 16 },
  orgName: { fontSize: 14, fontWeight: "800", color: colors.text },
  orgMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: colors.muted },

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
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusGoing: { backgroundColor: EVENTS.soft },
  statusInterest: { backgroundColor: colors.softPurple },
  statusPillText: { fontSize: 11, fontWeight: "800" },
  peopleEmpty: {
    alignItems: "center",
    paddingVertical: 28,
    gap: 8,
  },
  peopleEmptyText: {
    textAlign: "center",
    color: colors.muted,
    fontSize: 13.5,
    fontWeight: "600",
    lineHeight: 19,
    paddingHorizontal: 16,
  },

  galleryGrid: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  galleryImg: {
    width: "48%",
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: colors.bg,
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
    ...({
      shadowColor: "#0F172A",
      shadowOpacity: 0.08,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: -4 },
      elevation: 10,
    } as const),
  },
  stickyPrice: { fontSize: 16, fontWeight: "900", color: colors.text },
  stickyMeta: { marginTop: 2, fontSize: 11.5, fontWeight: "600", color: colors.muted },
  stickyCta: {
    backgroundColor: EVENTS.solid,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
  },
  stickyCtaOn: { backgroundColor: "#0E7490" },
  stickyCtaText: { color: "#fff", fontWeight: "900", fontSize: 14 },
}));
