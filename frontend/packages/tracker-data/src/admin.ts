"use client";

import { useCallback, useState } from "react";
import type {
  DailySubmissionRow,
  EnrollmentRow,
  ExemptionRow,
  ProfileSummary,
  WeeklyProgressRow,
} from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { invalidate, useQuery } from "./use-query";
import { useProfiles } from "./profiles";

export type QueueScope = "weekly" | "daily" | "exemptions";

/** Pending items for staff, newest first, with the member's profile attached. */
export function useReviewQueue(scope: QueueScope, opts: { includeReviewed?: boolean } = {}) {
  const { config, isStaff } = useTracker();
  const db = config.ports.db;
  const key = isStaff ? `admin:queue:${scope}:${opts.includeReviewed ? "all" : "pending"}` : null;

  const q = useQuery<Array<WeeklyProgressRow | DailySubmissionRow | ExemptionRow>>(
    key,
    async () => {
      const statusCol = scope === "exemptions" ? "status" : "proof_status";
      const filters = opts.includeReviewed ? [] : [{ op: "eq" as const, col: statusCol, value: "pending" }];
      if (scope === "weekly")
        return db.select<WeeklyProgressRow>("weekly_progress", {
          filters: opts.includeReviewed ? [{ op: "in", col: "proof_status", value: ["pending", "approved", "rejected"] }] : filters,
          order: { col: "submitted_at", ascending: false },
          limit: 200,
        });
      if (scope === "daily")
        return db.select<DailySubmissionRow>("daily_submissions", { filters, order: { col: "submitted_at", ascending: false }, limit: 200 });
      return db.select<ExemptionRow>("habit_exemptions", { filters, order: { col: "created_at", ascending: false }, limit: 200 });
    },
    {
      ttlMs: 10_000,
      subscribe: (refetch) => {
        const table = scope === "weekly" ? "weekly_progress" : scope === "daily" ? "daily_submissions" : "habit_exemptions";
        return db.subscribe(table, null, refetch);
      },
    },
  );

  const ids = Array.from(new Set((q.data ?? []).map((r) => r.user_id)));
  const profiles = useProfiles(ids);

  const [busyId, setBusyId] = useState<string | null>(null);
  const review = useCallback(
    async (id: string, status: "approved" | "rejected", note?: string): Promise<string | null> => {
      setBusyId(id);
      try {
        const fn = scope === "weekly" ? "review_weekly" : scope === "daily" ? "review_daily" : "review_exemption";
        await db.rpc(fn, { p_id: id, p_status: status, p_note: note?.trim() || null });
        invalidate("admin:");
        invalidate("weekly:");
        invalidate("daily:");
        invalidate("habits:");
        config.ports.notify?.toast(status === "approved" ? "Approved" : "Rejected", "success");
        return null;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Review failed";
        config.ports.notify?.toast(msg, "error");
        return msg;
      } finally {
        setBusyId(null);
      }
    },
    [db, scope, config.ports.notify],
  );

  return { items: q.data ?? [], profiles: profiles.data ?? {}, loading: q.loading, error: q.error, review, busyId, refetch: q.refetch };
}

/** Everyone enrolled, for the staff directory. */
export function useParticipants() {
  const { config, isStaff } = useTracker();
  const db = config.ports.db;
  const q = useQuery<EnrollmentRow[]>(
    isStaff ? "admin:participants" : null,
    () => db.select<EnrollmentRow>("enrollments", { order: { col: "created_at", ascending: false }, limit: 500 }),
    { ttlMs: 30_000 },
  );
  const ids = (q.data ?? []).map((r) => r.user_id);
  const profiles = useProfiles(ids);
  return { rows: q.data ?? [], profiles: (profiles.data ?? {}) as Record<string, ProfileSummary>, loading: q.loading, error: q.error };
}
