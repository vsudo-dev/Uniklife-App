"use client";

/* "Login as (view only)" — migration 0283.

   NOT a session takeover. Nothing here signs in as the member or mints a token: the admin stays
   signed in as themselves and asks the database, through a permission-checked and audit-logged
   RPC, what one member would see. Edits (users.edit_as) go through the ordinary staff paths, as
   the admin, and each one is additionally logged with field and old → new. */

import { supabase } from "@/lib/supabase/client";
import { mapCourseShell, type LmsCourse } from "@/lib/lms";
import type { JourneyKey } from "@/lib/uniklife";

export const VIEW_AS_PERMISSION = "users.view_as";
export const EDIT_AS_PERMISSION = "users.edit_as";

export type ViewAsCourseBlock =
  | "group" | "group_expired" | "none" | "level" | "tier" | "batch" | "access_expired" | "grant_expired" | "missing";

/** Direct per-member access (0284). */
export type ViewAsDirectGrant = { state: "active" | "expired"; validUntil: string | null; reason: string | null };

export type ViewAsLesson = {
  lessonId: string;
  title: string;
  moduleTitle: string;
  isPreview: boolean;
  unlocked: boolean;
  reason: string;
  completedAt: string | null;
};

export type ViewAsCourse = {
  course: Omit<LmsCourse, "modules" | "resources">;
  visible: boolean;
  block: ViewAsCourseBlock | null;
  enrolled: boolean;
  enrolledAt: string | null;
  canEnrol: boolean;
  lessonsTotal: number;
  lessonsDone: number;
  lessonsUnlocked: number;
  progressPct: number;
  lockReasons: Record<string, number>;
  lessons: ViewAsLesson[] | null;
  accessSource: ("level" | "membership" | "batch" | "programme" | "direct")[];
  directGrant: ViewAsDirectGrant | null;
  validUntil: string | null;
};

export type ViewAsProgramme = {
  groupId: string;
  name: string;
  validUntil: string | null;
  active: boolean;
  expired: boolean;
};

export type ViewAsData = {
  viewedAt: string;
  member: {
    id: string;
    name: string;
    handle: string;
    role: string;
    headline: string;
    company: string;
    city: string;
    bio: string;
    avatarUrl: string;
    coverUrl: string;
    verified: boolean;
    trustScore: number;
    trustLevel: number;
    available: boolean;
    website: string;
    languages: string[];
    skills: string[];
    uniklifeEnrolled: boolean;
    createdAt: string;
    isStaff: boolean;
  };
  access: {
    level: JourneyKey;
    membershipTier: string;
    membershipName: string;
    batch: { id: string; code: string; name: string | null; startsOn: string | null; endsOn: string | null; active: boolean } | null;
    lmsValidUntil: string | null;
    validitySource: string | null;
    lmsAccessExpired: boolean;
    programmes: ViewAsProgramme[];
  };
  businesses: { id: string; name: string; slug: string; city: string; category: string; logoUrl: string; gst: boolean }[];
  events: { orderId: string; state: string; quantity: number; eventId: string; title: string; slug: string; startsAt: string | null; city: string; mode: string; coverUrl: string }[];
  courses: ViewAsCourse[];
};

type J = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const o = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);

