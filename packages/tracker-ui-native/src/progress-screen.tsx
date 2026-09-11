import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { phaseOfWeek, stageForPoints } from "@uniklife/tracker-core";
import { useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { Button, Card, HeroCard, ProgressBar, ScreenHeader, SectionLabel, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { ProgressRing, RingLabel } from "./ring";
import { useTrackerCues } from "./fx";

function nodeColor(state: string, t: ReturnType<typeof useTheme>) {
  if (state === "approved") return t.success;
  if (state === "pending") return t.warning;
  if (state === "rejected") return t.danger;
  if (state === "locked") return t.surfaceAlt;
  return t.primary;
}

/**
 * The program as a timeline, not a winding path: one hero, phase sections,
 * week rows with status nodes, and the selected week's detail directly below.
 */
export function ProgressScreen({ initialWeek }: { initialWeek?: number }) {
  const s = useStyles();
  const t = useTheme();
  const { features } = useTrackerConfig();
  const wp = useWeeklyProgress();
  const [selected, setSelected] = useState<number | null>(initialWeek ?? null);
  const [submitWeek, setSubmitWeek] = useState<number | null>(null);
  const week = selected ?? wp.enrollment.week;
  const item = wp.weeks.find((w) => w.week === week);
  const stage = stageForPoints(wp.enrollment.program, wp.summary.points);
  const { play } = useTrackerCues();

  if (!wp.enrollment.enrolled && !wp.loading) {
    return (
      <View style={[s.screen, s.empty]}>
        <Text style={s.muted}>Start the tracker first.</Text>
      </View>
    );
  }

  const itemPhase = item ? phaseOfWeek(wp.enrollment.program, item.week) : null;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader
        eyebrow="Coached program"
        title={item?.def?.title ? `Week ${week} · ${item.def.title}` : `Week ${week}`}
        sub={`${itemPhase?.title ?? ""}${itemPhase ? " · " : ""}${item?.def?.mode === "reflect" ? "Reflection week" : "Build week"}`}
      />

      <Animated.View entering={FadeIn.duration(250)}>
        <HeroCard
          visual={
            <ProgressRing ratio={wp.summary.ratio} color={t.primary} track={t.surfaceAlt} size={96} stroke={10}>
              <RingLabel value={`${wp.summary.approved}`} unit={`of ${wp.enrollment.program.scoringWeeks}`} color={t.text} />
            </ProgressRing>
          }
          title={`Week ${wp.enrollment.week}`}
          sub={`${wp.summary.approved} approved · ${wp.summary.pending} in review · ${wp.summary.rejected} to redo`}
          meta={
            features.points ? (
              <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: t.border }}>
                <ProgressBar ratio={wp.summary.ratio} />
                <Text style={s.muted}>
                  {wp.summary.points} pts · {stage.current?.title}
                  {stage.next ? ` · ${stage.next.minPoints - wp.summary.points} to ${stage.next.title}` : ""}
                </Text>
              </View>
            ) : undefined
          }
        />
      </Animated.View>

      {wp.enrollment.program.phases.map((p) => {
        const phaseWeeks = wp.weeks.filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek);
        if (phaseWeeks.length === 0) return null;
        const approved = phaseWeeks.filter((w) => w.state === "approved").length;
        return (
          <View key={p.key}>
            <SectionLabel title={p.title} count={`${approved}/${phaseWeeks.length} · weeks ${p.fromWeek}–${p.toWeek}`} />
            <View style={{ gap: 8, paddingTop: 12 }}>
              {phaseWeeks.map((w, i) => {
                const current = w.week === week;
                const locked = w.state === "locked";
                const color = nodeColor(w.state, t);
                return (
                  <Animated.View key={w.week} entering={FadeInDown.delay(Math.min(i * 30, 150)).duration(240)}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Week ${w.week}, ${w.def?.title ?? ""}, ${w.state}`}
                      accessibilityState={{ selected: current, disabled: locked }}
                      disabled={locked}
                      onPress={() => {
                        setSelected(w.week);
                        play("tick");
                      }}
                      style={({ pressed }) => [
                        s.card,
                        {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          borderColor: current ? t.primary : t.border,
                          opacity: locked ? 0.55 : pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          backgroundColor: locked ? t.surfaceAlt : color,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ color: locked ? t.textMuted : "#fff", fontWeight: "700", fontSize: 13, fontVariant: ["tabular-nums"] }}>
                          {w.week}
                        </Text>
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: t.text, fontSize: 14, fontWeight: "500", lineHeight: 20 }} numberOfLines={1}>
                          {w.def?.title ?? `Week ${w.week}`}
                        </Text>
                        <Text style={s.muted} numberOfLines={1}>
                          {w.def?.mode === "reflect" ? "Reflection" : "Build"}
                          {features.points && w.points > 0 ? ` · ${w.row?.points ? `+${w.row.points}` : `${w.points} pts`}` : ""}
                        </Text>
                      </View>
                      <StatusBadge status={w.state} />
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>
          </View>
        );
      })}

      {item && (
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={s.h2}>
              Week {item.week}: {item.def?.title}
            </Text>
            <StatusBadge status={item.state} />
          </View>
          <Text style={s.muted}>
            {itemPhase?.title} · {item.def?.mode === "reflect" ? "Reflection week" : "Build week"}
          </Text>
          {item.def?.summary ? <Text style={s.text}>{item.def.summary}</Text> : null}
          {(item.def?.tasks ?? []).map((task) => (
            <View key={task.key} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.surfaceAlt, alignItems: "center", justifyContent: "center", marginTop: 0 }}>
                <Text style={{ color: t.primary, fontWeight: "700", fontSize: 12 }}>✓</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[s.text, { fontWeight: "500" }]}>{task.title}</Text>
                {task.description ? <Text style={s.muted}>{task.description}</Text> : null}
              </View>
              {task.proof ? <Text style={s.muted}>proof</Text> : null}
            </View>
          ))}
          {item.row?.review_note ? (
            <View style={{ backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12, gap: 2 }}>
              <Text style={s.label}>Coach note</Text>
              <Text style={s.text}>{item.row.review_note}</Text>
            </View>
          ) : null}
          {features.weeklyProof && item.state !== "locked" && (
            <Button
              title={item.state === "open" ? "Submit this week's proof" : item.state === "rejected" ? "Resubmit" : "Submit again"}
              variant="primary"
              onPress={() => {
                play("tick");
                setSubmitWeek(item.week);
              }}
            />
          )}
        </Card>
      )}

      {features.weeklyProof && (
        <SubmitSheet
          open={submitWeek != null}
          onClose={() => setSubmitWeek(null)}
          scope="weekly"
          week={submitWeek ?? week}
          day={wp.enrollment.todayDay}
          onDone={() => play("complete")}
        />
      )}
    </ScrollView>
  );
}
