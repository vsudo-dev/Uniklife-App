import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import type { WorkoutLogRow } from "@uniklife/tracker-core";
import type { PedometerStatus } from "@uniklife/tracker-data";
import { ChunkyPress, GAME, type GamePalette, HabitIcon, ProgressBar, RADIUS, SPACE, TYPE, shade, tint, useEnter, useTheme } from "./primitives";
import { buzz, type Cue } from "./fx";

/**
 * One colour per habit, so a member learns the list by shape and colour rather
 * than by reading every title.
 *
 * Built from a palette rather than fixed, because four of the six game colours
 * resolve to theme tokens and therefore change between light and dark. The
 * six literals below have no theme equivalent and are chosen to hold their
 * contrast on both backgrounds.
 */
export function habitAccents(game: GamePalette = GAME): Record<string, string> {
  return {
    wake: game.fire,
    steps: game.green,
    water: game.sky,
    workout: "#FF7A1A",
    read: game.purple,
    journal: "#2EC4B6",
    no_phone: "#7C8798",
    outreach: "#FF6BA9",
    numbers: "#6C63FF",
    learn: game.gold,
  };
}

/** Static map. Kept for module-level callers; components should use `useAccent`. */
export const HABIT_ACCENT: Record<string, string> = habitAccents();

export function accentFor(key: string, fallback: string) {
  return HABIT_ACCENT[key] ?? fallback;
}


/**
 * A habit. The whole card is the unit — a fat rounded block with a coloured
 * icon tile, and when it is done the border takes the habit's colour so the
 * list reads as a row of lit-up tiles by evening.
 */
export function HabitCard({
  index,
  accent,
  title,
  subtitle,
  done,
  icon,
  trailing,
  action,
  emphasize,
  children,
}: {
  index: number;
  accent: string;
  title: string;
  subtitle?: string;
  done: boolean;
  icon: string;
  trailing?: string;
  /** The row's own control — a check, for a habit that is just done or not. */
  action?: React.ReactNode;
  /** The first thing still open today. A border, not a second copy of the row. */
  emphasize?: boolean;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  const enter = useEnter();
  return (
    <Animated.View
      entering={enter(index)}
      style={{
        backgroundColor: done ? tint(accent, 0.1) : t.surface,
        borderRadius: RADIUS.lg,
        borderWidth: emphasize ? 1.5 : StyleSheet.hairlineWidth,
        borderColor: emphasize ? t.primary : done ? accent : t.border,
        padding: SPACE.lg,
        gap: SPACE.md,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.md }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: RADIUS.md,
            backgroundColor: done ? accent : tint(accent, 0.18),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <HabitIcon name={icon} color={done ? "#FFFFFF" : accent} size={22} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: t.text, ...TYPE.emphasis, lineHeight: 21 }} numberOfLines={2}>{title}</Text>
          {subtitle ? <Text style={{ color: t.textMuted, ...TYPE.body, lineHeight: 18 }} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
        {action ?? (done ? (
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: GAME.green, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
          </View>
        ) : trailing ? (
          <Text style={{ color: t.text, ...TYPE.rowTitle, fontVariant: ["tabular-nums"], flexShrink: 0 }} numberOfLines={1}>{trailing}</Text>
        ) : null)}
      </View>
      {children}
    </Animated.View>
  );
}

/** The done button: a chunky block that goes green and says so. */
/**
 * The done control on a habit.
 *
 * Named `CheckOrb` until 2026-09-22, which described a round tick it stopped
 * being a long time ago — it has been a full-width bar for as long as anyone
 * can remember, and a name that lies about the shape is one more thing a
 * reader has to hold.
 *
 * Two changes beyond the rename. It carries an explicit undo affordance now
 * ("Completed · undo") rather than only inverting its colour, because a filled
 * green bar reads as a status and gives no hint that pressing it again is
 * allowed. And the uppercase 800 label is sentence case at 600 — shouting was
 * doing the work that colour and position already do.
 */
export function DoneButton({
  done,
  accent,
  disabled,
  label,
  compact,
  onToggle,
}: {
  done: boolean;
  accent: string;
  disabled?: boolean;
  label: string;
  /** A 44pt check on the row. The full-width bar is for a habit that is the only action on screen. */
  compact?: boolean;
  onToggle: () => void | Promise<void>;
}) {
  const t = useTheme();
  const [error, setError] = useState(false);
  const onPress = () => {
    buzz(done ? "selection" : "success");
    setError(false);
    Promise.resolve(onToggle()).catch(() => setError(true));
  };
  if (compact) {
    return (
      <ChunkyPress
        color={done ? GAME.green : t.surface}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityLabel={error ? `${label}, couldn't save, tap to retry` : done ? `${label}, completed, undo` : label}
        accessibilityState={{ checked: done }}
        onPress={onPress}
        radius={22}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: done ? 0 : 1.5,
            borderColor: error ? t.danger : accent,
          }}
        >
          <Ionicons
            name={error ? "alert" : done ? "checkmark" : "ellipse-outline"}
            size={22}
            color={done ? "#FFFFFF" : error ? t.danger : accent}
          />
        </View>
      </ChunkyPress>
    );
  }
  return (
    <ChunkyPress
      color={done ? GAME.green : t.surface}
      base={done ? shade(GAME.green, 0.25) : shade(t.border, 0.1)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: done }}
      onPress={onPress}
      style={{ alignSelf: "stretch" }}
    >
      <View
        style={{
          minHeight: 48,
          paddingHorizontal: SPACE.lg,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: SPACE.sm,
          borderWidth: done ? 0 : StyleSheet.hairlineWidth,
          borderColor: t.border,
          borderRadius: RADIUS.lg,
        }}
      >
        <Ionicons
          name={done ? "checkmark-circle" : "ellipse-outline"}
          size={18}
          color={done ? "#FFFFFF" : accent}
        />
        <Text
          style={{ color: done ? "#FFFFFF" : t.text, ...TYPE.emphasis }}
          numberOfLines={1}
        >
          {error ? "Couldn't save · tap to retry" : done ? "Completed · undo" : "Mark done"}
        </Text>
      </View>
    </ChunkyPress>
  );
}

