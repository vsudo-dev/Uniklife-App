/* LMS data layer — same cloud tables as web (courses, modules, lessons, enrollments). */

import { ENROLL_TIMEOUT_MS, enrollResultFromError, withTimeout, type EnrollResult } from "@/lib/lms-enroll";
import { supabase } from "@/lib/supabase";
import { isEmbedOnly, resolveDirect, resolveEmbed } from "@/lib/video-embed";
import {
  audienceAllows,
  describeAudience,
  readAudience,
  type Audience,
  type JourneyKey,
} from "@/lib/uniklife";

export type VideoProvider = "youtube" | "vimeo" | "gdrive" | "mp4" | "url" | "upload" | "secure" | "drive_stream";
export type LessonType = "video" | "article" | "quiz" | "worksheet" | "assignment" | "certificate";
export type CourseStatus = "draft" | "published" | "archived";
export type ResourceKind = "file" | "link" | "download" | "slide";

export type LmsResource = {
  id: string;
  title: string;
  kind: ResourceKind;
  url: string;
  fileName?: string;
  mimeType?: string;
  bytes?: number;
  position: number;
};

export type LmsLesson = {
  id: string;
  moduleId: string;
  title: string;
  type: LessonType;
  description: string;
  durationLabel: string;
  contentUrl: string;
  videoProvider: VideoProvider | null;
  posterUrl: string;
  bodyMd: string;
  isPreview: boolean;
  position: number;
  resources: LmsResource[];
  /**
   * Sequential unlock: the lesson before this one is not finished yet.
   * A locked lesson still carries its title, type, duration and position, but
   * `contentUrl`, `bodyMd` and its resources are empty — the database does not
   * return them, which is what makes this a lock rather than a hidden button.
   */
  locked: boolean;
  lockReason: string | null;
  /** Drip: when the schedule releases it (ISO), null when unscheduled. See 0252. */
  availableAt?: string | null;
  /** Sequential: the lesson that has to be finished first. */
  blockedBy?: string | null;
};

export type LmsModule = {
  id: string;
  courseId: string;
  title: string;
  description: string;
  position: number;
  lessons: LmsLesson[];
};

/**
 * Who a course is for. Mirrors `courseAllowsLevel` on the web and
 * `audience_allows()` in Postgres — three copies of one rule, which is two too
 * many, so keep them in step: the database is the enforcement and these are the
 * visibility. If they disagree a member sees a course they cannot enrol in.
 */
export function courseAllowsLevel(
  course: { id?: string; audience: Audience; audienceTiers?: string[]; audienceBatches?: string[]; audienceGroups?: string[]; audienceNone?: string[] },
  level: JourneyKey | null | undefined,
  /** The member's membership + batch (+ unexpired programme ids). null = not known yet, which never blocks. */
  membership?: { tierKey: string; batchId: string | null; groupIds?: string[]; grantedCourseIds?: string[] } | null,
): boolean {
  // Migration 0284: a direct, unexpired per-member grant for this course always passes.
  if (course.id && membership?.grantedCourseIds?.includes(course.id)) return true;
  // Migration 0282: access = (level AND membership AND batch) OR (in a selected special programme).
  if (membership && course.audienceGroups?.length && membership.groupIds?.some((g) => course.audienceGroups!.includes(g))) return true;
  if (course.audienceNone?.length) return !membership; // a rule is "No one": only programme members (unknown never blocks)
  if (!audienceAllows(course.audience, level)) return false;
  if (!membership) return true;
  if (course.audienceTiers?.length && !course.audienceTiers.includes(membership.tierKey)) return false;
  if (course.audienceBatches?.length && (!membership.batchId || !course.audienceBatches.includes(membership.batchId))) return false;
  return true;
}

