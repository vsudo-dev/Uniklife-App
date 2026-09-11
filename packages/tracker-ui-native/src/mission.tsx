import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ProgressRing, RingLabel } from "./ring";
import { ChunkyPress, GAME, Mascot, ProgressBar, StatChip, shade, useTheme } from "./primitives";

/**
 * Today's hero. The mascot, the ring, a sentence, three stats, and the week
 * as a strip of chunky day tiles you can press.
 *
 * The mascot hops when `done` goes up — the one moment worth animating — and
 * is otherwise still. It sleeps when nothing has been done yet, looks proud
 * when the day is finished.
 */
export function DailyMission({ day, today, total, done, applicable, streak, best, completed, date, onDay }: {
  day: number; today: number; total: number; done: number; applicable: number; streak: number; best: number; completed: number; date: string; onDay: (day: number | null) => void;
}) {
  const t = useTheme();
  const from = Math.floor((day - 1) / 7) * 7 + 1;
  const last = Math.min(total, from + 6);
  const finished = applicable > 0 && done >= applicable;
  const left = Math.max(0, applicable - done);
  const ratio = applicable ? done / applicable : 0;

  return (
    <View style={{ gap: 14 }}>
      {/* Stats across the top, the way a game shows lives and coins. */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
        <StatChip icon="flame" value={String(streak)} color={GAME.fire} />
        <StatChip icon="trophy" value={String(best)} color={GAME.gold} />
        <StatChip icon="checkmark-circle" value={`${completed}/${total}`} color={GAME.green} />
      </View>

      <View
        style={{
          backgroundColor: t.surface,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: finished ? GAME.green : t.border,
          borderBottomWidth: 5,
          borderBottomColor: finished ? shade(GAME.green, 0.2) : shade(t.border, 0.12),
          padding: 18,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Mascot size={68} pulse={done} mood={finished ? "proud" : done === 0 ? "sleepy" : "happy"} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" }}>
              Day {day} of {total}{date ? ` · ${date}` : ""}
            </Text>
            <Text style={{ color: t.text, fontSize: 20, fontWeight: "800", lineHeight: 25 }}>
              {finished ? "Day complete!" : done > 0 ? "Keep going." : "Let's make today count."}
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "600" }}>
              {finished ? "Every habit ticked. Enjoy it." : `${left} habit${left === 1 ? "" : "s"} to go`}
            </Text>
          </View>
          <ProgressRing ratio={ratio} color={finished ? GAME.green : t.primary} track={t.surfaceAlt} size={72} stroke={9}>
            <RingLabel value={`${done}/${applicable}`} unit="" color={t.text} />
          </ProgressRing>
        </View>
        <ProgressBar ratio={ratio} color={finished ? GAME.green : t.primary} />
      </View>

      {/* The week: seven fat tiles. Today has a dot; the open one is raised. */}
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2 }}>
          <ChunkyPress onPress={() => onDay(Math.max(1, from - 7))} disabled={from <= 1} color={t.surface} base={shade(t.border, 0.1)} radius={12} depth={3} accessibilityLabel="Previous week">
            <View style={{ width: 40, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.border, borderRadius: 12 }}>
              <Ionicons name="chevron-back" size={18} color={t.text} />
            </View>
          </ChunkyPress>
          <ChunkyPress onPress={() => onDay(null)} color={t.surface} base={shade(t.border, 0.1)} radius={12} depth={3} accessibilityLabel="Jump to today">
            <View style={{ paddingHorizontal: 14, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.border, borderRadius: 12 }}>
              <Text style={{ color: t.text, fontWeight: "800", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.6 }}>
                {day === today ? "Today" : `Day ${day}`} · {from}–{last}
              </Text>
            </View>
          </ChunkyPress>
          <ChunkyPress onPress={() => onDay(Math.min(today, from + 7))} disabled={from + 7 > today || from + 7 > total} color={t.surface} base={shade(t.border, 0.1)} radius={12} depth={3} accessibilityLabel="Next week">
            <View style={{ width: 40, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.border, borderRadius: 12 }}>
              <Ionicons name="chevron-forward" size={18} color={t.text} />
            </View>
          </ChunkyPress>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {Array.from({ length: Math.min(7, total - from + 1) }, (_, i) => from + i).map((n) => {
            const locked = n > today;
            const open = n === day;
            const isToday = n === today;
            const color = open ? t.primary : t.surface;
            return (
              <View key={n} style={{ flex: 1 }}>
                <ChunkyPress
                  onPress={() => onDay(n)}
                  disabled={locked}
                  color={color}
                  base={open ? shade(t.primary, 0.28) : shade(t.border, 0.1)}
                  radius={14}
                  depth={4}
                  accessibilityLabel={`Day ${n}${isToday ? ", today" : ""}`}
                  accessibilityState={{ selected: open }}
                >
                  <View style={{ minHeight: 56, alignItems: "center", justifyContent: "center", gap: 4, borderWidth: open ? 0 : 2, borderColor: isToday ? t.primary : t.border, borderRadius: 14 }}>
                    {locked ? (
                      <Ionicons name="lock-closed" size={14} color={t.textMuted} />
                    ) : (
                      <Text style={{ color: open ? "#FFFFFF" : t.text, fontWeight: "800", fontSize: 17, fontVariant: ["tabular-nums"] }}>{n}</Text>
                    )}
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: isToday ? (open ? "#FFFFFF" : t.primary) : "transparent" }} />
                  </View>
                </ChunkyPress>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}