/* --------------------------------------------------------------- boards */

function Chip({ label, color, on, onPress, icon }: { label: string; color: string; on?: boolean; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap }) {
  const t = useTheme();
  return (
    <ChunkyPress onPress={onPress} color={on ? color : t.surface} radius={RADIUS.md} accessibilityLabel={label} style={{ flexShrink: 1, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm - 2, paddingHorizontal: SPACE.md, paddingVertical: 9, borderWidth: on ? 0 : StyleSheet.hairlineWidth, borderColor: t.border, borderRadius: RADIUS.md }}>
        {icon ? <Ionicons name={icon} size={16} color={on ? "#FFFFFF" : color} /> : null}
        <Text style={{ color: on ? "#FFFFFF" : t.text, ...TYPE.rowTitle, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
      </View>
    </ChunkyPress>
  );
}

/** Water: a row of glasses that fill as you tap. */
export function WaterBoard({
  glasses,
  goal,
  onLog,
  play,
}: {
  glasses: number;
  goal: number;
  onLog: (delta: number) => void;
  play: (c: Cue) => void;
}) {
  const t = useTheme();
  const total = Math.max(goal, glasses, 1);

  /* THE DOTS FLEX, THEY ARE NOT 38pt.
     They used to be a fixed 38 wide inside a wrapping row: eight of them plus
     seven 8pt gaps is 360pt, and a card on a 320pt screen has about 244pt of
     inner width. So the standard eight-glass goal wrapped onto two rows and the
     board looked broken at exactly the target it ships with. Flexing them means
     the row fits any width and any goal.

     Past ten they would be thinner than a fingertip, so beyond that the board
     falls back to the bar — which is also why the bar is no longer drawn above
     the dots unconditionally. Two readouts of one number is not more
     information, it is more to parse. */
  const asDots = total <= 10;

  return (
    <View style={{ gap: SPACE.md }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: SPACE.sm }}>
        <Text style={{ color: t.text, ...TYPE.figure, fontVariant: ["tabular-nums"] }}>
          {glasses}
          <Text style={{ color: t.textMuted, ...TYPE.body }}> / {goal} glasses</Text>
        </Text>
      </View>

      {asDots ? (
        <View style={{ flexDirection: "row", gap: SPACE.sm - 2 }}>
          {Array.from({ length: total }, (_, i) => {
            const filled = i < glasses;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={filled ? `Remove glass ${i + 1}` : `Drink glass ${i + 1}`}
                accessibilityState={{ selected: filled }}
                onPress={() => {
                  const target = i + 1 === glasses ? i : i + 1;
                  const delta = target - glasses;
                  if (delta === 0) return;
                  play("drop");
                  buzz(delta > 0 ? "light" : "selection");
                  onLog(delta);
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  minWidth: 0,
                  /* Square without knowing the width. */
                  aspectRatio: 1,
                  maxHeight: 44,
                  borderRadius: RADIUS.sm,
                  backgroundColor: filled ? GAME.sky : t.surfaceAlt,
                  alignItems: "center",
                  justifyContent: "center",
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                })}
              >
                <Ionicons name="water" size={16} color={filled ? "#FFFFFF" : t.textMuted} />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: SPACE.sm }}>
          <ProgressBar ratio={goal ? glasses / goal : 0} color={GAME.sky} />
          <View style={{ flexDirection: "row", gap: SPACE.sm }}>
            <Chip label="Add a glass" color={GAME.sky} on onPress={() => { play("drop"); buzz("light"); onLog(1); }} icon="water" />
            {glasses > 0 ? (
              <Chip label="Remove" color={t.textMuted} onPress={() => { buzz("selection"); onLog(-1); }} icon="remove" />
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

/** Steps: the big number, a bar, and the one action that matters right now. */
export function StepsBoard({
  count,
  goal,
  status,
  onRequest,
  onAdjust,
}: {
  count: number;
  goal: number;
  status: PedometerStatus;
  onRequest: () => void;
  onAdjust: (n: number) => void;
}) {
  const t = useTheme();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(String(count));
  const ratio = goal > 0 ? count / goal : 0;
  const live = status === "live";

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
        <Text style={{ color: t.text, ...TYPE.figure, fontVariant: ["tabular-nums"] }}>
          {count.toLocaleString()}
        </Text>
        <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "700" }}>
          of {goal.toLocaleString()}{live ? " · auto" : ""}
        </Text>
      </View>
      <ProgressBar ratio={ratio} color={GAME.green} />
      {status === "ask" && <Chip label="Count my steps automatically" color={GAME.green} on onPress={onRequest} icon="walk" />}
      {status === "denied" && (
        <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "500" }}>
          Step access is off. Type the number, or enable motion permission in Settings.
        </Text>
      )}
      {status === "unavailable" && (
        <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "500" }}>No step sensor on this phone. Type today's count instead.</Text>
      )}
      {edit ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            keyboardType="number-pad"
            style={{ flex: 1, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, borderRadius: RADIUS.md, paddingHorizontal: 14, paddingVertical: 10, color: t.text, backgroundColor: t.bg, fontSize: 16, fontWeight: "600" }}
          />
          <Chip
            label="Save"
            color={t.primary}
            on
            onPress={() => {
              const n = Number(draft);
              if (Number.isFinite(n) && n >= 0) onAdjust(n);
              setEdit(false);
              buzz("success");
            }}
          />
        </View>
      ) : (
        <Pressable onPress={() => { setDraft(String(count)); setEdit(true); }} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
          <Text style={{ color: t.primary, ...TYPE.rowTitle, fontWeight: "600" }}>{live ? "Adjust" : "Enter steps"}</Text>
        </Pressable>
      )}
    </View>
  );
}

