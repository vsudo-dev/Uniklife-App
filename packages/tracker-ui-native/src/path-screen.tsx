import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { phaseOfWeek } from "@uniklife/tracker-core";
import { useEnrollment, useHabitGrid } from "@uniklife/tracker-data";
import { HeroCard, ProgressBar, ScreenHeader, SectionLabel, useStyles, useTheme } from "./primitives";
import { ProgressRing, RingLabel } from "./ring";

/**
 * The 90-day road: hero with the streak, then week cards grouped by program
 * phase. Same skeleton as Today and Program — one header, one hero, labelled
 * sections — instead of its own visual language.
 */
export function PathScreen({ onPickDay }: { onPickDay?: (day: number) => void }) {
  const s = useStyles();
  const t = useTheme();
  const en = useEnrollment();
  const grid = useHabitGrid();
  const today = grid.enrollment.todayDay;
  const total = grid.enrollment.program.habitDays;
  const program = grid.enrollment.program;

  const chunks = useMemo(() => {
    const n = Math.ceil(total / 7);
    return Array.from({ length: n }, (_, i) => {
      const from = i * 7 + 1;
      const to = Math.min(total, i * 7 + 7);
      const days = grid.statuses.filter((st) => st.day >= from && st.day <= to);
      // Map the 90-day chunks onto the program's week plan so phases apply.
      const programWeek = Math.max(1, Math.min(program.weeks, Math.round(((i + 1) * program.weeks) / n)));
      return { week: i + 1, programWeek, from, to, days, phase: phaseOfWeek(program, programWeek) };
    });
  }, [total, grid.statuses, program]);

  const phases = useMemo(() => {
    const out: Array<{ key: string; title: string; color?: string; chunks: typeof chunks }> = [];
    for (const c of chunks) {
      const key = c.phase?.key ?? "all";
      const last = out[out.length - 1];
      if (last && last.key === key) last.chunks.push(c);
      else out.push({ key, title: c.phase?.title ?? "Journey", color: c.phase?.color, chunks: [c] });
    }
    return out;
  }, [chunks]);

  if (en.loading || (grid.loading && grid.statuses.length === 0)) return <View style={s.empty}><Text style={s.muted}>Loading your journey…</Text></View>;
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today first.</Text></View>;
  if (grid.error) return <View style={s.empty}><Text style={s.error}>Your journey couldn't load. Please reopen this tab to retry.</Text></View>;

  const currentWeek = Math.min(chunks.length, Math.max(1, Math.ceil(today / 7)));

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader
        eyebrow="The long game"
        title={`${total}-day journey`}
        sub={`Day ${today} · Week ${currentWeek} of ${chunks.length} · ${grid.streak.completeDays} complete`}
      />

      <HeroCard
        visual={
          <ProgressRing ratio={total ? grid.streak.completeDays / total : 0} color={t.primary} track={t.surfaceAlt} size={96} stroke={10}>
            <RingLabel value={String(grid.streak.completeDays)} unit="days complete" color={t.text} />
          </ProgressRing>
        }
        title={`${grid.streak.current}-day streak`}
        sub={`Best ${grid.streak.longest} days · one day at a time`}
        meta={<ProgressBar ratio={total ? grid.streak.completeDays / total : 0} />}
      />

      {phases.map((p) => {
        const doneWeeks = p.chunks.filter((c) => c.days.length > 0 && c.days.every((d) => d.complete)).length;
        return (
          <View key={p.key}>
            <SectionLabel title={p.title} count={`${doneWeeks}/${p.chunks.length} weeks`} />
            <View style={{ gap: 10, paddingTop: 12 }}>
              {p.chunks.map((item) => {
                const active = today >= item.from && today <= item.to;
                const complete = item.days.filter((d) => d.complete).length;
                const span = item.to - item.from + 1;
                const finished = complete === span;
                const future = item.from > today;
                return (
                  <View key={item.week} style={[s.card, active && { borderColor: t.primary, borderWidth: 1 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
                        <Ionicons
                          name={finished ? "trophy" : future ? "lock-closed" : active ? "flag" : "flag-outline"}
                          size={22}
                          color={active ? t.primary : finished ? t.success : t.textMuted}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: t.text, fontSize: 14, fontWeight: "500", lineHeight: 20 }}>
                          Week {item.week}{item.phase ? ` · ${item.phase.title}` : ""}
                        </Text>
                        <Text style={s.muted}>
                          {active ? "You are here · " : future ? "Coming up · " : `${complete} of ${span} days · `}Days {item.from}–{item.to}
                        </Text>
                      </View>
                      {active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.primary }} />}
                    </View>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      {item.days.map((st) => {
                        const locked = st.day > today;
                        const current = st.day === today;
                        return (
                          <Pressable
                            key={st.day}
                            disabled={locked}
                            accessibilityRole="button"
                            accessibilityLabel={`Day ${st.day}, ${locked ? "locked" : st.exempt ? "protected" : st.complete ? "complete" : `${st.done} of ${st.applicable} habits`}`}
                            accessibilityState={{ disabled: locked, selected: current }}
                            onPress={() => onPickDay?.(st.day)}
                            style={({ pressed }) => ({
                              flex: 1,
                              minHeight: 48,
                              paddingVertical: 6,
                              borderRadius: 12,
                              borderWidth: 1,
                              borderColor: current ? t.primary : st.complete ? t.success : t.border,
                              backgroundColor: current ? t.primary : st.complete ? t.success + "1A" : st.exempt ? t.warning + "14" : t.surfaceAlt,
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 2,
                              opacity: locked ? 0.45 : pressed ? 0.8 : 1,
                            })}
                          >
                            <Ionicons
                              name={locked ? "lock-closed" : st.complete ? "checkmark" : st.exempt ? "snow" : current ? "play" : "ellipse-outline"}
                              size={15}
                              color={current ? t.primaryText : st.complete ? t.success : st.exempt ? t.warning : t.textMuted}
                            />
                            <Text style={{ color: current ? t.primaryText : t.text, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                              {st.day}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}

      <Text style={[s.muted, { paddingHorizontal: 4, paddingTop: 4 }]}>
        Complete · today · protected · locked upcoming. Tap a day to open it in Today.
      </Text>
    </ScrollView>
  );
}
