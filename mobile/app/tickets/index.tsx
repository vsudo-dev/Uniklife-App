/**
 * My tickets.
 *
 * A ticket is a physical object that happens to live on a phone, so it is laid
 * out like one: the event's image on top, the QR in the middle where a scanner
 * can find it without being told, and the holder's details underneath.
 *
 * The QR encodes an opaque token and nothing else. The name, mobile, business
 * and ticket ID sit beside it — visible to a human at the door, absent from
 * anything a camera can copy. A QR gets screenshotted and forwarded; putting
 * someone's phone number inside one publishes it.
 */
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import QRCode from "react-native-qrcode-svg";
import { useFocusEffect } from "expo-router";
import Animated, { FadeInUp } from "react-native-reanimated";

import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import { AppIcon, CheckCircle2, Clock, MapPin, Ticket } from "@/components/ui/app-icon";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { fetchMyTickets, type EventTicket } from "@/lib/event-tickets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { AccentChip, GradientHero, GradientIcon, useVivid } from "@/components/ui/premium";

function whenLabel(iso: string | null): string {
  if (!iso) return "Date to be announced";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date to be announced";
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function MyTicketsScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const H = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const [tickets, setTickets] = useState<EventTicket[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const t = await fetchMyTickets();
        if (alive) setTickets(t);
      })();
      return () => {
        alive = false;
      };
    }, [session?.user?.id]),
  );

  return (
    <View style={s.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: H + 8, paddingBottom: 40 + insets.bottom, paddingHorizontal: 16, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {tickets === null ? null : tickets.length === 0 ? (
          <View style={s.empty}>
            <GradientIcon name="ticket" tone="coral" size={64} />
            <Text style={s.emptyTitle}>No tickets yet</Text>
            <Text style={s.emptyBody}>
              When you register for an event, your ticket appears here — ready to be
              scanned at the door.
            </Text>
          </View>
        ) : (
          <>
          <GradientHero tone="coral" style={s.hero}>
            <View style={s.heroRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.heroCount}>{tickets.length}</Text>
                <Text style={s.heroLabel}>{tickets.length === 1 ? "ticket in your wallet" : "tickets in your wallet"}</Text>
              </View>
              <Ticket size={34} color="#FFFFFF" strokeWidth={1.8} />
            </View>
            <Text style={s.heroHint}>Turn up your screen brightness at the door for a first-time scan.</Text>
          </GradientHero>
          {tickets.map((t, i) => (
            <Animated.View key={t.ticketId} entering={FadeInUp.delay(i * 60).duration(320)}>
              <TicketCard ticket={t} />
            </Animated.View>
          ))}
          </>
        )}
      </ScrollView>

      <GlassHeader title="My tickets" />
    </View>
  );
}

