import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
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
import { Button, Card, ChunkyButton, Eyebrow, GAME, SPACE, SectionLabel, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { DailyMission } from "./mission";
import { Confetti, XpPop } from "./celebrate";
import { useTrackerCues } from "./fx";
import {
  DoneButton,
  HabitCard,
  JournalPad,
  ReadPages,
  StepsBoard,
  WaterBoard,
  WorkoutBoard,
  accentFor,
} from "./widgets";

function EnrollLine({ icon, text }: { icon: "checkmark-circle" | "calendar" | "people"; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Ionicons name={icon} size={18} color={t.primary} />
      <Text style={{ color: t.text, fontSize: 14 }}>{text}</Text>
    </View>
  );
}

function EnrollGate({ children }: { children: React.ReactNode }) {
  const en = useEnrollment();
  const s = useStyles();
  const t = useTheme();
  const { play } = useTrackerCues();
  const [busy, setBusy] = useState(false);
  if (en.loading) return <View style={s.empty}><ActivityIndicator color={t.primary} /><Text style={s.muted}>Opening your programme…</Text></View>;
  if (en.enrolled) return <>{children}</>;
  return (
    <Animated.View entering={FadeIn.duration(300)} style={{ paddingTop: 8 }}>
      <Card style={{ gap: 14 }}>
        <Eyebrow>VKM members</Eyebrow>
        <Text style={s.title}>{en.program.title}</Text>
        <Text style={s.muted}>
          A daily habit log, a coached week, and a rank in your cohort. Day 1 starts when you join.
        </Text>
        <View style={{ gap: 8 }}>
          <EnrollLine icon="checkmark-circle" text={`${en.program.habitDays} days of habits`} />
          <EnrollLine icon="calendar" text={`${en.program.weeks} coached weeks`} />
          <EnrollLine icon="people" text="Proofs reviewed by your coach" />
        </View>
        <ChunkyButton
          title={busy ? "Starting…" : "Start day 1"}
          color={GAME.green}
          busy={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await en.enroll();
              play("goal");
            } finally {
              setBusy(false);
            }
          }}
        />
      </Card>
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
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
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
  const requestedDay = (onDayChange ? day : innerDay) ?? today;
  const dayNo = Math.max(1, Math.min(grid.enrollment.program.habitDays, today, Math.floor(requestedDay)));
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
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    primed.current = false;
    wasComplete.current = false;
    setXpShow(false);
    setBurst(0);
    return () => { if (celebrationTimer.current) clearTimeout(celebrationTimer.current); };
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
      if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
      celebrationTimer.current = setTimeout(() => setXpShow(false), 1600);
      wasComplete.current = complete;
      return;
    }
    wasComplete.current = complete;
  }, [dayView.status?.complete, dayView.loading, dayView.items.length, play, grid.enrollment.program.points.habitTask]);

  function celebrate(kind: "habit" | "goal" = "habit") {
    play(kind === "goal" ? "goal" : "complete");
    setXpPts(grid.enrollment.program.points.habitTask);
    setBurst((n) => n + 1);
    setXpShow(true);
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    celebrationTimer.current = setTimeout(() => setXpShow(false), 1400);
  }

  const done = dayView.status?.done ?? 0;
  const applicable = dayView.status?.applicable ?? 0;
  const date = start ? dateOfDay(start, dayNo) : "";
  let cardIndex = 0;
  if (dayView.loading && !dayView.status) {
    return (
      <View style={s.empty}>
        <ActivityIndicator color={t.primary} />
        <Text style={s.muted}>Getting your day ready…</Text>
      </View>
    );
  }

  const nextKey = dayView.items.find((i) => !i.done)?.habit.key ?? null;

  return (
    <>
      <Confetti burst={burst} />
      <XpPop points={xpPts} show={xpShow} />

      <DailyMission
        day={dayNo} today={today} total={grid.enrollment.program.habitDays}
        done={done} applicable={applicable}
        streak={grid.streak.current} best={grid.streak.longest} completed={grid.streak.completeDays}
        date={date} onDay={setDay}
      />

      {dayView.error ? (
        <Pressable accessibilityRole="button" onPress={() => dayView.refetch()}>
          <Text accessibilityRole="alert" style={s.error}>Couldn't load your habits. Tap to retry.</Text>
        </Pressable>
      ) : null}

      {groupHabits(habits).map((g) => {
        const rows = dayView.items.filter((i) => i.habit.category === g.key);
        if (rows.length === 0) return null;
        const doneCount = rows.filter((i) => i.done).length;
        return (
          <View key={g.key} style={{ gap: SPACE.md }}>
            <SectionLabel title={g.title} count={`${doneCount}/${rows.length}`} />
            <View style={{ gap: SPACE.md }}>
              {rows.map((i) => {
                const accent = accentFor(i.habit.key, t.primary);
                const idx = cardIndex++;
                const target = i.habit.countTarget ?? 0;
                const pages = target ? countFromNote(i.note) : 0;
                const simple = i.habit.completion === "check" && !target && i.habit.key !== "journal";
                const toggle = () => {
                  const was = i.done;
                  void dayView.toggle(i.habit.key).catch(() => {});
                  if (!was) celebrate();
                  else play("tick");
                };
                const trailing =
                  i.habit.completion === "steps" ? `${steps.count.toLocaleString()}` :
                  i.habit.completion === "water" ? `${water.glasses}/${water.goal}` :
                  i.habit.completion === "workout" ? `${workouts.workouts.reduce((n, w) => n + (w.minutes ?? 0), 0)}m` :
                  target ? `${pages}/${target}` : undefined;
                return (
                  <HabitCard
                    key={i.habit.key}
                    index={idx}
                    accent={accent}
                    title={i.habit.title}
                    subtitle={i.habit.description}
                    done={i.done}
                    icon={i.habit.icon}
                    trailing={trailing}
                    emphasize={i.habit.key === nextKey}
                    action={simple ? (
                      <DoneButton compact done={i.done} accent={accent} label={i.habit.title} onToggle={toggle} />
                    ) : undefined}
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
                          const doneNow = value.trim().length > 0;
                          void dayView.logCheck(i.habit.key, { done: doneNow, note: value.trim() || null });
                          if (!was && doneNow) celebrate();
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
          </View>
        );
      })}

      {features.dailyProof && (
        <Button
          title={dayNo === today ? "Submit today's proof" : `Submit day ${dayNo} proof`}
          onPress={() => setProofFor({ habitKey: null })}
        />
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
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={s.between}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.h2}>Request a day off</Text>
          <Text style={s.muted}>Sick or travelling. An approved day does not break the streak.</Text>
        </View>
        <Text style={{ color: t.primary, fontWeight: "600", fontSize: 14 }}>{open ? "Close" : rows.length ? `${rows.length} request${rows.length === 1 ? "" : "s"}` : "Request"}</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 8, paddingTop: 4 }}>
          <View style={s.row}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.label}>From day</Text>
              <TextInput accessibilityLabel="From day" style={s.input} value={from} onChangeText={setFrom} keyboardType="number-pad" placeholder="1" placeholderTextColor={t.textMuted} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.label}>To day</Text>
              <TextInput accessibilityLabel="To day" style={s.input} value={to} onChangeText={setTo} keyboardType="number-pad" placeholder="1" placeholderTextColor={t.textMuted} />
            </View>
          </View>
          <View style={{ gap: 4 }}>
            <Text style={s.label}>Reason</Text>
            <TextInput accessibilityLabel="Reason" style={s.input} value={reason} onChangeText={setReason} placeholder="What should your coach know?" placeholderTextColor={t.textMuted} />
          </View>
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
      {open && rows.map((r) => (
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
