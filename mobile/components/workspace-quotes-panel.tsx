/**
 * Workspace › Quotes — Received and Sent, with a stage roadmap on tap.
 *
 * Mobile had no RFQ/quotes page at all: a supplier could send a quotation from the
 * feed and then had nowhere to see what happened to it. Web already had an RFQ
 * Studio with these two sides, so this mirrors its semantics rather than inventing
 * different ones:
 *
 *   Received  requirements I posted, as the buyer. Defaults to Awarded, because a
 *             buyer's own list fills with open requirements that never got a usable
 *             quote and those bury the deals in flight. Filterable rather than
 *             hard-locked — permanently hiding your own open RFQs is worse than
 *             cluttering them.
 *   Sent      every quotation I sent, whatever its state, because the point of this
 *             side is tracking, and a filtered pipeline is not a pipeline.
 *
 * Tapping either opens the roadmap: each stage with the date it happened, and the
 * buyer's decline reason where there is one.
 */
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Avatar } from "@/components/avatar";
import { RfqInsightsCard } from "@/components/rfq-insights-card";
import {
  DealRoadmap,
  stagesForQuote,
  stagesForRfq,
  type RoadmapStage,
} from "@/components/deal-roadmap";
import { Touchable } from "@/components/ui/press";
import { RfqEditSheet } from "@/components/rfq-edit-sheet";
import { QuoteReviseSheet } from "@/components/quote-revise-sheet";
import {
  daysUntilClose,
  deleteMyRfq,
  loadMyQuotes,
  loadMyRfqs,
  postedLabel,
  withdrawMyQuote,
  type MyQuote,
  type MyRfq,
} from "@/lib/rfq";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { key, update } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useTheme } from "@/providers/theme-provider";

type Side = "received" | "sent";
type RecvFilter = "awarded" | "open" | "all";

