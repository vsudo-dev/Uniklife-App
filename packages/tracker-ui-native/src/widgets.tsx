import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import type { WorkoutLogRow } from "@uniklife/tracker-core";
import type { PedometerStatus } from "@uniklife/tracker-data";
import { ChunkyPress, GAME, HabitIcon, ProgressBar, shade, tint, useTheme } from "./primitives";
import { buzz, type Cue } from "./fx";

export const HABIT_ACCENT: Record<string, string> = {
  wake: GAME.fire,
  steps: GAME.green,
  water: GAME.sky,
  workout: "#FF7A1A",
  read: GAME.purple,
  journal: "#2EC4B6",
  no_phone: "#7C8798",
  outreach: "#FF6BA9",
  numbers: "#6C63FF",
  learn: GAME.gold,
};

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
  children,
}: {
  index: number;
  accent: string;
  title: string;
  subtitle?: string;
  done: boolean;
  icon: string;
  trailing?: string;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInDown.delay(Math.min(index * 40, 160)).duration(260)}
      style={{
        backgroundColor: done ? tint(accent, 0.1) : t.surface,
        borderRadius: 22,
        borderWidth: 2,
        borderColor: done ? accent : t.border,
        borderBottomWidth: 4,
        borderBottomColor: done ? shade(accent, 0.15) : shade(t.border, 0.12),
        padding: 16,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            backgroundColor: done ? accent : tint(accent, 0.18),
            borderBottomWidth: 3,
            borderBottomColor: done ? shade(accent, 0.25) : tint(accent, 0.3),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <HabitIcon name={icon} color={done ? "#FFFFFF" : accent} size={24} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "700", lineHeight: 21 }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18, fontWeight: "500" }} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
        {done ? (
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: GAME.green, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
          </View>
        ) : trailing ? (
          <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{trailing}</Text>
        ) : null}
      </View>
      {children}
    </Animated.View>
  );
}

/** The done button: a chunky block that goes green and says so. */
export function CheckOrb({
  done,
  accent,
  disabled,
  label,
  onToggle,
}: {
  done: boolean;
  accent: string;
  disabled?: boolean;
  label: string;
  onToggle: () => void | Promise<void>;
}) {
  const t = useTheme();
  const [error, setError] = useState(false);
  return (
    <ChunkyPress
      color={done ? GAME.green : t.surface}
      base={done ? shade(GAME.green, 0.25) : shade(t.border, 0.1)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: done }}
      onPress={() => {
        buzz(done ? "selection" : "success");
        setError(false);
        Promise.resolve(onToggle()).catch(() => setError(true));
      }}
      style={{ alignSelf: "stretch" }}
    >
      <View
        style={{
          minHeight: 50,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          borderWidth: done ? 0 : 2,
          borderColor: t.border,
          borderRadius: 18,
        }}
      >
        <Ionicons name={done ? "checkmark-circle" : "add-circle-outline"} size={20} color={done ? "#FFFFFF" : accent} />
        <Text style={{ color: done ? "#FFFFFF" : t.text, fontSize: 15, fontWeight: "800", letterSpacing: 0.3, textTransform: "uppercase" }}>
          {error ? "Couldn't save · tap to retry" : done ? "Done" : "Mark done"}
        </Text>
      </View>
    </ChunkyPress>
  );
}

/* --------------------------------------------------------------- boards */

function Chip({ label, color, on, onPress, icon }: { label: string; color: string; on?: boolean; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap }) {
  const t = useTheme();
  return (
    <ChunkyPress onPress={onPress} color={on ? color : t.surface} base={on ? shade(color, 0.25) : shade(t.border, 0.1)} radius={14} depth={3} accessibilityLabel={label}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderWidth: on ? 0 : 2, borderColor: t.border, borderRadius: 14 }}>
        {icon ? <Ionicons name={icon} size={16} color={on ? "#FFFFFF" : color} /> : null}
        <Text style={{ color: on ? "#FFFFFF" : t.text, fontWeight: "800", fontSize: 14 }}>{label}</Text>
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
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
        <Text style={{ color: t.text, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
          {glasses}<Text style={{ fontSize: 14, color: t.textMuted, fontWeight: "700" }}> / {goal} glasses</Text>
        </Text>
      </View>
      <ProgressBar ratio={goal ? glasses / goal : 0} color={GAME.sky} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {Array.from({ length: total }, (_, i) => {
          const filled = i < glasses;
          return (
            <Pressable
              key={i}
              accessibilityLabel={filled ? `Remove glass ${i + 1}` : `Drink glass ${i + 1}`}
              onPress={() => {
                const target = i + 1 === glasses ? i : i + 1;
                const delta = target - glasses;
                if (delta === 0) return;
                play("drop");
                buzz(delta > 0 ? "light" : "selection");
                onLog(delta);
              }}
              style={({ pressed }) => ({
                width: 38,
                height: 38,
                borderRadius: 13,
                backgroundColor: filled ? GAME.sky : t.surfaceAlt,
                borderBottomWidth: 3,
                borderBottomColor: filled ? shade(GAME.sky, 0.25) : shade(t.border, 0.1),
                alignItems: "center",
                justifyContent: "center",
                transform: [{ scale: pressed ? 0.94 : 1 }],
              })}
            >
              <Ionicons name="water" size={18} color={filled ? "#FFFFFF" : t.textMuted} />
            </Pressable>
          );
        })}
      </View>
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
        <Text style={{ color: t.text, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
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
            style={{ flex: 1, borderWidth: 2, borderColor: t.border, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, color: t.text, backgroundColor: t.bg, fontSize: 16, fontWeight: "700" }}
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
          <Text style={{ color: t.primary, fontWeight: "800", fontSize: 13 }}>{live ? "Adjust" : "Enter steps"}</Text>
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
        <Text style={{ color: t.text, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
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
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: t.text, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
        {count}<Text style={{ fontSize: 14, color: t.textMuted, fontWeight: "700" }}> / {target} pages</Text>
      </Text>
      <View style={{ flexDirection: "row", gap: 5 }}>
        {Array.from({ length: target }, (_, i) => {
          const n = i + 1;
          const on = n <= count;
          return (
            <Pressable
              key={n}
              accessibilityLabel={`Page ${n}`}
              onPress={() => {
                const next = n === count ? n - 1 : n;
                play("page");
                buzz(next >= target ? "success" : "light");
                onSet(next);
              }}
              style={{ flex: 1, height: 30, borderRadius: 8, backgroundColor: on ? READ : t.surfaceAlt, borderBottomWidth: 3, borderBottomColor: on ? shade(READ, 0.25) : shade(t.border, 0.1) }}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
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
        style={{ minHeight: 100, borderWidth: 2, borderColor: t.border, borderRadius: 16, padding: 14, color: t.text, backgroundColor: t.bg, textAlignVertical: "top", fontSize: 15, lineHeight: 21 }}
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
