import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ProgressRing, RingLabel } from "./ring";
import { Eyebrow, GAME, HeroCard, MetaRow, RADIUS, SPACE, useStyles, useTheme } from "./primitives";

/**
 * Today's summary.
 *
 * One date, one ring, one week. The ring is the only progress drawing on the
 * screen — a second bar under the same fraction was the same fact said twice,
 * and a mascot beside the ring was what squeezed the headline on a small phone.
 * The streak sits in the header's right slot, which is where a training app
 * puts the number you came to protect.
 */
export function DailyMission({ day, today, total, done, applicable, streak, best, completed, date, onDay }: {
  day: number; today: number; total: number; done: number; applicable: number; streak: number; best: number; completed: number; date: string; onDay: (day: number | null) => void;
}) {
  const t = useTheme();
  const s = useStyles();
  const from = Math.floor((day - 1) / 7) * 7 + 1;
  const last = Math.min(total, from + 6);
  const finished = applicable > 0 && done >= applicable;
  const left = Math.max(0, applicable - done);
  const ratio = applicable ? done / applicable : 0;
  const when = pretty(date);

  return (
    <View style={{ gap: SPACE.lg }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: SPACE.md }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Eyebrow>{when || "Today"}</Eyebrow>
          <Text style={s.title}>Day {day} of {total}</Text>
          <Text style={s.muted}>
            {finished ? "Every habit is done" : applicable === 0 ? "Nothing scheduled" : `${left} of ${applicable} habits left`}
          </Text>
        </View>
        <View style={{ flexShrink: 0, alignItems: "flex-end", gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Ionicons name="flame" size={18} color={streak > 0 ? GAME.fire : t.textMuted} />
            <Text selectable style={{ color: t.text, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{streak}</Text>
          </View>
          <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "600" }}>day streak</Text>
        </View>
      </View>

      <HeroCard
        visual={
          <ProgressRing ratio={ratio} color={finished ? GAME.green : t.primary} track={t.surfaceAlt} size={84} stroke={9}>
            <RingLabel value={`${done}/${applicable}`} unit="" color={t.text} />
          </ProgressRing>
        }
        title={finished ? "Day complete" : left === 1 ? "1 habit left" : `${left} habits left`}
        sub={finished ? "The streak is safe. Come back tomorrow." : "Work down the list. Each row saves as you go."}
        meta={
          <MetaRow
            items={[
              { label: "Best streak", value: String(best) },
              { label: "Days done", value: `${completed}/${total}` },
              { label: "This week", value: `${from}–${last}` },
            ]}
          />
        }
      />

      <View style={{ gap: SPACE.sm }}>
        <View style={s.between}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}>
            <WeekStep icon="chevron-back" label="Previous week" disabled={from <= 1} onPress={() => onDay(Math.max(1, from - 7))} />
            <Text style={s.label}>Days {from}–{last}</Text>
            <WeekStep
              icon="chevron-forward"
              label="Next week"
              disabled={from + 7 > today || from + 7 > total}
              onPress={() => onDay(Math.min(today, from + 7))}
            />
          </View>
          {day !== today ? (
            <Pressable onPress={() => onDay(null)} accessibilityRole="button" accessibilityLabel="Back to today" hitSlop={8}>
              <Text style={{ color: t.primary, fontSize: 14, fontWeight: "600" }}>Today</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
            {Array.from({ length: Math.min(7, total - from + 1) }, (_, i) => from + i).map((n) => {
              const locked = n > today;
              const open = n === day;
              const isToday = n === today;
              const letter = weekday(date, n - day);
              return (
                <Pressable
                  key={n}
                  onPress={() => onDay(n)}
                  disabled={locked}
                  accessibilityRole="button"
                  accessibilityLabel={`Day ${n}${isToday ? ", today" : ""}${locked ? ", locked" : ""}`}
                  accessibilityState={{ selected: open, disabled: locked }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 48,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 1,
                    borderRadius: RADIUS.sm,
                    borderCurve: "continuous",
                    backgroundColor: open ? t.primary : t.surface,
                    borderWidth: open ? 0 : 1,
                    borderColor: isToday ? t.primary : t.border,
                    opacity: locked ? 0.45 : 1,
                  }}
                >
                  {locked ? (
                    <Ionicons name="lock-closed" size={14} color={t.textMuted} />
                  ) : (
                    <Text style={{ color: open ? "#FFFFFF" : t.text, fontWeight: "600", fontSize: 15, fontVariant: ["tabular-nums"] }}>{n}</Text>
                  )}
                  <Text style={{ color: open ? "rgba(255,255,255,0.85)" : isToday ? t.primary : t.textMuted, fontSize: 10, fontWeight: "600" }}>
                    {letter || (isToday ? "Today" : " ")}
                  </Text>
                </Pressable>
              );
            })}
        </View>
      </View>
    </View>
  );
}

function pretty(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function weekday(iso: string, delta: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + delta);
  return dt.toLocaleDateString(undefined, { weekday: "narrow" });
}

function WeekStep({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: "chevron-back" | "chevron-forward";
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={{
        width: 32,
        height: 32,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: RADIUS.sm,
        borderCurve: "continuous",
        backgroundColor: t.surface,
        borderWidth: 1,
        borderColor: t.border,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={18} color={t.text} />
    </Pressable>
  );
}
