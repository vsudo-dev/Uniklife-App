import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeIn } from "react-native-reanimated";
import { countFromNote, dateOfDay, groupHabits } from "@uniklife/tracker-core";
import {
  useEnrollment,
  useExemptions,
  useHabitDay,
  useHabitGrid,
  usePedometerSync,
  useTrackerConfig,
  useWater,
  useWorkouts,
} from "@uniklife/tracker-data";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { ProgressRing, RingLabel } from "./ring";
import { Confetti, XpPop } from "./celebrate";
import { useTrackerCues } from "./fx";
import {
  CheckOrb,
  HabitCard,
  JournalPad,
  ReadPages,
  StepsBoard,
  WaterBoard,
  WorkoutBoard,
  accentFor,
} from "./widgets";

function EnrollGate({ children }: { children: React.ReactNode }) {
  const en = useEnrollment();
  const s = useStyles();
  const t = useTheme();
  const { play } = useTrackerCues();
  const [busy, setBusy] = useState(false);
  if (en.loading) return <View style={s.empty}><Text style={s.muted}>Loading…</Text></View>;
  if (en.enrolled) return <>{children}</>;
  return (
    <Animated.View entering={FadeIn.duration(400)} style={{ padding: 8 }}>
      <LinearGradient
        colors={[t.primary, "#0B2A4A"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: t.radius + 8, padding: 28, gap: 14, borderCurve: "continuous" }}
      >
        <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" }}>90-day programme</Text>
        <Text style={{ color: "#fff", fontSize: 28, fontWeight: "800" }}>{en.program.title}</Text>
        <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 15, lineHeight: 22 }}>
          {en.program.habitDays} days of habits and {en.program.weeks} weeks of build tasks, reviewed by your coach. Day 1 starts when you tap below.
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await en.enroll();
              play("goal");
            } finally {
              setBusy(false);
            }
          }}
          style={{ backgroundColor: "#fff", paddingVertical: 14, borderRadius: 14, alignItems: "center", opacity: busy ? 0.7 : 1 }}
        >
          <Text style={{ color: t.primary, fontWeight: "800", fontSize: 16 }}>{busy ? "Starting…" : "Start the programme"}</Text>
        </Pressable>
      </LinearGradient>
    </Animated.View>
  );
}

export function HabitTrackerScreen({
  day,
  onDayChange,
}: {
  day?: number | null;
  onDayChange?: (day: number | null) => void;
}) {
  const s = useStyles();
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <EnrollGate>
        <HabitBody day={day} onDayChange={onDayChange} />
      </EnrollGate>
    </ScrollView>
  );
}