/** Human label for a course’s audience — for badges and locked copy. */
export function courseAudienceLabel(
  course: { audience: Audience; audienceTiers?: string[]; audienceBatches?: string[]; audienceGroups?: string[]; audienceNone?: string[] },
  /** Optional display names: tier key -> name, batch id -> code, group id -> name. */
  names?: { tiers?: Record<string, string>; batches?: Record<string, string>; groups?: Record<string, string> },
): string {
  const pretty = (k: string) => k.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const groups = course.audienceGroups ?? [];
  const groupText = groups.length
    ? names?.groups
      ? `${groups.map((g) => names.groups![g] ?? "…").join(" or ")} programme members`
      : "special programme members"
    : "";
  // A rule set to "No one" (0282): only the programme grants access.
  if (course.audienceNone?.length) return groupText ? `Only ${groupText}` : "No one";
  // "Everyone" only when nothing narrows it; batch codes already read like "BOSS 19 …", so no "batch" suffix.
  const narrowed = !!(course.audienceTiers?.length || course.audienceBatches?.length);
  const parts = course.audience.all !== false && narrowed ? [] : [describeAudience(course.audience)];
  if (course.audienceTiers?.length) parts.push(`${course.audienceTiers.map((t) => names?.tiers?.[t] ?? pretty(t)).join(" / ")} membership`);
  if (course.audienceBatches?.length)
    parts.push(names?.batches ? `members in ${course.audienceBatches.map((b) => names.batches![b] ?? "…").join(" or ")}` : "selected batches");
  const left = parts.join(" · ");
  return groupText ? `${left}, or ${groupText}` : left;
}

export type LmsCourseShell = {
  id: string;
  slug: string;
  title: string;
  mentorName: string;
  description: string;
  duration: string;
  level: string;
  category: string;
  price: number;
  isFree: boolean;
  /** Finish a lesson to open the next. Off by default. See migration 0236. */
  sequentialUnlock: boolean;
  /** Drip v2 (0258): self-paced (drip from enrolment) or a cohort (drip from cohortStartAt). */
  releaseMode: "self_paced" | "cohort";
  /** Cohort courses: when the course starts for everyone (ISO). Null = no start gate. */
  cohortStartAt: string | null;
  /** A chapter opens only when the previous chapter's lessons are complete. */
  chapterSequential: boolean;
  /** Percent of a video a learner must watch before it can be completed (0 = none). */
  minWatchPct: number;
  /** Minimum plan to enrol: free (anyone), pro (Pro & Max), max (Max only). */
  audience: Audience;
  /** Extra limit on top of the level: only these memberships (empty = any). Migration 0276. */
  audienceTiers: string[];
  /** Special programmes (0280): non-empty = only members of these access groups see it. */
  audienceGroups: string[];
  /** Explicit "No one" per rule ('level' | 'tier' | 'batch'), 0282. Non-empty = only programme members. */
  audienceNone: string[];
  /** Extra limit: only these batches, by id (empty = any). */
  audienceBatches: string[];
  learnerCount: number;
  coverUrl: string;
  status: CourseStatus;
  authorId: string | null;
  learnPoints?: string[];
  instructorTitle?: string;
  instructorBio?: string;
  instructorAvatarUrl?: string;
};

export type LmsCourse = LmsCourseShell & {
  modules: LmsModule[];
  resources: LmsResource[];
};

export type LearningLeaderEntry = {
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  points: number;
  streak: number;
  lessonsCompleted: number;
  coursesCompleted: number;
  rank: number;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

/**
 * Learning's accent — which is the brand accent, because there is only one.
 *
 * This used to be teal, and half of it still was: solid and mid had been moved to
 * the navy while soft, text and border kept the mint fill, the teal label and the
 * pale green hairline. Every value here is now a colour that already exists in
 * lib/theme.ts, so Learning cannot drift from the rest of the app again.
 */
/** @deprecated Use theme `colors.blue` / `colors.blueSoft` / `colors.border`. */
export const LEARN = {
  solid: "#14406E",
  soft: "#E7EDF6",
  mid: "#14406E",
  text: "#14406E",
  border: "#DDE3EC",
};

export function detectVideoProvider(url: string): VideoProvider {
  const u = url.toLowerCase();
  if (u.startsWith("drive://")) return "drive_stream";
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  if (u.includes("vimeo.com")) return "vimeo";
  if (u.includes("drive.google.com") || u.includes("docs.google.com")) return "gdrive";
  if (/\.mp4($|\?)|\.webm($|\?)|\.m3u8($|\?)/i.test(u)) return "mp4";
  return "url";
}

export function resolvePlayback(
  url: string,
  provider: VideoProvider | null,
): { mode: "iframe" | "video" | "link"; src: string } {
  if (!url) return { mode: "link", src: "" };
  const p = provider || detectVideoProvider(url);

  // Encrypted lesson: played natively; the real stream URL comes from the server.
  if (p === "secure" || p === "drive_stream") return { mode: "video", src: url };

  // Recognised by what the link IS, whatever provider was picked: Google Drive, Loom,
  // Wistia, Dailymotion, … are player pages (the WebView embeds them); a Dropbox share
  // link is rewritten to the file itself.
  const direct = resolveDirect(url);
  if (direct) return { mode: "video", src: direct };
  const embed = resolveEmbed(url);
  if (embed && isEmbedOnly(embed)) return { mode: "iframe", src: embed.src };
  if (embed && p !== "mp4" && p !== "upload") return { mode: "iframe", src: embed.src };

  if (p === "youtube") {
    const id =
      url.match(/(?:youtu\.be\/|v=|embed\/)([a-zA-Z0-9_-]{6,})/)?.[1] ||
      url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,})/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://www.youtube.com/embed/${id}?rel=0&playsinline=1` : url,
    };
  }
  if (p === "vimeo") {
    const id = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://player.vimeo.com/video/${id}` : url,
    };
  }
  if (p === "gdrive") {
    const id = url.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || url.match(/id=([a-zA-Z0-9_-]+)/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://drive.google.com/file/d/${id}/preview` : url,
    };
  }
  if (p === "mp4" || p === "upload") {
    return { mode: "video", src: url };
  }
  if (/\.m3u8($|\?)/i.test(url) || /\.mp4($|\?)/i.test(url)) {
    return { mode: "video", src: url };
  }
  return { mode: "iframe", src: url };
}

