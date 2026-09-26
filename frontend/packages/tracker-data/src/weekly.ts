"use client";

import { useCallback, useMemo, useState } from "react";
import {
  pointsForWeek,
  progressSummary,
  validateSubmission,
  weekDef,
  weekState,
  type DailySubmissionRow,
  type SubmissionFileRow,
  type SubmissionScope,
  type UploadFile,
  type WeeklyProgressRow,
} from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { useEnrollment } from "./enrollment";
import { invalidate, useQuery } from "./use-query";

/** Every weekly row for a member plus the derived per-week view. */
export function useWeeklyProgress(userId?: string) {
  const { config, userId: me } = useTracker();
  const uid = userId ?? me;
  const en = useEnrollment(uid ?? undefined);
  const db = config.ports.db;

  const q = useQuery<WeeklyProgressRow[]>(
    uid ? `weekly:${uid}` : null,
    () =>
      db.select<WeeklyProgressRow>("weekly_progress", {
        filters: [{ op: "eq", col: "user_id", value: uid }],
        order: { col: "week", ascending: true },
      }),
    { subscribe: (refetch) => (uid ? db.subscribe("weekly_progress", { col: "user_id", value: uid }, refetch) : () => {}) },
  );

  const rows = q.data ?? [];
  const weeks = useMemo(() => {
    const out = [];
    for (let w = 1; w <= en.program.weeks; w++) {
      const row = rows.find((r) => r.week === w);
      out.push({
        week: w,
        def: weekDef(en.program, w, en.weekOverrides),
        row,
        state: weekState(row, w, en.week),
        points: pointsForWeek(en.program, w, en.weekOverrides),
      });
    }
    return out;
  }, [rows, en.program, en.weekOverrides, en.week]);

  const summary = useMemo(() => progressSummary(en.program, rows), [en.program, rows]);

  return { loading: en.loading || q.loading, error: en.error ?? q.error, enrollment: en, rows, weeks, summary, refetch: q.refetch };
}

export function useSubmissionFiles(scope: SubmissionScope, submissionId: string | null) {
  const { config } = useTracker();
  const db = config.ports.db;
  return useQuery<SubmissionFileRow[]>(
    submissionId ? `files:${scope}:${submissionId}` : null,
    () =>
      db.select<SubmissionFileRow>("submission_files", {
        filters: [
          { op: "eq", col: "scope", value: scope },
          { op: "eq", col: "submission_id", value: submissionId },
        ],
        order: { col: "created_at", ascending: true },
      }),
    { ttlMs: 60_000 },
  );
}

export type SubmitInput = {
  note: string;
  files: Array<{ file: UploadFile; name?: string; contentType?: string }>;
  /** Weekly: the week. Daily: the day and optionally the habit. */
  week?: number;
  day?: number;
  habitKey?: string | null;
};

/**
 * One submit hook for both scopes. Uploads first (through the host's storage
 * port), then the row, then the file rows — so a failed upload never leaves a
 * submission without its evidence.
 */
export function useSubmit(scope: SubmissionScope) {
  const { config, userId: uid } = useTracker();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(
    async (input: SubmitInput): Promise<{ id: string } | null> => {
      if (!uid) return null;
      const invalid = validateSubmission({ note: input.note, files: input.files.length, requireEvidence: true });
      if (invalid) {
        setError(invalid);
        return null;
      }
      setBusy(true);
      setError(null);
      setProgress({ done: 0, total: input.files.length });
      try {
        const uploaded = [];
        for (const f of input.files) {
          const scopeKey = scope === "weekly" ? `weekly/${input.week}` : `daily/${input.day}`;
          const r = await config.ports.storage.upload({ scope: scopeKey, file: f.file, name: f.name, contentType: f.contentType });
          uploaded.push(r);
          setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
        }
        const row =
          scope === "weekly"
            ? await config.ports.db.rpc<WeeklyProgressRow>("submit_weekly", {
                p_week: input.week,
                p_note: input.note.trim() || null,
                p_task_done: true,
              })
            : await config.ports.db.rpc<DailySubmissionRow>("submit_daily", {
                p_day: input.day,
                p_habit: input.habitKey ?? null,
                p_note: input.note.trim() || null,
              });
        if (uploaded.length) {
          await config.ports.db.insert<SubmissionFileRow>(
            "submission_files",
            uploaded.map((u) => ({
              user_id: uid,
              scope,
              submission_id: row.id,
              url: u.url,
              name: u.name,
              content_type: u.contentType,
              bytes: u.bytes,
            })),
          );
        }
        invalidate(scope === "weekly" ? `weekly:${uid}` : `daily:${uid}`);
        invalidate(`files:${scope}:${row.id}`);
        invalidate("admin:");
        config.ports.analytics?.track(`tracker.${scope}_submitted`, { week: input.week, day: input.day });
        config.ports.notify?.toast("Submitted for review", "success");
        return { id: row.id };
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not submit.";
        setError(msg);
        config.ports.notify?.toast(msg, "error");
        return null;
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [uid, scope, config.ports],
  );

  return { submit, busy, progress, error, clearError: () => setError(null) };
}

/** A member's own daily submissions. */
export function useDailySubmissions(userId?: string) {
  const { config, userId: me } = useTracker();
  const uid = userId ?? me;
  const db = config.ports.db;
  return useQuery<DailySubmissionRow[]>(
    uid ? `daily:${uid}` : null,
    () =>
      db.select<DailySubmissionRow>("daily_submissions", {
        filters: [{ op: "eq", col: "user_id", value: uid }],
        order: { col: "submitted_at", ascending: false },
      }),
    { subscribe: (refetch) => (uid ? db.subscribe("daily_submissions", { col: "user_id", value: uid }, refetch) : () => {}) },
  );
}
