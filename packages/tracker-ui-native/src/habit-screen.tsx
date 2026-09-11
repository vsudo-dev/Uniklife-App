import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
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
import { Button, Card, ChunkyButton, Eyebrow, GAME, Mascot, SectionLabel, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { DailyMission } from "./mission";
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
  const { play } = useTrackerCues();
  const [busy, setBusy] = useState(false);
  if (en.loading) return <View style={s.empty}><Mascot size={56} mood="sleepy" /><Text style={s.muted}>Loading…</Text></View>;
  if (en.enrolled) return <>{children}</>;
  return (
    <Animated.View entering={FadeIn.duration(300)} style={{ paddingTop: 8 }}>
      <Card style={{ alignItems: "center", gap: 14, padding: 24 }}>
        <Mascot size={96} mood="happy" />
        <Eyebrow>90-day programme</Eyebrow>
        <Text style={[s.title, { textAlign: "center" }]}>{en.program.title}</Text>
        <Text style={[s.muted, { textAlign: "center" }]}>
          {en.program.habitDays} days of habits and {en.program.weeks} weeks of build tasks, reviewed by your coach. Day 1 starts when you tap.
        </Text>
        <View style={{ alignSelf: "stretch" }}>
        <ChunkyButton
          title={busy ? "Starting…" : "Start the programme"}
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
        </View>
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
  const left = Math.max(0, applicable - done);
  const date = start ? dateOfDay(start, dayNo) : "";
  let cardIndex = 0;
  if (dayView.loading && !dayView.status) return <View style={s.empty}><Mascot size={56} mood="sleepy" /><Text style={s.muted}>Getting your day ready…</Text></View>;

  const next = dayView.items.find((i) => !i.done) ?? null;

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

      {dayView.error ? <Text accessibilityRole="alert" style={s.error}>Couldn't load your habits. <Text onPress={() => dayView.refetch()}>Tap to retry</Text></Text> : null}

      {next ? (
        <>
          <SectionLabel title="Up next" />
          <Card style={{ borderColor: t.primary, borderBottomWidth: 5, borderBottomColor: t.primary }}>
            <View style={s.between}>
              <View style={{ flex: 1, gap: 2 }}>
                <Eyebrow>{next.habit.category}</Eyebrow>
                <Text style={s.h2}>{next.habit.title}</Text>
                {next.habit.description ? <Text style={s.muted} numberOfLines={2}>{next.habit.description}</Text> : null}
              </View>
            </View>
            {next.habit.completion === "check" && !(next.habit.countTarget ?? 0) && next.habit.key !== "journal" ? (
              <CheckOrb
                done={next.done}
                accent={accentFor(next.habit.key, t.primary)}
                label={next.habit.title}
                onToggle={() => {
                  const was = next.done;
                  /* The cache already shows the tick; the write runs behind it
                     and a failure reverts. Awaiting here put the whole network
                     round-trip between the finger and the confetti. */
                  void dayView.toggle(next.habit.key).catch(() => {});
                  if (!was) celebrate();
                  else play("tick");
                }}
              />
            ) : (
              <Text style={s.muted}>Continue below — your progress saves as you go.</Text>
            )}
          </Card>
        </>
      ) : null}

      {groupHabits(habits).map((g) => {
        const rows = dayView.items.filter((i) => i.habit.category === g.key);
        if (rows.length === 0) return null;
        const doneCount = rows.filter((i) => i.done).length;
        return (
          <View key={g.key}>
            <SectionLabel title={g.title} count={`${doneCount}/${rows.length}`} />
            <View style={{ gap: 10, paddingTop: 12 }}>
              {rows.map((i) => {
                const accent = accentFor(i.habit.key, t.primary);
                const idx = cardIndex++;
                const target = i.habit.countTarget ?? 0;
                const pages = target ? countFromNote(i.note) : 0;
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
                    {i.habit.completion === "check" && !target && i.habit.key !== "journal" && (
                      <CheckOrb
                        done={i.done}
                        accent={accent}
                        label={i.habit.title}
                        onToggle={() => {
                          const was = i.done;
                          void dayView.toggle(i.habit.key).catch(() => {});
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
          </View>
        );
      })}

      {features.dailyProof && (
        <View style={{ paddingTop: 14 }}>
          <ChunkyButton title={`Send day ${dayNo} proof`} color={GAME.sky} onPress={() => setProofFor({ habitKey: null })} />
        </View>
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
      <Pressable accessibilityRole="button" onPress={() => setOpen((o) => !o)} style={s.between}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.h2}>Streak freeze</Text>
          <Text style={s.muted}>Sick or travelling? Approved days skip the streak.</Text>
        </View>
        <Text style={{ color: t.primary, fontWeight: "600", fontSize: 13 }}>{open ? "Close" : rows.length ? `View (${rows.length})` : "Request"}</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 8, paddingTop: 4 }}>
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
