import { useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, useReducedMotion } from "react-native-reanimated";
import { ProgressRing, RingLabel } from "./ring";
import { useTheme } from "./primitives";

/** A short, event-driven character reaction: no idle loops or animation timers. */
function Companion({ done }: { done: number }) {
  const reduced = useReducedMotion();
  const bounce = useSharedValue(1);
  const previous = useRef(done);
  useEffect(() => {
    if (!reduced && done > previous.current) bounce.value = withSequence(withSpring(1.12), withSpring(1));
    previous.current = done;
  }, [done, reduced, bounce]);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }, { rotate: `${(bounce.value - 1) * -90}deg` }] }));
  return <Animated.View accessible={false} style={[{ width: 62, height: 62, backgroundColor: "#C5F277", borderRadius: 23, borderBottomWidth: 5, borderColor: "#8EBD49", alignItems: "center", justifyContent: "center", gap: 7 }, motion]}>
    <View style={{ flexDirection: "row", gap: 16 }}><View style={{ width: 7, height: 10, backgroundColor: "#20362C", borderRadius: 8 }} /><View style={{ width: 7, height: 10, backgroundColor: "#20362C", borderRadius: 8 }} /></View>
    <View style={{ width: 17, height: 8, borderBottomWidth: 3, borderColor: "#20362C", borderRadius: 10 }} />
  </Animated.View>;
}

export function DailyMission({ day, today, total, done, applicable, streak, best, completed, date, onDay }: {
  day: number; today: number; total: number; done: number; applicable: number; streak: number; best: number; completed: number; date: string; onDay: (day: number | null) => void;
}) {
  const t = useTheme();
  const from = Math.floor((day - 1) / 7) * 7 + 1;
  const finished = applicable > 0 && done >= applicable;
  return <View style={{ gap: 18 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, gap: 4 }}><Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "800", letterSpacing: 1.5 }}>YOUR DAILY RESET</Text><Text style={{ color: t.text, fontSize: 30, fontWeight: "800", letterSpacing: -1 }}>Small wins. Big change.</Text></View>
    </View>
    <View style={{ backgroundColor: "#173C35", borderRadius: 28, padding: 22, gap: 22 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><Companion done={done} /><View style={{ flex: 1, gap: 5 }}><Text style={{ color: "#C5F277", fontSize: 12, fontWeight: "800", letterSpacing: 1 }}>DAY {day} / {total}</Text><Text style={{ color: "#fff", fontSize: 21, fontWeight: "800" }}>{finished ? "You showed up!" : done ? "Keep your momentum." : "Let’s make today count."}</Text></View></View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 20 }}>
        <ProgressRing ratio={applicable ? done / applicable : 0} color="#C5F277" track="#35564E" size={108} stroke={10}><RingLabel value={`${done}/${applicable}`} unit="habits done" color="#fff" /></ProgressRing>
        <View style={{ flex: 1, gap: 7 }}><Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>{finished ? "Daily mission complete" : "Your daily mission"}</Text><Text style={{ color: "#C6DBD4", fontSize: 14, lineHeight: 21 }}>{finished ? "Take a moment to enjoy your progress." : `${Math.max(0, applicable - done)} habits left. One small action at a time.`}</Text></View>
      </View>
      <View style={{ flexDirection: "row", borderTopWidth: 1, borderColor: "#35564E", paddingTop: 16, gap: 12 }}>{[{ value: `${streak}`, label: "Day streak", icon: "flame" }, { value: `${best}`, label: "Personal best", icon: "trophy" }, { value: `${completed}`, label: "Days complete", icon: "checkmark-circle" }].map(stat => <View key={stat.label} style={{ flex: 1, gap: 5 }}><View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><Ionicons name={stat.icon as "flame"} color="#C5F277" size={16} /><Text style={{ color: "#fff", fontWeight: "800", fontSize: 21 }}>{stat.value}</Text></View><Text style={{ color: "#C6DBD4", fontSize: 11 }}>{stat.label}</Text></View>)}</View>
    </View>
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous week" disabled={from <= 1} onPress={() => onDay(Math.max(1, from - 7))} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", opacity: from <= 1 ? 0.3 : 1 }}><Ionicons name="chevron-back" size={20} color={t.text} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Jump to today" onPress={() => onDay(null)} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: t.text, fontWeight: "700" }}>{day === today ? "Today" : `Day ${day}`} · {date}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next week" disabled={from + 7 > today || from + 7 > total} onPress={() => onDay(Math.min(today, from + 7))} style={{ minWidth: 44, minHeight: 44, alignItems: "flex-end", justifyContent: "center", opacity: from + 7 > today || from + 7 > total ? 0.3 : 1 }}><Ionicons name="chevron-forward" size={20} color={t.text} /></Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>{Array.from({ length: Math.min(7, total - from + 1) }, (_, i) => from + i).map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={`Day ${n}${n === today ? ', today' : ''}`} accessibilityState={{ selected: n === day, disabled: n > today }} disabled={n > today} onPress={() => onDay(n)} style={({ pressed }) => ({ flex: 1, minHeight: 58, borderRadius: 16, backgroundColor: n === day ? t.primary : t.surface, borderWidth: 1, borderBottomWidth: pressed ? 1 : 3, borderColor: n === day ? t.primary : t.border, alignItems: "center", justifyContent: "center", gap: 4, opacity: n > today ? 0.4 : 1 })}><Text style={{ color: n === day ? t.primaryText : t.text, fontWeight: "800", fontSize: 16 }}>{n}</Text><View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: n === today ? (n === day ? t.primaryText : t.primary) : "transparent" }} /></Pressable>)}</View>
    </View>
  </View>;
}
