/* ---------------------------------------------------------------------------
   LMS data layer — courses, modules (chapters), lessons, resources.
   Admin CRUD + learner reads. No mock curriculum.
--------------------------------------------------------------------------- */

import { ENROLL_TIMEOUT_MS, enrollResultFromError, withTimeout, type EnrollResult } from "@/lib/lms-enroll";
import { isEmbedOnly, resolveDirect, resolveEmbed } from "@/lib/video-embed";
import { supabase } from "@/lib/supabase/client";
import { slugify } from "@/lib/entities";
import { maybeCompressImage } from "@/lib/image-compress";
import {
  audienceAllows,
  describeAudience,
  readAudience,
  writeAudience,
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
   * Sequential unlock: true when the course has the option on and the lesson
   * before this one is not finished yet.
   *
   * A locked lesson still arrives with its title, type, duration and position,
   * so the curriculum reads normally — but `contentUrl`, `bodyMd` and its
   * resources are empty, because the database does not return them. That is
   * the lock: not a disabled button over content the client already holds.
   */
  locked: boolean;
  /** Why, in words a learner can act on. Null when open. */
  lockReason: string | null;
  /** Drip: when the schedule releases it (ISO), null when unscheduled. See 0252. */
  availableAt?: string | null;
  /** Drip settings as authored (admin only reads these; learners get availableAt). */
  dripDays?: number | null;
  dripAt?: string | null;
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
  /** Drip: opens this many days after enrolment (0252). Null = no delay. */
  dripDays?: number | null;
  /** Drip: opens at this moment for everyone (ISO). Null = no date. */
  dripAt?: string | null;
};

/**
 * Who a course is for.
 *
 * Replaced the free/pro/max minimum-plan ladder in 0195. A course is either
 * open to everyone or open to an explicit set of member levels — exact
 * membership, not a minimum, so a course written for SIP does not silently
 * also reach VKM. `audienceAllows` here is the same rule `audience_allows()`
 * enforces in Postgres on enrolment.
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

/** Human label for a course's audience — for badges and admin copy. */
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

export type LmsCourse = {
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
  /**
   * Finish a lesson to open the next one. Off by default, and off for every
   * course that existed before it was added — turning it on changes the order
   * people may work through the course, not what they may enrol in.
   */
  sequentialUnlock: boolean;
  /** Drip v2 (0258): self-paced (drip from enrolment) or a cohort (drip from cohortStartAt). */
  releaseMode: "self_paced" | "cohort";
  /** Cohort courses: when the course starts for everyone (ISO). Null = no start gate. */
  cohortStartAt: string | null;
  /** A chapter opens only when the previous chapter's lessons are complete. */
  chapterSequential: boolean;
  /** Percent of a video a learner must watch before it can be completed (0 = none). */
  minWatchPct: number;
  /** Who may enrol: everyone, or an explicit set of member levels. */
  audience: Audience;
  /** Extra limit on top of the level: only these memberships (empty = any). Migration 0276. */
  audienceTiers: string[];
  /** Extra limit: only these batches, by id (empty = any). */
  audienceBatches: string[];
  /** Special programme (0280): only members of these access groups (empty = ordinary course). */
  audienceGroups: string[];
  /** Explicit "No one" per rule ('level' | 'tier' | 'batch'), 0282. Non-empty = only programme members. */
  audienceNone: string[];
  /** What this course used to charge for before subscriptions went. History only. */
  legacyMinPlan: string | null;
  learnerCount: number;
  coverUrl: string;
  status: CourseStatus;
  authorId: string | null;
  /* Tutor-style course "marketing" metadata (Phase 1). */
  learnPoints: string[];
  requirements: string[];
  targetAudience: string[];
  instructorTitle: string;
  instructorBio: string;
  instructorAvatarUrl: string;
  modules: LmsModule[];
  resources: LmsResource[];
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
/* Postgres text[] → clean string list (drops blanks). */
const sa = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean) : [];

export const VIDEO_PROVIDERS: {
  id: VideoProvider;
  label: string;
  hint: string;
}[] = [
  { id: "youtube", label: "YouTube", hint: "youtube.com or youtu.be link" },
  { id: "vimeo", label: "Vimeo", hint: "vimeo.com video URL" },
  { id: "gdrive", label: "Google Drive", hint: "Drive share link (anyone with link)" },
  { id: "mp4", label: "MP4 URL", hint: "Direct .mp4 / .webm link" },
  { id: "url", label: "Embed / HLS URL", hint: "Any stream or embed URL" },
  { id: "upload", label: "Uploaded video", hint: "File in course-content storage" },
  {
    id: "secure",
    label: "Secure video",
    hint: "Encrypted, enrolled members only — no public link (see Video Source panel)",
  },
  {
    id: "drive_stream",
    label: "Google Drive (streamed)",
    hint: "Plays from your Drive in our own player, cached at the edge — pick it with Pick from Google Drive",
  },
];

/** Lessons using provider "secure" store this marker as their content URL, so every
 *  "does this lesson have a video" check stays true. The real stream is requested by
 *  lesson id from the lesson-stream function — there is no URL to copy. */
export const secureContentUrl = (lessonId: string) => `secure:${lessonId}`;

/** Detect provider from a pasted URL. */
export function detectVideoProvider(url: string): VideoProvider {
  if (!url) return "url";
  const u = url.trim().toLowerCase();
  if (u.startsWith("drive://")) return "drive_stream";
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  if (u.includes("vimeo.com")) return "vimeo";
  if (u.includes("drive.google.com") || u.includes("docs.google.com")) return "gdrive";
  if (
    /\.(mp4|webm|m3u8|mov|m4v|ogg)($|\?)/i.test(u) ||
    u.includes("/storage/") ||
    u.includes(".r2.dev") ||
    u.includes(".cloudflarestream.com")
  ) {
    return "mp4";
  }
  return "url";
}

