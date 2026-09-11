import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { phaseOfWeek, stageForPoints } from "@uniklife/tracker-core";
import { useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { Card, ChunkyButton, ChunkyPress, GAME, ProgressBar, ScreenHeader, StatChip, StatusBadge, UnitBanner, shade, tint, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { ProgressRing, RingLabel } from "./ring";
import { useTrackerCues } from "./fx";

function stateColor(state: string, t: ReturnType<typeof useTheme>) {
  if (state === "approved") return GAME.green;
  if (state === "pending") return GAME.fire;
  if (state === "rejected") return t.danger;
  if (state === "locked") return GAME.lock;
  return t.primary;
}

/**
 * The coached programme as units: a banner per phase, a chunky tile per
 * week, and the selected week's tasks as a checklist with one big button.
 */
export function ProgressScreen({ initialWeek }: { initialWeek?: number }) {
  const s = useStyles();
  const t = useTheme();
  const reduced = useReducedMotion();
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
        eyebrow="Coached programme"
        title={`Week ${wp.enrollment.week}`}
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
            <Text style={{ color: t.text, fontWeight: "800", fontSize: 14 }}>{stage.current?.title ?? ""}</Text>
          </View>
          <ProgressBar ratio={wp.summary.ratio} color={GAME.gold} />
          {stage.next ? <Text style={s.muted}>{stage.next.minPoints - wp.summary.points} XP to {stage.next.title}</Text> : null}
        </View>
      ) : null}

      {wp.enrollment.program.phases.map((p, pi) => {
        const phaseWeeks = wp.weeks.filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek);
        if (phaseWeeks.length === 0) return null;
        const approved = phaseWeeks.filter((w) => w.state === "approved").length;
        const color = p.color ?? [t.primary, GAME.sky, GAME.purple, GAME.fire][pi % 4];
        return (
          <View key={p.key} style={{ gap: 10 }}>
            <UnitBanner color={color} eyebrow={`Weeks ${p.fromWeek}–${p.toWeek}`} title={p.title} right={<Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 16 }}>{approved}/{phaseWeeks.length}</Text>} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {phaseWeeks.map((w, i) => {
                const current = w.week === week;
                const locked = w.state === "locked";
                const c = stateColor(w.state, t);
                const on = w.state === "approved" || current;
                return (
                  <Animated.View key={w.week} entering={reduced ? undefined : FadeInDown.delay(Math.min(i * 30, 150)).duration(240)} style={{ width: "31%", flexGrow: 1 }}>
                    <ChunkyPress
                      onPress={() => { setSelected(w.week); play("tick"); }}
                      disabled={locked}
                      color={on ? c : t.surface}
                      base={on ? shade(c, 0.28) : shade(t.border, 0.1)}
                      radius={18}
                      depth={5}
                      accessibilityLabel={`Week ${w.week}, ${w.def?.title ?? ""}, ${w.state}`}
                      accessibilityState={{ selected: current }}
                    >
                      <View style={{ minHeight: 78, alignItems: "center", justifyContent: "center", gap: 4, padding: 10, borderWidth: on ? 0 : 2, borderColor: current ? c : t.border, borderRadius: 18 }}>
                        {locked ? (
                          <Ionicons name="lock-closed" size={20} color={t.textMuted} />
                        ) : w.state === "approved" ? (
                          <Ionicons name="checkmark-circle" size={24} color="#FFFFFF" />
                        ) : (
                          <Text style={{ color: on ? "#FFFFFF" : t.text, fontWeight: "800", fontSize: 20, fontVariant: ["tabular-nums"] }}>{w.week}</Text>
                        )}
                        <Text numberOfLines={1} style={{ color: on ? "rgba(255,255,255,0.9)" : t.textMuted, fontWeight: "700", fontSize: 11 }}>
                          {w.state === "approved" ? "Done" : w.state === "pending" ? "In review" : w.state === "rejected" ? "Redo" : locked ? "Locked" : `Week ${w.week}`}
                        </Text>
                      </View>
                    </ChunkyPress>
                  </Animated.View>
                );
              })}
            </View>
          </View>
        );
      })}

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
          <View style={{ gap: 10 }}>
            {(item.def?.tasks ?? []).map((task, i) => (
              <View key={task.key} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: tint(t.primary, 0.16), alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: t.primary, fontWeight: "800", fontSize: 13 }}>{i + 1}</Text>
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
            <View style={{ backgroundColor: tint(GAME.gold, 0.14), borderRadius: 14, padding: 12, gap: 2 }}>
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