function mapResource(r: Record<string, unknown>): LmsResource {
  return {
    id: s(r.id),
    title: s(r.title),
    kind: (s(r.kind, "file") as ResourceKind) || "file",
    url: s(r.url),
    fileName: s(r.file_name) || undefined,
    mimeType: s(r.mime_type) || undefined,
    bytes: n(r.bytes) || undefined,
    position: n(r.position),
  };
}

function mapLesson(r: Record<string, unknown>, resources: LmsResource[] = []): LmsLesson {
  return {
    id: s(r.id),
    moduleId: s(r.module_id),
    title: s(r.title),
    type: (s(r.type, "video") as LessonType) || "video",
    description: s(r.description),
    durationLabel: s(r.duration_label) || s(r.meta),
    contentUrl: s(r.content_url),
    videoProvider: (s(r.video_provider) as VideoProvider) || null,
    posterUrl: s(r.poster_url),
    bodyMd: s(r.body_md),
    isPreview: r.is_preview === true,
    position: n(r.position),
    resources: resources.sort((a, b) => a.position - b.position),
    // Mapped from a row the database returned, so by definition readable.
    locked: false,
    lockReason: null,
  };
}

function mapCourseShell(r: Record<string, unknown>): LmsCourseShell {
  return {
    id: s(r.id),
    slug: s(r.slug),
    title: s(r.title),
    mentorName: s(r.mentor_name, "Instructor"),
    description: s(r.description),
    duration: s(r.duration),
    level: s(r.level, "All levels"),
    category: s(r.category),
    price: n(r.price),
    isFree: r.is_free === true || n(r.price) === 0,
    sequentialUnlock: r.sequential_unlock === true,
    releaseMode: r.release_mode === "cohort" ? "cohort" : "self_paced",
    cohortStartAt: s(r.cohort_start_at) || null,
    chapterSequential: r.chapter_sequential === true,
    minWatchPct: Math.max(0, Math.min(100, n(r.min_watch_pct))),
    audience: readAudience(r),
    audienceTiers: Array.isArray(r.audience_tiers) ? (r.audience_tiers as unknown[]).map(String) : [],
    audienceGroups: Array.isArray(r.audience_groups) ? (r.audience_groups as unknown[]).map(String) : [],
    audienceNone: Array.isArray(r.audience_none) ? (r.audience_none as unknown[]).map(String) : [],
    audienceBatches: Array.isArray(r.audience_batches) ? (r.audience_batches as unknown[]).map(String) : [],
    learnerCount: n(r.learner_count),
    coverUrl: s(r.cover_url),
    status: (s(r.status, "draft") as CourseStatus) || "draft",
    authorId: s(r.author_id) || null,
    learnPoints: Array.isArray(r.learn_points) ? (r.learn_points as string[]) : [],
    instructorTitle: s(r.instructor_title),
    instructorBio: s(r.instructor_bio),
    instructorAvatarUrl: s(r.instructor_avatar_url),
  };
}