function TicketCard({ ticket }: { ticket: EventTicket }) {
  const { colors } = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  // Big enough that a venue scanner reads it first time on a dim screen.
  const qrSize = Math.min(200, Math.round(width * 0.46));

  const used = ticket.state === "checked_in";
  const dead = ticket.state === "void" || ticket.occurrenceStatus === "cancelled";
  const coral = useVivid("coral");
  const start = ticket.startsAt ? new Date(ticket.startsAt) : null;
  const parts =
    start && !Number.isNaN(start.getTime())
      ? { day: String(start.getDate()).padStart(2, "0"), month: start.toLocaleString("en-US", { month: "short" }) }
      : null;

  return (
    <View style={[s.card, dead && s.cardDead]}>
      <View style={s.cover}>
        {ticket.coverUrl ? (
          <Image source={{ uri: ticket.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <LinearGradient colors={coral} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        )}
        <LinearGradient
          pointerEvents="none"
          colors={["rgba(0,0,0,0.3)", "rgba(0,0,0,0)"]}
          style={StyleSheet.absoluteFill}
        />
        <View style={s.coverTop}>
          {dead ? (
            <AccentChip label={ticket.occurrenceStatus === "cancelled" ? "Cancelled" : "Not valid"} tone="coral" solid />
          ) : used ? (
            <AccentChip label="Checked in" tone="mint" icon="checkmark-circle" solid />
          ) : (
            <AccentChip label="Valid ticket" tone="violet" icon="ticket" solid />
          )}
          {parts ? (
            <View style={s.dateBadge}>
              <Text style={s.dateBadgeDay}>{parts.day}</Text>
              <Text style={s.dateBadgeMonth}>{parts.month}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={s.cardBody}>
        <Text style={s.eventTitle} numberOfLines={2}>
          {ticket.eventTitle}
        </Text>

        <View style={s.metaRow}>
          <Clock size={13} color={colors.muted} strokeWidth={2} />
          <Text style={s.metaText}>{whenLabel(ticket.startsAt)}</Text>
        </View>
        {ticket.mode === "online" ? (
          <View style={s.metaRow}>
            <AppIcon name="videocam-outline" size={13} color={colors.muted} />
            <Text style={s.metaText} numberOfLines={1}>
              Online event
            </Text>
          </View>
        ) : ticket.venue || ticket.address ? (
          <View style={s.metaRow}>
            <MapPin size={13} color={colors.muted} strokeWidth={2} />
            <Text style={s.metaText} numberOfLines={1}>
              {ticket.venue || ticket.address}
            </Text>
          </View>
        ) : null}

        {ticket.occurrenceStatus === "moved" ? (
          <View style={s.noticeWarn}>
            <Text style={s.noticeWarnText}>
              This sitting was rescheduled. Check the time above.
            </Text>
          </View>
        ) : null}
        {ticket.occurrenceStatus === "cancelled" ? (
          <View style={s.noticeDead}>
            <Text style={s.noticeDeadText}>This event was cancelled.</Text>
          </View>
        ) : null}
      </View>

      {/* The perforation. Purely visual, but it is what makes the thing read as
          a ticket rather than a card with a barcode on it. */}
      <View style={s.perforation}>
        <View style={[s.notch, s.notchLeft]} />
        <View style={s.dashes} />
        <View style={[s.notch, s.notchRight]} />
      </View>

      <View style={s.stub}>
        <View style={s.qrWrap}>
          {/* Always rendered on white: a QR on a tinted or dark surface is the
              single most common reason a venue scanner has to try twice. */}
          <QRCode value={ticket.qrToken} size={qrSize} backgroundColor="#FFFFFF" color="#000000" />
          {used || dead ? (
            <View style={s.qrVeil}>
              <View style={s.usedBadge}>
                {used ? (
                  <>
                    <CheckCircle2 size={15} color={colors.white} strokeWidth={2.4} />
                    <Text style={s.usedBadgeText}>Checked in</Text>
                  </>
                ) : (
                  <Text style={s.usedBadgeText}>Not valid</Text>
                )}
              </View>
            </View>
          ) : null}
        </View>

        {/* Everything below is rendered from the database, never encoded in the
            QR above. */}
        <View style={s.holder}>
          <Text style={s.holderName} numberOfLines={1}>
            {ticket.attendeeName || "Member"}
          </Text>
          {ticket.attendeeBusiness ? (
            <Text style={s.holderLine} numberOfLines={1}>
              {ticket.attendeeBusiness}
            </Text>
          ) : null}
          {ticket.attendeeMobile ? (
            <Text style={s.holderLine} numberOfLines={1}>
              {ticket.attendeeMobile}
            </Text>
          ) : null}

          <View style={s.codeRow}>
            <Text style={s.codeLabel}>TICKET</Text>
            <Text style={s.codeValue} selectable>
              {ticket.ticketCode}
            </Text>
          </View>
          <Text style={s.codeHint}>
            Show this at the door. Staff can also find you by this number.
          </Text>
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },

  empty: { alignItems: "center", gap: 8, paddingVertical: 64, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 4 },
  emptyBody: { fontSize: 13, lineHeight: 20, color: colors.muted, textAlign: "center" },

  hero: { marginBottom: 2 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  heroCount: { color: "#FFFFFF", fontSize: 34, lineHeight: 38, fontWeight: "900", letterSpacing: -1 },
  heroLabel: { color: "rgba(255,255,255,0.9)", fontSize: 13.5, fontWeight: "700" },
  heroHint: { color: "rgba(255,255,255,0.85)", fontSize: 12, lineHeight: 16, marginTop: 10, fontWeight: "600" },

  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    elevation: 3,
  },
  cardDead: { opacity: 0.62 },

  /* 16:9, matching what the composer asks admins to upload (1600×900). A fixed
     height here would crop the banner differently from every other surface. */
  cover: { width: "100%", aspectRatio: 16 / 9, padding: 12 },
  coverTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  dateBadge: { width: 52, paddingVertical: 5, borderRadius: 14, alignItems: "center", backgroundColor: "rgba(255,255,255,0.95)" },
  dateBadgeDay: { color: "#0B1626", fontSize: 20, lineHeight: 22, fontWeight: "900" },
  dateBadgeMonth: { color: "#F43F5E", fontSize: 9.5, fontWeight: "900", letterSpacing: 1, textTransform: "uppercase" },

  cardBody: { padding: 14, gap: 5 },
  eventTitle: { fontSize: 17, fontWeight: "900", color: colors.text, lineHeight: 22 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { fontSize: 12.5, color: colors.muted, fontWeight: "600", flex: 1 },

  noticeWarn: {
    marginTop: 6,
    backgroundColor: colors.softOrange,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  noticeWarnText: { fontSize: 12, fontWeight: "700", color: colors.orange },
  noticeDead: {
    marginTop: 6,
    backgroundColor: colors.softRed,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  noticeDeadText: { fontSize: 12, fontWeight: "700", color: colors.danger },

  perforation: { flexDirection: "row", alignItems: "center", height: 22 },
  notch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.bg,
  },
  notchLeft: { marginLeft: -10 },
  notchRight: { marginRight: -10 },
  dashes: {
    flex: 1,
    borderBottomWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    marginHorizontal: 6,
  },

  stub: { flexDirection: "row", gap: 14, padding: 14, paddingTop: 4, alignItems: "center" },
  qrWrap: {
    backgroundColor: "#FFFFFF",
    padding: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  qrVeil: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: "rgba(255,255,255,0.82)",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  usedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.text,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  usedBadgeText: { color: colors.white, fontSize: 11.5, fontWeight: "800" },

  holder: { flex: 1, minWidth: 0, gap: 2 },
  holderName: { fontSize: 15, fontWeight: "900", color: colors.text },
  holderLine: { fontSize: 12.5, color: colors.muted, fontWeight: "600" },
  codeRow: { marginTop: 8, gap: 1 },
  codeLabel: { fontSize: 9.5, fontWeight: "900", color: colors.muted3, letterSpacing: 0.8 },
  codeValue: { fontSize: 15, fontWeight: "900", color: colors.text, letterSpacing: 1.1 },
  codeHint: { fontSize: 10.5, color: colors.muted3, marginTop: 4, lineHeight: 14 },
}));
