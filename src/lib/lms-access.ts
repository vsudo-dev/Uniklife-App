"use client";

import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";

export type CourseStatus = "draft" | "published" | "archived";
export type CoursePlan = "free" | "pro" | "max";

export type AdminCourseAccessItem = {
  id: string;
  slug: string;
  title: string;
  category: string;
  mentorName: string;
  minPlan: CoursePlan;
  isFree: boolean;
  status: CourseStatus;
  coverUrl?: string;
  duration?: string;
  learnerCount: number;
  enrolledAt?: string;
};

/**
 * Fetch all LMS courses and, if a userId is provided, the user's active enrollments.
 */
export async function fetchAdminCoursesCatalogue(
  userId?: string,
): Promise<{ courses: AdminCourseAccessItem[]; enrolledMap: Map<string, string> }> {
  if (!supabase) return { courses: [], enrolledMap: new Map() };

  try {
    // 1. Fetch courses
    const { data: coursesData, error: coursesError } = await supabase
      .from("courses")
      .select(
        "id, slug, title, category, mentor_name, min_plan, is_free, status, cover_url, duration, learner_count",
      )
      .order("created_at", { ascending: false });

    if (coursesError) {
      console.warn("Failed to load courses catalogue:", coursesError.message);
      return { courses: [], enrolledMap: new Map() };
    }

    const enrolledMap = new Map<string, string>();

    // 2. Fetch enrollments if single userId supplied
    if (userId) {
      const { data: enrollData, error: enrollError } = await supabase
        .from("enrollments")
        .select("course_id, enrolled_at")
        .eq("user_id", userId);

      if (!enrollError && enrollData) {
        for (const row of enrollData as { course_id: string; enrolled_at: string }[]) {
          if (row.course_id) {
            enrolledMap.set(String(row.course_id), String(row.enrolled_at || ""));
          }
        }
      }
    }

    const courses: AdminCourseAccessItem[] = (coursesData ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      const id = String(row.id || "");
      const isEnrolled = enrolledMap.has(id);
      return {
        id,
        slug: String(row.slug || id),
        title: String(row.title || "Untitled Course"),
        category: String(row.category || "General"),
        mentorName: String(row.mentor_name || "Instructor"),
        minPlan: ((row.min_plan as string) || "free").toLowerCase() as CoursePlan,
        isFree: row.is_free !== false,
        status: (row.status as CourseStatus) || "draft",
        coverUrl: (row.cover_url as string) || undefined,
        duration: (row.duration as string) || undefined,
        learnerCount: Number(row.learner_count ?? 0),
        enrolledAt: isEnrolled ? enrolledMap.get(id) : undefined,
      };
    });

    return { courses, enrolledMap };
  } catch (e) {
    console.error("fetchAdminCoursesCatalogue exception:", e);
    return { courses: [], enrolledMap: new Map() };
  }
}

/**
 * Grant course access to 1 or many users for 1 or many courses.
 */
