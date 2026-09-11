import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, {
  Easing,
  useReducedMotion,
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import type { WorkoutLogRow } from "@uniklife/tracker-core";
import type { PedometerStatus } from "@uniklife/tracker-data";
import { HabitIcon, ProgressBar, useTheme } from "./primitives";
import { buzz, type Cue } from "./fx";

export const HABIT_ACCENT: Record<string, string> = {
  wake: "#F59E0B",
  steps: "#10B981",
  water: "#38BDF8",
  workout: "#F97316",
  read: "#8B5CF6",
  journal: "#14B8A6",
  no_phone: "#64748B",
  outreach: "#EC4899",
  numbers: "#6366F1",
  learn: "#EAB308",
};

export function accentFor(key: string, fallback: string) {
  return HABIT_ACCENT[key] ?? fallback;
}

/** Structured habit row: 44px tile, 14px title, muted sub, status trailing. */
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
      entering={reduced ? undefined : FadeInDown.delay(Math.min(index * 30, 120)).duration(240)}
      style={{
        backgroundColor: t.surface,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: done ? accent : t.border,
        padding: 16,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: accent + "24", alignItems: "center", justifyContent: "center" }}>
          <HabitIcon name={icon} color={accent} size={22} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.text, fontSize: 14, fontWeight: "500", lineHeight: 20 }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
        {done ? (
          <Ionicons name="checkmark-circle" size={22} color={accent} />
        ) : trailing ? (
          <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{trailing}</Text>
        ) : null}
      </View>
      {children}
    </Animated.View>
  );
}

/** Full-width pill CTA: 16/10 padding, label carries its own 4px. */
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const scale = useSharedValue(1);
  const on = useSharedValue(done ? 1 : 0);

  useEffect(() => {
    on.value = withTiming(done ? 1 : 0, { duration: 220 });
    if (done) scale.value = withSequence(withSpring(1.1, { damping: 8 }), withSpring(1, { damping: 12 }));
  }, [done, on, scale]);

  const orb = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: interpolateColor(on.value, [0, 1], [t.surface, accent]),
    borderColor: interpolateColor(on.value, [0, 1], [t.border, accent]),
  }));

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled: disabled || saving, busy: saving }}
      accessibilityLabel={label}
      disabled={disabled || saving}
      onPress={async () => {
        buzz(done ? "selection" : "success");
        scale.value = withSequence(withTiming(0.96, { duration: 80 }), withSpring(1, { damping: 10 }));
        setSaving(true);
        setError(false);
        try { await onToggle(); } catch { setError(true); } finally { setSaving(false); }
      }}
      style={{ alignSelf: "stretch" }}
    >
      <Animated.View
        style={[
          { minHeight: 46, paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
          orb,
        ]}
      >
        {done
          ? <Ionicons name="checkmark" size={18} color="#fff" />
          : <Ionicons name="add" size={18} color={t.textMuted} />}
        <Text style={{ color: done ? "#fff" : t.text, fontSize: 14, fontWeight: "600", paddingHorizontal: 4 }}>
          {saving ? "Saving…" : error ? "Couldn't save · tap to retry" : done ? "Completed · tap to undo" : "Mark done"}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Compact water row: count + 8 dots. The hero ring owns the big visual. */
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
      <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
        {glasses} of {goal} glasses
      </Text>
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
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: filled ? "#38BDF8" : t.border,
                backgroundColor: filled ? "#38BDF8" : t.bg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="water" size={14} color={filled ? "#fff" : t.textMuted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Compact steps: figure + bar + actions. No second ring — the hero has it. */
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
        <Text style={{ color: t.text, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
          {count.toLocaleString()}
        </Text>
        <Text style={{ color: t.textMuted, fontSize: 13 }}>
          of {goal.toLocaleString()}{live ? " · auto" : ""}
        </Text>
      </View>
      <ProgressBar ratio={ratio} color="#10B981" />
      {status === "ask" && (
        <Pressable
          onPress={onRequest}
          style={{ backgroundColor: "#10B981", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, alignItems: "center" }}
        >
          <Text style={{ color: "#fff", fontWeight: "600", fontSize: 14 }}>Turn on auto step count</Text>
        </Pressable>
      )}
      {status === "denied" && (
        <Text style={{ color: t.textMuted, fontSize: 12 }}>
          Step access is off. Type the number, or enable motion permission in Settings.
        </Text>
      )}
      {status === "unavailable" && (
        <Text style={{ color: t.textMuted, fontSize: 12 }}>This device has no step sensor. Type today's count instead.</Text>
      )}
      {edit ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            keyboardType="number-pad"
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              color: t.text,
              backgroundColor: t.bg,
              fontSize: 14,
            }}
          />
          <Pressable
            onPress={() => {
              const n = Number(draft);
              if (Number.isFinite(n) && n >= 0) onAdjust(n);
              setEdit(false);
              buzz("success");
            }}
            style={{ backgroundColor: t.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 }}
          >
            <Text style={{ color: t.primaryText, fontWeight: "600", fontSize: 14 }}>Save</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => { setDraft(String(count)); setEdit(true); }} style={{ alignSelf: "flex-start" }}>
          <Text style={{ color: t.primary, fontWeight: "600", fontSize: 13 }}>{live ? "Adjust" : "Enter steps"}</Text>
        </Pressable>
      )}
    </View>
  );
}