const WORKOUTS = [
  { key: "walk", label: "Walk", icon: "walk" as const },
  { key: "run", label: "Run", icon: "fitness" as const },
  { key: "gym", label: "Gym", icon: "barbell" as const },
  { key: "yoga", label: "Yoga", icon: "leaf" as const },
];

const WORKOUT = HABIT_ACCENT.workout;

export function WorkoutBoard({
  workouts,
  onLog,
  onRemove,
  play,
}: {
  workouts: WorkoutLogRow[];
  onLog: (input: { kind: string; minutes: number }) => void;
  onRemove: (id: string) => void;
  play: (c: Cue) => void;
}) {
  const t = useTheme();
  const [mins, setMins] = useState(30);
  const total = workouts.reduce((s, w) => s + (w.minutes ?? 0), 0);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
        <Text style={{ color: t.text, ...TYPE.figure, fontVariant: ["tabular-nums"] }}>
          {total}<Text style={{ fontSize: 14, fontWeight: "700", color: t.textMuted }}> min</Text>
        </Text>
        <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "700" }}>goal 30 min</Text>
      </View>
      <ProgressBar ratio={Math.min(1, total / 30)} color={WORKOUT} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[15, 30, 45, 60].map((m) => (
          <Chip key={m} label={`${m}m`} color={WORKOUT} on={mins === m} onPress={() => { setMins(m); buzz("selection"); }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {WORKOUTS.map((w) => (
          <Chip
            key={w.key}
            label={w.label}
            icon={w.icon}
            color={WORKOUT}
            onPress={() => {
              play("complete");
              buzz("success");
              onLog({ kind: w.key, minutes: mins });
            }}
          />
        ))}
      </View>
      {workouts.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {workouts.map((w) => (
            <Pressable
              key={w.id}
              onPress={() => onRemove(w.id)}
              accessibilityLabel={`Remove ${w.kind}`}
              style={{ backgroundColor: tint(WORKOUT, 0.14), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <Text style={{ color: t.text, fontSize: 13, fontWeight: "700" }}>
                {w.kind}{w.minutes ? ` · ${w.minutes}m` : ""}
              </Text>
              <Ionicons name="close" size={14} color={t.textMuted} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const READ = HABIT_ACCENT.read;

/** Pages: a row of fat segments, plus/minus underneath. */
export function ReadPages({
  count,
  target,
  onSet,
  play,
}: {
  count: number;
  target: number;
  onSet: (n: number) => void;
  play: (c: Cue) => void;
}) {
  const t = useTheme();

  /* TEN SEGMENTS, NOT ONE PER PAGE.
     This drew `target` segments — one per page. At the 10-page default that
     looked deliberate; at a 40-page target it is forty flex children a few
     pixels wide each, which is neither readable nor tappable, and the board
     silently got worse the more ambitious the member was. Ten segments are
     deciles of progress, so the bar looks the same whatever the target is and
     each one stays a real touch target. */
  const SEGMENTS = 10;
  const pagesPerSegment = target / SEGMENTS;

  /* Rounding here has to be asymmetric, or the bar lies at both ends.
     `Math.round` filled all ten segments at 38 of 40 pages — the bar said
     finished while two pages were still unread. And a plain floor shows
     nothing at all for the first three pages of a forty-page target, which
     tells someone who just read that their reading did not count. So: the
     tenth segment is reserved for genuinely complete, any progress at all
     lights the first, and everything between rounds up. */
  const filled =
    target <= 0 || count <= 0
      ? 0
      : count >= target
        ? SEGMENTS
        : Math.max(1, Math.min(SEGMENTS - 1, Math.ceil((count / target) * SEGMENTS)));

  return (
    <View style={{ gap: SPACE.md }}>
      <Text style={{ color: t.text, ...TYPE.figure, fontVariant: ["tabular-nums"] }}>
        {count}
        <Text style={{ color: t.textMuted, ...TYPE.body }}> / {target} pages</Text>
      </Text>

      <View style={{ flexDirection: "row", gap: 4 }}>
        {Array.from({ length: SEGMENTS }, (_, i) => {
          const n = i + 1;
          const on = n <= filled;
          /* Tapping the segment you are already on clears back to the one
             below it, so the bar can go down as well as up. */
          const next = Math.round((n === filled ? n - 1 : n) * pagesPerSegment);
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`Set to ${Math.round(n * pagesPerSegment)} pages`}
              accessibilityState={{ selected: on }}
              onPress={() => {
                const clamped = Math.max(0, Math.min(target, next));
                play("page");
                buzz(clamped >= target ? "success" : "light");
                onSet(clamped);
              }}
              style={{ flex: 1, minWidth: 0, height: 28, borderRadius: RADIUS.sm, backgroundColor: on ? READ : t.surfaceAlt }}
            />
          );
        })}
      </View>

      <View style={{ flexDirection: "row", gap: SPACE.sm }}>
        <Chip label="−1" color={READ} onPress={() => { const n = Math.max(0, count - 1); play("page"); onSet(n); }} />
        <Chip label="+1 page" color={READ} on onPress={() => { const n = Math.min(target, count + 1); play("page"); buzz(n >= target ? "success" : "light"); onSet(n); }} />
      </View>
    </View>
  );
}

const JOURNAL = HABIT_ACCENT.journal;

export function JournalPad({
  text,
  onSave,
  play,
}: {
  text: string;
  onSave: (value: string) => void;
  play: (c: Cue) => void;
}) {
  const t = useTheme();
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const dirty = draft !== text;
  const has = draft.trim().length > 0;
  return (
    <View style={{ gap: 10 }}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        multiline
        placeholder="Ten lines. What moved today?"
        placeholderTextColor={t.textMuted}
        style={{ minHeight: 100, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, borderRadius: RADIUS.md, padding: 14, color: t.text, backgroundColor: t.bg, textAlignVertical: "top", fontSize: 15, lineHeight: 21 }}
      />
      <View style={{ alignSelf: "flex-end" }}>
        <Chip
          label={has ? "Save journal" : "Mark empty"}
          color={JOURNAL}
          on={has}
          onPress={() => {
            if (!dirty && !has) return;
            play(has ? "complete" : "tick");
            buzz(has ? "success" : "selection");
            onSave(draft);
          }}
        />
      </View>
    </View>
  );
}
