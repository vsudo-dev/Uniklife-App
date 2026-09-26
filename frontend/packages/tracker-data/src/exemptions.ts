"use client";

import { useCallback, useMemo } from "react";
import { validateExemption, type ExemptionRow } from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { useEnrollment } from "./enrollment";
import { useHabitInputs } from "./habits";
import { invalidate } from "./use-query";

export function useExemptions() {
  const { config, userId: uid } = useTracker();
  const en = useEnrollment();
  const inputs = useHabitInputs();
  const rows = useMemo(
    () => [...(inputs.data?.exemptions ?? [])].sort((a, b) => b.from_day - a.from_day),
    [inputs.data?.exemptions],
  );

  const request = useCallback(
    async (input: { fromDay: number; toDay: number; reason: string }): Promise<string | null> => {
      if (!uid || !en.startDate) return "Not enrolled.";
      const v = validateExemption(en.program, en.startDate, input, rows);
      if (!v.ok) return v.reason;
      try {
        await config.ports.db.insert<ExemptionRow>("habit_exemptions", [
          { user_id: uid, from_day: input.fromDay, to_day: input.toDay, reason: input.reason.trim() },
        ]);
      } catch (e) {
        return e instanceof Error ? e.message : "Could not send the request.";
      }
      invalidate(`habits:${uid}`);
      config.ports.notify?.toast("Request sent", "success");
      return null;
    },
    [uid, en.startDate, en.program, rows, config.ports],
  );

  const withdraw = useCallback(
    async (id: string) => {
      if (!uid) return;
      await config.ports.db.remove("habit_exemptions", { filters: [{ op: "eq", col: "id", value: id }] });
      invalidate(`habits:${uid}`);
    },
    [uid, config.ports.db],
  );

  return { rows, request, withdraw, loading: inputs.loading, enrollment: en };
}