export async function grantCourseAccess(
  userIds: string[],
  courseIds: string[],
  reason?: string,
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!supabase) return { ok: false, count: 0, error: "Database client unavailable" };
  const uids = Array.from(new Set(userIds.map((u) => u.trim()))).filter(Boolean);
  const cids = Array.from(new Set(courseIds.map((c) => c.trim()))).filter(Boolean);

  if (uids.length === 0) return { ok: false, count: 0, error: "No user IDs provided" };
  if (cids.length === 0) return { ok: false, count: 0, error: "No course IDs selected" };

  const now = new Date().toISOString();
  const rows: { user_id: string; course_id: string; enrolled_at: string }[] = [];
  for (const uid of uids) {
    for (const cid of cids) {
      rows.push({ user_id: uid, course_id: cid, enrolled_at: now });
    }
  }

  // 1. Direct Supabase upsert
  let directSuccess = false;
  let directCount = rows.length;
  try {
    const { error } = await supabase
      .from("enrollments")
      .upsert(rows, { onConflict: "course_id,user_id", ignoreDuplicates: true });

    if (!error) {
      directSuccess = true;
    }
  } catch {
    directSuccess = false;
  }

  // 2. Fallback to admin-ops edge function if direct client fails (e.g. RLS strictness)
  if (!directSuccess) {
    try {
      const { data, error } = await supabase.functions.invoke("admin-ops", {
        body: {
          action: "lms_grant_enrollment",
          user_ids: uids,
          course_ids: cids,
          reason: reason || "Admin granted course access",
        },
      });

      if (!error && (data as { ok?: boolean })?.ok) {
        directSuccess = true;
      }
    } catch {
      directSuccess = false;
    }
  }

  // 3. Fallback to database RPC
  if (!directSuccess) {
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "admin_grant_course_access",
        {
          p_user_ids: uids,
          p_course_ids: cids,
          p_reason: reason || "Admin granted course access",
        },
      );

      if (!rpcErr && (rpcData as { ok?: boolean })?.ok) {
        directSuccess = true;
        directCount = Number((rpcData as { inserted?: number })?.inserted ?? rows.length);
      }
    } catch {
      // Ignored
    }
  }

  if (directSuccess) {
    logAuditEvent({
      action: "lms.grant_course_access",
      subjectType: "course",
      subjectId: cids.length === 1 ? cids[0] : undefined,
      reason: reason || "Admin manual grant",
      meta: {
        userCount: uids.length,
        courseCount: cids.length,
        userIds: uids.slice(0, 50),
        courseIds: cids,
      },
    });
    return { ok: true, count: directCount };
  }

  return { ok: false, count: 0, error: "Unable to record course enrollments" };
}

/**
 * Revoke course access for 1 or many users from 1 or many courses.
 */
export async function revokeCourseAccess(
  userIds: string[],
  courseIds: string[],
  reason?: string,
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!supabase) return { ok: false, count: 0, error: "Database client unavailable" };
  const uids = Array.from(new Set(userIds.map((u) => u.trim()))).filter(Boolean);
  const cids = Array.from(new Set(courseIds.map((c) => c.trim()))).filter(Boolean);

  if (uids.length === 0) return { ok: false, count: 0, error: "No user IDs provided" };
  if (cids.length === 0) return { ok: false, count: 0, error: "No course IDs selected" };

  let directSuccess = false;
  let deletedCount = uids.length * cids.length;

  // 1. Direct Supabase delete
  try {
    const { error } = await supabase
      .from("enrollments")
      .delete()
      .in("user_id", uids)
      .in("course_id", cids);

    if (!error) {
      directSuccess = true;
    }
  } catch {
    directSuccess = false;
  }

  // 2. Fallback to admin-ops edge function
  if (!directSuccess) {
    try {
      const { data, error } = await supabase.functions.invoke("admin-ops", {
        body: {
          action: "lms_remove_enrollment",
          user_ids: uids,
          course_ids: cids,
          reason: reason || "Admin revoked course access",
        },
      });

      if (!error && (data as { ok?: boolean })?.ok) {
        directSuccess = true;
      }
    } catch {
      directSuccess = false;
    }
  }

  // 3. Fallback to database RPC
  if (!directSuccess) {
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "admin_revoke_course_access",
        {
          p_user_ids: uids,
          p_course_ids: cids,
          p_reason: reason || "Admin revoked course access",
        },
      );

      if (!rpcErr && (rpcData as { ok?: boolean })?.ok) {
        directSuccess = true;
        deletedCount = Number((rpcData as { deleted?: number })?.deleted ?? deletedCount);
      }
    } catch {
      // Ignored
    }
  }

  if (directSuccess) {
    logAuditEvent({
      action: "lms.revoke_course_access",
      subjectType: "course",
      subjectId: cids.length === 1 ? cids[0] : undefined,
      reason: reason || "Admin manual revocation",
      meta: {
        userCount: uids.length,
        courseCount: cids.length,
        userIds: uids.slice(0, 50),
        courseIds: cids,
      },
    });
    return { ok: true, count: deletedCount };
  }

  return { ok: false, count: 0, error: "Unable to revoke course enrollments" };
}
