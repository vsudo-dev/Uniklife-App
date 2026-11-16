import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { phaseOfWeek, stageForPoints } from "@uniklife/tracker-core";
import { useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { Card, ChunkyButton, GAME, ProgressBar, RADIUS, SPACE, ScreenHeader, StatChip, StatusBadge, tint, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { ProgressRing, RingLabel } from "./ring";
import { useTrackerCues } from "./fx";

function stageProgress(from: number, next: number | null, points: number) {
  if (next == null) return 1;
  const span = next - from;
  if (span <= 0) return 0;
  return (points - from) / span;
}

function weekInstruction(state: string) {
  if (state === "approved") return "Approved. This week counts toward your score.";
  if (state === "pending") return "Your coach has this. Send a new proof only if something changed.";
  if (state === "rejected") return "Sent back. Read the note, then resubmit.";
  if (state === "locked") return "This week opens when you reach it.";
  return "Do the tasks, then send the week's proof.";
}

function stateColor(state: string, t: ReturnType<typeof useTheme>) {
  if (state === "approved") return GAME.green;
  if (state === "pending") return GAME.fire;
  if (state === "rejected") return t.danger;
  if (state === "locked") return GAME.lock;
  return t.primary;
}

/**
 * The coached weeks. A strip to pick the week, then that week's tasks
 * immediately under it — the work is never below a map you have to scroll past.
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
    return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the tracker first.</Text></View>;
  }

  const itemPhase = item ? phaseOfWeek(wp.enrollment.program, item.week) : null;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader
        eyebrow={itemPhase?.title ?? "Coached programme"}
        title={item?.def?.title ? `Week ${item.week} · ${item.def.title}` : `Week ${week}`}
        sub={`${wp.summary.approved} approved · ${wp.summary.pending} in review · ${wp.summary.rejected} to redo`}
        right={
          <ProgressRing ratio={wp.summary.ratio} color={GAME.green} track={t.surfaceAlt} size={64} stroke={8}>
            <RingLabel value={`${wp.summary.approved}`} unit={`/${wp.enrollment.program.scoringWeeks}`} color={t.text} />
          </ProgressRing>
        }
      />

      {features.points ? (
        <View style={[s.card, { gap: 10 }]}>
          <View style={s.between}>
            <StatChip icon="sparkles" value={`${wp.summary.points}`} label="XP" color={GAME.gold} />
            <Text style={{ color: t.text, fontWeight: "600", fontSize: 14 }}>{stage.current?.title ?? ""}</Text>
          </View>
          <ProgressBar ratio={stageProgress(stage.current?.minPoints ?? 0, stage.next?.minPoints ?? null, wp.summary.points)} color={GAME.gold} />
          {stage.next ? <Text style={s.muted}>{stage.next.minPoints - wp.summary.points} XP to {stage.next.title}</Text> : null}
        </View>
      ) : null}

      <View style={{ gap: SPACE.sm }}>
        <Text style={s.label}>Weeks</Text>
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACE.sm, paddingVertical: 2 }}>
          {wp.weeks.map((w) => {
            const current = w.week === week;
            const locked = w.state === "locked";
            const c = stateColor(w.state, t);
            return (
              <Pressable
                key={w.week}
                onPress={() => { if (!locked) { setSelected(w.week); play("tick"); } }}
                disabled={locked}
                accessibilityRole="button"
                accessibilityLabel={`Week ${w.week}, ${w.def?.title ?? ""}, ${w.state}`}
                accessibilityState={{ selected: current, disabled: locked }}
                style={{
                  width: 92,
                  minHeight: 72,
                  borderRadius: RADIUS.lg,
                  borderCurve: "continuous",
                  paddingHorizontal: SPACE.sm,
                  paddingVertical: SPACE.md,
                  justifyContent: "center",
                  gap: 4,
                  backgroundColor: current ? c : t.surface,
                  borderWidth: current ? 0 : 1,
                  borderColor: t.border,
                  opacity: locked ? 0.45 : 1,
                }}
              >
                <Text style={{ color: current ? "rgba(255,255,255,0.85)" : t.textMuted, fontSize: 11, fontWeight: "600" }}>
                  Week {w.week}{locked ? "" : w.state === "approved" ? " · Done" : w.state === "pending" ? " · In review" : w.state === "rejected" ? " · Redo" : ""}
                </Text>
                <Text numberOfLines={2} style={{ color: current ? "#FFFFFF" : t.text, fontSize: 14, fontWeight: "600" }}>
                  {locked ? "Locked" : w.def?.title ?? `Week ${w.week}`}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {item && (
        <Card style={{ borderColor: stateColor(item.state, t), gap: 14 }}>
          <View style={s.between}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.label}>{itemPhase?.title ?? "Week"} · {item.def?.mode === "reflect" ? "Reflect" : "Build"}</Text>
              <Text style={s.h2}>Week {item.week}: {item.def?.title}</Text>
            </View>
            <StatusBadge status={item.state} />
          </View>
          {item.def?.summary ? <Text style={s.text}>{item.def.summary}</Text> : null}
          <Text style={s.muted}>{weekInstruction(item.state)}</Text>
          <View style={{ gap: 10 }}>
            {(item.def?.tasks ?? []).map((task, i) => (
              <View key={task.key} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: tint(t.primary, 0.16), alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: t.primary, fontWeight: "600", fontSize: 13 }}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.text, { fontWeight: "700" }]}>{task.title}</Text>
                  {task.description ? <Text style={s.muted}>{task.description}</Text> : null}
                </View>
                {task.proof ? <Ionicons name="camera" size={16} color={t.textMuted} /> : null}
              </View>
            ))}
          </View>
          {item.row?.review_note ? (
            <View style={{ backgroundColor: tint(GAME.gold, 0.14), borderRadius: RADIUS.md, padding: SPACE.md, gap: 2 }}>
              <Text style={s.label}>Coach note</Text>
              <Text style={s.text}>{item.row.review_note}</Text>
            </View>
          ) : null}
          {features.weeklyProof && item.state !== "locked" && (
            <ChunkyButton
              title={item.state === "open" ? "Submit this week" : item.state === "rejected" ? "Resubmit" : "Submit again"}
              color={item.state === "rejected" ? t.danger : GAME.green}
              onPress={() => { play("tick"); setSubmitWeek(item.week); }}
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