/** Convert share URLs to embeddable sources. */
export function resolvePlayback(url: string, provider: VideoProvider | null): {
  mode: "iframe" | "video" | "link";
  src: string;
} {
  if (!url) return { mode: "link", src: "" };
  const raw = url.trim();
  const p = provider || detectVideoProvider(raw);

  // Nothing public to embed or link to: both are requested by lesson id at play time.
  if (p === "secure" || p === "drive_stream") return { mode: "link", src: "" };

  /* Recognised by what the link IS, whatever provider the editor picked: a Drive,
     Loom, Wistia, Dailymotion, … link is a player page, never a file. (These all
     resolve through one module so the player, the admin preview and the site's CSP
     agree on what is supported.) */
  const direct = resolveDirect(raw);
  if (direct) return { mode: "video", src: direct };
  const embed = resolveEmbed(raw);
  if (embed && isEmbedOnly(embed)) return { mode: "iframe", src: embed.src };
  if (embed && p !== "mp4" && p !== "upload") return { mode: "iframe", src: embed.src };

  if (p === "youtube") {
    const id =
      raw.match(/(?:youtu\.be\/|v\/|embed\/|watch\?v=|shorts\/|live\/)([a-zA-Z0-9_-]{6,})/)?.[1] ||
      raw.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://www.youtube.com/embed/${id}?rel=0&autoplay=0` : raw,
    };
  }
  if (p === "vimeo") {
    const id = raw.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://player.vimeo.com/video/${id}` : raw,
    };
  }
  if (p === "gdrive") {
    const id =
      raw.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1] ||
      raw.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ||
      raw.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://drive.google.com/file/d/${id}/preview` : raw,
    };
  }
  if (p === "mp4" || p === "upload") {
    return { mode: "video", src: raw };
  }
  // Loom embed
  if (raw.includes("loom.com/share/")) {
    const id = raw.match(/loom\.com\/share\/([a-zA-Z0-9]+)/)?.[1];
    if (id) return { mode: "iframe", src: `https://www.loom.com/embed/${id}` };
  }
  // HLS / generic direct video stream — try video tag first
  if (/\.(mp4|m3u8|webm|mov|ogg)($|\?)/i.test(raw)) {
    return { mode: "video", src: raw };
  }
  return { mode: "iframe", src: raw };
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
    // A lesson mapped straight from a row the database returned is, by
    // definition, one this reader is allowed to open. `fetchCourseTree`
    // overrides this for the ones it has to synthesise as locked.
    locked: false,
    lockReason: null,
    dripDays: r.drip_days == null ? null : n(r.drip_days),
    dripAt: s(r.drip_at) || null,
  };
}

/* --------------------------------- reads --------------------------------- */

export async function fetchPublishedCourses(): Promise<
  Omit<LmsCourse, "modules" | "resources">[]
> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("courses")
    .select("*")
    .eq("status", "published")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => mapCourseShell(r as Record<string, unknown>));
}

export async function fetchAllCoursesAdmin(): Promise<
  Omit<LmsCourse, "modules" | "resources">[]
> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("courses")
    .select("*")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => mapCourseShell(r as Record<string, unknown>));
}

export function mapCourseShell(r: Record<string, unknown>): Omit<LmsCourse, "modules" | "resources"> {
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
    audienceBatches: Array.isArray(r.audience_batches) ? (r.audience_batches as unknown[]).map(String) : [],
    audienceGroups: Array.isArray(r.audience_groups) ? (r.audience_groups as unknown[]).map(String) : [],
    audienceNone: Array.isArray(r.audience_none) ? (r.audience_none as unknown[]).map(String) : [],
    legacyMinPlan: s(r.legacy_min_plan) || null,
    learnerCount: n(r.learner_count),
    coverUrl: s(r.cover_url),
    status: (s(r.status, "draft") as CourseStatus) || "draft",
    authorId: s(r.author_id) || null,
    learnPoints: sa(r.learn_points),
    requirements: sa(r.requirements),
    targetAudience: sa(r.target_audience),
    instructorTitle: s(r.instructor_title),
    instructorBio: s(r.instructor_bio),
    instructorAvatarUrl: s(r.instructor_avatar_url),
  };
}

export async function fetchCourseBySlug(slug: string): Promise<LmsCourse | null> {
  if (!supabase) return null;
  const { data: course, error } = await supabase
    .from("courses")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !course) return null;
  return fetchCourseTree(String(course.id), course as Record<string, unknown>);
}

export async function fetchCourseById(id: string): Promise<LmsCourse | null> {
  if (!supabase) return null;
  const { data: course, error } = await supabase.from("courses").select("*").eq("id", id).maybeSingle();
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
    const { data } = await sb
      .from("lessons")
      .select("*")
      .in("module_id", modIds)
      .order("position");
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
    lessons this learner has reached — so building the tree from it alone would
    make the rest of the course vanish from the page rather than appear locked,
    which is a worse experience than no locking at all.

    So: structure and lock state from the function (it answers for every lesson
    and carries no content), content merged in from the rows the database was
    willing to hand over. A lesson the function lists but the table withheld is
    exactly a locked one, and it renders with its title and a reason.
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
      const unlocked = raw.unlocked === true;

      if (full && unlocked) {
        pushLesson(mid, {
          ...mapLesson(full, resByLesson.get(id) ?? []),
          availableAt: s(raw.available_at) || null,
          locked: false,
          lockReason: null,
        });
        continue;
      }

      // Locked: everything the learner may see, and nothing they may not.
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
    // The function returned nothing — an unpublished course being edited, or an
    // older database. Fall back to the rows, all unlocked, as before.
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
      dripDays: (m as Record<string, unknown>).drip_days == null ? null : n((m as Record<string, unknown>).drip_days),
      dripAt: s((m as Record<string, unknown>).drip_at) || null,
    })),
    resources: (cRes.data ?? []).map((r) => mapResource(r as Record<string, unknown>)),
  };
}

export async function fetchUserEnrollments(userId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data } = await supabase.from("enrollments").select("course_id").eq("user_id", userId);
  return (data ?? []).map((r) => String(r.course_id));
}

export async function fetchLessonProgress(userId: string): Promise<Record<string, string[]>> {
  if (!supabase) return {};
  const { data } = await supabase
    .from("lesson_progress")
    .select("lesson_id, lessons(module_id, course_modules(course_id))")
    .eq("user_id", userId);
  // Fallback simple map lesson_id only
  const byCourse: Record<string, string[]> = {};
  if (!data) {
    const { data: flat } = await supabase
      .from("lesson_progress")
      .select("lesson_id")
      .eq("user_id", userId);
    return { _all: (flat ?? []).map((r) => String(r.lesson_id)) };
  }
  for (const row of data) {
    const lid = String((row as { lesson_id: string }).lesson_id);
    byCourse._all = byCourse._all ?? [];
    byCourse._all.push(lid);
  }
  return byCourse;
}

/* --------------------------------- writes -------------------------------- */