const money = (n: number) =>
  n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(0)}k` : `₹${n}`;

const QUOTE_LABEL: Record<string, string> = {
  sent: "Awaiting decision",
  accepted: "Won",
  declined: "Declined",
  countered: "Countered",
};

export function WorkspaceQuotesPanel({ userId }: { userId: string | null }) {
  const { colors } = useTheme();
  const s = useStyles();
  const [side, setSide] = useState<Side>("received");
  const [recvFilter, setRecvFilter] = useState<RecvFilter>("awarded");
  const [open, setOpen] = useState<{ title: string; stages: RoadmapStage[] } | null>(null);

  const cacheKey = userId ? key("workspace-quotes", userId) : null;
  const { data, loading } = useCached(
    cacheKey,
    async () => {
      const [rfqs, quotes] = await Promise.all([
        loadMyRfqs(userId!),
        loadMyQuotes(userId!),
      ]);
      return { rfqs, quotes };
    },
    { ttl: 45_000 },
  );

  const rfqs = data?.rfqs ?? [];
  const quotes = data?.quotes ?? [];

  const awarded = useMemo(
    () => rfqs.filter((r) => ["awarded", "in_progress", "completed"].includes(r.status)),
    [rfqs],
  );
  const openRfqs = useMemo(() => rfqs.filter((r) => r.status === "open"), [rfqs]);
  const shownRfqs =
    recvFilter === "awarded" ? awarded : recvFilter === "open" ? openRfqs : rfqs;

  const openRfqRoadmap = useCallback((r: MyRfq) => {
    setOpen({ title: r.title, stages: stagesForRfq(r) });
  }, []);

  /** The requirement being edited, or null. */
  const [editing, setEditing] = useState<MyRfq | null>(null);

  /**
   * Delete a requirement I posted.
   *
   * The confirmation names what actually goes: the feed post disappears with
   * it, and any supplier who already quoted loses the requirement they were
   * working against — so the copy changes when there are quotes to lose.
   */
  const removeRfq = useCallback(
    async (r: MyRfq) => {
      const ok = await confirm({
        title: "Delete this requirement?",
        message: r.quoteCount
          ? `“${r.title}” comes off the marketplace and out of the feed. ${r.quoteCount} supplier${
              r.quoteCount === 1 ? " has" : "s have"
            } already quoted — they keep their quotation, but lose the requirement it was for.`
          : `“${r.title}” comes off the marketplace and out of the feed. Suppliers will no longer be able to find or quote on it.`,
        confirmLabel: "Delete",
        cancelLabel: "Keep",
        tone: "danger",
        icon: "trash-outline",
      });
      if (!ok) return;
      const res = await deleteMyRfq(r.id);
      if (res.error) {
        toastError("Could not delete", res.error);
        return;
      }
      haptic("success");
      /* Patch the cache rather than refetch — the row is gone, and a reload
         would bounce the list back to the default filter. */
      if (cacheKey) {
        update<{ rfqs: MyRfq[]; quotes: MyQuote[] }>(
          cacheKey,
          (prev) => ({ ...prev, rfqs: prev.rfqs.filter((x) => x.id !== r.id) }),
        );
      }
      toastSuccess("Requirement deleted");
    },
    [cacheKey],
  );

  /** The quotation being revised, or null. */
  const [revising, setRevising] = useState<MyQuote | null>(null);

  /**
   * Withdraw a quotation I sent.
   *
   * Names the requirement it was for: the Sent list is the only place a
   * supplier sees several at once, and "Withdraw quotation?" alone does not
   * say which one.
   */
  const withdrawQuote = useCallback(
    async (q: MyQuote) => {
      const ok = await confirm({
        title: "Withdraw this quotation?",
        message: `“${q.rfq?.title || q.item || q.ref}” — the buyer stops seeing it and it comes off their count of quotations. You can send a new one while the requirement is still open.`,
        confirmLabel: "Withdraw",
        cancelLabel: "Keep",
        tone: "danger",
        icon: "trash-outline",
      });
      if (!ok) return;
      const { error } = await withdrawMyQuote(q.id);
      if (error) {
        toastError("Could not withdraw", error);
        return;
      }
      haptic("success");
      if (cacheKey) {
        update<{ rfqs: MyRfq[]; quotes: MyQuote[] }>(cacheKey, (prev) => ({
          ...prev,
          quotes: prev.quotes.filter((x) => x.id !== q.id),
        }));
      }
      toastSuccess("Quotation withdrawn");
    },
    [cacheKey],
  );

  const openQuoteRoadmap = useCallback((q: MyQuote) => {
    setOpen({
      title: q.rfq?.title || q.item || "Quotation",
      stages: stagesForQuote(q),
    });
  }, []);

  if (loading && !data) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {/* Received | Sent */}
      <View style={s.sideRow}>
        {(
          [
            { id: "received" as Side, label: "Received", n: rfqs.length },
            { id: "sent" as Side, label: "Sent", n: quotes.length },
          ]
        ).map((sd) => {
          const on = side === sd.id;
          return (
            <Touchable
              key={sd.id}
              onPress={() => setSide(sd.id)}
              style={[s.sideBtn, on && s.sideBtnOn]}
              scaleTo={0.97}
              haptics={on ? null : "segment"}
              selected={on}
              accessibilityRole="tab"
              accessibilityLabel={`${sd.label}, ${sd.n}`}
            >
              <Text style={[s.sideText, on && s.sideTextOn]}>{sd.label}</Text>
              {sd.n > 0 ? <Text style={[s.sideCount, on && s.sideTextOn]}>{sd.n}</Text> : null}
            </Touchable>
          );
        })}
      </View>

      {side === "received" ? (
        <>
          <View style={s.filterRow}>
            {(
              [
                { id: "awarded" as RecvFilter, label: "Awarded", n: awarded.length },
                { id: "open" as RecvFilter, label: "Open", n: openRfqs.length },
                { id: "all" as RecvFilter, label: "All", n: rfqs.length },
              ]
            ).map((f) => {
              const on = recvFilter === f.id;
              return (
                <Touchable
                  key={f.id}
                  onPress={() => setRecvFilter(f.id)}
                  style={[s.chip, on && s.chipOn]}
                  scaleTo={0.96}
                  haptics="selection"
                  selected={on}
                  accessibilityLabel={`${f.label} ${f.n}`}
                >
                  <Text style={[s.chipText, on && s.chipTextOn]}>
                    {f.label}
                    {f.n > 0 ? ` ${f.n}` : ""}
                  </Text>
                </Touchable>
              );
            })}
          </View>

          {shownRfqs.length === 0 ? (
            <Text style={s.empty}>
              {recvFilter === "awarded"
                ? "No awarded requirements yet — accept a quotation to start a deal."
                : "Nothing here."}
            </Text>
          ) : (
            shownRfqs.map((r) => {
              const d = daysUntilClose(r.closesAt);
              return (
                <Touchable
                  key={r.id}
                  style={s.card}
                  onPress={() => openRfqRoadmap(r)}
                  scaleTo={0.98}
                  haptics="selection"
                  accessibilityLabel={`${r.title}, view roadmap`}
                >
                  <View style={s.cardTop}>
                    <Text style={s.cardTitle} numberOfLines={2}>
                      {r.title}
                    </Text>
                    <View style={[s.statusPill, s.statusNeutral]}>
                      <Text style={s.statusText}>{r.status.replace(/_/g, " ")}</Text>
                    </View>
                  </View>
                  <Text style={s.cardMeta} numberOfLines={1}>
                    {[
                      postedLabel(r.createdAt),
                      r.quoteCount > 0
                        ? `${r.quoteCount} quote${r.quoteCount === 1 ? "" : "s"}`
                        : "No quotes yet",
                      r.status === "open" && d !== null
                        ? d < 0
                          ? "Expired"
                          : `${d}d left`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                  <View style={s.cardFoot}>
                    <Text style={s.roadmapHint}>View roadmap</Text>
                    <Ionicons name="chevron-forward" size={15} color={colors.muted} />
                    <View style={s.footSpacer} />
                    {/* Edit only while it is still open — once a supplier has
                        won it the spec is what they agreed to, and the server
                        refuses either way. A button that always fails is worse
                        than no button. */}
                    {r.status === "open" ? (
                      <Touchable
                        onPress={() => setEditing(r)}
                        hitSlop={8}
                        scaleTo={0.9}
                        haptics="selection"
                        accessibilityLabel={`Edit ${r.title}`}
                        style={s.footBtn}
                      >
                        <Ionicons name="create-outline" size={17} color={colors.muted} />
                      </Touchable>
                    ) : null}
                    <Touchable
                      onPress={() => void removeRfq(r)}
                      hitSlop={8}
                      scaleTo={0.9}
                      haptics="medium"
                      accessibilityLabel={`Delete ${r.title}`}
                      style={s.footBtn}
                    >
                      <Ionicons name="trash-outline" size={17} color={colors.muted} />
                    </Touchable>
                  </View>
                </Touchable>
              );
            })
          )}
        </>
      ) : quotes.length === 0 ? (
        <Text style={s.empty}>
          No quotations sent yet. Respond to a requirement in the feed or marketplace
          and it will appear here.
        </Text>
      ) : (
        quotes.map((q) => (
          <Touchable
            key={q.id}
            style={[s.card, q.status === "accepted" && s.cardWon]}
            onPress={() => openQuoteRoadmap(q)}
            scaleTo={0.98}
            haptics="selection"
            accessibilityLabel={`${q.rfq?.title || q.item}, view roadmap`}
          >
            <View style={s.cardTop}>
              <Text style={s.cardTitle} numberOfLines={2}>
                {q.rfq?.title || q.item || "Quotation"}
              </Text>
              <View
                style={[
                  s.statusPill,
                  q.status === "accepted" && s.statusWon,
                  q.status === "declined" && s.statusLost,
                  q.status === "sent" && s.statusPending,
                ]}
              >
                <Text style={s.statusText}>{QUOTE_LABEL[q.status] ?? q.status}</Text>
              </View>
            </View>

            {/* Who asked — a quote row with no buyer is not actionable. */}
            {q.rfq?.buyer ? (
              <View style={s.buyerRow}>
                <Avatar name={q.rfq.buyer.name} uri={q.rfq.buyer.avatarUrl} size={18} />
                <Text style={s.cardMeta} numberOfLines={1}>
                  {[q.rfq.buyer.name, q.rfq.buyer.company].filter(Boolean).join(" · ")}
                </Text>
              </View>
            ) : null}

            <Text style={s.cardMeta} numberOfLines={1}>
              {[q.ref, money(q.total), q.leadTime, postedLabel(q.createdAt)]
                .filter(Boolean)
                .join(" · ")}
            </Text>

            {/* Why it was lost — the whole reason this page is worth opening. */}
            {q.status === "declined" && q.declineReason ? (
              <View style={[s.reason, { borderLeftColor: colors.gold }]}>
                <Text style={s.reasonLabel}>Why it was declined</Text>
                <Text style={s.reasonText}>{q.declineReason}</Text>
              </View>
            ) : null}

            <View style={s.cardFoot}>
              <Text style={s.roadmapHint}>View roadmap</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.muted} />
              <View style={s.footSpacer} />
              {/* Revise and withdraw only while the buyer has not decided —
                  once accepted it is not an offer, it is what you agreed. */}
              {q.status === "sent" ? (
                <>
                  <Touchable
                    onPress={() => setRevising(q)}
                    hitSlop={8}
                    scaleTo={0.9}
                    haptics="selection"
                    accessibilityLabel={`Revise quotation ${q.ref}`}
                    style={s.footBtn}
                  >
                    <Ionicons name="create-outline" size={17} color={colors.muted} />
                  </Touchable>
                  <Touchable
                    onPress={() => void withdrawQuote(q)}
                    hitSlop={8}
                    scaleTo={0.9}
                    haptics="medium"
                    accessibilityLabel={`Withdraw quotation ${q.ref}`}
                    style={s.footBtn}
                  >
                    <Ionicons name="trash-outline" size={17} color={colors.muted} />
                  </Touchable>
                </>
              ) : null}
            </View>
          </Touchable>
        ))
      )}

      {/* Quoting insights. Collapsed and fetched on demand: it costs an AI call,
          so it must not fire every time this tab is opened. */}
      {rfqs.length > 0 || quotes.length > 0 ? (
        <RfqInsightsCard rfqs={rfqs} quotes={quotes} />
      ) : null}

      {/* Roadmap sheet */}
      <RoadmapSheet
        payload={open}
        onClose={() => setOpen(null)}
      />

      {/* Patched in place rather than refetched: the server already told us
          what it saved, and a reload would bounce the list back to the
          default filter. */}
      <QuoteReviseSheet
        quote={revising}
        onClose={() => setRevising(null)}
        onSaved={(patch) => {
          if (!revising || !cacheKey) return;
          update<{ rfqs: MyRfq[]; quotes: MyQuote[] }>(cacheKey, (prev) => ({
            ...prev,
            quotes: prev.quotes.map((x) => (x.id === revising.id ? { ...x, ...patch } : x)),
          }));
        }}
      />

      <RfqEditSheet
        rfq={editing}
        onClose={() => setEditing(null)}
        onSaved={(patch) => {
          if (!editing || !cacheKey) return;
          update<{ rfqs: MyRfq[]; quotes: MyQuote[] }>(cacheKey, (prev) => ({
            ...prev,
            rfqs: prev.rfqs.map((x) => (x.id === editing.id ? { ...x, ...patch } : x)),
          }));
        }}
      />
    </View>
  );
}

function RoadmapSheet({
  payload,
  onClose,
}: {
  payload: { title: string; stages: RoadmapStage[] } | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={!!payload}
      animationType="slide"
      transparent statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={s.backdrop}>
        <Pressable style={s.scrim} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={s.handle} />
          <View style={s.sheetHead}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.sheetTitle}>Deal roadmap</Text>
              <Text style={s.sheetSub} numberOfLines={2}>
                {payload?.title ?? ""}
              </Text>
            </View>
            <Touchable
              onPress={onClose}
              hitSlop={12}
              style={s.close}
              accessibilityLabel="Close roadmap"
            >
              <Ionicons name="close" size={22} color={colors.muted} />
            </Touchable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {payload ? <DealRoadmap stages={payload.stages} /> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  center: { alignItems: "center" as const, paddingVertical: 28 },
  empty: { color: c.muted, fontSize: 14, lineHeight: 19, paddingVertical: 16 },

  sideRow: {
    flexDirection: "row" as const,
    gap: 4,
    backgroundColor: c.card2,
    borderRadius: 12,
    padding: 3,
  },
  sideBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    minHeight: 38,
    borderRadius: 9,
    borderCurve: "continuous" as const,
  },
  sideBtnOn: { backgroundColor: c.surface },
  sideText: { color: c.muted, fontSize: 14, fontWeight: "700" as const },
  sideTextOn: { color: c.text },
  sideCount: { color: c.muted3, fontSize: 12, fontWeight: "800" as const },

  filterRow: { flexDirection: "row" as const, gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  chipOn: { borderColor: c.blue, backgroundColor: c.blueSoft },
  chipText: { fontSize: 12, fontWeight: "700" as const, color: c.muted },
  chipTextOn: { color: c.blue },

  footSpacer: { flex: 1 },
  footBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.surface,
    padding: 13,
    gap: 6,
  },
  cardWon: { borderColor: c.green },
  cardTop: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 8 },
  cardTitle: { flex: 1, color: c.text, fontSize: 14, fontWeight: "800" as const },
  cardMeta: { color: c.muted, fontSize: 12, flex: 1 },
  buyerRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 7 },
  cardFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "flex-end" as const,
    gap: 3,
    marginTop: 2,
  },
  roadmapHint: { color: c.blue, fontSize: 12, fontWeight: "700" as const },

  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: c.card2,
  },
  statusNeutral: { backgroundColor: c.card2 },
  statusWon: { backgroundColor: c.softMint },
  statusLost: { backgroundColor: c.softOrange },
  statusPending: { backgroundColor: c.blueSoft },
  statusText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.text,
    textTransform: "capitalize" as const,
  },

  reason: { marginTop: 4, paddingLeft: 9, borderLeftWidth: 3 },
  reasonLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
    color: c.muted,
  },
  reasonText: { color: c.text, fontSize: 12, lineHeight: 18, marginTop: 2 },

  backdrop: { flex: 1, justifyContent: "flex-end" as const },
  scrim: {
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    maxHeight: "82%" as const,
    backgroundColor: c.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: "continuous" as const,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  handle: {
    alignSelf: "center" as const,
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    marginBottom: 10,
  },
  sheetHead: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 10, marginBottom: 10 },
  sheetTitle: { color: c.text, fontSize: 18, fontWeight: "800" as const, letterSpacing: -0.3 },
  sheetSub: { color: c.muted, fontSize: 14, marginTop: 2 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