function HabitBody({
  day,
  onDayChange,
}: {
  day?: number | null;
  onDayChange?: (day: number | null) => void;
}) {
  const s = useStyles();
  const t = useTheme();
  const { features, habits } = useTrackerConfig();
  const grid = useHabitGrid();
  const today = grid.enrollment.todayDay;
  const [innerDay, setInnerDay] = useState<number | null>(null);
  const dayNo = day ?? innerDay ?? today;
  const setDay = (d: number | null) => {
    onDayChange?.(d);
    setInnerDay(d);
  };
  const dayView = useHabitDay(dayNo);
  const steps = usePedometerSync(dayNo);
  const water = useWater(dayNo);
  const workouts = useWorkouts(dayNo);
  const [proofFor, setProofFor] = useState<{ habitKey: string | null } | null>(null);
  const start = grid.enrollment.startDate;
  const { play } = useTrackerCues();
  const [burst, setBurst] = useState(0);
  const [xpShow, setXpShow] = useState(false);
  const [xpPts, setXpPts] = useState(10);
  const primed = useRef(false);
  const wasComplete = useRef(false);

  useEffect(() => {
    primed.current = false;
    wasComplete.current = false;
  }, [dayNo]);

  useEffect(() => {
    if (dayView.loading) return;
    const complete = !!dayView.status?.complete;
    if (!primed.current) {
      primed.current = true;
      wasComplete.current = complete;
      return;
    }
    if (complete && !wasComplete.current) {
      play("goal");
      setXpPts(grid.enrollment.program.points.habitTask * Math.max(1, dayView.items.length));
      setBurst((n) => n + 1);
      setXpShow(true);
      const tmr = setTimeout(() => setXpShow(false), 1600);
      wasComplete.current = complete;
      return () => clearTimeout(tmr);
    }
    wasComplete.current = complete;
  }, [dayView.status?.complete, dayView.loading, dayView.items.length, play, grid.enrollment.program.points.habitTask]);

  function celebrate(kind: "habit" | "goal" = "habit") {
    play(kind === "goal" ? "goal" : "complete");
    setXpPts(grid.enrollment.program.points.habitTask);
    setBurst((n) => n + 1);
    setXpShow(true);
    setTimeout(() => setXpShow(false), 1400);
  }

  const ratio = dayView.status && dayView.status.applicable > 0 ? dayView.status.done / dayView.status.applicable : 0;
  let cardIndex = 0;

  return (
    <>
      <Confetti burst={burst} />
      <XpPop points={xpPts} show={xpShow} />

      <LinearGradient
        colors={[t.primary, "#12365C"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: t.radius + 4, padding: 20, gap: 16, borderCurve: "continuous" }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" }}>
              {start ? dateOfDay(start, dayNo) : ""}
            </Text>
            <Text style={{ color: "#fff", fontSize: 28, fontWeight: "800" }}>Day {dayNo}</Text>
            <Text style={{ color: "rgba(255,255,255,0.8)", marginTop: 2 }}>of {grid.enrollment.program.habitDays}</Text>
          </View>
          <ProgressRing ratio={ratio} color="#FDE68A" track="rgba(255,255,255,0.18)" size={96} stroke={9}>
            <RingLabel
              value={dayView.status ? `${dayView.status.done}/${dayView.status.applicable}` : "—"}
              unit="today"
              color="#fff"
            />
          </ProgressRing>
        </View>
        <View style={{ flexDirection: "row", gap: 18 }}>
          <View>
            <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: "700" }}>STREAK</Text>
            <Text style={{ color: "#FDE68A", fontSize: 22, fontWeight: "800" }}>🔥 {grid.streak.current}</Text>
          </View>
          <View>
            <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: "700" }}>BEST</Text>
            <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>{grid.streak.longest}d</Text>
          </View>
          <View>
            <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: "700" }}>DAYS DONE</Text>
            <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>
              {grid.streak.completeDays}/{grid.enrollment.program.habitDays}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Pressable accessibilityLabel="Previous day" disabled={dayNo <= 1} onPress={() => setDay(dayNo - 1)}>
            <Ionicons name="chevron-back" size={24} color={dayNo <= 1 ? "rgba(255,255,255,0.3)" : "#fff" } />
          </Pressable>
          {dayNo !== today ? (
            <Pressable onPress={() => setDay(null)} style={{ backgroundColor: "rgba(255,255,255,0.16)", paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 }}>
              <Text style={{ color: "#fff", fontWeight: "700" }}>Jump to today</Text>
            </Pressable>
          ) : (
            <Text style={{ color: "rgba(255,255,255,0.8)", fontWeight: "700" }}>Today</Text>
          )}
          <Pressable accessibilityLabel="Next day" disabled={dayNo >= today} onPress={() => setDay(dayNo + 1)}>
            <Ionicons name="chevron-forward" size={24} color={dayNo >= today ? "rgba(255,255,255,0.3)" : "#fff"} />
          </Pressable>
        </View>
      </LinearGradient>

      {groupHabits(habits).map((g) => (
        <View key={g.key} style={{ gap: 10 }}>
          <Text style={[s.label, { paddingHorizontal: 4 }]}>{g.title}</Text>
          {dayView.items
            .filter((i) => i.habit.category === g.key)
            .map((i) => {
              const accent = accentFor(i.habit.key, t.primary);
              const idx = cardIndex++;
              const target = i.habit.countTarget ?? 0;
              const pages = target ? countFromNote(i.note) : 0;
              return (
                <HabitCard
                  key={i.habit.key}
                  index={idx}
                  accent={accent}
                  title={i.habit.title}
                  subtitle={i.habit.description}
                  done={i.done}
                  icon={i.habit.icon}
                >
                  {i.habit.completion === "steps" && (
                    <StepsBoard
                      count={steps.count}
                      goal={steps.goal}
                      status={steps.status}
                      onRequest={() => void steps.request()}
                      onAdjust={(n) => void steps.set(n)}
                    />
                  )}
                  {i.habit.completion === "water" && features.water && (
                    <WaterBoard glasses={water.glasses} goal={water.goal} onLog={(d) => void water.log(d)} play={play} />
                  )}
                  {i.habit.completion === "workout" && (
                    <WorkoutBoard
                      workouts={workouts.workouts}
                      onLog={(input) => void workouts.log(input)}
                      onRemove={(id) => void workouts.remove(id)}
                      play={play}
                    />
                  )}
                  {i.habit.completion === "check" && target > 0 && (
                    <ReadPages
                      count={pages}
                      target={target}
                      play={play}
                      onSet={(n) => {
                        const was = i.done;
                        void dayView.logCheck(i.habit.key, { done: n >= target, note: String(n) });
                        if (!was && n >= target) celebrate();
                      }}
                    />
                  )}
                  {i.habit.key === "journal" && (
                    <JournalPad
                      text={i.note ?? ""}
                      play={play}
                      onSave={(value) => {
                        const was = i.done;
                        const done = value.trim().length > 0;
                        void dayView.logCheck(i.habit.key, { done, note: value.trim() || null });
                        if (!was && done) celebrate();
                      }}
                    />
                  )}
                  {i.habit.completion === "check" && !target && i.habit.key !== "journal" && (
                    <CheckOrb
                      done={i.done}
                      accent={accent}
                      label={i.habit.title}
                      onToggle={() => {
                        const was = i.done;
                        void dayView.toggle(i.habit.key);
                        if (!was) celebrate();
                        else play("tick");
                      }}
                    />
                  )}
                  {features.dailyProof && i.habit.optionalProof && (
                    <Button title="Attach proof" compact onPress={() => setProofFor({ habitKey: i.habit.key })} />
                  )}
                </HabitCard>
              );
            })}
        </View>
      ))}

      {features.dailyProof && (
        <Button title={`Send day ${dayNo} proof`} variant="primary" onPress={() => setProofFor({ habitKey: null })} />
      )}

      {features.exemptions && <ExemptionsCard />}

      {features.dailyProof && (
        <SubmitSheet
          open={!!proofFor}
          onClose={() => setProofFor(null)}
          scope="daily"
          day={dayNo}
          habitKey={proofFor?.habitKey ?? null}
          onDone={() => {
            play("complete");
            celebrate();
          }}
        />
      )}
    </>
  );
}

