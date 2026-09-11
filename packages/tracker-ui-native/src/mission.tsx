import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ProgressRing, RingLabel } from "./ring";
import { Eyebrow, HeroCard, ProgressBar, useTheme } from "./primitives";

/**
 * Today hero + week strip.
 * Same props as before; the dark panel and mascot are gone — one HeroCard
 * shared with the 90-day and Program tabs, then a compact day strip.
 */
export function DailyMission({ day, today, total, done, applicable, streak, best, completed, date, onDay }: {
  day: number; today: number; total: number; done: number; applicable: number; streak: number; best: number; completed: number; date: string; onDay: (day: number | null) => void;
}) {
  const t = useTheme();
  const from = Math.floor((day - 1) / 7) * 7 + 1;
  const finished = applicable > 0 && done >= applicable;
  const left = Math.max(0, applicable - done);
  const last = Math.min(total, from + 6);

  return <View style={{ gap: 14 }}>
    <HeroCard
      visual={
        <ProgressRing ratio={applicable ? done / applicable : 0} color={t.primary} track={t.surfaceAlt} size={96} stroke={10}>
          <RingLabel value={`${done}/${applicable}`} unit="habits done" color={t.text} />
        </ProgressRing>
      }
      title={finished ? "You showed up!" : done > 0 ? "Keep your momentum." : "Let's make today count."}
      sub={finished ? `Day ${day} of ${total} complete. Enjoy it.` : `${left} habit${left === 1 ? "" : "s"} left · Day ${day} of ${total}`}
      meta={
        <View style={{ gap: 12, paddingTop: 12, borderTopWidth: 1, borderColor: t.border }}>
          <ProgressBar ratio={applicable ? done / applicable : 0} />
          <View style={{ flexDirection: "row", gap: 12 }}>
            {[
              { value: `${streak}`, label: "Day streak", icon: "flame" as const },
              { value: `${best}`, label: "Personal best", icon: "trophy" as const },
              { value: `${completed}`, label: "Days complete", icon: "checkmark-circle" as const },
            ].map((stat) => (
              <View key={stat.label} style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Ionicons name={stat.icon} color={t.primary} size={14} />
                  <Text style={{ color: t.text, fontWeight: "700", fontSize: 16, fontVariant: ["tabular-nums"] }}>{stat.value}</Text>
                </View>
                <Text style={{ color: t.textMuted, fontSize: 11 }}>{stat.label}</Text>
              </View>
            ))}
          </View>
        </View>
      }
    />
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous week" disabled={from <= 1} onPress={() => onDay(Math.max(1, from - 7))} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", opacity: from <= 1 ? 0.3 : 1 }}>
          <Ionicons name="chevron-back" size={20} color={t.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Jump to today" onPress={() => onDay(null)} style={{ minHeight: 44, justifyContent: "center" }}>
          <View style={{ alignItems: "center", gap: 2 }}>
            <Eyebrow>{day === today ? "Today" : `Day ${day}`}</Eyebrow>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>Days {from}–{last} · {date}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next week" disabled={from + 7 > today || from + 7 > total} onPress={() => onDay(Math.min(today, from + 7))} style={{ minWidth: 44, minHeight: 44, alignItems: "flex-end", justifyContent: "center", opacity: from + 7 > today || from + 7 > total ? 0.3 : 1 }}>
          <Ionicons name="chevron-forward" size={20} color={t.text} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {Array.from({ length: Math.min(7, total - from + 1) }, (_, i) => from + i).map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`Day ${n}${n === today ? ", today" : ""}`}
            accessibilityState={{ selected: n === day, disabled: n > today }}
            disabled={n > today}
            onPress={() => onDay(n)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 52,
              borderRadius: 14,
              backgroundColor: n === day ? t.primary : t.surface,
              borderWidth: 1,
              borderColor: n === day ? t.primary : n === today ? t.primary : t.border,
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              opacity: n > today ? 0.4 : pressed ? 0.8 : 1,
            })}
          >
            <Text style={{ color: n === day ? t.primaryText : t.text, fontWeight: "600", fontSize: 15, fontVariant: ["tabular-nums"] }}>{n}</Text>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: n === today ? (n === day ? t.primaryText : t.primary) : "transparent" }} />
          </Pressable>
        ))}
      </View>
    </View>
  </View>;
}
