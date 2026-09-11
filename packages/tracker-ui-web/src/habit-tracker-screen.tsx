"use client";

import { useState } from "react";
import { countFromNote, dateOfDay, groupHabits } from "@uniklife/tracker-core";
import { useHabitDay, useHabitGrid, useSteps, useTrackerConfig, useWorkouts } from "@uniklife/tracker-data";
import { TrackerTheme } from "./theme";
import { Button, Check, ChevronLeft, ChevronRight, HabitIcon, Bar } from "./primitives";
import { HabitGrid } from "./habit-grid";
import { WaterTracker } from "./water-tracker";
import { ExemptionCard } from "./exemption-card";
import { SubmitSheet } from "./submit-sheet";
import { EnrollGate } from "./enroll-gate";

export function HabitTrackerScreen() {
  return (
    <TrackerTheme>
      <EnrollGate>
        <HabitTrackerBody />
      </EnrollGate>
    </TrackerTheme>
  );
}

function HabitTrackerBody() {
  const { features, habits } = useTrackerConfig();
  const grid = useHabitGrid();
  const [day, setDay] = useState<number | null>(null);
  const today = grid.enrollment.todayDay;
  const dayNo = day ?? today;
  const dayView = useHabitDay(dayNo);
  const steps = useSteps(dayNo);
  const workouts = useWorkouts(dayNo);
  const [proof, setProof] = useState<{ habitKey: string | null } | null>(null);
  const start = grid.enrollment.startDate;
  const groups = groupHabits(habits);

  return (
    <div className="tk-col" style={{ gap: 12 }}>
      <div className="tk-card">
        <div className="tk-between">
          <div>
            <h1 className="tk-h1">Day {dayNo}</h1>
            <div className="tk-muted">
              {start ? dateOfDay(start, dayNo) : ""} · {dayView.status ? `${dayView.status.done}/${dayView.status.applicable} done` : ""}
            </div>
          </div>
          <div className="tk-row">
            <Button size="icon" aria-label="Previous day" disabled={dayNo <= 1} onClick={() => setDay(dayNo - 1)}>
              <ChevronLeft size={16} />
            </Button>
            <Button size="icon" aria-label="Next day" disabled={dayNo >= today} onClick={() => setDay(dayNo + 1)}>
              <ChevronRight size={16} />
            </Button>
            {dayNo !== today && (
              <Button size="sm" onClick={() => setDay(null)}>
                Today
              </Button>
            )}
          </div>
        </div>
        <div className="tk-row" style={{ marginTop: 12, gap: 20 }}>
          <div>
            <div className="tk-h3">Streak</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{grid.streak.current}d</div>
          </div>
          <div>
            <div className="tk-h3">Longest</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{grid.streak.longest}d</div>
          </div>
          <div>
            <div className="tk-h3">Complete days</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {grid.streak.completeDays}/{grid.enrollment.program.habitDays}
            </div>
          </div>
        </div>
      </div>

      {groups.map((g) => (
        <div key={g.key} className="tk-card">
          <h3 className="tk-h3">{g.title}</h3>
          {dayView.items
            .filter((i) => i.habit.category === g.key)
            .map((i) => (
              <div key={i.habit.key} className="tk-habit">
                <button
                  type="button"
                  className="tk-check"
                  data-on={i.done}
                  data-auto={i.auto || !!i.habit.countTarget || i.habit.key === "journal"}
                  aria-pressed={i.done}
                  aria-label={i.habit.title}
                  disabled={i.auto || !!i.habit.countTarget || i.habit.key === "journal"}
                  onClick={() => dayView.toggle(i.habit.key)}
                >
                  {i.done && <Check size={16} />}
                </button>
                <HabitIcon name={i.habit.icon} />
                <div style={{ flex: 1 }}>
                  <div>{i.habit.title}</div>
                  {i.habit.completion === "steps" && (
                    <div className="tk-col" style={{ gap: 4, marginTop: 4 }}>
                      <div className="tk-muted">
                        {steps.count.toLocaleString()} / {steps.goal.toLocaleString()} steps
                      </div>
                      <Bar ratio={steps.count / steps.goal} />
                      {!features.pedometer && (
                        <input
                          className="tk-input"
                          type="number"
                          min={0}
                          placeholder="Enter today's steps"
                          style={{ maxWidth: 200 }}
                          onBlur={(e) => e.target.value && steps.set(Number(e.target.value))}
                        />
                      )}
                    </div>
                  )}
                  {i.habit.completion === "water" && features.water && (
                    <div style={{ marginTop: 6 }}>
                      <WaterTracker day={dayNo} />
                    </div>
                  )}
                  {i.habit.completion === "workout" && (
                    <div className="tk-row" style={{ marginTop: 6, flexWrap: "wrap" }}>
                      {workouts.workouts.map((w) => (
                        <span key={w.id} className="tk-badge">
                          {w.kind}
                          {w.minutes ? ` · ${w.minutes} min` : ""}
                          <button type="button" style={{ marginLeft: 6, border: 0, background: "none", cursor: "pointer", color: "inherit" }} aria-label="Remove" onClick={() => workouts.remove(w.id)}>
                            ×
                          </button>
                        </span>
                      ))}
                      {["walk", "run", "gym", "yoga"].map((k) => (
                        <Button key={k} size="sm" onClick={() => workouts.log({ kind: k, minutes: 30 })}>
                          + {k}
                        </Button>
                      ))}
                    </div>
                  )}
                  {i.habit.completion === "check" && (i.habit.countTarget ?? 0) > 0 && (
                    <div className="tk-pages" style={{ marginTop: 8 }}>
                      {Array.from({ length: i.habit.countTarget ?? 10 }, (_, n) => {
                        const page = n + 1;
                        const on = page <= countFromNote(i.note);
                        return (
                          <button
                            key={page}
                            type="button"
                            className="tk-page"
                            data-on={on}
                            aria-label={`Page ${page}`}
                            onClick={() => {
                              const next = page === countFromNote(i.note) ? page - 1 : page;
                              void dayView.logCheck(i.habit.key, { done: next >= (i.habit.countTarget ?? 10), note: String(next) });
                            }}
                          >
                            {page}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {i.habit.key === "journal" && (
                    <textarea
                      className="tk-textarea"
                      style={{ marginTop: 8 }}
                      defaultValue={i.note ?? ""}
                      placeholder="What moved today?"
                      onBlur={(e) => {
                        const value = e.target.value;
                        void dayView.logCheck(i.habit.key, { done: value.trim().length > 0, note: value.trim() || null });
                      }}
                    />
                  )}
                </div>
                {features.dailyProof && i.habit.optionalProof && (
                  <Button size="sm" onClick={() => setProof({ habitKey: i.habit.key })}>
                    Proof
                  </Button>
                )}
              </div>
            ))}
        </div>
      ))}

      <div className="tk-card">
        <div className="tk-between" style={{ marginBottom: 10 }}>
          <h2 className="tk-h2">{grid.enrollment.program.habitDays} days</h2>
          {features.dailyProof && (
            <Button size="sm" onClick={() => setProof({ habitKey: null })}>
              Send day {dayNo} proof
            </Button>
          )}
        </div>
        <HabitGrid statuses={grid.statuses} today={today} onPick={(d) => setDay(d === today ? null : d)} />
      </div>

      {features.exemptions && <ExemptionCard />}

      {features.dailyProof && (
        <SubmitSheet open={!!proof} onClose={() => setProof(null)} scope="daily" day={dayNo} habitKey={proof?.habitKey ?? null} />
      )}
    </div>
  );
}