export async function fetchPublishedCourses(): Promise<LmsCourseShell[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("courses")
    .select("*")
    .is("deleted_at", null)
    .eq("status", "published")
    .order("created_at", { ascending: false }).limit(300);
  if (error || !data) {
    // Fallback keeps the published filter — never leak draft/archived courses.
    const { data: plain } = await supabase
      .from("courses")
      .select("*")
      .is("deleted_at", null)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(40);
    return (plain ?? []).map((r) => mapCourseShell(r as Record<string, unknown>));
  }
  return data.map((r) => mapCourseShell(r as Record<string, unknown>));
}

export async function fetchCourseBySlug(slug: string): Promise<LmsCourse | null> {
  if (!supabase || !slug) return null;
  const { data: course, error } = await supabase
    .from("courses")
    .select("*")
    .is("deleted_at", null)
    .eq("slug", slug)
    .maybeSingle();
  if (error || !course) {
    // Try id match
    if (/^[0-9a-f-]{36}$/i.test(slug)) return fetchCourseById(slug);
    return null;
  }
  return fetchCourseTree(String(course.id), course as Record<string, unknown>);
}

export async function fetchCourseById(id: string): Promise<LmsCourse | null> {
  if (!supabase) return null;
  const { data: course, error } = await supabase.from("courses")
      .select("*")
      .is("deleted_at", null).eq("id", id).maybeSingle();
  if (error || !course) return null;
  return fetchCourseTree(id, course as Record<string, unknown>);
}

async function fetchCourseTree(
  courseId: string,
  courseRow: Record<string, unknown>,
): Promise<LmsCourse> {
  const sb = supabase!;
  const [mods, cRes] = await Promise.all([
    sb.from("course_modules").select("*").eq("course_id", courseId).order("position"),
    sb.from("course_resources").select("*").eq("course_id", courseId).order("position"),
  ]);

  const modules = mods.data ?? [];
  const modIds = modules.map((m) => String(m.id));
  let lessons: Record<string, unknown>[] = [];
  if (modIds.length) {
    const { data } = await sb.from("lessons").select("*").in("module_id", modIds).order("position");
    lessons = (data as Record<string, unknown>[]) ?? [];
  }
  const lessonIds = lessons.map((l) => s(l.id));
  let resources: Record<string, unknown>[] = [];
  if (lessonIds.length) {
    const { data } = await sb
      .from("lesson_resources")
      .select("*")
      .in("lesson_id", lessonIds)
      .order("position");
    resources = (data as Record<string, unknown>[]) ?? [];
  }

  const resByLesson = new Map<string, LmsResource[]>();
  for (const r of resources) {
    const lid = s(r.lesson_id);
    const list = resByLesson.get(lid) ?? [];
    list.push(mapResource(r));
    resByLesson.set(lid, list);
  }

  /*
    The curriculum comes from `course_curriculum`, not from the rows above.

    With sequential unlock on, the `lessons` read policy returns only the
    lessons this learner has reached, so building the list from it alone would
    make the rest of the course disappear rather than appear locked. Structure
    and lock state come from the function (it answers for every lesson and
    carries no content); content is merged in from the rows the database was
    willing to return. A lesson the function lists but the table withheld is
    exactly a locked one. Mirrors the web path in frontend/src/lib/lms.ts.
  */
  const { data: curriculumRows } = await sb.rpc("course_curriculum", { p_course: courseId });
  const byId = new Map(lessons.map((l) => [s(l.id), l]));

  const lessonsByMod = new Map<string, LmsLesson[]>();
  const pushLesson = (mid: string, lesson: LmsLesson) => {
    const list = lessonsByMod.get(mid) ?? [];
    list.push(lesson);
    lessonsByMod.set(mid, list);
  };

  if (Array.isArray(curriculumRows) && curriculumRows.length) {
    for (const raw of curriculumRows as Record<string, unknown>[]) {
      const id = s(raw.lesson_id);
      const mid = s(raw.module_id);
      const full = byId.get(id);
      if (full && raw.unlocked === true) {
        pushLesson(mid, { ...mapLesson(full, resByLesson.get(id) ?? []), locked: false, lockReason: null, availableAt: s(raw.available_at) || null });
        continue;
      }
      pushLesson(mid, {
        id,
        moduleId: mid,
        title: s(raw.lesson_title),
        type: (s(raw.lesson_type) || "video") as LessonType,
        description: "",
        durationLabel: s(raw.duration_label),
        contentUrl: "",
        videoProvider: null,
        posterUrl: "",
        bodyMd: "",
        isPreview: raw.is_preview === true,
        position: n(raw.lesson_position),
        resources: [],
        locked: true,
        lockReason: s(raw.lock_reason) || "Locked",
        availableAt: s(raw.available_at) || null,
        blockedBy: s(raw.blocked_by) || null,
      });
    }
  } else {
    for (const l of lessons) {
      pushLesson(s(l.module_id), {
        ...mapLesson(l, resByLesson.get(s(l.id)) ?? []),
        locked: false,
        lockReason: null,
      });
    }
  }

  return {
    ...mapCourseShell(courseRow),
    modules: modules.map((m) => ({
      id: s(m.id),
      courseId,
      title: s(m.title),
      description: s((m as Record<string, unknown>).description),
      position: n(m.position),
      lessons: (lessonsByMod.get(s(m.id)) ?? []).sort((a, b) => a.position - b.position),
    })),
    resources: (cRes.data ?? []).map((r) => mapResource(r as Record<string, unknown>)),
  };
}

