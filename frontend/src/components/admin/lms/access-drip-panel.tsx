"use client";

/* Access & drip — ONE page for "when and in what order does a learner get each
   chapter/lesson". Replaces the scattered "Lesson order" switch (Details tab)
   and the per-modal drip fields. The rules are enforced by the database, so the
   same schedule holds on the website and in the mobile app. */

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Layers, ListOrdered, Loader2, Timer, Unlock, Users } from "lucide-react";
import { btn } from "@/components/ui/button";
import { Field } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import {
  applyDripSpacing,
  clearDripSchedule,
  updateCourse,
  updateLesson,
  updateModule,
  type LmsCourse,
} from "@/lib/lms";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Panel, Pill } from "../widgets";

type ReleaseMode = LmsCourse["releaseMode"];
type SpacingMode = "chapters" | "lessons";
type Preset = "all" | "order" | "chapter" | "drip" | "cohort";
type Sched = { days: number | null; at: string | null };

const PRESETS: { id: Preset; title: string; body: string; icon: React.ReactNode }[] = [
  { id: "all", title: "All at once", body: "Self-paced. Everything opens on enrolment, any order.", icon: <Unlock className="size-4" /> },
  { id: "order", title: "In order", body: "Finish each lesson to unlock the next.", icon: <ListOrdered className="size-4" /> },
  { id: "chapter", title: "Chapter by chapter", body: "Finish a chapter to unlock the next one.", icon: <Layers className="size-4" /> },
  { id: "drip", title: "Drip after enrolment", body: "Release a chapter or lesson every N days.", icon: <Timer className="size-4" /> },
  { id: "cohort", title: "Cohort", body: "Everyone starts together on a date; drip counts from it.", icon: <Users className="size-4" /> },
];

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}
function fmtDate(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
function laterOf(a: Sched, b: Sched, base: string | null): string {
  // Plain-language "opens" for a lesson: the later of chapter and lesson rules.
  const parts: { day: number | null; at: number | null }[] = [a, b].map((s) => ({
    day: s.days,
    at: s.at ? new Date(s.at).getTime() : null,
  }));
  const maxDay = Math.max(-1, ...parts.map((p) => p.day ?? -1));
  const maxAt = Math.max(-1, ...parts.map((p) => p.at ?? -1));
  if (maxDay < 0 && maxAt < 0) return "On enrolment";
  if (base) {
    const fromDays = maxDay >= 0 ? new Date(base).getTime() + maxDay * 86400000 : -1;
    return fmtDate(new Date(Math.max(fromDays, maxAt)));
  }
  if (maxAt >= 0 && maxDay < 0) return fmtDate(new Date(maxAt));
  if (maxAt < 0) return maxDay === 0 ? "Day 0 (enrolment)" : `Day ${maxDay} after enrolment`;
  return `Day ${maxDay}, not before ${fmtDate(new Date(maxAt))}`;
}

export function AccessDripPanel({ course, onSaved }: { course: LmsCourse; onSaved: () => Promise<void> | void }) {
  const c = course;

  const initial = useMemo(() => {
    const sched: Record<string, Sched> = {};
    for (const m of course.modules) {
      sched[m.id] = { days: m.dripDays ?? null, at: m.dripAt ?? null };
      for (const l of m.lessons) sched[l.id] = { days: l.dripDays ?? null, at: l.dripAt ?? null };
    }
    return {
      releaseMode: c.releaseMode,
      cohortStartAt: c.cohortStartAt,
      sequentialUnlock: !!course.sequentialUnlock,
      chapterSequential: c.chapterSequential,
      minWatchPct: c.minWatchPct ?? 0,
      sched,
    };
  }, [course, c]);

  const [releaseMode, setReleaseMode] = useState<ReleaseMode>(initial.releaseMode);
  const [cohortStartAt, setCohortStartAt] = useState<string | null>(initial.cohortStartAt);
  const [sequentialUnlock, setSequentialUnlock] = useState(initial.sequentialUnlock);
  const [chapterSequential, setChapterSequential] = useState(initial.chapterSequential);
  const [minWatchPct, setMinWatchPct] = useState(initial.minWatchPct);
  const [sched, setSched] = useState<Record<string, Sched>>(initial.sched);
  const [pendingBulk, setPendingBulk] = useState<"none" | "apply" | "clear">("none");
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [everyDays, setEveryDays] = useState(7);
  const [firstOffset, setFirstOffset] = useState(0);
  const [spacingMode, setSpacingMode] = useState<SpacingMode>("chapters");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  function resetFromCourse() {
    setReleaseMode(initial.releaseMode);
    setCohortStartAt(initial.cohortStartAt);
    setSequentialUnlock(initial.sequentialUnlock);
    setChapterSequential(initial.chapterSequential);
    setMinWatchPct(initial.minWatchPct);
    setSched(initial.sched);
    setPendingBulk("none");
    setEdited(new Set());
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(resetFromCourse, [initial]);

  const hasAnySchedule = Object.values(sched).some((s) => s.days != null || s.at != null);

  const activePreset: Preset =
    releaseMode === "cohort"
      ? "cohort"
      : hasAnySchedule
        ? "drip"
        : chapterSequential
          ? "chapter"
          : sequentialUnlock
            ? "order"
            : "all";

  const dirty =
    pendingBulk !== "none" ||
    edited.size > 0 ||
    releaseMode !== initial.releaseMode ||
    (cohortStartAt ?? null) !== (initial.cohortStartAt ?? null) ||
    sequentialUnlock !== initial.sequentialUnlock ||
    chapterSequential !== initial.chapterSequential ||
    minWatchPct !== initial.minWatchPct;

  function projectSpacing(every: number, first: number, mode: SpacingMode) {
    const next: Record<string, Sched> = {};
    let k = 0;
    course.modules.forEach((m, i) => {
      next[m.id] = { days: mode === "chapters" ? first + i * every : null, at: null };
      for (const l of m.lessons) {
        next[l.id] = { days: mode === "lessons" ? first + k * every : null, at: null };
        k++;
      }
    });
    setSched(next);
    setEdited(new Set());
    setPendingBulk("apply");
  }

  function clearAll() {
    const next: Record<string, Sched> = {};
    for (const id of Object.keys(sched)) next[id] = { days: null, at: null };
    setSched(next);
    setEdited(new Set());
    setPendingBulk(hasAnySchedule || initialHasSchedule ? "clear" : "none");
  }
  const initialHasSchedule = Object.values(initial.sched).some((s) => s.days != null || s.at != null);

  function choosePreset(p: Preset) {
    switch (p) {
      case "all":
        setReleaseMode("self_paced");
        setSequentialUnlock(false);
        setChapterSequential(false);
        clearAll();
        break;
      case "order":
        setReleaseMode("self_paced");
        setSequentialUnlock(true);
        setChapterSequential(false);
        clearAll();
        break;
      case "chapter":
        setReleaseMode("self_paced");
        setChapterSequential(true);
        setSequentialUnlock(false);
        clearAll();
        break;
      case "drip":
        setReleaseMode("self_paced");
        projectSpacing(everyDays, firstOffset, spacingMode);
        break;
      case "cohort":
        setReleaseMode("cohort");
        if (!cohortStartAt) {
          const d = new Date();
          d.setDate(d.getDate() + 7);
          d.setHours(10, 0, 0, 0);
          setCohortStartAt(d.toISOString());
        }
        if (!hasAnySchedule) projectSpacing(everyDays, firstOffset, spacingMode);
        break;
    }
  }

  function editItem(id: string, patch: Partial<Sched>) {
    setSched((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
    setEdited((e) => new Set(e).add(id));
  }

  const summary = useMemo(() => {
    const bits: string[] = [];
    if (releaseMode === "cohort") {
      bits.push(cohortStartAt ? `Cohort starts ${fmtDate(cohortStartAt)}` : "Cohort (start date not set)");
    } else bits.push("Self-paced");
    if (pendingBulk === "apply") {
      bits.push(
        `one ${spacingMode === "chapters" ? "chapter" : "lesson"} every ${everyDays} day${everyDays === 1 ? "" : "s"}` +
          (firstOffset ? `, first after ${firstOffset} day${firstOffset === 1 ? "" : "s"}` : ""),
      );
    } else if (hasAnySchedule) bits.push("custom drip schedule");
    else bits.push("everything opens on enrolment");
    if (chapterSequential) bits.push("finish each chapter to unlock the next");
    if (sequentialUnlock) bits.push("finish each lesson to unlock the next");
    if (minWatchPct > 0) bits.push(`${minWatchPct}% watch to complete`);
    return bits.join(" · ");
  }, [releaseMode, cohortStartAt, pendingBulk, spacingMode, everyDays, firstOffset, hasAnySchedule, chapterSequential, sequentialUnlock, minWatchPct]);

  async function save() {
    if (releaseMode === "cohort" && !cohortStartAt) {
      toast("Pick a cohort start date first", "danger");
      return;
    }
    if (pendingBulk === "clear") {
      const ok = await confirmDialog({
        title: "Remove the drip schedule?",
        description: "Every chapter and lesson will open on enrolment. Per-item dates you set are cleared.",
        confirmLabel: "Clear schedule",
        tone: "danger",
      });
      if (!ok) return;
    }
    if (pendingBulk === "apply" && initialHasSchedule) {
      const ok = await confirmDialog({
        title: "Replace the current schedule?",
        description: "Existing per-chapter and per-lesson release days are overwritten by the new spacing.",
        confirmLabel: "Replace schedule",
      });
      if (!ok) return;
    }
    setSaving(true);
    let ok = await updateCourse(course.id, {
      sequentialUnlock,
      releaseMode,
      cohortStartAt: releaseMode === "cohort" ? cohortStartAt : null,
      chapterSequential,
      minWatchPct,
    });
    if (ok && pendingBulk === "apply") {
      ok = await applyDripSpacing(course.id, { everyDays, firstOffsetDays: firstOffset, mode: spacingMode });
    } else if (ok && pendingBulk === "clear") {
      ok = await clearDripSchedule(course.id);
    }
    if (ok) {
      const moduleIds = new Set(course.modules.map((m) => m.id));
      for (const id of edited) {
        const s = sched[id];
        const r = moduleIds.has(id)
          ? await updateModule(id, { dripDays: s.days, dripAt: s.at })
          : await updateLesson(id, { dripDays: s.days, dripAt: s.at });
        if (!r) ok = false;
      }
    }
    setSaving(false);
    if (!ok) toast("Some access settings could not be saved", "danger");
    else toast("Access & drip saved", "success");
    await onSaved();
  }

  const base = releaseMode === "cohort" ? cohortStartAt : null;
  const showSpacing = activePreset === "drip" || activePreset === "cohort";

  return (
    <div className="space-y-4 pb-20">
      <div className="rounded-2xl border border-brand/30 bg-brand/5 p-3.5" aria-live="polite">
        <div className="text-[11px] font-bold uppercase tracking-wide text-brand">What learners get</div>
        <p className="mt-1 text-[13px] font-semibold text-ink">{summary}</p>
        <p className="mt-1 text-[11px] text-ink-3">Enforced by the database — same on the website and in the app. Free preview lessons are never locked.</p>
      </div>

      <Panel title="1. Choose how the course opens" sub="Pick a preset, then fine-tune below.">
        <div role="radiogroup" aria-label="Release preset" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {PRESETS.map((p) => {
            const on = activePreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => choosePreset(p.id)}
                className={cn(
                  "rounded-xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-brand",
                  on ? "border-brand bg-brand/10" : "border-line bg-card hover:border-brand/40",
                )}
              >
                <span className={cn("flex items-center gap-1.5 text-[13px] font-bold", on ? "text-brand" : "text-ink")}>
                  {p.icon} {p.title}
                </span>
                <span className="mt-1 block text-[11.5px] leading-snug text-ink-3">{p.body}</span>
              </button>
            );
          })}
        </div>
      </Panel>

      <Panel title="2. Fine-tune">
        <div className="space-y-4">
          {releaseMode === "cohort" && (
            <Field label="Cohort start" hint="Drip days count from this moment for every learner.">
              <input
                type="datetime-local"
                className="input w-full max-w-xs"
                value={toLocalInput(cohortStartAt)}
                onChange={(e) => setCohortStartAt(fromLocalInput(e.target.value))}
              />
            </Field>
          )}

          {showSpacing && (
            <div className="rounded-xl border border-line p-3">
              <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold">
                <CalendarClock className="size-4 text-brand" /> Release spacing
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Release one">
                  <select className="input w-full" value={spacingMode} onChange={(e) => setSpacingMode(e.target.value as SpacingMode)}>
                    <option value="chapters">chapter</option>
                    <option value="lessons">lesson</option>
                  </select>
                </Field>
                <Field label="Every (days)">
                  <input type="number" min={1} className="input w-full" value={everyDays}
                    onChange={(e) => setEveryDays(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
                </Field>
                <Field label="First release after (days)">
                  <input type="number" min={0} className="input w-full" value={firstOffset}
                    onChange={(e) => setFirstOffset(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
                </Field>
                <div className="flex items-end">
                  <button type="button" className={btn("soft", "sm")} onClick={() => projectSpacing(everyDays, firstOffset, spacingMode)}>
                    Apply spacing
                  </button>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-ink-3">
                Counted from {releaseMode === "cohort" ? "the cohort start" : "each learner's enrolment"}. Nothing is saved until you press Save.
              </p>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-card-2/50 p-3">
              <Switch on={sequentialUnlock} onToggle={() => setSequentialUnlock((v) => !v)} label="Finish each lesson to unlock the next" />
              <span className="text-[12.5px]"><b className="block text-ink">Lesson by lesson</b><span className="text-ink-3">A lesson opens once the previous one is complete.</span></span>
            </label>
            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-card-2/50 p-3">
              <Switch on={chapterSequential} onToggle={() => setChapterSequential((v) => !v)} label="Finish each chapter to unlock the next" />
              <span className="text-[12.5px]"><b className="block text-ink">Chapter by chapter</b><span className="text-ink-3">A chapter opens once every lesson in the previous one is complete.</span></span>
            </label>
          </div>

          <Field label={`Minimum video watched to complete: ${minWatchPct}%`} hint="0% = learners can mark a video complete any time.">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={minWatchPct}
              aria-label="Minimum video watched to complete (percent)"
              onChange={(e) => setMinWatchPct(Number(e.target.value))}
              className="w-full max-w-md accent-[var(--brand,currentColor)]"
            />
          </Field>
        </div>
      </Panel>

      <Panel
        title="3. Per-chapter & per-lesson schedule"
        sub="Override any item. When a chapter and its lesson both have a rule, the later one wins."
        action={
          <button type="button" className={btn("ghost", "sm")} aria-expanded={showAdvanced} onClick={() => setShowAdvanced((v) => !v)}>
            {showAdvanced ? "Hide" : "Show"} schedule
          </button>
        }
      >
        {!showAdvanced ? (
          <p className="text-[12px] text-ink-3">
            {hasAnySchedule ? "A schedule is set. Open it to see each item's release." : "No per-item schedule — everything follows the preset above."}
          </p>
        ) : course.modules.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-ink-3">Add chapters in Curriculum first.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-ink-3">
                  <th className="py-1.5 pr-2 font-semibold">Item</th>
                  <th className="py-1.5 pr-2 font-semibold">Days after {base ? "cohort start" : "enrolment"}</th>
                  <th className="py-1.5 pr-2 font-semibold">Or fixed date</th>
                  <th className="py-1.5 font-semibold">Opens</th>
                </tr>
              </thead>
              <tbody>
                {course.modules.map((m, mi) => {
                  const ms = sched[m.id] ?? { days: null, at: null };
                  return [
                    <SchedRow key={m.id} label={`${mi + 1}. ${m.title}`} strong s={ms}
                      opens={laterOf(ms, { days: null, at: null }, base)} onChange={(p) => editItem(m.id, p)} />,
                    ...m.lessons.map((l, li) => {
                      const ls = sched[l.id] ?? { days: null, at: null };
                      return (
                        <SchedRow key={l.id} label={`${mi + 1}.${li + 1} ${l.title}`} s={ls}
                          opens={l.isPreview ? "Free preview (always open)" : laterOf(ms, ls, base)}
                          onChange={(p) => editItem(l.id, p)} />
                      );
                    }),
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-card/95 px-4 py-2.5 shadow-soft backdrop-blur">
        <span className="text-[12px]">
          {dirty ? <Pill tone="warning">Unsaved changes</Pill> : <span className="text-ink-3">All changes saved</span>}
        </span>
        <div className="flex gap-2">
          <button type="button" className={btn("ghost", "sm")} disabled={!dirty || saving} onClick={resetFromCourse}>Discard</button>
          <button type="button" className={btn("primary", "sm")} disabled={!dirty || saving} onClick={() => void save()}>
            {saving && <Loader2 className="size-3.5 animate-spin" />} Save access & drip
          </button>
        </div>
      </div>
    </div>
  );
}

function SchedRow({ label, s, opens, onChange, strong }: {
  label: string;
  s: Sched;
  opens: string;
  onChange: (p: Partial<Sched>) => void;
  strong?: boolean;
}) {
  return (
    <tr className={cn("border-t border-line/60", strong && "bg-card-2/50")}>
      <td className={cn("py-1.5 pr-2", strong ? "font-bold text-ink" : "pl-4 text-ink-2")}>{label}</td>
      <td className="py-1.5 pr-2">
        <input type="number" min={0} className="input h-8 w-24" value={s.days ?? ""} placeholder="—"
          aria-label={`Release days for ${label}`}
          onChange={(e) => onChange({ days: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value))) })} />
      </td>
      <td className="py-1.5 pr-2">
        <input type="datetime-local" className="input h-8 w-52" value={toLocalInput(s.at)}
          aria-label={`Fixed release date for ${label}`}
          onChange={(e) => onChange({ at: fromLocalInput(e.target.value) })} />
      </td>
      <td className="py-1.5 font-semibold text-ink-2">{opens}</td>
    </tr>
  );
}
