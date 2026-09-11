"use client";

import { useEffect, useState } from "react";
import type { WeekDef, WeekTask } from "@uniklife/tracker-core";
import { useProgramAdmin, useTracker } from "@uniklife/tracker-data";
import { Button, Empty, TrackerTheme } from "@uniklife/tracker-ui-web";

/**
 * Live program design. Staff with tracker.manage change duration, daily
 * targets and the week-by-week plan. Members pick those changes up on the
 * next enrollment fetch — there is no publish queue.
 */
export function ProgramEditor() {
  const { isAdmin } = useTracker();
  const admin = useProgramAdmin();

  if (!isAdmin) {
    return (
      <TrackerTheme>
        <Empty>Only staff with the tracker.manage permission can edit the programme.</Empty>
      </TrackerTheme>
    );
  }

  return (
    <TrackerTheme>
      <div className="tk-col" style={{ gap: 16 }}>
        <SettingsForm
          program={admin.program}
          cohortStart={admin.cohortStart}
          busy={admin.busy}
          error={admin.error}
          onSave={admin.saveSettings}
        />
        <WeekPlan
          weeks={admin.weeks}
          busy={admin.busy}
          onSaveWeek={admin.saveWeek}
          onRestore={admin.restorePresetWeek}
          onPublishAll={admin.publishPlan}
        />
      </div>
    </TrackerTheme>
  );
}