export async function fetchUserEnrollments(userId: string): Promise<string[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase.from("enrollments").select("course_id").eq("user_id", userId);
  return (data ?? []).map((r) => String(r.course_id));
}

export async function fetchCompletedLessonIds(userId: string): Promise<string[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase.from("lesson_progress").select("lesson_id").eq("user_id", userId);
  return (data ?? []).map((r) => String(r.lesson_id));
}

/* ============================== wishlist ================================== */
/* Course wishlist reuses the universal `saved_entities` table (RLS: own rows) —
   same store the web LMS uses, so saves sync across web + app. */

export async function fetchWishlistCourseIds(userId: string): Promise<string[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase
    .from("saved_entities")
    .select("entity_id")
    .eq("user_id", userId)
    .eq("entity_type", "course");
  return (data ?? []).map((r) => String(r.entity_id));
}

async function isCourseWishlisted(userId: string, courseId: string): Promise<boolean> {
  if (!supabase || !userId || !courseId) return false;
  const { data } = await supabase
    .from("saved_entities")
    .select("entity_id")
    .eq("user_id", userId)
    .eq("entity_type", "course")
    .eq("entity_id", courseId)
    .maybeSingle();
  return !!data;
}

/** Toggle wishlist membership; returns the new saved state. */
export async function toggleCourseWishlist(userId: string, courseId: string): Promise<boolean> {
  if (!supabase || !userId || !courseId) return false;
  const saved = await isCourseWishlisted(userId, courseId);
  if (saved) {
    await supabase
      .from("saved_entities")
      .delete()
      .eq("user_id", userId)
      .eq("entity_type", "course")
      .eq("entity_id", courseId);
    return false;
  }
  await supabase
    .from("saved_entities")
    .insert({ user_id: userId, entity_type: "course", entity_id: courseId });
  return true;
}

/* ============================ certificates =============================== */

export type LmsCertificate = {
  id: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  coverUrl: string;
  verifyCode: string;
  issuedAt: string;
};

export async function fetchMyCertificates(userId: string): Promise<LmsCertificate[]> {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from("certificates")
    .select("id, course_id, verify_code, issued_at, courses(title, slug, cover_url)")
    .eq("user_id", userId)
    .order("issued_at", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => {
    const c = ((r as Record<string, unknown>).courses ?? {}) as Record<string, unknown>;
    return {
      id: s(r.id),
      courseId: s(r.course_id),
      courseTitle: s(c.title, "Course"),
      courseSlug: s(c.slug),
      coverUrl: s(c.cover_url),
      verifyCode: s(r.verify_code),
      issuedAt: s(r.issued_at),
    };
  });
}

/* ========================= authoritative score ========================== */

export type MyLearningScore = {
  points: number;
  streak: number;
  longestStreak: number;
  lessonsCompleted: number;
  coursesCompleted: number;
};

/** DB-derived score (points/streak computed server-side from lesson_views). */
export async function fetchMyLearningScore(userId: string): Promise<MyLearningScore | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from("learning_scores")
    .select("points, streak, longest_streak, lessons_completed, courses_completed")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  return {
    points: n(r.points),
    streak: n(r.streak),
    longestStreak: n(r.longest_streak),
    lessonsCompleted: n(r.lessons_completed),
    coursesCompleted: n(r.courses_completed),
  };
}

/* ======================== per-course progress =========================== */

export type CourseProgress = { pct: number; completed: number; total: number };

/**
 * Progress map for a set of courses, DB-derived (the web computes this from
 * localStorage; the app has no localStorage, so we count completed lessons
 * per course from `lesson_progress`). Bounded to the passed course IDs
 * (normally the user's enrollments), so it's a few small queries.
 */
