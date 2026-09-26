"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { ProgramConfig, WeekDef, WeekTask } from "@uniklife/tracker-core";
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
          phases={admin.program.phases}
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
      <FieldGroup title="Name" hint="What members see when they join.">
        <label className="tk-col" style={{ gap: 4, maxWidth: 420 }}>
          <span className="tk-h3">Title</span>
          <input className="tk-input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
      </FieldGroup>
      <FieldGroup title="Length" hint="How long the programme runs, and how many of those weeks are scored.">
        <div className="tk-weeks">
          <Num label="Weeks" value={weeks} onChange={setWeeks} />
          <Num label="Scoring weeks" value={scoring} onChange={setScoring} />
          <Num label="Habit days" value={habitDays} onChange={setHabitDays} />
        </div>
      </FieldGroup>
      <FieldGroup title="Points" hint="What an approved week and a finished habit are worth on the ranks.">
        <div className="tk-weeks">
          <Num label="Points / weekly proof" value={ptsWeek} onChange={setPtsWeek} />
          <Num label="Points / habit" value={ptsHabit} onChange={setPtsHabit} />
        </div>
      </FieldGroup>
      <FieldGroup title="Daily targets" hint="The numbers the habit rows count toward.">
        <div className="tk-weeks">
          <Num label="Steps goal" value={steps} onChange={setSteps} />
          <Num label="Water glasses" value={water} onChange={setWater} />
          <Num label="Days off / month" value={exempt} onChange={setExempt} />
        </div>
      </FieldGroup>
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

function FieldGroup({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="tk-fieldgroup">
      <div>
        <h3 className="tk-h2">{title}</h3>
        <p className="tk-muted" style={{ margin: "2px 0 0" }}>{hint}</p>
      </div>
      {children}
    </section>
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
  phases,
  busy,
  onSaveWeek,
  onRestore,
  onPublishAll,
}: {
  weeks: WeekDef[];
  phases: ProgramConfig["phases"];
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
          <div className="tk-muted">Open one week, edit its tasks, then save that week. Publish all writes every open draft at once.</div>
        </div>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => onPublishAll(weeks.map((w) => drafts[w.week] ?? w))}
        >
          Publish all weeks
        </Button>
      </div>
      {weeks.map((w, idx) => {
        const d = drafts[w.week] ?? w;
        const shown = open === w.week;
        const phase = phases.find((p) => w.week >= p.fromWeek && w.week <= p.toWeek);
        const prev = idx > 0 ? weeks[idx - 1] : null;
        const prevPhase = prev ? phases.find((p) => prev.week >= p.fromWeek && prev.week <= p.toWeek) : null;
        const phaseHeading = phase && phase.key !== prevPhase?.key;
        return (
          <div key={w.week} className="tk-col" style={{ gap: 10 }}>
            {phaseHeading ? (
              <h3 className="tk-h3" style={{ marginTop: 8 }}>
                {phase.title} · weeks {phase.fromWeek}–{phase.toWeek}
              </h3>
            ) : null}
          <div className="tk-card tk-col" style={{ gap: 10 }}>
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
