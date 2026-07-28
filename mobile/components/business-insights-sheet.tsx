/**
 * Business insights panel.
 *
 * Replaces the "Insights" button that only fired a toast saying "Analysing this
 * business…" while analysing nothing.
 *
 * The layout keeps the two halves visibly separate, because they have different
 * reliability: the metric grid is computed from live columns and is always
 * correct, while the AI section is an opinion and is labelled as one, including
 * which provider produced it and whether it fell back to the offline heuristic.
 * Mixing them would let a model's guess borrow the credibility of a real figure.
 */
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Touchable } from "@/components/ui/press";
import { alpha, onColor } from "@/lib/color";
import {
  loadBusinessInsights,
  type BusinessInsights,
  type InsightMetric,
} from "@/lib/business-insights";
import type { DirectoryBusiness, DirectoryProduct } from "@/lib/businesses";
import { key } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useTheme } from "@/providers/theme-provider";

export function BusinessInsightsSheet({
  visible,
  business,
  products,
  onClose,
}: {
  visible: boolean;
  business: DirectoryBusiness;
  products: DirectoryProduct[];
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  // Keyed on the product count so adding a product re-analyses rather than
  // serving a stale reading. Null key until opened, so nothing is fetched (and no
  // AI tokens are spent) for a sheet the user never opens.
  const insightKey = visible
    ? key("business-insights", business.id, products.length)
    : null;
  const { data, loading, refresh } = useCached<BusinessInsights>(
    insightKey,
    () => loadBusinessInsights(business, products),
    { ttl: 5 * 60_000 },
  );

  const [reanalysing, setReanalysing] = useState(false);
  const reanalyse = useCallback(async () => {
    setReanalysing(true);
    await refresh();
    setReanalysing(false);
  }, [refresh]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={s.scrim} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={s.handle} />
          <View style={s.head}>
            <View style={[s.headIcon, { backgroundColor: alpha(colors.ai, 0.14) }]}>
              <Ionicons name="sparkles" size={18} color={colors.ai} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title}>Business insights</Text>
              <Text style={s.sub} numberOfLines={1}>
                {business.name}
              </Text>
            </View>
            <Touchable
              onPress={onClose}
              hitSlop={12}
              style={s.close}
              accessibilityLabel="Close insights"
            >
              <Ionicons name="close" size={22} color={colors.muted} />
            </Touchable>
          </View>

          {loading && !data ? (
            <View style={s.loadWrap}>
              <ActivityIndicator color={colors.blue} />
              <Text style={s.loadText}>Reading this business…</Text>
            </View>
          ) : !data ? (
            <View style={s.loadWrap}>
              <Text style={s.loadText}>Couldn’t read this business right now.</Text>
              <Touchable
                onPress={() => void reanalyse()}
                style={[s.aiBtn, { marginTop: 12 }]}
                haptics="medium"
                accessibilityLabel="Try again"
              >
                <Text style={s.aiBtnText}>Try again</Text>
              </Touchable>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              {/* Profile strength — the headline number, computed not guessed. */}
              <View style={s.scoreRow}>
                <ScoreRing value={data.completeness} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.scoreLabel}>Profile strength</Text>
                  <Text style={s.scoreHint}>
                    {data.gaps.length === 0
                      ? "Every profile detail is filled in."
                      : `${data.gaps.length} detail${data.gaps.length === 1 ? "" : "s"} still missing.`}
                  </Text>
                </View>
              </View>

              {/* Half 1 — facts */}
              <Text style={s.sectionLabel}>Measured</Text>
              <View style={s.grid}>
                {data.metrics.map((m) => (
                  <MetricCell key={m.key} metric={m} />
                ))}
              </View>

              {/* What's missing, and where to fix it. */}
              {data.gaps.length > 0 ? (
                <>
                  <Text style={s.sectionLabel}>Missing details</Text>
                  <View style={s.gapWrap}>
                    {data.gaps.map((g) => (
                      <View key={g.label} style={s.gapRow}>
                        <Ionicons
                          name="alert-circle-outline"
                          size={16}
                          color={colors.gold}
                        />
                        <Text style={s.gapText}>{g.label}</Text>
                        <Text style={s.gapWhere}>{g.where}</Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}

              {/* Half 2 — AI, explicitly labelled and attributed. */}
              <View style={s.aiHead}>
                <Text style={s.sectionLabel}>AI assessment</Text>
                {data.providerLabel ? (
                  <Text style={s.provider}>{data.providerLabel}</Text>
                ) : null}
              </View>
              {data.aiOffline ? (
                <Text style={s.offlineNote}>
                  Unik AI is unreachable, so this is a local summary of the numbers
                  above rather than a model response.
                </Text>
              ) : null}
              {data.analysis.length > 0 ? (
                <View style={s.aiWrap}>
                  {data.analysis.map((line, i) => (
                    <View key={i} style={s.aiRow}>
                      <View style={[s.aiDot, { backgroundColor: colors.ai }]} />
                      <Text style={s.aiText}>{line}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={s.offlineNote}>No assessment returned.</Text>
              )}

              <Touchable
                onPress={() => void reanalyse()}
                disabled={reanalysing}
                style={[s.aiBtn, reanalysing && { opacity: 0.6 }]}
                scaleTo={0.97}
                haptics="medium"
                accessibilityLabel="Re-analyse this business"
              >
                {reanalysing ? (
                  <ActivityIndicator color={onColor(colors.ai)} />
                ) : (
                  <>
                    <Ionicons name="refresh" size={15} color={onColor(colors.ai)} />
                    <Text style={s.aiBtnText}>Re-analyse</Text>
                  </>
                )}
              </Touchable>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Simple arc-free ring — a filled track segment, no SVG dependency. */
function ScoreRing({ value }: { value: number }) {
  const { colors } = useTheme();
  const s = useStyles();
  const tone = value >= 80 ? colors.green : value >= 50 ? colors.gold : colors.danger;
  return (
    <View style={[s.ring, { borderColor: alpha(tone, 0.28) }]}>
      <Text style={[s.ringVal, { color: tone }]}>{value}</Text>
      <Text style={s.ringPct}>%</Text>
    </View>
  );
}

function MetricCell({ metric }: { metric: InsightMetric }) {
  const { colors } = useTheme();
  const s = useStyles();
  const tone =
    metric.tone === "good"
      ? colors.green
      : metric.tone === "warn"
        ? colors.gold
        : colors.muted;
  return (
    <View style={s.cell}>
      <View style={s.cellTop}>
        <View style={[s.cellDot, { backgroundColor: tone }]} />
        <Text style={s.cellLabel} numberOfLines={1}>
          {metric.label}
        </Text>
      </View>
      <Text style={s.cellValue} numberOfLines={1}>
        {metric.value}
      </Text>
      {metric.hint ? (
        <Text style={s.cellHint} numberOfLines={2}>
          {metric.hint}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: "flex-end" },
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    maxHeight: "88%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: "continuous",
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 10,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  headIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
  sub: { color: colors.muted, fontSize: 14, marginTop: 1 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },

  loadWrap: { alignItems: "center", paddingVertical: 34, gap: 10 },
  loadText: { color: colors.muted, fontSize: 14, textAlign: "center" },

  scoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 4,
    marginBottom: 6,
  },
  ring: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 5,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  ringVal: { fontSize: 22, fontWeight: "900", letterSpacing: -0.6 },
  ringPct: { color: colors.muted, fontSize: 11, fontWeight: "700", marginTop: 5 },
  scoreLabel: { color: colors.text, fontSize: 16, fontWeight: "800" },
  scoreHint: { color: colors.muted, fontSize: 14, marginTop: 3, lineHeight: 18 },

  sectionLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginTop: 16,
    marginBottom: 8,
  },

  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 14,
    borderCurve: "continuous",
    padding: 11,
  },
  cellTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  cellDot: { width: 7, height: 7, borderRadius: 4 },
  cellLabel: { color: colors.muted, fontSize: 11, fontWeight: "700", flex: 1 },
  cellValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 5,
    letterSpacing: -0.3,
  },
  cellHint: { color: colors.muted3, fontSize: 11, marginTop: 3, lineHeight: 15 },

  gapWrap: { gap: 6 },
  gapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.bg,
    borderRadius: 12,
    borderCurve: "continuous",
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  gapText: { color: colors.text, fontSize: 14, fontWeight: "600", flex: 1 },
  gapWhere: { color: colors.muted3, fontSize: 11 },

  aiHead: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  provider: { color: colors.muted3, fontSize: 11, marginBottom: 8 },
  offlineNote: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    fontStyle: "italic",
    marginBottom: 8,
  },
  aiWrap: { gap: 8 },
  aiRow: { flexDirection: "row", gap: 9, alignItems: "flex-start" },
  aiDot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  aiText: { color: colors.text, fontSize: 14, lineHeight: 20, flex: 1 },

  aiBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 18,
    height: 46,
    borderRadius: 14,
    borderCurve: "continuous",
    backgroundColor: colors.ai,
  },
  aiBtnText: { color: onColor(colors.ai), fontSize: 14, fontWeight: "800" },
}));
