"use client";

import { useCallback, useMemo } from "react";
import {
  currentWeek,
  isoDate,
  todayDayNo,
  type EnrollmentRow,
  type ProgramConfig,
  type ProgramSettingsRow,
  type ProgramWeekRow,
  type WeekDef,
} from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { invalidate, useQuery } from "./use-query";

export type Enrollment = {
  loading: boolean;
  error: string | null;
  enrolled: boolean;
  /** YYYY-MM-DD, the member's day 1. */
  startDate: string | null;
  /** The config program with DB settings folded in. */
  program: ProgramConfig;
  /** Week plan rows from the DB, if staff edited them. */
  weekOverrides: WeekDef[] | undefined;
  today: string;
  todayDay: number;
  week: number;
  enroll: () => Promise<void>;
  refetch: () => Promise<void>;
};

type Bundle = {
  enrollment: EnrollmentRow | null;
  settings: ProgramSettingsRow | null;
  weeks: ProgramWeekRow[];
};

function mergeProgram(base: ProgramConfig, s: ProgramSettingsRow | null): ProgramConfig {
  if (!s) return base;
  const row = s as ProgramSettingsRow & { weeks?: number; scoring_weeks?: number; habit_days?: number; points_weekly?: number; points_habit?: number; title?: string };
  return {
    ...base,
    title: row.title ?? base.title,
    weeks: row.weeks ?? base.weeks,
    scoringWeeks: row.scoring_weeks ?? base.scoringWeeks,
    habitDays: row.habit_days ?? base.habitDays,
    points: {
      weeklyProof: row.points_weekly ?? base.points.weeklyProof,
      habitTask: row.points_habit ?? base.points.habitTask,
    },
    exemptionsPerMonth: s.exemptions_per_month ?? base.exemptionsPerMonth,
    targets: {
      steps: s.steps_target ?? base.targets.steps,
      waterGlasses: s.water_target ?? base.targets.waterGlasses,
    },
    dayZero: s.start_date ? "fixed_date" : base.dayZero,
  };
}

export function useEnrollment(userId?: string): Enrollment {
  const { config, userId: me } = useTracker();
  const uid = userId ?? me;
  const db = config.ports.db;
  const key = uid ? `enrollment:${uid}` : null;

  const q = useQuery<Bundle>(key, async () => {
    const [enrollments, settingsRows, weeks] = await Promise.all([
      db.select<EnrollmentRow>("enrollments", {
        filters: [{ op: "eq", col: "user_id", value: uid }],
        order: { col: "created_at", ascending: false },
        limit: 1,
      }),
      db.select<ProgramSettingsRow>("program_settings", {
        filters: [{ op: "eq", col: "program_key", value: config.program.key }],
      }),
      db.select<ProgramWeekRow>("program_weeks", {
        filters: [{ op: "eq", col: "program_key", value: config.program.key }],
        order: { col: "week", ascending: true },
      }),
    ]);
    return { enrollment: enrollments[0] ?? null, settings: settingsRows[0] ?? null, weeks };
  }, { ttlMs: 60_000 });

  const today = isoDate(new Date());
  const program = useMemo(() => mergeProgram(config.program, q.data?.settings ?? null), [config.program, q.data?.settings]);
  const startDate = q.data?.settings?.start_date ?? q.data?.enrollment?.start_date ?? null;
  const weekOverrides = useMemo<WeekDef[] | undefined>(() => {
    const rows = q.data?.weeks;
    if (!rows || rows.length === 0) return undefined;
    return rows.map((r) => ({ week: r.week, title: r.title, mode: r.mode, summary: r.summary ?? undefined, tasks: r.tasks ?? [] }));
  }, [q.data?.weeks]);

  const enroll = useCallback(async () => {
    await db.rpc("enroll", { p_program: config.program.key });
    invalidate(`enrollment:${uid}`);
    await q.refetch();
  }, [db, config.program.key, uid, q]);

  return {
    loading: q.loading,
    error: q.error,
    enrolled: !!q.data?.enrollment,
    startDate,
    program,
    weekOverrides,
    today,
    todayDay: startDate ? todayDayNo(program, startDate, today) : 1,
    week: startDate ? currentWeek(program, startDate, today) : 1,
    enroll,
    refetch: q.refetch,
  };
}
