import { useMemo } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEnrollment, useHabitGrid } from "@uniklife/tracker-data";
import { useStyles, useTheme } from "./primitives";
import { ProgressRing, RingLabel } from "./ring";

export function PathScreen({ onPickDay }: { onPickDay?: (day: number) => void }) {
  const s = useStyles();
  const t = useTheme();
  const en = useEnrollment();
  const grid = useHabitGrid();
  const today = grid.enrollment.todayDay;
  const total = grid.enrollment.program.habitDays;
  const weeks = useMemo(() => Array.from({ length: Math.ceil(total / 7) }, (_, i) => ({
    week: i + 1, from: i * 7 + 1, to: Math.min(total, i * 7 + 7),
    days: grid.statuses.filter(st => st.day >= i * 7 + 1 && st.day <= i * 7 + 7),
  })), [total, grid.statuses]);

  if (en.loading || (grid.loading && grid.statuses.length === 0)) return <View style={s.empty}><Text style={s.muted}>Loading your journey…</Text></View>;
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today first.</Text></View>;
  if (grid.error) return <View style={s.empty}><Text style={s.error}>Your journey couldn’t load. Please reopen this tab to retry.</Text></View>;

  return <FlatList
    style={s.screen}
    contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}
    data={weeks}
    keyExtractor={item => String(item.week)}
    initialNumToRender={3}
    maxToRenderPerBatch={3}
    windowSize={5}
    ListHeaderComponent={<View style={{ gap: 18, paddingBottom: 10 }}>
      <View style={{ gap: 6 }}><Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "800", letterSpacing: 1.5 }}>THE LONG GAME</Text><Text style={{ color: t.text, fontSize: 32, fontWeight: "800", letterSpacing: -1 }}>Your {total}-day journey</Text><Text style={{ color: t.textMuted, fontSize: 14, lineHeight: 21 }}>Build a rhythm. Collect small wins. See how far you go.</Text></View>
      <View style={{ backgroundColor: "#173C35", borderRadius: 28, padding: 22, flexDirection: "row", alignItems: "center", gap: 20 }}>
        <ProgressRing ratio={total ? grid.streak.completeDays / total : 0} color="#C5F277" track="#35564E" size={100} stroke={9}><RingLabel value={String(grid.streak.completeDays)} unit="days complete" color="#fff" /></ProgressRing>
        <View style={{ flex: 1, gap: 8 }}><Text style={{ color: "#C5F277", fontSize: 12, fontWeight: "800", letterSpacing: 1 }}>ONE DAY AT A TIME</Text><Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>{grid.streak.current}-day streak</Text><Text style={{ color: "#C6DBD4", fontSize: 13 }}>Your best: {grid.streak.longest} days</Text></View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>{[{ label: "Complete", icon: "checkmark-circle", color: t.success }, { label: "Revisit", icon: "ellipse-outline", color: t.textMuted }, { label: "Protected", icon: "snow", color: t.warning }].map(item => <View key={item.label} style={{ flexDirection: "row", gap: 5, alignItems: "center" }}><Ionicons name={item.icon as "snow"} size={16} color={item.color} /><Text style={s.muted}>{item.label}</Text></View>)}</View>
    </View>}
    renderItem={({ item }) => {
      const active = today >= item.from && today <= item.to;
      const complete = item.days.filter(d => d.complete).length;
      const future = item.from > today;
      return <View style={{ backgroundColor: t.surface, borderRadius: 24, borderWidth: active ? 2 : 1, borderColor: active ? t.primary : t.border, padding: 16, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: t.surfaceAlt, alignItems: "center", justifyContent: "center" }}><Ionicons name={complete === item.to - item.from + 1 ? "trophy" : future ? "lock-closed" : "flag"} size={22} color={active ? t.primary : t.textMuted} /></View>
          <View style={{ flex: 1, gap: 3 }}><Text style={{ color: t.text, fontSize: 17, fontWeight: "800" }}>Week {item.week}</Text><Text style={s.muted}>{active ? "You are here" : future ? "Coming up" : `${complete} days complete`} · Days {item.from}–{item.to}</Text></View>
          {active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.primary }} />}
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {item.days.map(st => {
            const locked = st.day > today;
            const current = st.day === today;
            const color = st.complete ? t.success : st.exempt ? t.warning : current ? t.primary : t.textMuted;
            return <Pressable key={st.day} disabled={locked} accessibilityRole="button" accessibilityLabel={`Day ${st.day}, ${locked ? 'locked' : st.exempt ? 'protected' : st.complete ? 'complete' : `${st.done} of ${st.applicable} habits`}`} accessibilityState={{ disabled: locked, selected: current }} onPress={() => onPickDay?.(st.day)} style={({ pressed }) => ({ flex: 1, minHeight: 65, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderBottomWidth: pressed ? 1 : 4, borderColor: current ? t.primary : t.border, backgroundColor: current ? t.primary : t.surfaceAlt, alignItems: "center", justifyContent: "center", gap: 6, opacity: locked ? 0.45 : 1, transform: [{ translateY: pressed ? 3 : 0 }] })}>
              <Ionicons name={locked ? "lock-closed" : st.complete ? "checkmark-circle" : st.exempt ? "snow" : current ? "play" : "ellipse-outline"} size={18} color={current ? t.primaryText : color} />
              <Text style={{ color: current ? t.primaryText : t.text, fontSize: 12, fontWeight: "800" }}>{st.day}</Text>
            </Pressable>;
          })}
        </View>
      </View>;
    }}
  />;
}
