"use client";

import { useCallback, useState } from "react";
import { weekDef, type ProgramSettingsRow, type ProgramWeekRow, type WeekDef, type WeekTask } from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { useEnrollment } from "./enrollment";
import { invalidate } from "./use-query";

export type ProgramSettingsPatch = {
  title?: string;
  weeks?: number;
  scoring_weeks?: number;
  habit_days?: number;
  points_weekly?: number;
  points_habit?: number;
  start_date?: string | null;
  exemptions_per_month?: number;
  steps_target?: number;
  water_target?: number;
};

/**
 * Staff with `tracker.manage` edit the live program: duration, targets, the
 * week-by-week plan. Members never see this; the RPCs are not involved —
 * RLS on `program_settings` / `program_weeks` already requires is_admin.
 */
export function useProgramAdmin() {
  const { config, isAdmin } = useTracker();
  const en = useEnrollment();
  const db = config.ports.db;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weeks: WeekDef[] = [];
  for (let w = 1; w <= en.program.weeks; w++) {
    weeks.push(weekDef(en.program, w, en.weekOverrides) ?? { week: w, title: `Week ${w}`, mode: "build", tasks: [] });
  }

  const saveSettings = useCallback(
    async (patch: ProgramSettingsPatch): Promise<string | null> => {
      if (!isAdmin) return "Only program admins can edit this.";
      setBusy(true);
      setError(null);
      try {
        const p = en.program;
        const current = await db.select<ProgramSettingsRow>("program_settings", {
          filters: [{ op: "eq", col: "program_key", value: config.program.key }],
          limit: 1,
        });
        const row: Partial<ProgramSettingsRow> = {
          program_key: config.program.key,
          title: patch.title ?? p.title,
          weeks: patch.weeks ?? p.weeks,
          scoring_weeks: patch.scoring_weeks ?? p.scoringWeeks,
          habit_days: patch.habit_days ?? p.habitDays,
          points_weekly: patch.points_weekly ?? p.points.weeklyProof,
          points_habit: patch.points_habit ?? p.points.habitTask,
          start_date: patch.start_date === undefined ? (current[0]?.start_date ?? null) : patch.start_date,
          exemptions_per_month: patch.exemptions_per_month ?? p.exemptionsPerMonth,
          steps_target: patch.steps_target ?? p.targets.steps,
          water_target: patch.water_target ?? p.targets.waterGlasses,
        };
        await db.upsert<ProgramSettingsRow>("program_settings", [row], "program_key");
        invalidate("enrollment:");
        config.ports.notify?.toast("Program settings saved", "success");
        await en.refetch();
        return null;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not save settings";
        setError(msg);
        config.ports.notify?.toast(msg, "error");
        return msg;
      } finally {
        setBusy(false);
      }
    },
    [isAdmin, en, db, config.program.key, config.ports.notify],
  );

  const saveWeek = useCallback(
    async (week: WeekDef): Promise<string | null> => {
      if (!isAdmin) return "Only program admins can edit this.";
      setBusy(true);
      setError(null);
      try {
        await db.upsert<ProgramWeekRow>(
          "program_weeks",
          [
            {
              program_key: config.program.key,
              week: week.week,
              title: week.title.trim() || `Week ${week.week}`,
              mode: week.mode,
              summary: week.summary?.trim() || null,
              tasks: sanitizeTasks(week.tasks),
            },
          ],
          "program_key,week",
        );
        invalidate("enrollment:");
        config.ports.notify?.toast(`Week ${week.week} saved`, "success");
        await en.refetch();
        return null;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not save week";
        setError(msg);
        config.ports.notify?.toast(msg, "error");
        return msg;
      } finally {
        setBusy(false);
      }
    },
    [isAdmin, db, config.program.key, config.ports.notify, en],
  );

  const publishPlan = useCallback(
    async (plan: WeekDef[]): Promise<string | null> => {
      if (!isAdmin) return "Only program admins can edit this.";
      setBusy(true);
      setError(null);
      try {
        await db.upsert<ProgramWeekRow>(
          "program_weeks",
          plan.map((week) => ({
            program_key: config.program.key,
            week: week.week,
            title: week.title.trim() || `Week ${week.week}`,
            mode: week.mode,
            summary: week.summary?.trim() || null,
            tasks: sanitizeTasks(week.tasks),
          })),
          "program_key,week",
        );
        invalidate("enrollment:");
        config.ports.notify?.toast("Week plan published", "success");
        await en.refetch();
        return null;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not publish the plan";
        setError(msg);
        config.ports.notify?.toast(msg, "error");
        return msg;
      } finally {
        setBusy(false);
      }
    },
    [isAdmin, db, config.program.key, config.ports.notify, en],
  );

  const restorePresetWeek = useCallback(
    async (week: number): Promise<string | null> => {
      const preset = config.program.weekPlan.find((w) => w.week === week);
      if (!preset) return "No preset for that week.";
      return saveWeek(preset);
    },
    [config.program.weekPlan, saveWeek],
  );

  return {
    isAdmin,
    loading: en.loading,
    error,
    busy,
    program: en.program,
    /** Cohort-wide start date from settings, if the program is on a fixed day zero. */
    cohortStart: en.program.dayZero === "fixed_date" ? en.startDate : null,
    weeks,
    preset: config.program,
    saveSettings,
    saveWeek,
    publishPlan,
    restorePresetWeek,
    refetch: en.refetch,
  };
}

function sanitizeTasks(tasks: WeekTask[] | undefined): WeekTask[] {
  return (tasks ?? [])
    .map((t, i) => ({
      key: (t.key || `task-${i + 1}`).trim() || `task-${i + 1}`,
      title: t.title.trim(),
      description: t.description?.trim() || undefined,
      proof: t.proof || undefined,
    }))
    .filter((t) => t.title.length > 0);
}
