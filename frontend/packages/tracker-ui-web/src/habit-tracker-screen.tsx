"use client";

import { useState } from "react";
import { countFromNote, dateOfDay, groupHabits } from "@uniklife/tracker-core";
import { useHabitDay, useHabitGrid, useSteps, useTrackerConfig, useWater, useWorkouts } from "@uniklife/tracker-data";
import { TrackerTheme } from "./theme";
import { Button, Check, ChevronLeft, ChevronRight, HabitIcon, Bar, ScreenHeader, Section } from "./primitives";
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
  const water = useWater(dayNo);
  const workouts = useWorkouts(dayNo);
  const [proof, setProof] = useState<{ habitKey: string | null } | null>(null);
  const start = grid.enrollment.startDate;
  const groups = groupHabits(habits);

  const done = dayView.status?.done ?? 0;
  const applicable = dayView.status?.applicable ?? 0;
  const left = Math.max(0, applicable - done);
  const date = start ? dateOfDay(start, dayNo) : "";
  const workoutMins = workouts.workouts.reduce((n, w) => n + (w.minutes ?? 0), 0);
  const next = dayView.items.find((i) => !i.done) ?? null;

  return (
    <div className="tk-col" style={{ gap: 12 }}>
      <ScreenHeader
        eyebrow={`Today · Day ${dayNo} of ${grid.enrollment.program.habitDays}`}
        title="What moves today?"
        sub={`${date}${date ? " · " : ""}${left === 0 && applicable > 0 ? "all done" : `${left} of ${applicable} left`} · streak ${grid.streak.current}`}
      />

      <div className="tk-card">
        <div className="tk-hero">
          <div className="tk-ring" role="img" aria-label={`${done} of ${applicable} habits done`}>
            <RingSvg ratio={applicable ? done / applicable : 0} />
            <span>{`${done}/${applicable}`}</span>
          </div>
          <div className="tk-hero-copy">
            <h2 className="tk-h2">{applicable > 0 && done >= applicable ? "You showed up!" : done > 0 ? "Keep your momentum." : "Let's make today count."}</h2>
            <div className="tk-muted">Day {dayNo} of {grid.enrollment.program.habitDays} · {left} left</div>
          </div>
        </div>
        <div className="tk-hero-meta">
          <Bar ratio={applicable ? done / applicable : 0} />
          <div className="tk-stats">
            <div className="tk-stat"><b>{grid.streak.current}d</b><span>Day streak</span></div>
            <div className="tk-stat"><b>{grid.streak.longest}d</b><span>Personal best</span></div>
            <div className="tk-stat"><b>{grid.streak.completeDays}/{grid.enrollment.program.habitDays}</b><span>Days complete</span></div>
          </div>
          <div className="tk-between">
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
            <span className="tk-muted">{date}</span>
          </div>
        </div>
      </div>

      {next && (
        <>
          <Section title="Up next" count="1" />
          <div className="tk-card tk-upnext">
            <div className="tk-between">
              <div style={{ flex: 1 }}>
                <p className="tk-eyebrow">{next.habit.category}</p>
                <h2 className="tk-h2" style={{ marginTop: 4 }}>{next.habit.title}</h2>
              </div>
              {next.habit.completion === "check" && !(next.habit.countTarget ?? 0) && next.habit.key !== "journal" ? (
                <Button variant="primary" size="sm" onClick={() => dayView.toggle(next.habit.key)}>
                  Mark done
                </Button>
              ) : null}
            </div>
            {next.habit.completion !== "check" || (next.habit.countTarget ?? 0) > 0 || next.habit.key === "journal" ? (
              <div className="tk-muted" style={{ marginTop: 8 }}>Continue below — your progress saves as you go.</div>
            ) : null}
          </div>
        </>
      )}

      {groups.map((g) => {
        const rows = dayView.items.filter((i) => i.habit.category === g.key);
        if (rows.length === 0) return null;
        const doneCount = rows.filter((i) => i.done).length;
        return (
          <div key={g.key}>
            <Section title={g.title} count={`${doneCount}/${rows.length}`} />
            <div className="tk-card" style={{ marginTop: 12 }}>
              {rows.map((i) => (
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
                    <div className="tk-between">
                      <div>{i.habit.title}</div>
                      <span className="tk-muted">
                        {i.habit.completion === "steps" ? `${steps.count.toLocaleString()}` : null}
                        {i.habit.completion === "water" && features.water ? `${water.glasses}/${water.goal}` : null}
                        {i.habit.completion === "workout" ? `${workoutMins}m` : null}
                        {i.habit.completion === "check" && (i.habit.countTarget ?? 0) > 0 ? `${countFromNote(i.note)}/${i.habit.countTarget}` : null}
                      </span>
                    </div>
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
                                const nextPage = page === countFromNote(i.note) ? page - 1 : page;
                                void dayView.logCheck(i.habit.key, { done: nextPage >= (i.habit.countTarget ?? 10), note: String(nextPage) });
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
          </div>
        );
      })}

      <div>
        <Section title={`${grid.enrollment.program.habitDays} days`} />
        <div className="tk-card" style={{ marginTop: 12 }}>
          <div className="tk-between" style={{ marginBottom: 10 }}>
            <h2 className="tk-h2">Your journey</h2>
            {features.dailyProof && (
              <Button size="sm" onClick={() => setProof({ habitKey: null })}>
                Send day {dayNo} proof
              </Button>
            )}
          </div>
          <HabitGrid statuses={grid.statuses} today={today} onPick={(d) => setDay(d === today ? null : d)} />
        </div>
      </div>

      {features.exemptions && <ExemptionCard />}

      {features.dailyProof && (
        <SubmitSheet open={!!proof} onClose={() => setProof(null)} scope="daily" day={dayNo} habitKey={proof?.habitKey ?? null} />
      )}
    </div>
  );
}

function RingSvg({ ratio }: { ratio: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio));
  return (
    <svg width="96" height="96" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--tk-surface-alt)" strokeWidth="8" />
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--tk-primary)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
    </svg>
  );
}