function ExemptionsCard() {
  const s = useStyles();
  const t = useTheme();
  const { rows, request, withdraw, enrollment } = useExemptions();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(String(enrollment.todayDay));
  const [to, setTo] = useState(String(enrollment.todayDay));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Card>
      <View style={s.between}>
        <View style={{ flex: 1 }}>
          <Text style={s.h2}>Streak freeze</Text>
          <Text style={s.muted}>Sick or travelling? Approved days skip the streak instead of breaking it.</Text>
        </View>
        <Button title={open ? "Cancel" : "Request"} compact onPress={() => setOpen((o) => !o)} />
      </View>
      {open && (
        <View style={{ gap: 8 }}>
          <View style={s.row}>
            <TextInput style={[s.input, { flex: 1 }]} value={from} onChangeText={setFrom} keyboardType="number-pad" placeholder="From day" placeholderTextColor={t.textMuted} />
            <TextInput style={[s.input, { flex: 1 }]} value={to} onChangeText={setTo} keyboardType="number-pad" placeholder="To day" placeholderTextColor={t.textMuted} />
          </View>
          <TextInput style={s.input} value={reason} onChangeText={setReason} placeholder="Reason" placeholderTextColor={t.textMuted} />
          {error && <Text style={s.error}>{error}</Text>}
          <Button
            title="Send request"
            variant="primary"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              const err = await request({ fromDay: Number(from), toDay: Number(to), reason });
              setBusy(false);
              setError(err);
              if (!err) {
                setOpen(false);
                setReason("");
              }
            }}
          />
        </View>
      )}
      {rows.map((r) => (
        <View key={r.id} style={[s.between, { paddingTop: 8 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>
              Day {r.from_day}
              {r.to_day !== r.from_day ? `–${r.to_day}` : ""} · {r.reason}
            </Text>
            {r.review_note ? <Text style={s.muted}>{r.review_note}</Text> : null}
          </View>
          <StatusBadge status={r.status} />
          {r.status === "pending" && <Button title="Withdraw" compact onPress={() => withdraw(r.id)} />}
        </View>
      ))}
    </Card>
  );
}
