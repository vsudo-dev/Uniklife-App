"use client";

import { useCallback, useMemo } from "react";
import {
  dayStatus,
  exemptDays,
  gridStatuses,
  habitDone,
  streaks,
  weekdayOfDay,
  habitAppliesOn,
  type DailyStepsRow,
  type DailyWaterRow,
  type DayInputs,
  type ExemptionRow,
  type HabitDef,
  type HabitLogRow,
  type WorkoutLogRow,
} from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { useEnrollment } from "./enrollment";
import { invalidate, setQueryData, useQuery } from "./use-query";

/** Every habit-related row for one member. One query; the grid and the day view share it. */
export function useHabitInputs(userId?: string) {
  const { config, userId: me } = useTracker();
  const uid = userId ?? me;
  const db = config.ports.db;
  const key = uid ? `habits:${uid}` : null;
  const own = [{ op: "eq" as const, col: "user_id", value: uid }];

  return useQuery<DayInputs>(
    key,
    async () => {
      const [logs, steps, water, workouts, exemptions] = await Promise.all([
        db.select<HabitLogRow>("habit_logs", { filters: own }),
        db.select<DailyStepsRow>("daily_steps", { filters: own }),
        db.select<DailyWaterRow>("daily_water", { filters: own }),
        db.select<WorkoutLogRow>("workout_logs", { filters: own }),
        db.select<ExemptionRow>("habit_exemptions", { filters: own }),
      ]);
      return { logs, steps, water, workouts, exemptions };
    },
    {
      subscribe: (refetch) => {
        if (!uid) return () => {};
        const offs = (["habit_logs", "daily_steps", "daily_water", "workout_logs", "habit_exemptions"] as const).map((t) =>
          db.subscribe(t, { col: "user_id", value: uid }, refetch),
        );
        return () => offs.forEach((off) => off());
      },
    },
  );
}

/**
 * Put one habit log into the cached inputs as if the server had already
 * answered. The write that follows is authoritative; if it fails the caller
 * invalidates and the refetch puts the truth back.
 */
function applyLogLocally(uid: string, row: Pick<HabitLogRow, "day_no" | "habit_key" | "done" | "note">) {
  setQueryData<DayInputs>(`habits:${uid}`, (d) => {
    const logs = d.logs.filter((l) => !(l.day_no === row.day_no && l.habit_key === row.habit_key));
    const existing = d.logs.find((l) => l.day_no === row.day_no && l.habit_key === row.habit_key);
    logs.push({ ...(existing ?? { id: `local-${row.day_no}-${row.habit_key}`, user_id: uid, logged_at: new Date().toISOString() }), ...row } as HabitLogRow);
    return { ...d, logs };
  });
}

export type HabitDayItem = {
  habit: HabitDef;
  done: boolean;
  note: string | null;
  /** Steps / water / workout are completed by their own trackers, not a tick. */
  auto: boolean;
};

/** One day of the tracker. Defaults to today. */
export function useHabitDay(day?: number, userId?: string) {
  const { config, userId: me } = useTracker();
  const uid = userId ?? me;
  const en = useEnrollment(uid ?? undefined);
  const inputs = useHabitInputs(uid ?? undefined);
  const dayNo = day ?? en.todayDay;
  const db = config.ports.db;
  const start = en.startDate;

  const items = useMemo<HabitDayItem[]>(() => {
    const data = inputs.data ?? { logs: [] };
    if (!start) return [];
    const weekday = weekdayOfDay(start, dayNo);
    return config.habits
      .filter((h) => habitAppliesOn(h, weekday))
      .map((h) => {
        const log = data.logs.find((l) => l.day_no === dayNo && l.habit_key === h.key);
        return {
          habit: h,
          done: habitDone(h, dayNo, data, en.program),
          note: log?.note ?? null,
          auto: h.completion !== "check",
        };
      });
  }, [inputs.data, config.habits, dayNo, start, en.program]);

  const status = useMemo(() => {
    if (!start || !inputs.data) return null;
    return dayStatus(en.program, config.habits, start, dayNo, inputs.data);
  }, [start, inputs.data, en.program, config.habits, dayNo]);

  const toggle = useCallback(
    async (habitKey: string, done?: boolean) => {
      if (!uid) return;
      const current = items.find((i) => i.habit.key === habitKey);
      const next = done ?? !(current?.done ?? false);
      /* The checkbox moves now. The server hears about it next. */
      applyLogLocally(uid, { day_no: dayNo, habit_key: habitKey, done: next, note: current?.note ?? null });
      try {
        await db.upsert<HabitLogRow>(
          "habit_logs",
          [{ user_id: uid, day_no: dayNo, habit_key: habitKey, done: next }],
          "user_id,day_no,habit_key",
        );
      } catch (err) {
        invalidate(`habits:${uid}`);
        throw err;
      }
      config.ports.analytics?.track("tracker.habit_logged", { habit: habitKey, day: dayNo, done: next });
      invalidate(`habits:${uid}`);
    },
    [uid, items, db, dayNo, config.ports.analytics],
  );

  const setNote = useCallback(
    async (habitKey: string, note: string) => {
      if (!uid) return;
      const current = items.find((i) => i.habit.key === habitKey)?.done ?? false;
      applyLogLocally(uid, { day_no: dayNo, habit_key: habitKey, done: current, note: note || null });
      try {
        await db.upsert<HabitLogRow>(
          "habit_logs",
          [{ user_id: uid, day_no: dayNo, habit_key: habitKey, done: current, note: note || null }],
          "user_id,day_no,habit_key",
        );
      } catch (err) {
        invalidate(`habits:${uid}`);
        throw err;
      }
      invalidate(`habits:${uid}`);
    },
    [uid, items, db, dayNo],
  );

  /** One write for a check habit: tick, note, or a running count. */
  const logCheck = useCallback(
    async (habitKey: string, patch: { done?: boolean; note?: string | null }) => {
      if (!uid) return;
      const current = items.find((i) => i.habit.key === habitKey);
      const done = patch.done ?? current?.done ?? false;
      const note = patch.note === undefined ? current?.note ?? null : patch.note;
      applyLogLocally(uid, { day_no: dayNo, habit_key: habitKey, done, note });
      try {
        await db.upsert<HabitLogRow>(
          "habit_logs",
          [{ user_id: uid, day_no: dayNo, habit_key: habitKey, done, note }],
          "user_id,day_no,habit_key",
        );
      } catch (err) {
        invalidate(`habits:${uid}`);
        throw err;
      }
      config.ports.analytics?.track("tracker.habit_logged", { habit: habitKey, day: dayNo, done });
      invalidate(`habits:${uid}`);
    },
    [uid, items, db, dayNo, config.ports.analytics],
  );

  return {
    loading: en.loading || inputs.loading,
    error: en.error ?? inputs.error,
    enrollment: en,
    dayNo,
    items,
    status,
    toggle,
    setNote,
    logCheck,
    refetch: inputs.refetch,
  };
}

