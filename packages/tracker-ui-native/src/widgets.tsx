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
import { HabitIcon, useTheme } from "./primitives";
import { ProgressRing, RingLabel } from "./ring";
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

export function HabitCard({
  index,
  accent,
  title,
  subtitle,
  done,
  icon,
  children,
}: {
  index: number;
  accent: string;
  title: string;
  subtitle?: string;
  done: boolean;
  icon: string;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInDown.delay(Math.min(index * 35, 140)).duration(260)}
      style={{
        backgroundColor: t.surface,
        borderRadius: 24,
        borderWidth: 1,
        borderBottomWidth: 3,
        borderColor: done ? accent : t.border,
        padding: 18,
        gap: 16,
        borderCurve: "continuous",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 48, height: 48, borderRadius: 17, backgroundColor: accent + "22", alignItems: "center", justifyContent: "center" }}>
          <HabitIcon name={icon} color={accent} size={22} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 17, fontWeight: "800" }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 2 }}>{subtitle}</Text> : null}
        </View>
        {done ? <Ionicons name="checkmark-circle" size={26} color={accent} /> : null}
      </View>
      {children}
    </Animated.View>
  );
}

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
    if (done) scale.value = withSequence(withSpring(1.16, { damping: 8 }), withSpring(1, { damping: 12 }));
  }, [done, on, scale]);

  const orb = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: interpolateColor(on.value, [0, 1], [t.surfaceAlt, accent]),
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
        scale.value = withSequence(withTiming(0.9, { duration: 80 }), withSpring(1, { damping: 10 }));
        setSaving(true);
        setError(false);
        try { await onToggle(); } catch { setError(true); } finally { setSaving(false); }
      }}
      style={{ alignSelf: "stretch" }}
    >
      <Animated.View
        style={[
          { minHeight: 52, paddingHorizontal: 16, gap: 10, flexDirection: "row", borderRadius: 16, borderWidth: 2, borderBottomWidth: 4, alignItems: "center", justifyContent: "center", borderCurve: "continuous" },
          orb,
        ]}
      >
        {done ? <Ionicons name="checkmark-circle" size={22} color="#fff" /> : <Ionicons name="add-circle-outline" size={22} color={t.textMuted} />}
        <Text style={{ color: done ? "#fff" : t.text, fontSize: 15, fontWeight: "800" }}>{saving ? "Saving…" : error ? "Couldn’t save · tap to retry" : done ? "Completed · tap to undo" : "Mark complete"}</Text>
      </Animated.View>
    </Pressable>
  );
}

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
  const total = Math.max(goal, glasses, 8);
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "600" }}>
        {glasses} of {goal} glasses
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {Array.from({ length: total }, (_, i) => (
          <WaterGlass
            key={i}
            filled={i < glasses}
            onPress={() => {
              const target = i + 1 === glasses ? i : i + 1;
              const delta = target - glasses;
              if (delta === 0) return;
              play("drop");
              buzz(delta > 0 ? "light" : "selection");
              onLog(delta);
            }}
          />
        ))}
      </View>
    </View>
  );
}

