/**
 * Quoting insights — measured figures, then a labelled AI read of them.
 *
 * The two halves are kept visibly separate because they have different
 * reliability: the metric grid is computed from the user's own RFQs and quotes and
 * is always correct, while the assessment is an opinion. Mixing them would let a
 * model's guess borrow the credibility of a real number.
 *
 * Collapsed by default and fetched on first open — it costs an AI call, so it
 * should not fire every time the tab is opened. Same reasoning as the business
 * insights sheet.
 */
import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Sparkles, ChevronUp, ChevronDown, AlertCircle, RefreshCw } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { loadRfqInsights, type RfqInsights } from "@/lib/rfq-insights";
import type { MyQuote, MyRfq } from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function RfqInsightsCard({
  rfqs,
  quotes,
}: {
  rfqs: MyRfq[];
  quotes: MyQuote[];
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<RfqInsights | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    const res = await loadRfqInsights(rfqs, quotes);
    setData(res);
    setBusy(false);
  }, [rfqs, quotes]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !data && !busy) void run();
  }

  return (
    <View style={s.card}>
      <Touchable
        onPress={toggle}
        style={s.head}
        scaleTo={0.99}
        haptics="selection"
        accessibilityLabel="Quoting insights"
      >
        <View style={[s.icon, { backgroundColor: colors.softPurple }]}>
          <Sparkles size={16} color={colors.ai} strokeWidth={2.2} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title}>Quoting insights</Text>
          <Text style={s.sub} numberOfLines={1}>
            Win rate, what buyers said, where deals are lost
          </Text>
        </View>
        {open ? (
          <ChevronUp size={16} color={colors.muted} strokeWidth={2} />
        ) : (
          <ChevronDown size={16} color={colors.muted} strokeWidth={2} />
        )}
      </Touchable>

      {open ? (
        <View style={s.body}>
          {busy && !data ? (
            <View style={s.center}>
              <ActivityIndicator color={colors.blue} />
            </View>
          ) : !data ? (
            <Text style={s.offlineNote}>Could not read your quotations.</Text>
          ) : (
            <>
              {/* Half 1 — measured */}
              <Text style={s.sectionLabel}>Measured</Text>
              <View style={s.grid}>
                {data.metrics.map((m) => (
                  <View key={m.key} style={s.cell}>
                    <View style={s.cellTop}>
                      <View
                        style={[
                          s.dot,
                          {
                            backgroundColor:
                              m.tone === "good"
                                ? colors.green
                                : m.tone === "warn"
                                  ? colors.gold
                                  : colors.muted3,
                          },
                        ]}
                      />
                      <Text style={s.cellLabel} numberOfLines={1}>
                        {m.label}
                      </Text>
                    </View>
                    <Text style={s.cellValue} numberOfLines={1}>
                      {m.value}
                    </Text>
                    {m.hint ? (
                      <Text style={s.cellHint} numberOfLines={2}>
                        {m.hint}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>

              {/* The actionable part: buyers' own words, counted. */}
              {data.declineThemes.length > 0 ? (
                <>
                  <Text style={s.sectionLabel}>Why quotes were declined</Text>
                  {data.declineThemes.map((t) => (
                    <View key={t.reason} style={s.themeRow}>
                      <AlertCircle
                        size={15}
                        color={colors.gold}
                        strokeWidth={2}
                      />
                      <Text style={s.themeText}>{t.reason}</Text>
                      {t.count > 1 ? (
                        <Text style={s.themeCount}>{"×" + t.count}</Text>
                      ) : null}
                    </View>
                  ))}
                </>
              ) : null}

              {/* Half 2 — AI. Which vendor and model answered belongs in Admin → AI,
                  not on a member's screen. */}
              <View style={s.aiHead}>
                <Text style={s.sectionLabel}>AI assessment</Text>
              </View>
              {data.aiOffline ? (
                <Text style={s.offlineNote}>
                  Unik AI is unreachable, so this is a local summary rather than a
                  model response. The figures above are unaffected.
                </Text>
              ) : null}
              {data.analysis.length > 0 ? (
                data.analysis.map((line, i) => (
                  <View key={i} style={s.aiRow}>
                    <View style={[s.aiDot, { backgroundColor: colors.ai }]} />
                    <Text style={s.aiText}>{line}</Text>
                  </View>
                ))
              ) : (
                <Text style={s.offlineNote}>No assessment returned.</Text>
              )}

              <Touchable
                onPress={() => void run()}
                disabled={busy}
                style={[s.reBtn, busy && { opacity: 0.6 }]}
                scaleTo={0.97}
                haptics="medium"
                accessibilityLabel="Re-analyse quotations"
              >
                <RefreshCw size={14} color={colors.blue} strokeWidth={2.2} />
                <Text style={s.reBtnText}>Re-analyse</Text>
              </Touchable>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  card: {
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.surface,
    overflow: "hidden" as const,
  },
  head: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    minHeight: 56,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  title: { color: c.text, fontSize: 14, fontWeight: "800" as const },
  sub: { color: c.muted, fontSize: 12, marginTop: 1 },
  body: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    padding: 12,
    paddingTop: 0,
  },
  center: { alignItems: "center" as const, paddingVertical: 18 },
  sectionLabel: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
    marginTop: 14,
    marginBottom: 7,
  },
  grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 7 },
  cell: {
    width: "48%" as const,
    flexGrow: 1,
    backgroundColor: c.bg,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    padding: 10,
  },
  cellTop: { flexDirection: "row" as const, alignItems: "center" as const, gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  cellLabel: { color: c.muted, fontSize: 11, fontWeight: "700" as const, flex: 1 },
  cellValue: { color: c.text, fontSize: 16, fontWeight: "800" as const, marginTop: 4 },
  cellHint: { color: c.muted3, fontSize: 11, marginTop: 2, lineHeight: 14 },
  themeRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 8,
    backgroundColor: c.bg,
    borderRadius: 10,
    padding: 9,
    marginBottom: 5,
  },
  themeText: { color: c.text, fontSize: 12, lineHeight: 18, flex: 1 },
  themeCount: { color: c.gold, fontSize: 11, fontWeight: "800" as const },
  aiHead: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
  },
  provider: { color: c.muted3, fontSize: 11, marginBottom: 7 },
  offlineNote: {
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
    fontStyle: "italic" as const,
  },
  aiRow: {
    flexDirection: "row" as const,
    gap: 8,
    alignItems: "flex-start" as const,
    marginBottom: 7,
  },
  aiDot: { width: 6, height: 6, borderRadius: 3, marginTop: 6 },
  aiText: { color: c.text, fontSize: 14, lineHeight: 19, flex: 1 },
  reBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    marginTop: 12,
    minHeight: 44,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: c.border,
  },
  reBtnText: { color: c.blue, fontSize: 14, fontWeight: "800" as const },
}));