export async function createCourse(input: {
  title: string;
  mentorName?: string;
  description?: string;
  level?: string;
  category?: string;
  duration?: string;
  price?: number;
  isFree?: boolean;
  authorId: string;
}): Promise<{ id: string; slug: string } | null> {
  if (!supabase) return null;
  const title = input.title.trim();
  if (!title) return null;
  const slug = `${slugify(title)}-${Date.now().toString(36).slice(-4)}`;
  const { data, error } = await supabase
    .from("courses")
    .insert({
      author_id: input.authorId,
      title,
      slug,
      mentor_name: input.mentorName || null,
      description: input.description || null,
      level: input.level || "All levels",
      category: input.category || null,
      duration: input.duration || null,
      price: input.isFree ? 0 : input.price ?? 0,
      is_free: !!input.isFree || !(input.price && input.price > 0),
      audience_all: true,
      audience_levels: [],
      status: "draft",
    })
    .select("id, slug")
    .single();
  if (error || !data) return null;
  return { id: String(data.id), slug: String(data.slug) };
}

export async function updateCourse(
  id: string,
  patch: Partial<{
    title: string;
    mentorName: string;
    description: string;
    level: string;
    category: string;
    duration: string;
    price: number;
    isFree: boolean;
    sequentialUnlock: boolean;
    releaseMode: "self_paced" | "cohort";
    cohortStartAt: string | null;
    chapterSequential: boolean;
    minWatchPct: number;
    audience: Audience;
    audienceTiers: string[];
    audienceBatches: string[];
    audienceGroups: string[];
    audienceNone: string[];
    status: CourseStatus;
    coverUrl: string;
    learnPoints: string[];
    requirements: string[];
    targetAudience: string[];
    instructorTitle: string;
    instructorBio: string;
    instructorAvatarUrl: string;
  }>,
): Promise<boolean> {
  if (!supabase) return false;
  const fields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title != null) fields.title = patch.title;
  if (patch.mentorName != null) fields.mentor_name = patch.mentorName;
  if (patch.description != null) fields.description = patch.description;
  if (patch.level != null) fields.level = patch.level;
  if (patch.category != null) fields.category = patch.category;
  if (patch.duration != null) fields.duration = patch.duration;
  if (patch.price != null) fields.price = patch.price;
  if (patch.isFree != null) {
    fields.is_free = patch.isFree;
    if (patch.isFree) fields.price = 0;
  }
  if (patch.sequentialUnlock != null) fields.sequential_unlock = patch.sequentialUnlock;
  if (patch.releaseMode != null) fields.release_mode = patch.releaseMode;
  if (patch.cohortStartAt !== undefined) fields.cohort_start_at = patch.cohortStartAt || null;
  if (patch.chapterSequential != null) fields.chapter_sequential = patch.chapterSequential;
  if (patch.minWatchPct != null) {
    fields.min_watch_pct = Math.max(0, Math.min(100, Math.round(patch.minWatchPct)));
  }
  if (patch.audience != null) Object.assign(fields, writeAudience(patch.audience));
  if (patch.audienceTiers != null) fields.audience_tiers = patch.audienceTiers;
  if (patch.audienceBatches != null) fields.audience_batches = patch.audienceBatches;
  if (patch.audienceGroups != null) fields.audience_groups = patch.audienceGroups;
  if (patch.audienceNone != null) fields.audience_none = patch.audienceNone;
  if (patch.status != null) {
    fields.status = patch.status;
    if (patch.status === "published") fields.published_at = new Date().toISOString();
  }
  if (patch.coverUrl != null) fields.cover_url = patch.coverUrl || null;
  // Clean string-list fields (drop blank bullets, trim).
  const cleanList = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
  if (patch.learnPoints != null) fields.learn_points = cleanList(patch.learnPoints);
  if (patch.requirements != null) fields.requirements = cleanList(patch.requirements);
  if (patch.targetAudience != null) fields.target_audience = cleanList(patch.targetAudience);
  if (patch.instructorTitle != null) fields.instructor_title = patch.instructorTitle || null;
  if (patch.instructorBio != null) fields.instructor_bio = patch.instructorBio || null;
  if (patch.instructorAvatarUrl != null) fields.instructor_avatar_url = patch.instructorAvatarUrl || null;
  const { error } = await supabase.from("courses").update(fields).eq("id", id);
  return !error;
}

export async function deleteCourse(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("courses").delete().eq("id", id);
  return !error;
}

export async function addModule(
  courseId: string,
  title: string,
  position: number,
): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("course_modules")
    .insert({ course_id: courseId, title, position })
    .select("id")
    .single();
  return error || !data ? null : String(data.id);
}

export async function updateModule(
  id: string,
  patch: { title?: string; description?: string; position?: number; dripDays?: number | null; dripAt?: string | null },
): Promise<boolean> {
  if (!supabase) return false;
  const fields: Record<string, unknown> = {};
  if (patch.dripDays !== undefined) fields.drip_days = patch.dripDays;
  if (patch.dripAt !== undefined) fields.drip_at = patch.dripAt;
  if (patch.title != null) fields.title = patch.title;
  if (patch.description != null) fields.description = patch.description;
  if (patch.position != null) fields.position = patch.position;
  const { error } = await supabase.from("course_modules").update(fields).eq("id", id);
  return !error;
}

/**
 * Drip v2 (0258): space the course out evenly. `mode: "chapters"` sets
 * drip_days on each chapter by position (firstOffsetDays + index * everyDays);
 * `"lessons"` does the same for each lesson in course order. drip_at is
 * cleared on the rows it touches so the spacing is the one rule in force.
 * Plain updates under author/staff RLS.
 */
export async function applyDripSpacing(
  courseId: string,
  opts: { everyDays: number; firstOffsetDays?: number; mode: "chapters" | "lessons" },
): Promise<boolean> {
  if (!supabase) return false;
  const sb = supabase;
  const every = Math.max(0, Math.round(opts.everyDays));
  const first = Math.max(0, Math.round(opts.firstOffsetDays ?? 0));
  const { data: mods, error } = await sb
    .from("course_modules")
    .select("id, position")
    .eq("course_id", courseId)
    .order("position", { ascending: true });
  if (error || !mods) return false;
  const modIds = mods.map((m) => String(m.id));
  if (opts.mode === "chapters") {
    const results = await Promise.all(
      modIds.map((id, i) =>
        sb.from("course_modules").update({ drip_days: first + i * every, drip_at: null }).eq("id", id),
      ),
    );
    return results.every((r) => !r.error);
  }
  if (!modIds.length) return true;
  const { data: lessons, error: lErr } = await sb
    .from("lessons")
    .select("id, module_id, position")
    .in("module_id", modIds);
  if (lErr || !lessons) return false;
  const modOrder = new Map(modIds.map((id, i) => [id, i] as const));
  const ordered = [...lessons].sort(
    (a, b) =>
      (modOrder.get(String(a.module_id)) ?? 0) - (modOrder.get(String(b.module_id)) ?? 0) ||
      n(a.position) - n(b.position),
  );
  const results = await Promise.all(
    ordered.map((l, i) =>
      sb.from("lessons").update({ drip_days: first + i * every, drip_at: null }).eq("id", String(l.id)),
    ),
  );
  return results.every((r) => !r.error);
}