export async function fetchCoursesProgress(
  userId: string,
  courseIds: string[],
): Promise<Record<string, CourseProgress>> {
  const out: Record<string, CourseProgress> = {};
  if (!supabase || !userId || !courseIds.length) return out;

  const { data: mods } = await supabase
    .from("course_modules")
    .select("id, course_id")
    .in("course_id", courseIds);
  const moduleToCourse = new Map<string, string>();
  const moduleIds: string[] = [];
  for (const m of mods ?? []) {
    moduleToCourse.set(String(m.id), String(m.course_id));
    moduleIds.push(String(m.id));
  }

  const totals: Record<string, number> = {};
  const lessonToCourse = new Map<string, string>();
  if (moduleIds.length) {
    const { data: lessons } = await supabase
      .from("lessons")
      .select("id, module_id")
      .in("module_id", moduleIds);
    for (const l of lessons ?? []) {
      const courseId = moduleToCourse.get(String(l.module_id));
      if (!courseId) continue;
      lessonToCourse.set(String(l.id), courseId);
      totals[courseId] = (totals[courseId] ?? 0) + 1;
    }
  }

  const completedCounts: Record<string, number> = {};
  const { data: prog } = await supabase
    .from("lesson_progress")
    .select("lesson_id")
    .eq("user_id", userId);
  for (const p of prog ?? []) {
    const courseId = lessonToCourse.get(String(p.lesson_id));
    if (!courseId) continue;
    completedCounts[courseId] = (completedCounts[courseId] ?? 0) + 1;
  }

  for (const id of courseIds) {
    const total = totals[id] ?? 0;
    const completed = Math.min(completedCounts[id] ?? 0, total || Infinity);
    out[id] = { total, completed, pct: total > 0 ? Math.round((completed / total) * 100) : 0 };
  }
  return out;
}

/**
 * Enrol the member in a course. Idempotent: an existing enrolment is success.
 *
 * Checks for the row first because the level and paid gates are BEFORE INSERT
 * triggers that fire even when the row already exists; then a plain insert, so
 * no UPDATE is ever attempted. Never throws and never hangs past
 * ENROLL_TIMEOUT_MS, so a caller's "Enrolling…" flag always clears.
 */
export async function enrollInCourseResult(userId: string, courseId: string): Promise<EnrollResult> {
  if (!supabase || !userId || !courseId) return { ok: false, error: "Sign in to enrol." };
  const sb = supabase;
  const timedOut = { data: null, error: { code: "timeout", message: "" } };
  try {
    const existing = await withTimeout(
      sb.from("enrollments").select("course_id").eq("user_id", userId).eq("course_id", courseId).maybeSingle(),
      ENROLL_TIMEOUT_MS,
      timedOut,
    );
    if (existing.data) return { ok: true, already: true };
    const { error } = await withTimeout(
      sb.from("enrollments").insert({ user_id: userId, course_id: courseId }),
      ENROLL_TIMEOUT_MS,
      timedOut,
    );
    return enrollResultFromError(error);
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.message ? e.message : "Could not enrol. Try again in a moment." };
  }
}

export async function enrollInCourse(userId: string, courseId: string): Promise<boolean> {
  return (await enrollInCourseResult(userId, courseId)).ok;
}

export async function markLessonComplete(userId: string, lessonId: string): Promise<boolean> {
  if (!supabase || !userId || !lessonId) return false;
  const { error } = await supabase.from("lesson_progress").upsert({
    user_id: userId,
    lesson_id: lessonId,
    completed_at: new Date().toISOString(),
  });
  return !error;
}

export async function recordLessonView(input: {
  userId?: string | null;
  lessonId: string;
  courseId?: string | null;
  watchedSeconds?: number;
  completed?: boolean;
}): Promise<boolean> {
  if (!supabase || !input.lessonId) return false;
  const row = {
    lesson_id: input.lessonId,
    course_id: input.courseId || null,
    user_id: input.userId || null,
    watched_seconds: Math.max(0, Math.floor(input.watchedSeconds ?? 0)),
    completed: input.completed === true,
    updated_at: new Date().toISOString(),
  };
  try {
    if (input.userId) {
      const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { data: existing } = await supabase
        .from("lesson_views")
        .select("id, watched_seconds, completed")
        .eq("user_id", input.userId)
        .eq("lesson_id", input.lessonId)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        const prev = Number(existing.watched_seconds) || 0;
        const { error } = await supabase
          .from("lesson_views")
          .update({
            watched_seconds: Math.max(prev, row.watched_seconds),
            // Never un-complete (web fixed the same bug): a later partial flush
            // used to write false over an earlier true.
            completed: row.completed || existing.completed === true,
            updated_at: row.updated_at,
          })
          .eq("id", existing.id);
        return !error;
      }
    }
    const { error } = await supabase.from("lesson_views").insert(row);
    return !error;
  } catch {
    return false;
  }
}