/** The whole grid plus streaks. */
export function useHabitGrid(userId?: string) {
  const { config, userId: me } = useTracker();
  const uid = userId ?? me;
  const en = useEnrollment(uid ?? undefined);
  const inputs = useHabitInputs(uid ?? undefined);

  const statuses = useMemo(() => {
    if (!en.startDate || !inputs.data) return [];
    return gridStatuses(en.program, config.habits, en.startDate, inputs.data);
  }, [en.startDate, en.program, config.habits, inputs.data]);

  const streak = useMemo(() => streaks(statuses, en.todayDay), [statuses, en.todayDay]);
  const exempt = useMemo(() => exemptDays(inputs.data?.exemptions), [inputs.data?.exemptions]);

  return {
    loading: en.loading || inputs.loading,
    error: en.error ?? inputs.error,
    enrollment: en,
    statuses,
    streak,
    exempt,
    refetch: inputs.refetch,
  };
}

/** Hydration for one day. */
export function useWater(day?: number) {
  const { config, userId: uid } = useTracker();
  const en = useEnrollment();
  const inputs = useHabitInputs();
  const dayNo = day ?? en.todayDay;
  const row = inputs.data?.water?.find((w) => w.day_no === dayNo) ?? null;
  const goal = row?.goal || en.program.targets.waterGlasses;

  const log = useCallback(
    async (glasses: number) => {
      if (!uid || glasses === 0) return;
      await config.ports.db.rpc("log_water", { p_day: dayNo, p_glasses: glasses });
      invalidate(`habits:${uid}`);
    },
    [uid, config.ports.db, dayNo],
  );

  return { dayNo, glasses: row?.glasses ?? 0, goal, log, loading: inputs.loading };
}

/** Steps for one day. The pedometer (host adapter) calls `set`. */
export function useSteps(day?: number) {
  const { config, userId: uid } = useTracker();
  const en = useEnrollment();
  const inputs = useHabitInputs();
  const dayNo = day ?? en.todayDay;
  const row = inputs.data?.steps?.find((s) => s.day_no === dayNo) ?? null;
  const goal = row?.goal || en.program.targets.steps;

  const set = useCallback(
    async (count: number) => {
      if (!uid) return;
      await config.ports.db.upsert<DailyStepsRow>(
        "daily_steps",
        [{ user_id: uid, day_no: dayNo, count: Math.max(0, Math.round(count)), goal }],
        "user_id,day_no",
      );
      invalidate(`habits:${uid}`);
    },
    [uid, config.ports.db, dayNo, goal],
  );

  return { dayNo, count: row?.count ?? 0, goal, set, loading: inputs.loading };
}

export function useWorkouts(day?: number) {
  const { config, userId: uid } = useTracker();
  const en = useEnrollment();
  const inputs = useHabitInputs();
  const dayNo = day ?? en.todayDay;
  const rows = useMemo(() => (inputs.data?.workouts ?? []).filter((w) => w.day_no === dayNo), [inputs.data?.workouts, dayNo]);

  const log = useCallback(
    async (input: { kind: string; minutes?: number; note?: string }) => {
      if (!uid) return;
      await config.ports.db.insert<WorkoutLogRow>("workout_logs", [
        { user_id: uid, day_no: dayNo, kind: input.kind, minutes: input.minutes ?? null, note: input.note ?? null },
      ]);
      invalidate(`habits:${uid}`);
    },
    [uid, config.ports.db, dayNo],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!uid) return;
      await config.ports.db.remove("workout_logs", { filters: [{ op: "eq", col: "id", value: id }] });
      invalidate(`habits:${uid}`);
    },
    [uid, config.ports.db],
  );

  return { dayNo, workouts: rows, log, remove, loading: inputs.loading };
}
