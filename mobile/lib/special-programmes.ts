/* Special programmes (migration 0280), learner side for the app.
   Mirrors the learner half of frontend/src/lib/special-programmes.ts; admin
   writes stay on the web. See docs/special-programmes.md. */

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type CourseGroupAccess = { special: true; validUntil: string | null; expired: boolean; groups: string[] };

/** `my_course_group_access(p_course)` → null (not special / not a member) or the caller's access. */
export async function fetchCourseGroupAccess(courseId: string): Promise<CourseGroupAccess | null> {
  if (!supabase || !courseId) return null;
  const { data, error } = await supabase.rpc("my_course_group_access", { p_course: courseId });
  if (error || !data) return null;
  const d = data as { special?: boolean; valid_until?: string | null; expired?: boolean; groups?: string[] };
  if (!d.special) return null;
  return { special: true, validUntil: d.valid_until ?? null, expired: d.expired === true, groups: d.groups ?? [] };
}

export function useCourseGroupAccess(courseId: string | null | undefined, special: boolean): CourseGroupAccess | null {
  const [v, setV] = useState<CourseGroupAccess | null>(null);
  useEffect(() => {
    if (!courseId || !special) {
      setV(null);
      return;
    }
    let live = true;
    void fetchCourseGroupAccess(courseId).then((r) => live && setV(r));
    return () => {
      live = false;
    };
  }, [courseId, special]);
  return v;
}

/** Staff only: names of the programmes a course is limited to; null for non-staff. */
export async function fetchStaffGroupNames(groupIds: string[]): Promise<string[] | null> {
  if (!supabase || !groupIds.length) return null;
  const { data: staff } = await supabase.rpc("is_platform_staff");
  if (staff !== true) return null;
  const { data } = await supabase.from("access_groups").select("name").in("id", groupIds);
  return ((data ?? []) as { name: string }[]).map((g) => g.name);
}