function SettingsForm({
  program,
  cohortStart,
  busy,
  error,
  onSave,
}: {
  program: ReturnType<typeof useProgramAdmin>["program"];
  cohortStart: string | null;
  busy: boolean;
  error: string | null;
  onSave: ReturnType<typeof useProgramAdmin>["saveSettings"];
}) {
  const [title, setTitle] = useState(program.title);
  const [weeks, setWeeks] = useState(String(program.weeks));
  const [scoring, setScoring] = useState(String(program.scoringWeeks));
  const [habitDays, setHabitDays] = useState(String(program.habitDays));
  const [ptsWeek, setPtsWeek] = useState(String(program.points.weeklyProof));
  const [ptsHabit, setPtsHabit] = useState(String(program.points.habitTask));
  const [steps, setSteps] = useState(String(program.targets.steps));
  const [water, setWater] = useState(String(program.targets.waterGlasses));
  const [exempt, setExempt] = useState(String(program.exemptionsPerMonth));
  const [start, setStart] = useState(cohortStart ?? "");
  const [fixed, setFixed] = useState(program.dayZero === "fixed_date");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setTitle(program.title);
    setWeeks(String(program.weeks));
    setScoring(String(program.scoringWeeks));
    setHabitDays(String(program.habitDays));
    setPtsWeek(String(program.points.weeklyProof));
    setPtsHabit(String(program.points.habitTask));
    setSteps(String(program.targets.steps));
    setWater(String(program.targets.waterGlasses));
    setExempt(String(program.exemptionsPerMonth));
    setFixed(program.dayZero === "fixed_date");
    setStart(cohortStart ?? "");
  }, [program, cohortStart]);

  return (
    <div className="tk-card tk-col" style={{ gap: 12 }}>
      <div className="tk-between">
        <div>
          <h2 className="tk-h2">Programme settings</h2>
          <div className="tk-muted">These apply to every enrolled member on their next refresh.</div>
        </div>
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            const err = await onSave({
              title: title.trim() || program.title,
              weeks: num(weeks, program.weeks),
              scoring_weeks: num(scoring, program.scoringWeeks),
              habit_days: num(habitDays, program.habitDays),
              points_weekly: num(ptsWeek, program.points.weeklyProof),
              points_habit: num(ptsHabit, program.points.habitTask),
              steps_target: num(steps, program.targets.steps),
              water_target: num(water, program.targets.waterGlasses),
              exemptions_per_month: num(exempt, program.exemptionsPerMonth),
              start_date: fixed && start ? start : fixed ? undefined : null,
            });
            setMsg(err);
          }}
        >
          Save settings
        </Button>
      </div>
      {(error || msg) && <div className="tk-error">{error || msg}</div>}
      <label className="tk-col" style={{ gap: 4 }}>
        <span className="tk-h3">Title</span>
        <input className="tk-input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="tk-weeks">
        <Num label="Weeks" value={weeks} onChange={setWeeks} />
        <Num label="Scoring weeks" value={scoring} onChange={setScoring} />
        <Num label="Habit days" value={habitDays} onChange={setHabitDays} />
        <Num label="Points / weekly proof" value={ptsWeek} onChange={setPtsWeek} />
        <Num label="Points / habit task" value={ptsHabit} onChange={setPtsHabit} />
        <Num label="Daily steps goal" value={steps} onChange={setSteps} />
        <Num label="Daily water glasses" value={water} onChange={setWater} />
        <Num label="Days off / month" value={exempt} onChange={setExempt} />
      </div>
      <label className="tk-row tk-muted">
        <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
        Fixed cohort start (same day 1 for everyone)
      </label>
      {fixed && (
        <label className="tk-col" style={{ gap: 4, maxWidth: 240 }}>
          <span className="tk-h3">Start date</span>
          <input className="tk-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
      )}
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="tk-col" style={{ gap: 4 }}>
      <span className="tk-h3">{label}</span>
      <input className="tk-input" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function WeekPlan({
  weeks,
  busy,
  onSaveWeek,
  onRestore,
  onPublishAll,
}: {
  weeks: WeekDef[];
  busy: boolean;
  onSaveWeek: (w: WeekDef) => Promise<string | null>;
  onRestore: (week: number) => Promise<string | null>;
  onPublishAll: (plan: WeekDef[]) => Promise<string | null>;
}) {
  const [open, setOpen] = useState<number | null>(weeks[0]?.week ?? 1);
  const [drafts, setDrafts] = useState<Record<number, WeekDef>>({});

  useEffect(() => {
    const next: Record<number, WeekDef> = {};
    for (const w of weeks) next[w.week] = structuredClone(w);
    setDrafts(next);
  }, [weeks]);

  return (
    <div className="tk-col" style={{ gap: 10 }}>
      <div className="tk-between">
        <div>
          <h2 className="tk-h2">Week plan</h2>
          <div className="tk-muted">Each week has a title, a build or reflect mode, and the tasks the proof is about.</div>
        </div>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => onPublishAll(weeks.map((w) => drafts[w.week] ?? w))}
        >
          Publish all weeks
        </Button>
      </div>
      {weeks.map((w) => {
        const d = drafts[w.week] ?? w;
        const shown = open === w.week;
        return (
          <div key={w.week} className="tk-card tk-col" style={{ gap: 10 }}>
            <button
              type="button"
              className="tk-between"
              style={{ border: 0, background: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
              onClick={() => setOpen(shown ? null : w.week)}
            >
              <strong>
                Week {w.week}: {d.title}
              </strong>
              <span className="tk-muted">{d.mode} · {d.tasks.length} tasks</span>
            </button>
            {shown && (
              <WeekFields
                draft={d}
                busy={busy}
                onChange={(next) => setDrafts((all) => ({ ...all, [w.week]: next }))}
                onSave={() => onSaveWeek(d)}
                onRestore={() => onRestore(w.week)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function WeekFields({
  draft,
  busy,
  onChange,
  onSave,
  onRestore,
}: {
  draft: WeekDef;
  busy: boolean;
  onChange: (w: WeekDef) => void;
  onSave: () => Promise<string | null>;
  onRestore: () => Promise<string | null>;
}) {
  const [err, setErr] = useState<string | null>(null);
  function setTask(i: number, patch: Partial<WeekTask>) {
    const tasks = draft.tasks.map((t, idx) => (idx === i ? { ...t, ...patch } : t));
    onChange({ ...draft, tasks });
  }
  return (
    <div className="tk-col" style={{ gap: 10 }}>
      <label className="tk-col" style={{ gap: 4 }}>
        <span className="tk-h3">Title</span>
        <input className="tk-input" value={draft.title} onChange={(e) => onChange({ ...draft, title: e.target.value })} />
      </label>
      <label className="tk-col" style={{ gap: 4 }}>
        <span className="tk-h3">Mode</span>
        <select className="tk-select" value={draft.mode} onChange={(e) => onChange({ ...draft, mode: e.target.value as WeekDef["mode"] })}>
          <option value="build">Build (scored)</option>
          <option value="reflect">Reflect (unscored)</option>
        </select>
      </label>
      <label className="tk-col" style={{ gap: 4 }}>
        <span className="tk-h3">Summary</span>
        <textarea className="tk-textarea" value={draft.summary ?? ""} onChange={(e) => onChange({ ...draft, summary: e.target.value })} />
      </label>
      <div className="tk-h3">Tasks</div>
      {draft.tasks.map((task, i) => (
        <div key={task.key || i} className="tk-card" style={{ background: "var(--tk-surface-alt)", padding: 12 }}>
          <div className="tk-col" style={{ gap: 8 }}>
            <input className="tk-input" value={task.title} placeholder="Task title" onChange={(e) => setTask(i, { title: e.target.value })} />
            <input className="tk-input" value={task.description ?? ""} placeholder="Description" onChange={(e) => setTask(i, { description: e.target.value })} />
            <label className="tk-row tk-muted">
              <input type="checkbox" checked={!!task.proof} onChange={(e) => setTask(i, { proof: e.target.checked })} />
              This is what the weekly proof is about
            </label>
            <Button
              size="sm"
              onClick={() => onChange({ ...draft, tasks: draft.tasks.filter((_, idx) => idx !== i) })}
            >
              Remove task
            </Button>
          </div>
        </div>
      ))}
      <Button
        size="sm"
        onClick={() =>
          onChange({
            ...draft,
            tasks: [...draft.tasks, { key: `task-${draft.tasks.length + 1}`, title: "", description: "" }],
          })
        }
      >
        Add task
      </Button>
      {err && <div className="tk-error">{err}</div>}
      <div className="tk-row" style={{ justifyContent: "flex-end" }}>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => setErr(await onRestore())}
        >
          Restore preset
        </Button>
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={async () => setErr(await onSave())}
        >
          Save week {draft.week}
        </Button>
      </div>
    </div>
  );
}

function num(raw: string, fallback: number) {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}
