import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useEnrollment, useHabitGrid } from "@uniklife/tracker-data";
import { useStyles, useTheme } from "./primitives";
import { ProgressRing, RingLabel } from "./ring";

const SLOT = [1, 2, 1, 0, 1]; // zigzag: center, right, center, left, center

export function PathScreen({ onPickDay }: { onPickDay?: (day: number) => void }) {
  const s = useStyles();
  const t = useTheme();
  const en = useEnrollment();
  const grid = useHabitGrid();

  if (en.loading || (grid.loading && grid.statuses.length === 0)) {
    return <View style={s.empty}><Text style={s.muted}>Loading…</Text></View>;
  }
  if (!en.enrolled) {
    return (
      <View style={[s.screen, s.empty]}>
        <Text style={s.muted}>Start the programme from Today first.</Text>
      </View>
    );
  }

  const today = grid.enrollment.todayDay;
  const total = grid.enrollment.program.habitDays;
  const weeks = Math.ceil(total / 7);

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 8 }} contentInsetAdjustmentBehavior="automatic">
      <Animated.View entering={FadeIn.duration(300)} style={{ alignItems: "center", gap: 8, paddingVertical: 8 }}>
        <ProgressRing
          ratio={total > 0 ? grid.streak.completeDays / total : 0}
          color={t.success}
          track={t.surfaceAlt}
          size={120}
          stroke={11}
        >
          <RingLabel value={`${grid.streak.completeDays}`} unit={`of ${total}`} color={t.text} />
        </ProgressRing>
        <Text style={{ color: t.text, fontSize: 22, fontWeight: "800" }}>Your 90-day path</Text>
        <Text style={{ color: t.textMuted, textAlign: "center" }}>
          🔥 {grid.streak.current}-day streak · tap a day to open it
        </Text>
      </Animated.View>

      {Array.from({ length: weeks }, (_, wi) => {
        const from = wi * 7 + 1;
        const to = Math.min(total, from + 6);
        const slice = grid.statuses.filter((st) => st.day >= from && st.day <= to);
        return (
          <View key={wi} style={{ gap: 10, paddingTop: 12 }}>
            <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", textAlign: "center" }}>
              Week {wi + 1}
            </Text>
            {slice.map((st, i) => {
              const slot = SLOT[i % SLOT.length];
              const future = st.day > today;
              const current = st.day === today;
              const bg = future ? t.surfaceAlt : st.exempt ? t.warning : st.complete ? t.success : st.day < today ? t.danger : t.primary;
              const align = slot === 0 ? "flex-start" : slot === 2 ? "flex-end" : "center";
              return (
                <Animated.View
                  key={st.day}
                  entering={FadeInDown.delay(Math.min(i * 20, 200)).duration(280)}
                  style={{ alignItems: align, paddingHorizontal: 28 }}
                >
                  {i > 0 && (
                    <View
                      style={{
                        position: "absolute",
                        top: -12,
                        width: 4,
                        height: 12,
                        backgroundColor: st.complete || st.exempt ? t.success : t.border,
                        alignSelf: "center",
                        left: "50%",
                        marginLeft: -2,
                        opacity: 0.5,
                      }}
                    />
                  )}
                  <Pressable
                    disabled={future}
                    onPress={() => onPickDay?.(st.day)}
                    accessibilityLabel={`Day ${st.day}, ${st.done} of ${st.applicable}`}
                    style={{
                      width: current ? 78 : 62,
                      height: current ? 78 : 62,
                      borderRadius: 999,
                      backgroundColor: bg,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: future ? 0.45 : 1,
                      borderWidth: current ? 4 : 0,
                      borderColor: "#FDE68A",
                      transform: [{ scale: current ? 1.04 : 1 }],
                    }}
                  >
                    <Text style={{ color: future ? t.textMuted : "#fff", fontWeight: "800", fontSize: current ? 18 : 15 }}>{st.day}</Text>
                    {current && <Text style={{ color: "#FDE68A", fontSize: 10, fontWeight: "800" }}>TODAY</Text>}
                  </Pressable>
                </Animated.View>
              );
            })}
          </View>
        );
      })}
    </ScrollView>
  );
}
