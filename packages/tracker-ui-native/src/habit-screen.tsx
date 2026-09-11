import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import { dateOfDay, groupHabits } from "@uniklife/tracker-core";
import { useEnrollment, useExemptions, useHabitDay, useHabitGrid, useSteps, useTrackerConfig, useWater, useWorkouts } from "@uniklife/tracker-data";
import { Ionicons } from "@expo/vector-icons";
import { Badge, Bar, Button, Card, HabitIcon, StatusBadge, useStyles, useTheme } from "./primitives";
import { SubmitSheet } from "./submit-sheet";

/** Start card, shown until the member enrols. */
function EnrollGate({ children }: { children: React.ReactNode }) {
  const en = useEnrollment();
  const s = useStyles();
  const [busy, setBusy] = useState(false);
  if (en.loading) return <View style={s.empty}><Text style={s.muted}>Loading…</Text></View>;
  if (en.enrolled) return <>{children}</>;
  return (
    <Card>
      <Text style={s.title}>{en.program.title}</Text>
      <Text style={s.muted}>
        {en.program.habitDays} days of habits and {en.program.weeks} weeks of build tasks, reviewed by your coach.
      </Text>
      <Button
        title={busy ? "Starting…" : "Start the program"}
        variant="primary"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await en.enroll();
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

export function HabitTrackerScreen() {
  const s = useStyles();
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <EnrollGate>
        <HabitBody />
      </EnrollGate>
    </ScrollView>
  );
}

function HabitBody() {
  const s = useStyles();
  const t = useTheme();
  const { features, habits } = useTrackerConfig();
  const grid = useHabitGrid();
  const [day, setDay] = useState<number | null>(null);
  const today = grid.enrollment.todayDay;
  const dayNo = day ?? today;
  const dayView = useHabitDay(dayNo);
  const steps = useSteps(dayNo);
  const water = useWater(dayNo);
  const workouts = useWorkouts(dayNo);
  const [proofFor, setProofFor] = useState<{ habitKey: string | null } | null>(null);
  const start = grid.enrollment.startDate;

  return (
    <>
      <Card>
        <View style={s.between}>
          <View>
            <Text style={s.title}>Day {dayNo}</Text>
            <Text style={s.muted}>{start ? dateOfDay(start, dayNo) : ""}</Text>
          </View>
          <View style={s.row}>
            <Pressable accessibilityLabel="Previous day" disabled={dayNo <= 1} onPress={() => setDay(dayNo - 1)}>
              <Ionicons name="chevron-back" size={22} color={dayNo <= 1 ? t.border : t.text} />
            </Pressable>
            <Pressable accessibilityLabel="Next day" disabled={dayNo >= today} onPress={() => setDay(dayNo + 1)}>
              <Ionicons name="chevron-forward" size={22} color={dayNo >= today ? t.border : t.text} />
            </Pressable>
            {dayNo !== today && <Button title="Today" compact onPress={() => setDay(null)} />}
          </View>
        </View>
        <View style={[s.row, { gap: 24 }]}>
          <View>
            <Text style={s.label}>Streak</Text>
            <Text style={s.stat}>{grid.streak.current}d</Text>
          </View>
          <View>
            <Text style={s.label}>Longest</Text>
            <Text style={s.stat}>{grid.streak.longest}d</Text>
          </View>
          <View>
            <Text style={s.label}>Done</Text>
            <Text style={s.stat}>
              {grid.streak.completeDays}/{grid.enrollment.program.habitDays}
            </Text>
          </View>
        </View>
      </Card>

      {groupHabits(habits).map((g) => (
        <Card key={g.key}>
          <Text style={s.label}>{g.title}</Text>
          {dayView.items
            .filter((i) => i.habit.category === g.key)
            .map((i, idx) => (
              <View key={i.habit.key} style={[s.habitRow, idx === 0 && { borderTopWidth: 0 }]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: i.done }}
                  accessibilityLabel={i.habit.title}
                  disabled={i.auto}
                  onPress={() => dayView.toggle(i.habit.key)}
                  style={[s.check, i.done && s.checkOn]}
                >
                  {i.done && <Ionicons name="checkmark" size={18} color="#fff" />}
                </Pressable>
                <HabitIcon name={i.habit.icon} color={t.textMuted} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={s.text}>{i.habit.title}</Text>
                  {i.habit.completion === "steps" && (
                    <View style={{ gap: 4 }}>
                      <Text style={s.muted}>
                        {steps.count.toLocaleString()} / {steps.goal.toLocaleString()} steps
                      </Text>
                      <Bar ratio={steps.count / steps.goal} />
                      {!features.pedometer && (
                        <TextInput
                          style={s.input}
                          keyboardType="number-pad"
                          placeholder="Steps today"
                          placeholderTextColor={t.textMuted}
                          onSubmitEditing={(e) => e.nativeEvent.text && steps.set(Number(e.nativeEvent.text))}
                        />
                      )}
                    </View>
                  )}
                  {i.habit.completion === "water" && features.water && (
                    <View style={{ gap: 6 }}>
                      <Text style={s.muted}>
                        {water.glasses} of {water.goal} glasses
                      </Text>
                      <View style={s.row}>
                        <Button title="−1" compact disabled={water.glasses === 0} onPress={() => water.log(-1)} />
                        <Button title="+1" compact variant="primary" onPress={() => water.log(1)} />
                      </View>
                    </View>
                  )}
                  {i.habit.completion === "workout" && (
                    <View style={[s.row, { flexWrap: "wrap" }]}>
                      {workouts.workouts.map((w) => (
                        <Pressable key={w.id} onPress={() => workouts.remove(w.id)}>
                          <Badge label={`${w.kind}${w.minutes ? ` · ${w.minutes}m` : ""} ×`} />
                        </Pressable>
                      ))}
                      {["walk", "run", "gym"].map((k) => (
                        <Button key={k} title={`+ ${k}`} compact onPress={() => workouts.log({ kind: k, minutes: 30 })} />
                      ))}
                    </View>
                  )}
                </View>
                {features.dailyProof && i.habit.optionalProof && (
                  <Button title="Proof" compact onPress={() => setProofFor({ habitKey: i.habit.key })} />
                )}
              </View>
            ))}
        </Card>
      ))}

      <Card>
        <View style={s.between}>
          <Text style={s.h2}>{grid.enrollment.program.habitDays} days</Text>
          {features.dailyProof && <Button title="Send proof" compact onPress={() => setProofFor({ habitKey: null })} />}
        </View>
        <View style={s.grid}>
          {grid.statuses.map((st) => {
            const future = st.day > today;
            const bg = future
              ? t.surfaceAlt
              : st.exempt
                ? t.warning
                : st.complete
                  ? t.success
                  : st.day < today
                    ? t.danger
                    : t.surfaceAlt;
            return (
              <Pressable
                key={st.day}
                disabled={future}
                onPress={() => setDay(st.day === today ? null : st.day)}
                accessibilityLabel={`Day ${st.day}, ${st.done} of ${st.applicable}`}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  backgroundColor: bg,
                  opacity: future ? 0.4 : st.complete || st.exempt || st.day < today ? 1 : 0.9,
                  borderWidth: st.day === dayNo ? 2 : StyleSheet.hairlineWidth,
                  borderColor: st.day === dayNo ? t.primary : t.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 9, color: st.complete || st.exempt ? "#fff" : t.textMuted }}>{st.day}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {features.exemptions && <ExemptionsCard />}

      {features.dailyProof && (
        <SubmitSheet
          open={!!proofFor}
          onClose={() => setProofFor(null)}
          scope="daily"
          day={dayNo}
          habitKey={proofFor?.habitKey ?? null}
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
          <Text style={s.h2}>Days off</Text>
          <Text style={s.muted}>Sick or travelling? Your streak skips approved days.</Text>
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
