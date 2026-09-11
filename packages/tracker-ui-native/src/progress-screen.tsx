import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { phaseOfWeek, stageForPoints } from "@uniklife/tracker-core";
import { useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { Button, Card, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { ProgressRing, RingLabel } from "./ring";
import { useTrackerCues } from "./fx";

const SLOT = [1, 2, 1, 0, 1];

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

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 64 }} contentInsetAdjustmentBehavior="automatic">
      <Animated.View entering={FadeIn.duration(300)} style={{ alignItems: "center", gap: 8 }}>
        <ProgressRing ratio={wp.summary.ratio} color={t.primary} track={t.surfaceAlt} size={120} stroke={11}>
          <RingLabel value={`${wp.summary.approved}`} unit={`of ${wp.enrollment.program.scoringWeeks}`} color={t.text} />
        </ProgressRing>
        <Text style={{ color: t.text, fontSize: 24, fontWeight: "800" }}>Week {wp.enrollment.week}</Text>
        <Text style={{ color: t.textMuted, textAlign: "center" }}>
          {wp.summary.approved} approved · {wp.summary.pending} in review · {wp.summary.rejected} to redo
        </Text>
        {features.points && (
          <Text style={{ color: t.textMuted }}>
            {wp.summary.points} pts · {stage.current?.title}
            {stage.next ? ` · ${stage.next.minPoints - wp.summary.points} to ${stage.next.title}` : ""}
          </Text>
        )}
      </Animated.View>

      {wp.enrollment.program.phases.map((p) => {
        const phaseWeeks = wp.weeks.filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek);
        return (
          <View key={p.key} style={{ gap: 10 }}>
            <Text style={{ color: p.color ?? t.primary, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", fontSize: 12, textAlign: "center" }}>
              {p.title} · weeks {p.fromWeek}–{p.toWeek}
            </Text>
            {phaseWeeks.map((w, i) => {
              const slot = SLOT[i % SLOT.length];
              const align = slot === 0 ? "flex-start" : slot === 2 ? "flex-end" : "center";
              const current = w.week === week;
              const locked = w.state === "locked";
              const bg =
                w.state === "approved" ? t.success : w.state === "rejected" ? t.danger : w.state === "pending" ? t.warning : locked ? t.surfaceAlt : t.primary;
              return (
                <Animated.View key={w.week} entering={FadeInDown.delay(Math.min(i * 40, 240)).duration(300)} style={{ alignItems: align, paddingHorizontal: 24 }}>
                  <Pressable
                    disabled={locked}
                    onPress={() => {
                      setSelected(w.week);
                      play("tick");
                    }}
                    style={{
                      width: current ? 86 : 68,
                      height: current ? 86 : 68,
                      borderRadius: 999,
                      backgroundColor: bg,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: locked ? 0.45 : 1,
                      borderWidth: current ? 4 : 0,
                      borderColor: "#FDE68A",
                    }}
                  >
                    <Text style={{ color: locked ? t.textMuted : "#fff", fontWeight: "800", fontSize: current ? 16 : 14 }}>W{w.week}</Text>
                    {current && !locked && <Text style={{ color: "#FDE68A", fontSize: 9, fontWeight: "800" }}>OPEN</Text>}
                  </Pressable>
                  <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4, fontWeight: "600", maxWidth: 140, textAlign: "center" }}>
                    {w.def?.title ?? ""}
                  </Text>
                </Animated.View>
              );
            })}
          </View>
        );
      })}

      {item && (
        <Card>
          <Text style={s.muted}>
            {phaseOfWeek(wp.enrollment.program, item.week)?.title} · {item.def?.mode === "reflect" ? "Reflection week" : "Build week"}
          </Text>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={s.h2}>
              Week {item.week}: {item.def?.title}
            </Text>
            <StatusBadge status={item.state} />
          </View>
          {item.def?.summary ? <Text style={s.text}>{item.def.summary}</Text> : null}
          {(item.def?.tasks ?? []).map((task) => (
            <View key={task.key} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <Text style={{ color: t.primary, fontWeight: "800" }}>•</Text>
              <Text style={[s.text, { flex: 1 }]}>
                {task.title}
                {task.description ? ` — ${task.description}` : ""}
                {task.proof ? " (proof)" : ""}
              </Text>
            </View>
          ))}
          {item.row?.review_note ? <Text style={s.muted}>Coach note: {item.row.review_note}</Text> : null}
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