/** Drip v2: remove every drip rule (days and dates) from a course's chapters and lessons. */
export async function clearDripSchedule(courseId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data: mods, error } = await supabase
    .from("course_modules")
    .select("id")
    .eq("course_id", courseId);
  if (error || !mods) return false;
  const modIds = mods.map((m) => String(m.id));
  if (!modIds.length) return true;
  const [a, b] = await Promise.all([
    supabase.from("course_modules").update({ drip_days: null, drip_at: null }).in("id", modIds),
    supabase.from("lessons").update({ drip_days: null, drip_at: null }).in("module_id", modIds),
  ]);
  return !a.error && !b.error;
}

export async function deleteModule(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("course_modules").delete().eq("id", id);
  return !error;
}

export async function reorderModules(
  courseId: string,
  orderedModuleIds: string[],
): Promise<boolean> {
  if (!supabase || !orderedModuleIds.length) return false;
  try {
    const promises = orderedModuleIds.map((id, index) =>
      supabase!.from("course_modules").update({ position: index }).eq("id", id).eq("course_id", courseId),
    );
    const results = await Promise.all(promises);
    return results.every((r) => !r.error);
  } catch {
    return false;
  }
}

export async function addLesson(
  moduleId: string,
  input: {
    title: string;
    type?: LessonType;
    position: number;
    contentUrl?: string;
    videoProvider?: VideoProvider | null;
    durationLabel?: string;
    description?: string;
    isPreview?: boolean;
  },
): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("lessons")
    .insert({
      module_id: moduleId,
      title: input.title,
      type: input.type || "video",
      position: input.position,
      content_url: input.contentUrl || null,
      video_provider: input.videoProvider || null,
      duration_label: input.durationLabel || null,
      meta: input.durationLabel || null,
      description: input.description || null,
      is_preview: !!input.isPreview,
    })
    .select("id")
    .single();
  return error || !data ? null : String(data.id);
}

export async function updateLesson(
  id: string,
  patch: Partial<{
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
    dripDays: number | null;
    dripAt: string | null;
  }>,
): Promise<boolean> {
  if (!supabase) return false;
  const fields: Record<string, unknown> = {};
  if (patch.dripDays !== undefined) fields.drip_days = patch.dripDays;
  if (patch.dripAt !== undefined) fields.drip_at = patch.dripAt;
  if (patch.title != null) fields.title = patch.title;
  if (patch.type != null) fields.type = patch.type;
  if (patch.description != null) fields.description = patch.description;
  if (patch.durationLabel != null) {
    fields.duration_label = patch.durationLabel;
    fields.meta = patch.durationLabel;
  }
  if (patch.contentUrl != null) fields.content_url = patch.contentUrl || null;
  if (patch.videoProvider !== undefined) fields.video_provider = patch.videoProvider;
  if (patch.posterUrl != null) fields.poster_url = patch.posterUrl || null;
  if (patch.bodyMd != null) fields.body_md = patch.bodyMd;
  if (patch.isPreview != null) fields.is_preview = patch.isPreview;
  if (patch.position != null) fields.position = patch.position;
  // .select("id") so a write that RLS filtered out (0 rows, no error) is reported as a failure, not a success.
  const { data, error } = await supabase.from("lessons").update(fields).eq("id", id).select("id");
  return !error && (data?.length ?? 0) > 0;
}

export async function deleteLesson(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("lessons").delete().eq("id", id);
  return !error;
}

export async function reorderLessons(
  moduleId: string,
  orderedLessonIds: string[],
): Promise<boolean> {
  if (!supabase || !orderedLessonIds.length) return false;
  try {
    const promises = orderedLessonIds.map((id, index) =>
      supabase!.from("lessons").update({ position: index }).eq("id", id).eq("module_id", moduleId),
    );
    const results = await Promise.all(promises);
    return results.every((r) => !r.error);
  } catch {
    return false;
  }
}

export async function addLessonResource(
  lessonId: string,
  input: { title: string; url: string; kind?: ResourceKind; fileName?: string; position?: number },
): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("lesson_resources")
    .insert({
      lesson_id: lessonId,
      title: input.title,
      url: input.url,
      kind: input.kind || "file",
      file_name: input.fileName || null,
      position: input.position ?? 0,
    })
    .select("id")
    .single();
  return error || !data ? null : String(data.id);
}

export async function deleteLessonResource(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("lesson_resources").delete().eq("id", id);
  return !error;
}

/** Refetches one lesson's resources — lets a still-open editor (e.g. the Edit
    Episode modal) show a file just added/removed without closing and reopening,
    instead of relying on the stale list it was first opened with. */
export async function getLessonResources(lessonId: string): Promise<LmsResource[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("lesson_resources")
    .select("*")
    .eq("lesson_id", lessonId)
    .order("position", { ascending: true });
  if (error || !data) return [];
  return data.map((r) => mapResource(r as Record<string, unknown>));
}

export async function addCourseResource(
  courseId: string,
  input: { title: string; url: string; kind?: ResourceKind; fileName?: string },
): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("course_resources")
    .insert({
      course_id: courseId,
      title: input.title,
      url: input.url,
      kind: input.kind || "file",
      file_name: input.fileName || null,
      position: 0,
    })
    .select("id")
    .single();
  return error || !data ? null : String(data.id);
}

export async function deleteCourseResource(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("course_resources").delete().eq("id", id);
  return !error;
}

export async function markLessonComplete(userId: string, lessonId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("lesson_progress").upsert({
    user_id: userId,
    lesson_id: lessonId,
    completed_at: new Date().toISOString(),
  });
  return !error;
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
  if (!supabase || !userId || !courseId) return { ok: false, error: "Sign in to enroll." };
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
    return { ok: false, error: e instanceof Error && e.message ? e.message : "Could not enroll. Try again in a moment." };
  }
}

export async function enrollInCourse(userId: string, courseId: string): Promise<boolean> {
  return (await enrollInCourseResult(userId, courseId)).ok;
}

/** Record a lesson view / watch progress (powers admin “heavy viewing” analytics). */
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
  // Prefer updating the latest open view for this user+lesson within ~2h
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
          // Never un-complete: a later partial-progress flush used to write
          // `false` back over an earlier `true` and lose the completion.
          completed: row.completed || existing.completed === true,
          updated_at: row.updated_at,
        })
        .eq("id", existing.id);
      return !error;
    }
  }
  const { error } = await supabase.from("lesson_views").insert(row);
  return !error;
}

/* ============================== wishlist ================================== */
/* Course wishlist reuses the universal `saved_entities` table (RLS: own rows). */