export async function fetchLearningLeaderboard(limit = 20): Promise<LearningLeaderEntry[]> {
  if (!supabase) return [];
  let data: Record<string, unknown>[] | null = null;
  const embedded = await supabase
    .from("learning_scores")
    .select(
      "user_id, points, streak, lessons_completed, courses_completed, profiles(id, name, handle, avatar_url)",
    )
    .order("points", { ascending: false })
    .limit(limit);
  if (!embedded.error && embedded.data) {
    data = embedded.data as Record<string, unknown>[];
  } else {
    const plain = await supabase
      .from("learning_scores")
      .select("user_id, points, streak, lessons_completed, courses_completed")
      .order("points", { ascending: false })
      .limit(limit);
    if (plain.error || !plain.data) return [];
    data = plain.data as Record<string, unknown>[];
    const ids = data.map((r) => String(r.user_id));
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, name, handle, avatar_url")
        .in("id", ids);
      const byId = new Map((profs ?? []).map((p) => [String(p.id), p]));
      data = data.map((r) => ({
        ...r,
        profiles: byId.get(String(r.user_id)) ?? null,
      }));
    }
  }
  return data.map((r, i) => {
    const p = r.profiles as
      | { id?: string; name?: string; handle?: string; avatar_url?: string }
      | { id?: string; name?: string; handle?: string; avatar_url?: string }[]
      | null;
    const prof = Array.isArray(p) ? p[0] : p;
    return {
      userId: String(r.user_id),
      name: s(prof?.name, "Learner"),
      handle: s(prof?.handle),
      avatarUrl: s(prof?.avatar_url),
      points: n(r.points),
      streak: n(r.streak),
      lessonsCompleted: n(r.lessons_completed),
      coursesCompleted: n(r.courses_completed),
      rank: i + 1,
    };
  });
}

export function lessonTypeIcon(
  type: LessonType,
): "play-circle-outline" | "document-text-outline" | "help-circle-outline" | "clipboard-outline" | "create-outline" | "ribbon-outline" {
  switch (type) {
    case "article":
      return "document-text-outline";
    case "quiz":
      return "help-circle-outline";
    case "worksheet":
      return "clipboard-outline";
    case "assignment":
      return "create-outline";
    case "certificate":
      return "ribbon-outline";
    default:
      return "play-circle-outline";
  }
}

export function formatPrice(c: Pick<LmsCourseShell, "isFree" | "price">): string {
  if (c.isFree || !c.price) return "Bonus";
  return `₹${c.price.toLocaleString("en-IN")}`;
}

/**
 * What a locked lesson says, in words a learner can act on — the same copy on
 * web and mobile (mirrored in mobile/lib/lms.ts and frontend/src/lib/lms.ts).
 *
 *   not enrolled         "Enroll to unlock"
 *   drip schedule        "Opens in 3 days · Sat, 12 Oct"   (0252)
 *   sequential           "Finish “Intro to pricing” first" (0236)
 */
export function lessonLockCopy(
  lesson: Pick<LmsLesson, "locked" | "lockReason" | "availableAt" | "blockedBy" | "isPreview">,
  opts: {
    enrolled: boolean;
    lessons?: Pick<LmsLesson, "id" | "title">[];
    /** Chapters with their lesson ids, to name the chapter a lesson waits on (0258). */
    modules?: { title: string; lessons: { id: string }[] }[];
    /** Cohort start (course.cohortStartAt when releaseMode is "cohort"). */
    cohortStartAt?: string | null;
    now?: Date;
  },
): { label: string; kind: "enroll" | "scheduled" | "sequence" | "other" } | null {
  if (!opts.enrolled && !lesson.isPreview) return { label: "Enrol to unlock", kind: "enroll" };
  if (!lesson.locked) return null;
  if (lesson.lockReason === "scheduled" && lesson.availableAt) {
    if (cohortNotStarted(opts.cohortStartAt, opts.now)) {
      return { label: `Starts ${releaseLabel(lesson.availableAt, opts.now)}`, kind: "scheduled" };
    }
    return { label: `Opens ${releaseLabel(lesson.availableAt, opts.now)}`, kind: "scheduled" };
  }
  if (lesson.lockReason === "finish the previous chapter") {
    const mod = lesson.blockedBy
      ? opts.modules?.find((m) => m.lessons.some((l) => l.id === lesson.blockedBy))
      : undefined;
    return {
      label: mod?.title ? `Finish “${mod.title}” first` : "Finish the previous chapter first",
      kind: "sequence",
    };
  }
  if (lesson.blockedBy) {
    const prev = opts.lessons?.find((l) => l.id === lesson.blockedBy);
    return { label: prev ? `Finish “${prev.title}” first` : "Finish the previous lesson first", kind: "sequence" };
  }
  const r = lesson.lockReason || "Locked";
  return { label: r.charAt(0).toUpperCase() + r.slice(1), kind: "other" };
}

