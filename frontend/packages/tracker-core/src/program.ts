/**
 * The VKM program, as data.
 *
 * VKM's `lib/vkm/program.ts` hardcoded 16 weeks, 14 scoring weeks, 90 habit
 * days, 250 points per approved weekly proof and 10 per habit task, four
 * phases, named stages and milestones. All of it lives here as a preset so a
 * host can use it verbatim, override parts of it, or author a different
 * program with the same shape. Nothing in the module reads a literal `90`.
 */

import type { ProgramConfig, ProgramSettingsRow, WeekDef } from "./types";

/** Fold a `program_settings` row over the preset. DB wins where a column is set. */
export function applyProgramSettings(base: ProgramConfig, s: ProgramSettingsRow | null | undefined): ProgramConfig {
  if (!s) return base;
  return {
    ...base,
    title: s.title || base.title,
    weeks: s.weeks ?? base.weeks,
    scoringWeeks: s.scoring_weeks ?? base.scoringWeeks,
    habitDays: s.habit_days ?? base.habitDays,
    points: {
      weeklyProof: s.points_weekly ?? base.points.weeklyProof,
      habitTask: s.points_habit ?? base.points.habitTask,
    },
    exemptionsPerMonth: s.exemptions_per_month ?? base.exemptionsPerMonth,
    targets: {
      steps: s.steps_target ?? base.targets.steps,
      waterGlasses: s.water_target ?? base.targets.waterGlasses,
    },
    dayZero: s.start_date ? "fixed_date" : base.dayZero,
  };
}

function buildWeeks(): WeekDef[] {
  const titles: Array<[string, "build" | "reflect", string]> = [
    ["Foundation", "build", "Set your daily rhythm and pick the one business metric you will move."],
    ["Clarity", "build", "Write the one-line promise your business makes and who it is for."],
    ["Offer", "build", "Shape a single offer with a price, a deadline and a reason to act."],
    ["Reach", "build", "Talk to ten people who fit the offer. Record what they said."],
    ["Systems", "build", "Turn the last four weeks into a repeatable weekly routine."],
    ["Proof", "build", "Collect three testimonials or results you can show."],
    ["Money", "build", "Close one sale from the offer. Log the numbers honestly."],
    ["Review", "reflect", "Half-way. Look back at the numbers and reset the target."],
    ["Scale", "build", "Double the reach activity from week four."],
    ["Team", "build", "Delegate one recurring task to someone else."],
    ["Brand", "build", "Publish something every day this week."],
    ["Network", "build", "Introduce yourself to five members above your level."],
    ["Numbers", "build", "Build the one-page dashboard you will run the business from."],
    ["Pitch", "build", "Present the business in three minutes to your coach."],
    ["Consolidate", "build", "Lock in what worked. Drop what did not."],
    ["Graduation", "reflect", "Submit the final reflection and celebrate."],
  ];
  return titles.map(([title, mode, summary], i) => ({
    week: i + 1,
    title,
    mode,
    summary,
    tasks:
      mode === "build"
        ? [
            { key: "plan", title: "Plan the week", description: "Write the three outcomes for this week." },
            { key: "do", title: "Do the work", description: "Complete the week's main task.", proof: true },
            { key: "report", title: "Report", description: "Share numbers and one learning." },
          ]
        : [{ key: "reflect", title: "Reflect", description: "Answer the reflection questions.", proof: true }],
  }));
}

export const VKM_PRESET: ProgramConfig = {
  key: "vkm",
  title: "VKM 90-day program",
  weeks: 16,
  scoringWeeks: 14,
  habitDays: 90,
  points: { weeklyProof: 250, habitTask: 10 },
  phases: [
    { key: "ignite", title: "Ignite", fromWeek: 1, toWeek: 4, color: "#2563EB" },
    { key: "build", title: "Build", fromWeek: 5, toWeek: 8, color: "#0D9488" },
    { key: "grow", title: "Grow", fromWeek: 9, toWeek: 12, color: "#D97706" },
    { key: "lead", title: "Lead", fromWeek: 13, toWeek: 16, color: "#7C3AED" },
  ],
  stages: [
    { key: "starter", title: "Starter", minPoints: 0 },
    { key: "mover", title: "Mover", minPoints: 750 },
    { key: "builder", title: "Builder", minPoints: 1750 },
    { key: "leader", title: "Leader", minPoints: 3000 },
  ],
  milestones: [
    { key: "first_week", title: "First week done", metric: "weeks_approved", threshold: 1 },
    { key: "seven_days", title: "Seven habit days", metric: "habit_days", threshold: 7 },
    { key: "thirty_days", title: "Thirty habit days", metric: "habit_days", threshold: 30 },
    { key: "streak_21", title: "21-day streak", metric: "streak", threshold: 21 },
    { key: "half_way", title: "Half way", metric: "weeks_approved", threshold: 8 },
    { key: "ninety", title: "Ninety days", metric: "habit_days", threshold: 90 },
    { key: "graduate", title: "Graduate", metric: "weeks_approved", threshold: 14 },
  ],
  weekPlan: buildWeeks(),
  dayZero: "enrollment",
  exemptionsPerMonth: 3,
  targets: { steps: 8000, waterGlasses: 8 },
};

/** The plan for a week: DB rows win over the preset when present. */
export function weekDef(program: ProgramConfig, week: number, overrides?: WeekDef[]): WeekDef | null {
  const fromDb = overrides?.find((w) => w.week === week);
  if (fromDb) return fromDb;
  return program.weekPlan.find((w) => w.week === week) ?? null;
}

export function phaseOfWeek(program: ProgramConfig, week: number) {
  return program.phases.find((p) => week >= p.fromWeek && week <= p.toWeek) ?? null;
}

export function stageForPoints(program: ProgramConfig, points: number) {
  const sorted = [...program.stages].sort((a, b) => a.minPoints - b.minPoints);
  let current = sorted[0] ?? null;
  for (const s of sorted) if (points >= s.minPoints) current = s;
  const next = sorted.find((s) => s.minPoints > points) ?? null;
  return { current, next };
}