const WORKOUTS = [
  { key: "walk", label: "Walk", icon: "walk-outline" as const },
  { key: "run", label: "Run", icon: "fitness-outline" as const },
  { key: "gym", label: "Gym", icon: "barbell-outline" as const },
  { key: "yoga", label: "Yoga", icon: "leaf-outline" as const },
];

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
        <Text style={{ color: t.text, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{total}<Text style={{ fontSize: 13, fontWeight: "500", color: t.textMuted }}> min</Text></Text>
        <Text style={{ color: t.textMuted, fontSize: 13 }}>goal 30 min</Text>
      </View>
      <ProgressBar ratio={Math.min(1, total / 30)} color="#F97316" />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[15, 30, 45, 60].map((m) => (
          <Pressable
            key={m}
            onPress={() => { setMins(m); buzz("selection"); }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: mins === m ? "#F97316" : t.border,
              backgroundColor: mins === m ? "#F97316" : t.surface,
            }}
          >
            <Text style={{ color: mins === m ? "#fff" : t.text, fontWeight: "600", fontSize: 13 }}>{m}m</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {WORKOUTS.map((w) => (
          <Pressable
            key={w.key}
            onPress={() => {
              play("complete");
              buzz("success");
              onLog({ kind: w.key, minutes: mins });
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 12,
              backgroundColor: t.surfaceAlt,
            }}
          >
            <Ionicons name={w.icon} size={16} color="#F97316" />
            <Text style={{ color: t.text, fontWeight: "600", fontSize: 14 }}>+ {w.label}</Text>
          </Pressable>
        ))}
      </View>
      {workouts.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {workouts.map((w) => (
            <Pressable
              key={w.id}
              onPress={() => onRemove(w.id)}
              style={{ borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}
            >
              <Text style={{ color: t.textMuted, fontSize: 12 }}>
                {w.kind}
                {w.minutes ? ` · ${w.minutes}m` : ""} ×
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** Compact reading progress: count + segmented bar + steppers. */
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
      <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
        {count} of {target} pages
      </Text>
      <View style={{ flexDirection: "row", gap: 4 }}>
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
              style={{ flex: 1, height: 28, borderRadius: 6, backgroundColor: on ? "#8B5CF6" : t.surfaceAlt }}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable
          onPress={() => { const n = Math.max(0, count - 1); play("page"); onSet(n); }}
          style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: t.border }}
        >
          <Text style={{ color: t.text, fontWeight: "600", fontSize: 13 }}>−1</Text>
        </Pressable>
        <Pressable
          onPress={() => { const n = Math.min(target, count + 1); play("page"); buzz(n >= target ? "success" : "light"); onSet(n); }}
          style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: "#8B5CF6" }}
        >
          <Text style={{ color: "#fff", fontWeight: "600", fontSize: 13 }}>+1 page</Text>
        </Pressable>
      </View>
    </View>
  );
}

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
  return (
    <View style={{ gap: 8 }}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        multiline
        placeholder="Ten lines. What moved today?"
        placeholderTextColor={t.textMuted}
        style={{
          minHeight: 96,
          borderWidth: 1,
          borderColor: t.border,
          borderRadius: 12,
          padding: 12,
          color: t.text,
          backgroundColor: t.bg,
          textAlignVertical: "top",
          fontSize: 14,
          lineHeight: 20,
        }}
      />
      <Pressable
        disabled={!dirty && !draft.trim()}
        onPress={() => {
          play(draft.trim() ? "complete" : "tick");
          buzz(draft.trim() ? "success" : "selection");
          onSave(draft);
        }}
        style={{
          alignSelf: "flex-end",
          backgroundColor: draft.trim() ? "#14B8A6" : t.surfaceAlt,
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderRadius: 999,
          opacity: !dirty && !draft.trim() ? 0.6 : 1,
        }}
      >
        <Text style={{ color: draft.trim() ? "#fff" : t.textMuted, fontWeight: "600", fontSize: 14 }}>{draft.trim() ? "Save journal" : "Mark empty"}</Text>
      </Pressable>
    </View>
  );
}
