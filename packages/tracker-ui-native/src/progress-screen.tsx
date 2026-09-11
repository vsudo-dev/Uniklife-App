import { useState } from "react";
import { Pressable, ScrollView, Text, View, StyleSheet } from "react-native";
import { phaseOfWeek, stageForPoints } from "@uniklife/tracker-core";
import { useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { Bar, Button, Card, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";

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

  if (!wp.enrollment.enrolled && !wp.loading) {
    return (
      <View style={[s.screen, s.empty]}>
        <Text style={s.muted}>Start the tracker first.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card>
        <Text style={s.title}>Week {wp.enrollment.week}</Text>
        <Bar ratio={wp.summary.ratio} />
        <Text style={s.muted}>
          {wp.summary.approved} approved · {wp.summary.pending} in review · {wp.summary.rejected} to redo
        </Text>
        {features.points && (
          <Text style={s.muted}>
            {wp.summary.points} points · {stage.current?.title}
            {stage.next ? ` · ${stage.next.minPoints - wp.summary.points} to ${stage.next.title}` : ""}
          </Text>
        )}
      </Card>

      {wp.enrollment.program.phases.map((p) => (
        <View key={p.key} style={{ gap: 8 }}>
          <Text style={[s.label, { color: p.color }]}>
            {p.title} · weeks {p.fromWeek}–{p.toWeek}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {wp.weeks
              .filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek)
              .map((w) => (
                <Pressable
                  key={w.week}
                  disabled={w.state === "locked"}
                  onPress={() => setSelected(w.week)}
                  style={{
                    flexGrow: 1,
                    minWidth: 150,
                    padding: 12,
                    gap: 4,
                    borderRadius: t.radius - 4,
                    backgroundColor: t.surface,
                    borderWidth: w.week === week ? 2 : StyleSheet.hairlineWidth,
                    borderColor: w.week === week ? t.primary : t.border,
                    opacity: w.state === "locked" ? 0.5 : 1,
                  }}
                >
                  <View style={s.between}>
                    <Text style={[s.text, { fontWeight: "700" }]}>Week {w.week}</Text>
                    <StatusBadge status={w.state} />
                  </View>
                  <Text style={s.muted}>{w.def?.title ?? ""}</Text>
                </Pressable>
              ))}
          </View>
        </View>
      ))}

      {item && (
        <Card>
          <Text style={s.muted}>
            {phaseOfWeek(wp.enrollment.program, item.week)?.title} · {item.def?.mode === "reflect" ? "Reflection week" : "Build week"}
          </Text>
          <Text style={s.h2}>
            Week {item.week}: {item.def?.title}
          </Text>
          {item.def?.summary ? <Text style={s.text}>{item.def.summary}</Text> : null}
          {(item.def?.tasks ?? []).map((task) => (
            <Text key={task.key} style={s.text}>
              • {task.title}
              {task.description ? ` — ${task.description}` : ""}
            </Text>
          ))}
          {item.row?.review_note ? <Text style={s.muted}>Coach note: {item.row.review_note}</Text> : null}
          {features.weeklyProof && item.state !== "locked" && (
            <Button
              title={item.state === "open" ? "Submit proof" : item.state === "rejected" ? "Resubmit" : "Submit again"}
              variant="primary"
              onPress={() => setSubmitWeek(item.week)}
            />
          )}
        </Card>
      )}

      {features.weeklyProof && (
        <SubmitSheet open={submitWeek != null} onClose={() => setSubmitWeek(null)} scope="weekly" week={submitWeek ?? week} day={wp.enrollment.todayDay} />
      )}
    </ScrollView>
  );
}
