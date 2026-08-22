/**
 * Deal roadmap — the stages of a requirement, with the date each one happened.
 *
 * A quote row could say "declined" or "in progress" but nothing about how it got
 * there or when, so neither side could see whether a deal had been sitting
 * untouched for three weeks or moved yesterday.
 *
 * Every date here comes from a column, never from an assumption:
 *
 *   Posted      rfqs.created_at
 *   Quoted      quotes.created_at
 *   Decided     quotes.accepted_at  or  quotes.declined_at (+ decline_reason)
 *   Started     rfqs.started_at     (added in migration 0082 — set_rfq_stage
 *                                    previously recorded only completed_at, so this
 *                                    stage had no date at all)
 *   Completed   rfqs.completed_at
 *
 * A stage with no timestamp is drawn as pending rather than given a plausible
 * date, because an invented date on a contract timeline is worse than a blank one.
 */
import { Text, View } from "react-native";
import { AppIcon } from "@/components/ui/app-icon";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export type RoadmapStage = {
  key: string;
  label: string;
  /** ISO timestamp, or null when this stage has not happened. */
  at: string | null;
  icon: string;
  /** Terminal-but-negative, e.g. declined — drawn in the danger tone. */
  negative?: boolean;
  /** Extra line under the stage, e.g. the buyer's decline reason. */
  note?: string | null;
};

function fmt(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t);
  const date = d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
}

/** Gap between two stages, so a stall is visible rather than inferred. */
function gapLabel(fromIso: string, toIso: string): string {
  const a = Date.parse(fromIso);
  const b = Date.parse(toIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return "";
  const hrs = Math.round((b - a) / 3600000);
  if (hrs < 1) return "within the hour";
  if (hrs < 24) return `${hrs}h later`;
  const days = Math.round(hrs / 24);
  return days === 1 ? "1 day later" : `${days} days later`;
}

export function DealRoadmap({ stages }: { stages: RoadmapStage[] }) {
  const { colors } = useTheme();
  const s = useStyles();

  // Index of the last stage that actually happened — everything after it is pending.
  const lastDone = stages.reduce((acc, st, i) => (st.at ? i : acc), -1);

  return (
    <View style={s.wrap}>
      {stages.map((st, i) => {
        const done = !!st.at;
        const isLastDone = i === lastDone;
        const tone = st.negative && done ? colors.danger : done ? colors.green : colors.muted3;
        const prevDone = i > 0 ? stages[i - 1] : null;
        const gap =
          done && prevDone?.at && st.at ? gapLabel(prevDone.at, st.at) : "";

        return (
          <View key={st.key} style={s.row}>
            {/* Rail: node + connector to the next stage. */}
            <View style={s.rail}>
              <View
                style={[
                  s.node,
                  { borderColor: tone },
                  done && { backgroundColor: tone },
                  isLastDone && !st.negative && s.nodeCurrent,
                ]}
              >
                <AppIcon
                  name={done ? st.icon : "ellipse-outline"}
                  size={11}
                  color={done ? "#fff" : (colors.muted3 as string)}
                  strokeWidth={2.4}
                />
              </View>
              {i < stages.length - 1 ? (
                <View
                  style={[
                    s.connector,
                    { backgroundColor: done ? tone : colors.border },
                  ]}
                />
              ) : null}
            </View>

            <View style={s.body}>
              <View style={s.headRow}>
                <Text style={[s.label, !done && s.labelPending]} numberOfLines={1}>
                  {st.label}
                </Text>
                {gap ? <Text style={s.gap}>{gap}</Text> : null}
              </View>
              <Text style={[s.when, !done && s.whenPending]}>
                {done && st.at ? fmt(st.at) : "Pending"}
              </Text>
              {st.note ? (
                <View style={[s.note, { borderLeftColor: colors.gold }]}>
                  <Text style={s.noteText}>{st.note}</Text>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  wrap: { paddingTop: 4 },
  row: { flexDirection: "row" as const, gap: 11 },
  rail: { alignItems: "center" as const, width: 22 },
  node: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.bg,
  },
  /** A ring on the current stage, so "where are we" is answerable at a glance. */
  nodeCurrent: { borderWidth: 3 },
  connector: { width: 2, flex: 1, minHeight: 16, marginVertical: 2 },
  body: { flex: 1, paddingBottom: 16, minWidth: 0 },
  headRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  label: { color: c.text, fontSize: 14, fontWeight: "800" as const, flexShrink: 1 },
  labelPending: { color: c.muted3, fontWeight: "700" as const },
  gap: { color: c.muted3, fontSize: 11, fontWeight: "600" as const },
  when: { color: c.muted, fontSize: 12, marginTop: 2, fontVariant: ["tabular-nums"] as ("tabular-nums")[] },
  whenPending: { color: c.muted3, fontStyle: "italic" as const },
  note: {
    marginTop: 7,
    paddingLeft: 9,
    borderLeftWidth: 3,
  },
  noteText: { color: c.text, fontSize: 12, lineHeight: 18 },
}));

/**
 * Build the stage list for a quotation I sent.
 *
 * Declined and completed are mutually exclusive endings, so only the one that
 * happened is shown — a timeline offering both would be nonsense.
 */
export function stagesForQuote(q: {
  createdAt: string;
  acceptedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  status: string;
  rfq: { createdAt?: string | null; startedAt?: string | null; completedAt?: string | null } | null;
}): RoadmapStage[] {
  const declined = q.status === "declined";
  const list: RoadmapStage[] = [
    {
      key: "posted",
      label: "Requirement posted",
      at: q.rfq?.createdAt ?? null,
      icon: "megaphone",
    },
    { key: "quoted", label: "You sent a quotation", at: q.createdAt, icon: "send" },
  ];

  if (declined) {
    list.push({
      key: "declined",
      label: "Buyer declined",
      at: q.declinedAt,
      icon: "close",
      negative: true,
      note: q.declineReason,
    });
    return list;
  }

  list.push(
    { key: "accepted", label: "Quotation accepted", at: q.acceptedAt, icon: "checkmark" },
    { key: "started", label: "Work started", at: q.rfq?.startedAt ?? null, icon: "play" },
    { key: "completed", label: "Delivered", at: q.rfq?.completedAt ?? null, icon: "trophy" },
  );
  return list;
}

/** Stage list for a requirement I posted, from the buyer's side. */
export function stagesForRfq(r: {
  createdAt: string;
  status: string;
  quoteCount: number;
  awardedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  closesAt?: string | null;
  /** When the first quotation arrived — a real date, not the RFQ's own. */
  firstQuoteAt?: string | null;
}): RoadmapStage[] {
  return [
    { key: "posted", label: "You posted it", at: r.createdAt, icon: "megaphone" },
    {
      key: "quotes",
      label:
        r.quoteCount > 0
          ? `${r.quoteCount} quotation${r.quoteCount === 1 ? "" : "s"} received`
          : "Awaiting quotations",
      // The date the FIRST quotation arrived. This previously used the RFQ's own
      // created_at, which put the posted date on this stage and produced two
      // identical timestamps with a "within the hour" gap between them.
      at: r.firstQuoteAt ?? null,
      icon: "mail",
    },
    { key: "awarded", label: "Awarded", at: r.awardedAt ?? null, icon: "checkmark" },
    { key: "started", label: "Work started", at: r.startedAt ?? null, icon: "play" },
    { key: "completed", label: "Delivered", at: r.completedAt ?? null, icon: "trophy" },
  ];
}