function WaterGlass({ filled, onPress }: { filled: boolean; onPress: () => void }) {
  const t = useTheme();
  const fill = useSharedValue(filled ? 1 : 0);
  useEffect(() => {
    fill.value = withTiming(filled ? 1 : 0, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [filled, fill]);
  const inner = useAnimatedStyle(() => ({ height: fill.value * 42 }));
  return (
    <Pressable onPress={onPress} accessibilityLabel={filled ? "Remove a glass" : "Drink a glass"}>
      <View
        style={{
          width: 32,
          height: 46,
          borderRadius: 8,
          borderBottomLeftRadius: 12,
          borderBottomRightRadius: 12,
          borderWidth: 2,
          borderColor: filled ? "#38BDF8" : t.border,
          overflow: "hidden",
          justifyContent: "flex-end",
          backgroundColor: t.bg,
        }}
      >
        <Animated.View style={[{ backgroundColor: "#38BDF8", width: "100%" }, inner]} />
      </View>
    </Pressable>
  );
}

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
    <View style={{ alignItems: "center", gap: 12 }}>
      <ProgressRing ratio={ratio} color="#10B981" track={t.surfaceAlt} size={128} stroke={12}>
        <RingLabel value={count.toLocaleString()} unit={count >= goal ? "done" : "steps"} color={t.text} />
      </ProgressRing>
      <Text style={{ color: t.textMuted, fontSize: 13 }}>
        Goal {goal.toLocaleString()}
        {live ? " · counting from this phone" : ""}
      </Text>
      {status === "ask" && (
        <Pressable
          onPress={onRequest}
          style={{ backgroundColor: "#10B981", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 }}
        >
          <Text style={{ color: "#fff", fontWeight: "700" }}>Turn on auto step count</Text>
        </Pressable>
      )}
      {status === "denied" && (
        <Text style={{ color: t.textMuted, fontSize: 12, textAlign: "center" }}>
          Step access is off. You can still type the number, or enable motion permission in Settings.
        </Text>
      )}
      {status === "unavailable" && (
        <Text style={{ color: t.textMuted, fontSize: 12, textAlign: "center" }}>This device has no step sensor. Type today's count instead.</Text>
      )}
      {edit ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center", width: "100%" }}>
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
            }}
          />
          <Pressable
            onPress={() => {
              const n = Number(draft);
              if (Number.isFinite(n) && n >= 0) onAdjust(n);
              setEdit(false);
              buzz("success");
            }}
            style={{ backgroundColor: t.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 }}
          >
            <Text style={{ color: t.primaryText, fontWeight: "700" }}>Save</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => { setDraft(String(count)); setEdit(true); }}>
          <Text style={{ color: t.primary, fontWeight: "700", fontSize: 13 }}>{live ? "Adjust" : "Enter steps"}</Text>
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
    <View style={{ gap: 12 }}>
      <ProgressRing ratio={Math.min(1, total / 30)} color="#F97316" track={t.surfaceAlt} size={96} stroke={9}>
        <RingLabel value={`${total}`} unit="min" color={t.text} />
      </ProgressRing>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[15, 30, 45, 60].map((m) => (
          <Pressable
            key={m}
            onPress={() => { setMins(m); buzz("selection"); }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 999,
              backgroundColor: mins === m ? "#F97316" : t.surfaceAlt,
            }}
          >
            <Text style={{ color: mins === m ? "#fff" : t.text, fontWeight: "700", fontSize: 13 }}>{m}m</Text>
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
            <Text style={{ color: t.text, fontWeight: "700" }}>+ {w.label}</Text>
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
      <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "600" }}>
        {count} of {target} pages
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {Array.from({ length: target }, (_, i) => {
          const n = i + 1;
          const on = n <= count;
          return (
            <Pressable
              key={n}
              onPress={() => {
                const next = n === count ? n - 1 : n;
                play("page");
                buzz(next >= target ? "success" : "light");
                onSet(next);
              }}
              style={{
                width: 44,
                height: 58,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: on ? "#8B5CF6" : t.border,
                backgroundColor: on ? "#8B5CF6" : t.bg,
                alignItems: "center",
                justifyContent: "center",
                transform: [{ rotate: on ? "-4deg" : "0deg" }],
              }}
            >
              <Ionicons name="book-outline" size={16} color={on ? "#fff" : t.textMuted} />
              <Text style={{ color: on ? "#fff" : t.textMuted, fontSize: 11, fontWeight: "800", marginTop: 4 }}>{n}</Text>
            </Pressable>
          );
        })}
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
          minHeight: 110,
          borderWidth: 1,
          borderColor: t.border,
          borderRadius: 14,
          padding: 12,
          color: t.text,
          backgroundColor: t.bg,
          textAlignVertical: "top",
          fontSize: 15,
          lineHeight: 22,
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
          borderRadius: 12,
          opacity: !dirty && !draft.trim() ? 0.6 : 1,
        }}
      >
        <Text style={{ color: draft.trim() ? "#fff" : t.textMuted, fontWeight: "700" }}>{draft.trim() ? "Save journal" : "Mark empty"}</Text>
      </Pressable>
    </View>
  );
}
