import { useMemo } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { phaseOfWeek } from "@uniklife/tracker-core";
import { useEnrollment, useHabitGrid } from "@uniklife/tracker-data";
import { ChunkyPress, GAME, Mascot, UnitBanner, shade, tint, useStyles, useTheme } from "./primitives";

/**
 * The 90-day road as a road: nodes winding down the screen, one per day,
 * grouped into weekly units under a coloured banner.
 *
 * WHY A PATH AND NOT A LIST
 *
 * Ninety of anything is a wall. Ninety days laid out as a trail you walk down
 * — done days lit green behind you, today raised and marked, the rest greyed
 * and locked ahead — is a story with a position in it. That is the whole
 * trick of the Duolingo map, and a habit programme is the same shape: a long
 * sequence you are somewhere along.
 *
 * The zigzag is a sine over the index, so it costs nothing and needs no layout
 * pass. Nothing here animates on its own; the only motion is the press.
 */

type DayState = "done" | "today" | "open" | "locked" | "exempt";

const NODE = 64;
const ROW = 84;

export function PathScreen({ onPickDay }: { onPickDay?: (day: number) => void }) {
  const s = useStyles();
  const t = useTheme();
  const { width } = useWindowDimensions();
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
      return { week: i + 1, from, to, days, phase, complete: days.every((d) => d.state === "done" || d.state === "exempt") };
    });
  }, [total, today, grid.statuses, program]);

  if (en.loading || (grid.loading && grid.statuses.length === 0)) {
    return <View style={s.empty}><Mascot size={56} mood="sleepy" /><Text style={s.muted}>Drawing your road…</Text></View>;
  }
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today first.</Text></View>;
  if (grid.error) return <View style={s.empty}><Text style={s.error}>Your road couldn't load. Reopen this tab to retry.</Text></View>;

  const amplitude = Math.min(96, (width - 32) / 2 - NODE / 2 - 12);
  const doneDays = grid.streak.completeDays;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 4 }}>
        <Mascot size={52} mood={doneDays >= total ? "proud" : "happy"} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.title}>{total}-day road</Text>
          <Text style={s.muted}>Day {today} · {doneDays} done · {grid.streak.current}-day streak</Text>
        </View>
      </View>

      {weeks.map((w, wi) => {
        const color = w.phase?.color ?? [t.primary, GAME.sky, GAME.purple, GAME.fire][wi % 4];
        return (
          <View key={w.week} style={{ gap: 4 }}>
            <UnitBanner
              color={color}
              eyebrow={`Week ${w.week}${w.phase ? ` · ${w.phase.title}` : ""}`}
              title={w.complete ? "Week complete" : `Days ${w.from}–${w.to}`}
              right={
                w.complete ? (
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="trophy" size={20} color="#FFFFFF" />
                  </View>
                ) : null
              }
            />
            <View style={{ height: w.days.length * ROW + 24, position: "relative" }}>
              {w.days.map((d, i) => {
                const x = Math.sin((i / 6) * Math.PI * 2 + wi) * amplitude;
                const top = 12 + i * ROW;
                const fill =
                  d.state === "done" ? GAME.green
                  : d.state === "exempt" ? GAME.sky
                  : d.state === "today" ? t.primary
                  : d.state === "open" ? t.surface
                  : t.surfaceAlt;
                const base =
                  d.state === "locked" ? shade(t.surfaceAlt, 0.12)
                  : d.state === "open" ? shade(t.border, 0.12)
                  : shade(fill, 0.28);
                const isToday = d.state === "today";
                const size = isToday ? NODE + 8 : NODE;
                return (
                  <View key={d.day} style={{ position: "absolute", top, left: "50%", marginLeft: -size / 2 + x, alignItems: "center" }}>
                    {isToday ? (
                      <View style={{ position: "absolute", top: -30, backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <Text style={{ color: t.primary, fontWeight: "800", fontSize: 11, letterSpacing: 1 }}>TODAY</Text>
                      </View>
                    ) : null}
                    <ChunkyPress
                      onPress={() => onPickDay?.(d.day)}
                      disabled={d.state === "locked"}
                      color={fill}
                      base={base}
                      radius={size / 2}
                      depth={isToday ? 7 : 6}
                      accessibilityLabel={`Day ${d.day}, ${d.state === "locked" ? "locked" : d.state === "exempt" ? "protected" : d.state === "done" ? "complete" : `${d.done} of ${d.applicable} habits`}`}
                      accessibilityState={{ selected: isToday }}
                    >
                      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center", borderRadius: size / 2, borderWidth: d.state === "open" ? 2 : 0, borderColor: t.border }}>
                        {d.state === "done" ? (
                          <Ionicons name="checkmark" size={30} color="#FFFFFF" />
                        ) : d.state === "exempt" ? (
                          <Ionicons name="snow" size={24} color="#FFFFFF" />
                        ) : d.state === "locked" ? (
                          <Ionicons name="lock-closed" size={22} color={t.textMuted} />
                        ) : d.state === "today" ? (
                          <Ionicons name="star" size={28} color="#FFFFFF" />
                        ) : (
                          <Text style={{ color: t.text, fontWeight: "800", fontSize: 16, fontVariant: ["tabular-nums"] }}>{d.done}/{d.applicable}</Text>
                        )}
                      </View>
                    </ChunkyPress>
                    <Text style={{ color: d.state === "locked" ? t.textMuted : t.text, fontSize: 11, fontWeight: "800", marginTop: 6 }}>
                      Day {d.day}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}

      <View style={{ alignItems: "center", gap: 6, paddingTop: 8, opacity: doneDays >= total ? 1 : 0.6 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: doneDays >= total ? GAME.gold : tint(GAME.gold, 0.2), borderBottomWidth: 6, borderBottomColor: shade(GAME.gold, 0.28), alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="trophy" size={34} color={doneDays >= total ? "#FFFFFF" : GAME.gold} />
        </View>
        <Text style={{ color: t.text, fontWeight: "800", fontSize: 15 }}>{total} days</Text>
      </View>
    </ScrollView>
  );
}
