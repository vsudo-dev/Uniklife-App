/**
 * Completion and streaks.
 *
 * A day is "complete" when every habit that applies on that weekday is done.
 * Auto-completing habits (steps, water, workout) are folded in from their own
 * tables so the UI never has to reconcile them. Exempted days (approved sick /
 * travel requests) neither break nor extend a streak: the streak simply skips
 * over them, which is the behaviour VKM settled on after the first cohort.
 */

import type { DailyStepsRow, DailyWaterRow, ExemptionRow, HabitDef, HabitLogRow, ProgramConfig, WorkoutLogRow } from "./types";
import { habitAppliesOn } from "./habits";
import { weekdayOfDay } from "./days";

export type DayInputs = {
  logs: HabitLogRow[];
  steps?: DailyStepsRow[];
  water?: DailyWaterRow[];
  workouts?: WorkoutLogRow[];
  exemptions?: ExemptionRow[];
};

/** Set of day numbers covered by approved exemptions. */
export function exemptDays(exemptions: ExemptionRow[] | undefined): Set<number> {
  const out = new Set<number>();
  for (const e of exemptions ?? []) {
    if (e.status !== "approved") continue;
    for (let d = e.from_day; d <= e.to_day; d++) out.add(d);
  }
  return out;
}

/** Whether one habit is done on one day, given every source it may come from. */
export function habitDone(habit: HabitDef, day: number, inputs: DayInputs, program: ProgramConfig): boolean {
  switch (habit.completion) {
    case "steps": {
      const row = inputs.steps?.find((r) => r.day_no === day);
      if (!row) return false;
      return row.count >= (row.goal || program.targets.steps);
    }
    case "water": {
      const row = inputs.water?.find((r) => r.day_no === day);
      if (!row) return false;
      return row.glasses >= (row.goal || program.targets.waterGlasses);
    }
    case "workout":
      return (inputs.workouts ?? []).some((w) => w.day_no === day);
    case "check":
    default:
      return inputs.logs.some((l) => l.day_no === day && l.habit_key === habit.key && l.done);
  }
}

export type DayStatus = {
  day: number;
  applicable: number;
  done: number;
  complete: boolean;
  exempt: boolean;
};

export function dayStatus(
  program: ProgramConfig,
  habits: HabitDef[],
  start: string,
  day: number,
  inputs: DayInputs,
  exempt: Set<number> = exemptDays(inputs.exemptions),
): DayStatus {
  const weekday = weekdayOfDay(start, day);
  const applicable = habits.filter((h) => habitAppliesOn(h, weekday));
  const done = applicable.filter((h) => habitDone(h, day, inputs, program)).length;
  return {
    day,
    applicable: applicable.length,
    done,
    complete: applicable.length > 0 && done === applicable.length,
    exempt: exempt.has(day),
  };
}

/** Status for every day 1..habitDays. */
export function gridStatuses(program: ProgramConfig, habits: HabitDef[], start: string, inputs: DayInputs): DayStatus[] {
  const exempt = exemptDays(inputs.exemptions);
  const out: DayStatus[] = [];
  for (let d = 1; d <= program.habitDays; d++) out.push(dayStatus(program, habits, start, d, inputs, exempt));
  return out;
}

export type StreakSummary = { current: number; longest: number; completeDays: number };

/**
 * Streak up to and including `today` (a day number).
 * Rules:
 *  - a complete day extends the streak
 *  - an exempt day is skipped: neither extends nor breaks
 *  - today itself, if incomplete and not exempt, does not break the streak
 *    yet (the member still has the day to finish it)
 *  - any other incomplete, non-exempt day breaks it
 */
export function streaks(statuses: DayStatus[], today: number): StreakSummary {
  let longest = 0;
  let run = 0;
  let completeDays = 0;
  for (const s of statuses) {
    if (s.day > today) break;
    if (s.complete) {
      completeDays++;
      run++;
      if (run > longest) longest = run;
    } else if (s.exempt) {
      continue;
    } else if (s.day === today) {
      continue;
    } else {
      run = 0;
    }
  }
  return { current: run, longest, completeDays };
}