function mapData(raw: J): ViewAsData {
  const m = o(raw.member);
  const a = o(raw.access);
  const b = raw && a.batch ? o(a.batch) : null;
  return {
    viewedAt: s(raw.viewed_at),
    member: {
      id: s(m.id),
      name: s(m.name),
      handle: s(m.handle),
      role: s(m.role),
      headline: s(m.headline),
      company: s(m.company),
      city: s(m.city),
      bio: s(m.bio),
      avatarUrl: s(m.avatar_url),
      coverUrl: s(m.cover_url),
      verified: m.verified === true,
      trustScore: n(m.trust_score),
      trustLevel: Math.max(0, Math.min(6, n(m.trust_level))),
      available: m.available_for_work === true,
      website: s(m.website),
      languages: arr(m.languages).map(s).filter(Boolean),
      skills: arr(m.skills).map(s).filter(Boolean),
      uniklifeEnrolled: m.uniklife_enrolled === true,
      createdAt: s(m.created_at),
      isStaff: m.is_staff === true,
    },
    access: {
      level: (s(a.level) || "boss") as JourneyKey,
      membershipTier: s(a.membership_tier) || "general",
      membershipName: s(a.membership_name) || s(a.membership_tier) || "General",
      batch: b
        ? { id: s(b.id), code: s(b.code), name: strOrNull(b.name), startsOn: strOrNull(b.starts_on), endsOn: strOrNull(b.ends_on), active: b.active !== false }
        : null,
      lmsValidUntil: strOrNull(a.lms_valid_until),
      validitySource: strOrNull(a.validity_source),
      lmsAccessExpired: a.lms_access_expired === true,
      programmes: arr(a.programmes).map((x) => {
        const g = o(x);
        return { groupId: s(g.group_id), name: s(g.name), validUntil: strOrNull(g.valid_until), active: g.active !== false, expired: g.expired === true };
      }),
    },
    businesses: arr(raw.businesses).map((x) => {
      const r = o(x);
      return { id: s(r.id), name: s(r.name), slug: s(r.slug), city: s(r.city), category: s(r.category), logoUrl: s(r.logo_url), gst: !!r.gst };
    }),
    events: arr(raw.events).map((x) => {
      const r = o(x);
      return {
        orderId: s(r.order_id), state: s(r.state), quantity: n(r.quantity), eventId: s(r.event_id),
        title: s(r.title), slug: s(r.slug), startsAt: strOrNull(r.starts_at), city: s(r.city), mode: s(r.mode), coverUrl: s(r.cover_url),
      };
    }),
    courses: arr(raw.courses).map((x) => {
      const r = o(x);
      return {
        course: mapCourseShell(o(r.course)),
        visible: r.visible === true,
        block: (strOrNull(r.block) as ViewAsCourseBlock | null) ?? null,
        enrolled: r.enrolled === true,
        enrolledAt: strOrNull(r.enrolled_at),
        canEnrol: r.can_enrol === true,
        lessonsTotal: n(r.lessons_total),
        lessonsDone: n(r.lessons_done),
        lessonsUnlocked: n(r.lessons_unlocked),
        progressPct: n(r.progress_pct),
        lockReasons: Object.fromEntries(Object.entries(o(r.lock_reasons)).map(([k, v]) => [k, n(v)])),
        lessons: Array.isArray(r.lessons)
          ? r.lessons.map((y) => {
              const l = o(y);
              return {
                lessonId: s(l.lesson_id), title: s(l.title), moduleTitle: s(l.module_title),
                isPreview: l.is_preview === true, unlocked: l.unlocked === true, reason: s(l.reason),
                completedAt: strOrNull(l.completed_at),
              };
            })
          : null,
        accessSource: arr(r.access_source).map(s) as ViewAsCourse["accessSource"],
        validUntil: strOrNull(r.valid_until),
        directGrant: r.direct_grant && typeof r.direct_grant === "object"
          ? (() => {
              const g = o(r.direct_grant);
              return { state: g.state === "expired" ? "expired" : "active", validUntil: strOrNull(g.valid_until), reason: strOrNull(g.reason) } as ViewAsDirectGrant;
            })()
          : null,
      };
    }),
  };
}

/** Everything one member would see. Requires users.view_as; every call is audit-logged. */
export async function fetchViewAs(userId: string, courseId?: string | null): Promise<{ data?: ViewAsData; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.rpc("admin_view_as_member", {
    p_user: userId,
    p_course: courseId ?? null,
  });
  if (error) {
    if (error.code === "42501") return { error: "You do not have permission to view the app as a member." };
    if (error.code === "PGRST202") return { error: "Login as is not switched on yet (migration 0283 is not applied)." };
    return { error: error.message || "Could not load the member view" };
  }
  return { data: mapData((data ?? {}) as J) };
}

/** Extra audit row for an edit made from the Login-as screen: field and old → new. */
export async function logViewAsEdit(userId: string, field: string, oldValue: unknown, newValue: unknown): Promise<void> {
  if (!supabase) return;
  await supabase.rpc("admin_view_as_log_edit", {
    p_user: userId,
    p_field: field,
    p_old: oldValue === undefined ? null : oldValue,
    p_new: newValue === undefined ? null : newValue,
  });
}

/** What the member is told, in their words. */
export function blockCopy(block: ViewAsCourseBlock | null | undefined): string {
  switch (block) {
    case "group": return "Only for a special programme they are not in";
    case "group_expired": return "Their special programme access has ended";
    case "none": return "Restricted — open to no one outside a programme";
    case "level": return "Not open to their level";
    case "tier": return "Not open to their membership";
    case "batch": return "Not open to their batch";
    case "access_expired": return "Their LMS access has ended";
    case "grant_expired": return "Their direct access to this course has ended";
    default: return "";
  }
}

export const ACCESS_SOURCE_LABEL: Record<string, string> = {
  level: "Level",
  membership: "Membership",
  batch: "Batch",
  programme: "Special programme",
  direct: "Direct access",
};

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "No end date";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** "Give access now" (0284): direct access for one member, optionally enrolling them. Server
    checks users.edit_as or learning.write and audit-logs old → new. */
export async function grantCourseAccessNow(input: {
  userId: string; courseId: string; validUntil?: string | null; reason?: string | null; enrol?: boolean;
}): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  // A date picked as YYYY-MM-DD means "through the end of that day" in India.
  const until = input.validUntil ? `${input.validUntil}T23:59:59+05:30` : null;
  const { error } = await supabase.rpc("admin_grant_course_access", {
    p_user: input.userId, p_course: input.courseId, p_valid_until: until,
    p_reason: input.reason?.trim() || null, p_enrol: input.enrol !== false,
  });
  if (error) {
    if (error.code === "42501") return { error: "You do not have permission to give course access." };
    if (error.code === "PGRST202") return { error: "Direct access is not switched on yet (migration 0284 is not applied)." };
    return { error: error.message || "Could not give access" };
  }
  return {};
}

export async function revokeCourseAccessNow(userId: string, courseId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.rpc("admin_revoke_course_access", { p_user: userId, p_course: courseId });
  if (error) return { error: error.code === "42501" ? "You do not have permission to remove course access." : error.message || "Could not remove access" };
  return {};
}