export async function fetchWishlistCourseIds(userId: string): Promise<string[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase
    .from("saved_entities")
    .select("entity_id")
    .eq("user_id", userId)
    .eq("entity_type", "course");
  return (data ?? []).map((r) => String(r.entity_id));
}

export async function isCourseWishlisted(userId: string, courseId: string): Promise<boolean> {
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

/** Issue a completion certificate — idempotent (one per user+course). */
export async function ensureCertificate(userId: string, courseId: string): Promise<boolean> {
  if (!supabase || !userId || !courseId) return false;
  const { data: existing } = await supabase
    .from("certificates")
    .select("id")
    .eq("user_id", userId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (existing?.id) return true;
  const verifyCode = `UB-${Math.random().toString(36).slice(2, 8).toUpperCase()}${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const { error } = await supabase
    .from("certificates")
    .insert({ user_id: userId, course_id: courseId, verify_code: verifyCode });
  // unique(user,course) can race under double-completion — treat dup as success.
  if (error && !/duplicate|unique|conflict/i.test(error.message)) return false;
  return true;
}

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

/* ===================== admin: LMS engagement management ================== */

export type AdminCourseStudent = {
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  enrolledAt: string;
  completed: number;
  total: number;
  pct: number;
  hasCertificate: boolean;
};

/** Enrolled learners for a course + their progress + certificate status.
    Reads cross-user rows the analytics board already relies on (admin RLS).
    Profiles are fetched separately (no embed) to stay FK-agnostic. */
export async function adminFetchCourseStudents(course: LmsCourse): Promise<AdminCourseStudent[]> {
  if (!supabase) return [];
  const courseId = course.id;
  const lessonIds = course.modules.flatMap((m) => m.lessons.map((l) => l.id));
  const total = lessonIds.length;

  const { data: enr } = await supabase
    .from("enrollments")
    .select("user_id, enrolled_at")
    .eq("course_id", courseId)
    .order("enrolled_at", { ascending: false });
  const enrollments = (enr ?? []) as Record<string, unknown>[];
  const userIds = [...new Set(enrollments.map((e) => String(e.user_id)))];
  if (userIds.length === 0) return [];

  const [profRes, progRes, certRes] = await Promise.all([
    supabase.from("profiles").select("id, name, handle, avatar_url").in("id", userIds),
    lessonIds.length
      ? supabase
          .from("lesson_progress")
          .select("user_id, lesson_id")
          .in("user_id", userIds)
          .in("lesson_id", lessonIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supabase.from("certificates").select("user_id").eq("course_id", courseId).in("user_id", userIds),
  ]);

  const profById = new Map<string, Record<string, unknown>>();
  for (const p of (profRes.data ?? []) as Record<string, unknown>[]) profById.set(String(p.id), p);
  const doneByUser = new Map<string, number>();
  for (const p of (progRes.data ?? []) as Record<string, unknown>[]) {
    const uid = String(p.user_id);
    doneByUser.set(uid, (doneByUser.get(uid) ?? 0) + 1);
  }
  const certUsers = new Set<string>();
  for (const c of (certRes.data ?? []) as Record<string, unknown>[]) certUsers.add(String(c.user_id));

  return enrollments.map((e) => {
    const uid = String(e.user_id);
    const prof = profById.get(uid) ?? {};
    const completed = doneByUser.get(uid) ?? 0;
    return {
      userId: uid,
      name: s(prof.name, "Member"),
      handle: s(prof.handle),
      avatarUrl: s(prof.avatar_url),
      enrolledAt: s(e.enrolled_at),
      completed,
      total,
      pct: total > 0 ? Math.round((completed / total) * 100) : 0,
      hasCertificate: certUsers.has(uid),
    };
  });
}

export type AdminCourseCertificate = {
  id: string;
  userId: string;
  name: string;
  avatarUrl: string;
  verifyCode: string;
  issuedAt: string;
};

export async function adminFetchCourseCertificates(courseId: string): Promise<AdminCourseCertificate[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("certificates")
    .select("id, user_id, verify_code, issued_at")
    .eq("course_id", courseId)
    .order("issued_at", { ascending: false });
  const rows = (data ?? []) as Record<string, unknown>[];
  const userIds = [...new Set(rows.map((r) => String(r.user_id)))];
  const profById = new Map<string, Record<string, unknown>>();
  if (userIds.length) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, name, avatar_url")
      .in("id", userIds);
    for (const p of (profs ?? []) as Record<string, unknown>[]) profById.set(String(p.id), p);
  }
  return rows.map((r) => {
    const prof = profById.get(String(r.user_id)) ?? {};
    return {
      id: s(r.id),
      userId: s(r.user_id),
      name: s(prof.name, "Member"),
      avatarUrl: s(prof.avatar_url),
      verifyCode: s(r.verify_code),
      issuedAt: s(r.issued_at),
    };
  });
}

/* Staff-gated writes go through the admin-ops edge function (service role). */
async function adminOp(action: string, payload: Record<string, unknown>): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: { action, ...payload },
  });
  if (error) return false;
  return (data as { ok?: boolean })?.ok === true;
}

export const adminRevokeCertificate = (certificateId: string) =>
  adminOp("lms_revoke_certificate", { certificate_id: certificateId });
export const adminIssueCertificate = (userId: string, courseId: string) =>
  adminOp("lms_issue_certificate", { user_id: userId, course_id: courseId });
export const adminRemoveEnrollment = (userId: string, courseId: string) =>
  adminOp("lms_remove_enrollment", { user_id: userId, course_id: courseId });

export async function adminFetchWishlistCounts(): Promise<Record<string, number>> {
  if (!supabase) return {};
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: { action: "lms_wishlist_counts" },
  });
  if (error) return {};
  return (data as { counts?: Record<string, number> })?.counts ?? {};
}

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

/** Learning-page leaderboard only (not global reputation). */
export async function fetchLearningLeaderboard(limit = 20): Promise<LearningLeaderEntry[]> {
  if (!supabase) return [];
  // Prefer embed; fall back to scores-only if FK embed fails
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
    // Best-effort names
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

/** Upsert cloud score so the learning leaderboard stays live. */
export type MyLearningScore = {
  points: number;
  streak: number;
  longestStreak: number;
  lessonsCompleted: number;
  coursesCompleted: number;
};

/**
 * Read this learner's authoritative score.
 *
 * Points / streak are derived in the database from lesson_views (migration
 * 0064) and the table is no longer client-writable. Previously the browser
 * upserted its localStorage values, so a cold browser wrote zeros over real
 * progress — which is why every row in production was 0 and the leaderboard
 * never moved.
 */
export async function fetchMyLearningScore(
  userId: string,
): Promise<MyLearningScore | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from("learning_scores")
    .select("points, streak, longest_streak, lessons_completed, courses_completed")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  return {
    points: n(r.points),
    streak: n(r.streak),
    longestStreak: n(r.longest_streak),
    lessonsCompleted: n(r.lessons_completed),
    coursesCompleted: n(r.courses_completed),
  };
}

export type AdminLmsAnalytics = {
  totalCourses: number;
  publishedCourses: number;
  totalEnrollments: number;
  totalLessonCompletions: number;
  totalViews: number;
  totalWatchSeconds: number;
  movingFast: {
    courseId: string;
    title: string;
    enrollments7d: number;
    totalEnrollments: number;
    coverUrl: string;
  }[];
  heavyViewing: {
    courseId: string;
    title: string;
    views: number;
    watchHours: number;
    coverUrl: string;
  }[];
  topVideos: {
    lessonId: string;
    title: string;
    courseTitle: string;
    views: number;
    completions: number;
    watchHours: number;
  }[];
  trendingCourses: {
    courseId: string;
    title: string;
    score: number;
    enrollments: number;
    views: number;
    coverUrl: string;
  }[];
  leaderboard: LearningLeaderEntry[];
  recentEnrollments: {
    userId: string;
    userName: string;
    courseTitle: string;
    enrolledAt: string;
  }[];
};

/** Admin LMS dashboard aggregates — enrollments, views, trending, top videos. */
export async function fetchAdminLmsAnalytics(): Promise<AdminLmsAnalytics> {
  const empty: AdminLmsAnalytics = {
    totalCourses: 0,
    publishedCourses: 0,
    totalEnrollments: 0,
    totalLessonCompletions: 0,
    totalViews: 0,
    totalWatchSeconds: 0,
    movingFast: [],
    heavyViewing: [],
    topVideos: [],
    trendingCourses: [],
    leaderboard: [],
    recentEnrollments: [],
  };
  if (!supabase) return empty;

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [coursesRes, enrollRes, progressRes, viewsRes, recentEnrollRes, lb] =
    await Promise.all([
      supabase.from("courses").select("id, title, status, cover_url, learner_count"),
      supabase.from("enrollments").select("course_id, user_id, enrolled_at"),
      supabase.from("lesson_progress").select("lesson_id, user_id, completed_at"),
      supabase
        .from("lesson_views")
        .select("lesson_id, course_id, watched_seconds, completed, created_at"),
      supabase
        .from("enrollments")
        .select("user_id, course_id, enrolled_at, profiles(name), courses(title)")
        .order("enrolled_at", { ascending: false })
        .limit(12),
      fetchLearningLeaderboard(10),
    ]);

  const courses = coursesRes.data ?? [];
  const enrollments = enrollRes.data ?? [];
  const progress = progressRes.data ?? [];
  const views = viewsRes.data ?? [];

  const courseMap = new Map(
    courses.map((c) => [
      String(c.id),
      {
        title: s(c.title),
        coverUrl: s(c.cover_url),
        status: s(c.status),
        learnerCount: n(c.learner_count),
      },
    ]),
  );

  const enrollByCourse = new Map<string, number>();
  const enroll7dByCourse = new Map<string, number>();
  for (const e of enrollments) {
    const cid = String(e.course_id);
    enrollByCourse.set(cid, (enrollByCourse.get(cid) || 0) + 1);
    if (String(e.enrolled_at) >= weekAgo) {
      enroll7dByCourse.set(cid, (enroll7dByCourse.get(cid) || 0) + 1);
    }
  }

  const viewsByCourse = new Map<string, { views: number; seconds: number }>();
  const viewsByLesson = new Map<string, { views: number; seconds: number; completions: number }>();
  let totalWatchSeconds = 0;
  for (const v of views) {
    const cid = s(v.course_id);
    const lid = s(v.lesson_id);
    const sec = n(v.watched_seconds);
    totalWatchSeconds += sec;
    if (cid) {
      const cur = viewsByCourse.get(cid) || { views: 0, seconds: 0 };
      cur.views += 1;
      cur.seconds += sec;
      viewsByCourse.set(cid, cur);
    }
    if (lid) {
      const cur = viewsByLesson.get(lid) || { views: 0, seconds: 0, completions: 0 };
      cur.views += 1;
      cur.seconds += sec;
      if (v.completed) cur.completions += 1;
      viewsByLesson.set(lid, cur);
    }
  }

  const completionsByLesson = new Map<string, number>();
  for (const p of progress) {
    const lid = String(p.lesson_id);
    completionsByLesson.set(lid, (completionsByLesson.get(lid) || 0) + 1);
  }

  // Lesson titles for top videos
  const lessonIds = Array.from(viewsByLesson.keys()).slice(0, 80);
  const lessonTitleMap = new Map<string, { title: string; courseTitle: string }>();
  if (lessonIds.length) {
    const { data: lessonRows } = await supabase
      .from("lessons")
      .select("id, title, module_id, course_modules(course_id, courses(title))")
      .in("id", lessonIds);
    for (const l of lessonRows ?? []) {
      const mod = l.course_modules as
        | { course_id?: string; courses?: { title?: string } | { title?: string }[] }
        | { course_id?: string; courses?: { title?: string } | { title?: string }[] }[]
        | null;
      const m = Array.isArray(mod) ? mod[0] : mod;
      const c = m?.courses;
      const course = Array.isArray(c) ? c[0] : c;
      lessonTitleMap.set(String(l.id), {
        title: s(l.title, "Lesson"),
        courseTitle: s(course?.title, "Course"),
      });
    }
  }

  const movingFast = Array.from(enroll7dByCourse.entries())
    .map(([courseId, enrollments7d]) => {
      const meta = courseMap.get(courseId);
      return {
        courseId,
        title: meta?.title || "Course",
        enrollments7d,
        totalEnrollments: enrollByCourse.get(courseId) || 0,
        coverUrl: meta?.coverUrl || "",
      };
    })
    .sort((a, b) => b.enrollments7d - a.enrollments7d)
    .slice(0, 8);

  const heavyViewing = Array.from(viewsByCourse.entries())
    .map(([courseId, v]) => {
      const meta = courseMap.get(courseId);
      return {
        courseId,
        title: meta?.title || "Course",
        views: v.views,
        watchHours: Math.round((v.seconds / 3600) * 10) / 10,
        coverUrl: meta?.coverUrl || "",
      };
    })
    .sort((a, b) => b.views - a.views || b.watchHours - a.watchHours)
    .slice(0, 8);

  const topVideos = Array.from(viewsByLesson.entries())
    .map(([lessonId, v]) => {
      const meta = lessonTitleMap.get(lessonId);
      return {
        lessonId,
        title: meta?.title || "Lesson",
        courseTitle: meta?.courseTitle || "",
        views: v.views,
        completions: Math.max(v.completions, completionsByLesson.get(lessonId) || 0),
        watchHours: Math.round((v.seconds / 3600) * 10) / 10,
      };
    })
    .sort((a, b) => b.views - a.views || b.watchHours - a.watchHours)
    .slice(0, 10);

  const trendingCourses = Array.from(courseMap.entries())
    .map(([courseId, meta]) => {
      const enrollmentsN = enrollByCourse.get(courseId) || 0;
      const enroll7 = enroll7dByCourse.get(courseId) || 0;
      const v = viewsByCourse.get(courseId) || { views: 0, seconds: 0 };
      // Weighted trend score: recent enrollments + views
      const score = enroll7 * 5 + v.views * 2 + enrollmentsN;
      return {
        courseId,
        title: meta.title,
        score,
        enrollments: enrollmentsN,
        views: v.views,
        coverUrl: meta.coverUrl,
      };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const recentEnrollments = (recentEnrollRes.data ?? []).map((r) => {
    const prof = r.profiles as { name?: string } | { name?: string }[] | null;
    const course = r.courses as { title?: string } | { title?: string }[] | null;
    const p = Array.isArray(prof) ? prof[0] : prof;
    const c = Array.isArray(course) ? course[0] : course;
    return {
      userId: String(r.user_id),
      userName: s(p?.name, "Member"),
      courseTitle: s(c?.title, "Course"),
      enrolledAt: String(r.enrolled_at || ""),
    };
  });

  return {
    totalCourses: courses.length,
    publishedCourses: courses.filter((c) => s(c.status) === "published").length,
    totalEnrollments: enrollments.length,
    totalLessonCompletions: progress.length,
    totalViews: views.length,
    totalWatchSeconds,
    movingFast,
    heavyViewing,
    topVideos,
    trendingCourses,
    leaderboard: lb,
    recentEnrollments,
  };
}

/** Upload an LMS file (course cover, lesson video, resource); returns public URL.
    R2-only: routes through the `storage` gateway (category `lms`, → Cloudflare
    R2). Returns null if the gateway upload fails (no Supabase fallback). */
export async function uploadCourseFile(
  userId: string,
  file: File,
  folder = "lessons",
): Promise<string | null> {
  if (!supabase) return null;

  const kind = file.type.startsWith("image/")
    ? "image"
    : file.type.startsWith("video/")
      ? "video"
      : "doc";

  // Compress image covers/thumbnails to WebP; videos/docs pass through.
  const out = kind === "image" ? await maybeCompressImage(file) : file;

  // R2-only: upload through the storage gateway (category `lms`, → Cloudflare
  // R2). No direct Supabase Storage fallback — a gateway failure returns null.
  void userId;
  try {
    const fd = new FormData();
    fd.append("file", out);
    fd.append("kind", kind);
    fd.append("category", "lms");
    fd.append("service", folder);
    const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
      "storage",
      { body: fd },
    );
    if (!error && data?.url) return data.url;
  } catch {
    /* gateway unreachable */
  }
  return null;
}

/** Convert external image URLs (e.g. Google Drive view links) to direct embeddable URLs. */
export function resolveImageUrl(url: string): string {
  if (!url) return "";
  const trimmed = url.trim();
  // Google Drive share link -> direct image view
  const gdriveId =
    trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ||
    trimmed.match(/id=([a-zA-Z0-9_-]+)/)?.[1];
  if (gdriveId && (trimmed.includes("drive.google.com") || trimmed.includes("docs.google.com"))) {
    return `https://lh3.googleusercontent.com/d/${gdriveId}`;
  }
  return trimmed;
}

/** Extract highest quality YouTube thumbnail URL from a video link. */
export function extractYoutubeThumbnail(url: string): string | null {
  if (!url) return null;
  const raw = url.trim();
  const id =
    raw.match(/(?:youtu\.be\/|v\/|embed\/|watch\?v=|shorts\/|live\/)([a-zA-Z0-9_-]{6,})/)?.[1] ||
    raw.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1];
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

export type PlatformMediaItem = {
  url: string;
  title?: string;
  source: string;
};

/** Fetch previously uploaded course covers, lesson thumbnails, and media files across the platform. */
export async function fetchPlatformMediaLibrary(): Promise<PlatformMediaItem[]> {
  if (!supabase) return [];
  const results: PlatformMediaItem[] = [];
  const seen = new Set<string>();

  const add = (url: string | null | undefined, title?: string, source = "LMS") => {
    if (!url) return;
    const clean = url.trim();
    if (!clean || seen.has(clean)) return;
    if (clean.startsWith("http://") || clean.startsWith("https://")) {
      seen.add(clean);
      results.push({ url: clean, title, source });
    }
  };

  try {
    const [coursesRes, lessonsRes, resourcesRes] = await Promise.all([
      supabase.from("courses").select("title, cover_url").not("cover_url", "is", null).limit(100),
      supabase.from("lessons").select("title, poster_url").not("poster_url", "is", null).limit(150),
      supabase.from("course_resources").select("title, url, kind").eq("kind", "file").limit(100),
    ]);

    for (const c of coursesRes.data ?? []) {
      add((c as { cover_url?: string; title?: string }).cover_url, (c as { title?: string }).title, "Course cover");
    }
    for (const l of lessonsRes.data ?? []) {
      add((l as { poster_url?: string; title?: string }).poster_url, (l as { title?: string }).title, "Lesson thumbnail");
    }
    for (const r of resourcesRes.data ?? []) {
      const u = (r as { url?: string }).url;
      if (u && /\.(webp|jpg|jpeg|png|gif|svg)($|\?)/i.test(u)) {
        add(u, (r as { title?: string }).title, "Resource");
      }
    }
  } catch {
    /* fallback to empty list */
  }

  return results;
}

/** Map LMS course shell → store Course shape for existing cards. */
export function toStoreCourse(c: Omit<LmsCourse, "modules" | "resources"> | LmsCourse) {
  return {
    id: c.id,
    title: c.title,
    mentor: c.mentorName,
    duration: c.duration || "—",
    level: c.level || "All levels",
    price: c.isFree || c.price === 0 ? "Bonus" : `₹${c.price.toLocaleString("en-IN")}`,
    learners: c.learnerCount >= 1000 ? `${(c.learnerCount / 1000).toFixed(1)}k` : String(c.learnerCount),
    grad: "from-learn/30 to-ai/20",
  };
}

/* ---------------------------------------------------------------------------
   Video Duration & LMS Runtime Engine: Auto-detect, Parsing & Roll-up
--------------------------------------------------------------------------- */

/** Parse duration string like "12 min", "1 hr 30 min", "45s", "01:20:30" into total seconds */
export function parseDurationToSeconds(raw: string | undefined | null): number {
  if (!raw) return 0;
  const s = raw.trim().toLowerCase();

  // Pattern: "1 hr 30 min" or "2 hours 15 mins"
  const hrMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:hr|hour|h)/);
  const minMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:min|m)(?!s)/);
  const secMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:sec|s)/);

  if (hrMatch || minMatch || secMatch) {
    const hrs = hrMatch ? parseFloat(hrMatch[1]) : 0;
    const mins = minMatch ? parseFloat(minMatch[1]) : 0;
    const secs = secMatch ? parseFloat(secMatch[1]) : 0;
    return Math.round(hrs * 3600 + mins * 60 + secs);
  }

  // Pattern: "HH:MM:SS" or "MM:SS"
  const colonParts = s.split(":").map((p) => parseFloat(p));
  if (colonParts.length === 3 && !colonParts.some(isNaN)) {
    return Math.round(colonParts[0] * 3600 + colonParts[1] * 60 + colonParts[2]);
  }
  if (colonParts.length === 2 && !colonParts.some(isNaN)) {
    return Math.round(colonParts[0] * 60 + colonParts[1]);
  }

  // Pattern: Just a number e.g. "15" -> assumed minutes
  const num = parseFloat(s);
  if (!isNaN(num) && num > 0) {
    return Math.round(num * 60);
  }

  return 0;
}