/** True when a cohort start date is set and still in the future (0258). */
export function cohortNotStarted(cohortStartAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!cohortStartAt) return false;
  const at = new Date(cohortStartAt).getTime();
  return !Number.isNaN(at) && at > now.getTime();
}

/**
 * Minimum-watch rule (0258): may this lesson be marked complete yet?
 * Only video lessons are gated; `watchedRatio` is the furthest point reached (0..1).
 */
export function watchRequirementMet(
  lessonType: string,
  minWatchPct: number | null | undefined,
  watchedRatio: number,
): boolean {
  const pct = Math.max(0, Math.min(100, minWatchPct ?? 0));
  if (lessonType !== "video" || pct <= 0) return true;
  return watchedRatio + 1e-6 >= pct / 100;
}

/** "today at 6:00 PM", "tomorrow", "in 3 days · Sat, 12 Oct", "on 2 Dec". */
export function releaseLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "soon";
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(at) - day(now)) / 86_400_000);
  const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const date = at.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  if (days <= 0) return `today at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  if (days <= 14) return `in ${days} days · ${date}`;
  return `on ${date}`;
}


/**
 * The picture that stands for a lesson wherever one is needed — the lock
 * screen / notification media controls (Android and iOS), the mini player and
 * the lesson list. One rule so they never disagree:
 *
 *   1. the lesson's own poster
 *   2. the course cover
 *   3. a frame from the video itself, where the host publishes one:
 *        Bunny Stream  https://vz-….b-cdn.net/<videoId>/thumbnail.jpg
 *        YouTube       https://img.youtube.com/vi/<id>/hqdefault.jpg
 *
 * Without (3), a lesson with no poster and a course with no cover showed a
 * generic music note on the lock screen. Always https + jpg, which both
 * platforms' media sessions can draw.
 */
export function lessonArtwork(
  contentUrl: string | null | undefined,
  posterUrl?: string | null,
  coverUrl?: string | null,
): string | null {
  const poster = posterUrl?.trim();
  if (poster) return poster;
  const cover = coverUrl?.trim();
  if (cover) return cover;
  const url = (contentUrl || "").trim();
  if (!url) return null;
  const yt =
    url.match(/(?:youtu\.be\/|\/v\/|embed\/|watch\?v=|shorts\/|live\/)([a-zA-Z0-9_-]{6,})/)?.[1] ||
    url.match(/[?&]v=([a-zA-Z0-9_-]{6,})/)?.[1];
  if (yt) return `https://img.youtube.com/vi/${yt}/hqdefault.jpg`;
  // Bunny Stream: pull zone host + video GUID (playlist.m3u8, play_720p.mp4, …).
  const bunny = url.match(/^https:\/\/(vz-[a-z0-9-]+\.b-cdn\.net)\/([0-9a-f-]{36})\//i);
  if (bunny) return `https://${bunny[1]}/${bunny[2]}/thumbnail.jpg`;
  return null;
}

/** A published course hidden from the caller by its audience rule (0282): its title, so a shared
    link says "only for selected members" instead of "not found". null = missing / visible / error.
    Mirrors frontend/src/lib/lms.ts. */
export async function fetchRestrictedCourseStub(slug: string): Promise<{ title: string } | null> {
  if (!supabase || !slug) return null;
  const { data, error } = await supabase.rpc("course_restricted_stub", { p_slug: slug });
  if (error || !data) return null;
  const d = data as { title?: string };
  return d.title ? { title: d.title } : null;
}
