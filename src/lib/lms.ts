/* ---------------------------------------------------------------------------
   LMS data layer — courses, modules (chapters), lessons, resources.
   Admin CRUD + learner reads. No mock curriculum.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import { slugify } from "@/lib/entities";

export type VideoProvider = "youtube" | "vimeo" | "gdrive" | "mp4" | "url" | "upload";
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
};

export type LmsModule = {
  id: string;
  courseId: string;
  title: string;
  description: string;
  position: number;
  lessons: LmsLesson[];
};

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
  rating: number;
  learnerCount: number;
  coverUrl: string;
  status: CourseStatus;
  authorId: string | null;
  modules: LmsModule[];
  resources: LmsResource[];
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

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
];

/** Detect provider from a pasted URL. */
export function detectVideoProvider(url: string): VideoProvider {
  const u = url.toLowerCase();
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  if (u.includes("vimeo.com")) return "vimeo";
  if (u.includes("drive.google.com") || u.includes("docs.google.com")) return "gdrive";
  if (/\.mp4($|\?)|\.webm($|\?)|\.m3u8($|\?)/i.test(u)) return "mp4";
  return "url";
}

/** Convert share URLs to embeddable sources. */
export function resolvePlayback(url: string, provider: VideoProvider | null): {
  mode: "iframe" | "video" | "link";
  src: string;
} {
  if (!url) return { mode: "link", src: "" };
  const p = provider || detectVideoProvider(url);

  if (p === "youtube") {
    const id =
      url.match(/(?:youtu\.be\/|v=|embed\/)([a-zA-Z0-9_-]{6,})/)?.[1] ||
      url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,})/)?.[1];
    return {
      mode: "iframe",
      src: id ? `https://www.youtube.com/embed/${id}?rel=0` : url,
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
  // HLS / generic — try video tag first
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

function mapCourseShell(r: Record<string, unknown>): Omit<LmsCourse, "modules" | "resources"> {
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
    rating: n(r.rating),
    learnerCount: n(r.learner_count),
    coverUrl: s(r.cover_url),
    status: (s(r.status, "draft") as CourseStatus) || "draft",
    authorId: s(r.author_id) || null,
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

  const lessonsByMod = new Map<string, LmsLesson[]>();
  for (const l of lessons) {
    const mid = s(l.module_id);
    const list = lessonsByMod.get(mid) ?? [];
    list.push(mapLesson(l, resByLesson.get(s(l.id)) ?? []));
    lessonsByMod.set(mid, list);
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
    status: CourseStatus;
    coverUrl: string;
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
  if (patch.status != null) {
    fields.status = patch.status;
    if (patch.status === "published") fields.published_at = new Date().toISOString();
  }
  if (patch.coverUrl != null) fields.cover_url = patch.coverUrl || null;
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
  patch: { title?: string; description?: string; position?: number },
): Promise<boolean> {
  if (!supabase) return false;
  const fields: Record<string, unknown> = {};
  if (patch.title != null) fields.title = patch.title;
  if (patch.description != null) fields.description = patch.description;
  if (patch.position != null) fields.position = patch.position;
  const { error } = await supabase.from("course_modules").update(fields).eq("id", id);
  return !error;
}

export async function deleteModule(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("course_modules").delete().eq("id", id);
  return !error;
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
  }>,
): Promise<boolean> {
  if (!supabase) return false;
  const fields: Record<string, unknown> = {};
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
  const { error } = await supabase.from("lessons").update(fields).eq("id", id);
  return !error;
}

export async function deleteLesson(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("lessons").delete().eq("id", id);
  return !error;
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

export async function enrollInCourse(userId: string, courseId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("enrollments").upsert({
    user_id: userId,
    course_id: courseId,
  });
  return !error;
}

/** Upload file to course-content bucket; returns public URL. */
export async function uploadCourseFile(
  userId: string,
  file: File,
  folder = "lessons",
): Promise<string | null> {
  if (!supabase) return null;
  const ext = file.name.split(".").pop() || "bin";
  const path = `${folder}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("course-content").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) return null;
  const { data } = supabase.storage.from("course-content").getPublicUrl(path);
  return data.publicUrl;
}

/** Map LMS course shell → store Course shape for existing cards. */
export function toStoreCourse(c: Omit<LmsCourse, "modules" | "resources"> | LmsCourse) {
  return {
    id: c.id,
    title: c.title,
    mentor: c.mentorName,
    duration: c.duration || "—",
    level: c.level || "All levels",
    price: c.isFree || c.price === 0 ? "Free" : `₹${c.price.toLocaleString("en-IN")}`,
    rating: c.rating || 0,
    learners: c.learnerCount >= 1000 ? `${(c.learnerCount / 1000).toFixed(1)}k` : String(c.learnerCount),
    grad: "from-learn/30 to-ai/20",
  };
}