/** Format total seconds into clean, human-friendly duration label (e.g. "12 min", "30 min", "1 hr 15 min") */
export function formatSecondsToDurationLabel(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return "10 min";
  const sec = Math.round(totalSec);
  const hrs = Math.floor(sec / 3600);
  const mins = Math.round((sec % 3600) / 60);

  if (hrs > 0) {
    if (mins > 0) return `${hrs} hr ${mins} min`;
    return `${hrs} ${hrs === 1 ? "hr" : "hrs"}`;
  }
  if (mins >= 1) {
    return `${mins} min`;
  }
  return `${sec} sec`;
}

/** Calculate total runtime for a list of lessons or modules */
export function calculateCurriculumDuration(lessons: { durationLabel?: string }[]): {
  totalSeconds: number;
  formatted: string;
} {
  const totalSeconds = lessons.reduce((sum, l) => {
    return sum + parseDurationToSeconds(l.durationLabel || "");
  }, 0);

  return {
    totalSeconds,
    formatted: formatSecondsToDurationLabel(totalSeconds),
  };
}

/** Probe direct video URL or uploaded File metadata to extract exact duration in seconds */
export function probeDirectVideoDuration(urlOrFile: string | File): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(null);

    let src = "";
    let isObjectUrl = false;

    if (typeof urlOrFile === "string") {
      src = urlOrFile;
    } else if (urlOrFile instanceof File) {
      src = URL.createObjectURL(urlOrFile);
      isObjectUrl = true;
    } else {
      return resolve(null);
    }

    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = src;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
      if (isObjectUrl) {
        URL.revokeObjectURL(src);
      }
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, 6000);

    video.onloadedmetadata = () => {
      clearTimeout(timer);
      const d = video.duration;
      cleanup();
      if (typeof d === "number" && !isNaN(d) && d > 0 && isFinite(d)) {
        resolve(d);
      } else {
        resolve(null);
      }
    };

    video.onerror = () => {
      clearTimeout(timer);
      cleanup();
      resolve(null);
    };
  });
}

