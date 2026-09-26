import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { phaseOfWeek } from "@uniklife/tracker-core";
import { useEnrollment, useHabitGrid } from "@uniklife/tracker-data";
import { GAME, ProgressBar, RADIUS, SPACE, ScreenHeader, useStyles, useTheme } from "./primitives";

/**
 * The 90 days as a training calendar.
 *
 * A sine of sixty-four-point circles made ninety days into a walk you could
 * not scan: a week was seven screens tall, and "where am I" meant hunting a
 * star. A habit programme is a calendar. Each week is one row of seven days.
 * Done, today, open, protected and locked are colours on that cell, and a tap
 * opens the day on Today.
 */

type DayState = "done" | "today" | "open" | "locked" | "exempt";

export function PathScreen({ onPickDay }: { onPickDay?: (day: number) => void }) {
  const s = useStyles();
  const t = useTheme();
  const en = useEnrollment();
  const grid = useHabitGrid();
  const today = grid.enrollment.todayDay;
  const total = grid.enrollment.program.habitDays;
  const program = grid.enrollment.program;

  const weeks = useMemo(() => {
    const n = Math.ceil(total / 7);
    return Array.from({ length: n }, (_, i) => {
      const from = i * 7 + 1;
      const to = Math.min(total, i * 7 + 7);
      const days = Array.from({ length: to - from + 1 }, (_, k) => {
        const day = from + k;
        const st = grid.statuses.find((x) => x.day === day);
        const state: DayState =
          day > today ? "locked" : st?.exempt ? "exempt" : st?.complete ? "done" : day === today ? "today" : "open";
        return { day, state, done: st?.done ?? 0, applicable: st?.applicable ?? 0 };
      });
      const programWeek = Math.max(1, Math.min(program.weeks, Math.round(((i + 1) * program.weeks) / n)));
      const phase = phaseOfWeek(program, programWeek);
      return {
        week: i + 1,
        from,
        to,
        days,
        phase,
        complete: days.every((d) => d.state === "done" || d.state === "exempt"),
      };
    });
  }, [total, today, grid.statuses, program]);

  const phases = useMemo(() => {
    const out: Array<{ key: string; title: string; color: string; weeks: typeof weeks }> = [];
    for (const w of weeks) {
      const key = w.phase?.key ?? "programme";
      const last = out[out.length - 1];
      if (last && last.key === key) last.weeks.push(w);
      else out.push({
        key,
        title: w.phase?.title ?? "Programme",
        color: w.phase?.color ?? t.primary,
        weeks: [w],
      });
    }
    return out;
  }, [weeks, t.primary]);

  if (en.loading || (grid.loading && grid.statuses.length === 0)) {
    return <View style={s.empty}><Text style={s.muted}>Drawing your calendar…</Text></View>;
  }
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today first.</Text></View>;
  if (grid.error) return <View style={s.empty}><Text style={s.error}>Your calendar couldn't load. Reopen this tab to retry.</Text></View>;

  const doneDays = grid.streak.completeDays;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader
        eyebrow={`Day ${today} · week ${Math.ceil(today / 7)} of ${Math.ceil(total / 7)}`}
        title="90 days"
        sub={`${doneDays} complete day${doneDays === 1 ? "" : "s"}`}
      />
      <ProgressBar ratio={total ? doneDays / total : 0} color={t.primary} />

      {phases.map((phase) => {
        const doneWeeks = phase.weeks.filter((w) => w.complete).length;
        return (
          <View key={phase.key} style={{ gap: SPACE.md }}>
            <View style={s.between}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: phase.color }} />
                <Text style={s.label}>{phase.title}</Text>
              </View>
              <Text style={s.muted}>{doneWeeks}/{phase.weeks.length} weeks</Text>
            </View>
            {phase.weeks.map((w) => (
              <View key={w.week} style={{ gap: 6 }}>
                <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "600" }}>
                  Week {w.week} · days {w.from}–{w.to}
                </Text>
                <View style={{ flexDirection: "row", gap: SPACE.xs }}>
                  {w.days.map((d) => (
                    <DayCell key={d.day} day={d} onPress={d.state === "locked" ? undefined : () => onPickDay?.(d.day)} />
                  ))}
                  {Array.from({ length: 7 - w.days.length }, (_, i) => (
                    <View key={`pad-${i}`} style={{ flex: 1 }} />
                  ))}
                </View>
              </View>
            ))}
          </View>
        );
      })}

      <Text style={s.muted}>
        Filled days are complete. The coloured day is today. A snowflake is a protected day off. Locked days have not started.
      </Text>
    </ScrollView>
  );
}

function DayCell({
  day,
  onPress,
}: {
  day: { day: number; state: DayState; done: number; applicable: number };
  onPress?: () => void;
}) {
  const t = useTheme();
  const locked = day.state === "locked";
  const today = day.state === "today";
  const done = day.state === "done";
  const exempt = day.state === "exempt";
  const bg = today ? t.primary : done ? GAME.green : t.surface;
  const fg = today || done ? "#FFFFFF" : exempt ? GAME.sky : t.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Day ${day.day}, ${locked ? "locked" : exempt ? "protected" : done ? "complete" : today ? "today" : `${day.done} of ${day.applicable} habits`}`}
      accessibilityState={{ selected: today, disabled: locked }}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 48,
        borderRadius: RADIUS.sm,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg,
        borderWidth: today || done ? 0 : 1,
        borderColor: exempt ? GAME.sky : t.border,
        opacity: locked ? 0.45 : 1,
      }}
    >
      {done ? (
        <Ionicons name="checkmark" size={16} color={fg} />
      ) : exempt ? (
        <Ionicons name="snow" size={14} color={fg} />
      ) : locked ? (
        <Ionicons name="lock-closed" size={13} color={t.textMuted} />
      ) : (
        <Text style={{ color: fg, fontWeight: "700", fontSize: 14, fontVariant: ["tabular-nums"] }}>{day.day}</Text>
      )}
      <Text style={{ color: today || done ? "rgba(255,255,255,0.85)" : t.textMuted, fontSize: 10, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
        {today ? (day.applicable ? `${day.done}/${day.applicable}` : "Now") : done || exempt || locked ? day.day : day.applicable ? `${day.done}/${day.applicable}` : " "}
      </Text>
    </Pressable>
  );
}