/**
 * Automatically detects video duration from URL or video source.
 * Handles MP4, WebM, Cloudflare R2, and YouTube duration timestamps/metadata.
 */
export async function autoDetectVideoDuration(url: string): Promise<string | null> {
  return (await detectVideoMeta(url)).label;
}

export type VideoMeta = {
  label: string | null;
  seconds: number | null;
  title: string | null;
  error: string | null;
};

/**
 * Duration (+ title) for any lesson video link. Direct files are probed in the
 * browser; every other provider (YouTube, Vimeo, Wistia, Dailymotion, Loom,
 * HLS .m3u8) goes through the staff-only `video-meta` edge function. A `?t=`
 * start timestamp is NOT a duration and is ignored. On failure `error` holds a
 * human hint ("Duration isn't available from Google Drive — enter it by hand").
 */
export async function detectVideoMeta(url: string): Promise<VideoMeta> {
  const none: VideoMeta = { label: null, seconds: null, title: null, error: null };
  const raw = (url || "").trim();
  if (!raw) return none;

  if (
    /\.(mp4|webm|mov|m4v|ogg)($|\?)/i.test(raw) ||
    raw.includes("/storage/") ||
    raw.includes(".r2.dev")
  ) {
    const seconds = await probeDirectVideoDuration(raw);
    if (seconds && seconds > 0) {
      return { ...none, seconds, label: formatSecondsToDurationLabel(seconds) };
    }
    return { ...none, error: "Couldn't read this video file's length — enter it by hand" };
  }

  try {
    if (!supabase) return { ...none, error: "Couldn't read the video length — enter it by hand" };
    const { data, error } = await supabase.functions.invoke("video-meta", { body: { url: raw } });
    const d = (data ?? {}) as { ok?: boolean; seconds?: number; title?: string; error?: string };
    if (error && !d.error) return { ...none, error: "Couldn't read the video length — enter it by hand" };
    const seconds = Number(d.seconds) || 0;
    if (d.ok && seconds > 0) {
      return { label: formatSecondsToDurationLabel(seconds), seconds, title: d.title ?? null, error: null };
    }
    return { ...none, title: d.title ?? null, error: d.error ?? "Couldn't read the video length — enter it by hand" };
  } catch {
    return { ...none, error: "Couldn't read the video length — enter it by hand" };
  }
}


/**
 * What a locked lesson says, in words a learner can act on — the same copy on
 * web and mobile (mirrored in mobile/lib/lms.ts and src/lib/lms.ts).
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
  if (!opts.enrolled && !lesson.isPreview) return { label: "Enroll to unlock", kind: "enroll" };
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

/** A published course hidden from the caller by its audience rule (0282): its title, so a shared
    link says "only for selected members" instead of "not found". null = missing / visible / error. */
export async function fetchRestrictedCourseStub(slug: string): Promise<{ title: string } | null> {
  if (!supabase || !slug) return null;
  const { data, error } = await supabase.rpc("course_restricted_stub", { p_slug: slug });
  if (error || !data) return null;
  const d = data as { title?: string };
  return d.title ? { title: d.title } : null;
}
