/**
 * Local-first lesson + course progress.
 * Resume mid-video without hammering Supabase; course % for Continue Learning.
 */

export type WatchProgress = {
  /** Current time in seconds */
  t: number;
  /** Duration when last saved (0 if unknown) */
  d: number;
  /** epoch ms */
  at: number;
  lessonId: string;
  courseId?: string;
};

export type CourseProgressSummary = {
  courseId: string;
  totalLessons: number;
  lessonIds: string[];
  /** Per-lesson watch + completion */
  lessons: Record<string, { t: number; d: number; done: boolean }>;
  /** 0–100 */
  pct: number;
  completedCount: number;
  updatedAt: number;
};

const WATCH_PREFIX = "ub-lms-watch-v1";
const COURSE_PREFIX = "ub-lms-course-v1";

export const LMS_PROGRESS_EVENT = "ub-lms-progress-changed";
export const LMS_STATS_EVENT = "ub-lms-stats-changed";

function watchKey(userId: string | null | undefined, lessonId: string) {
  return `${WATCH_PREFIX}:${userId || "anon"}:${lessonId}`;
}

function courseKey(userId: string | null | undefined, courseId: string) {
  return `${COURSE_PREFIX}:${userId || "anon"}:${courseId}`;
}

export function notifyLmsProgress() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(LMS_PROGRESS_EVENT));
  } catch {
    /* ignore */
  }
}

export function notifyLmsStats() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(LMS_STATS_EVENT));
  } catch {
    /* ignore */
  }
}

export function loadWatchProgress(
  userId: string | null | undefined,
  lessonId: string,
): WatchProgress | null {
  if (typeof window === "undefined" || !lessonId) return null;
  try {
    const raw = window.localStorage.getItem(watchKey(userId, lessonId));
    if (!raw) return null;
    const p = JSON.parse(raw) as WatchProgress;
    if (!p || typeof p.t !== "number" || p.t < 0) return null;
    return p;
  } catch {
    return null;
  }
}

/**
 * Save progress locally. Throttled by caller or minDeltaT.
 * Also updates course-level % summary when courseId is known.
 */
export function saveWatchProgress(
  userId: string | null | undefined,
  lessonId: string,
  t: number,
  d = 0,
  courseId?: string,
  opts?: { force?: boolean; minDeltaT?: number },
): void {
  if (typeof window === "undefined" || !lessonId) return;
  const time = Math.max(0, Math.floor(t));
  if (!opts?.force && time < 2) return;

  const duration = Math.max(0, Math.floor(d || 0));
  const nearEnd = duration > 0 && time >= duration * 0.97;

  try {
    const prev = loadWatchProgress(userId, lessonId);
    const minDelta = opts?.minDeltaT ?? 2;
    if (!opts?.force && prev && Math.abs(prev.t - time) < minDelta && !nearEnd) return;

    const cid = courseId || prev?.courseId;

    if (nearEnd) {
      // Keep a full-watch marker via course summary as done; drop resume point
      window.localStorage.removeItem(watchKey(userId, lessonId));
      if (cid) {
        patchCourseLesson(userId, cid, lessonId, {
          t: duration || prev?.t || time,
          d: duration || prev?.d || 0,
          done: true,
        });
      }
      notifyLmsProgress();
      return;
    }

    const payload: WatchProgress = {
      t: time,
      d: Math.max(duration, prev?.d || 0),
      at: Date.now(),
      lessonId,
      courseId: cid,
    };
    window.localStorage.setItem(watchKey(userId, lessonId), JSON.stringify(payload));

    if (cid) {
      patchCourseLesson(userId, cid, lessonId, {
        t: time,
        d: payload.d,
        done: false,
      });
    }
    notifyLmsProgress();
  } catch {
    /* quota / private mode */
  }
}

export function clearWatchProgress(
  userId: string | null | undefined,
  lessonId: string,
): void {
  if (typeof window === "undefined" || !lessonId) return;
  try {
    window.localStorage.removeItem(watchKey(userId, lessonId));
  } catch {
    /* ignore */
  }
}

/**
 * Time to resume from, or 0 if start from beginning.
 * Skips tiny progress (<8s) and near-complete (>95%).
 */
export function resumeTimeFromProgress(p: WatchProgress | null | undefined): number {
  if (!p || !Number.isFinite(p.t)) return 0;
  if (p.t < 8) return 0;
  if (p.d > 0 && p.t >= p.d * 0.95) return 0;
  return Math.floor(p.t);
}

export function formatResumeLabel(seconds: number): string {
  if (!seconds || seconds < 1) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return `${h}:${String(mm).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

/* ----------------------------- course summary ----------------------------- */

function emptyCourse(courseId: string): CourseProgressSummary {
  return {
    courseId,
    totalLessons: 0,
    lessonIds: [],
    lessons: {},
    pct: 0,
    completedCount: 0,
    updatedAt: Date.now(),
  };
}

export function loadCourseProgress(
  userId: string | null | undefined,
  courseId: string,
): CourseProgressSummary | null {
  if (typeof window === "undefined" || !courseId) return null;
  try {
    const raw = window.localStorage.getItem(courseKey(userId, courseId));
    if (!raw) return null;
    const s = JSON.parse(raw) as CourseProgressSummary;
    if (!s || !s.courseId) return null;
    return recomputeCourse(s);
  } catch {
    return null;
  }
}

function saveCourseProgress(
  userId: string | null | undefined,
  summary: CourseProgressSummary,
): void {
  if (typeof window === "undefined") return;
  try {
    const next = recomputeCourse(summary);
    window.localStorage.setItem(courseKey(userId, next.courseId), JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function recomputeCourse(s: CourseProgressSummary): CourseProgressSummary {
  const ids = s.lessonIds.length ? s.lessonIds : Object.keys(s.lessons);
  const total = Math.max(s.totalLessons, ids.length, 1);
  let sum = 0;
  let completedCount = 0;
  for (const id of ids.length ? ids : Object.keys(s.lessons)) {
    const L = s.lessons[id];
    if (!L) continue;
    if (L.done) {
      sum += 1;
      completedCount += 1;
    } else if (L.d > 0 && L.t > 0) {
      sum += Math.min(1, Math.max(0, L.t / L.d));
    }
  }
  // If we know total lessons but only some have data, unwatched = 0 contribution
  const denom = s.totalLessons > 0 ? s.totalLessons : Math.max(ids.length, 1);
  const pct = Math.round(Math.min(100, Math.max(0, (sum / denom) * 100)));
  return {
    ...s,
    totalLessons: s.totalLessons || denom,
    lessonIds: ids,
    pct,
    completedCount,
    updatedAt: Date.now(),
  };
}

function patchCourseLesson(
  userId: string | null | undefined,
  courseId: string,
  lessonId: string,
  patch: { t?: number; d?: number; done?: boolean },
): void {
  const prev = loadCourseProgress(userId, courseId) || emptyCourse(courseId);
  const cur = prev.lessons[lessonId] || { t: 0, d: 0, done: false };
  const nextLesson = {
    t: patch.t ?? cur.t,
    d: Math.max(patch.d ?? 0, cur.d),
    done: patch.done ?? cur.done,
  };
  if (nextLesson.done) {
    nextLesson.t = Math.max(nextLesson.t, nextLesson.d);
  }
  const lessonIds =
    prev.lessonIds.includes(lessonId) || prev.lessonIds.length === 0
      ? prev.lessonIds.includes(lessonId)
        ? prev.lessonIds
        : [...prev.lessonIds, lessonId]
      : [...prev.lessonIds, lessonId];

  saveCourseProgress(userId, {
    ...prev,
    courseId,
    lessonIds: prev.lessonIds.length ? lessonIds : Object.keys({ ...prev.lessons, [lessonId]: nextLesson }),
    lessons: { ...prev.lessons, [lessonId]: nextLesson },
  });
}

/**
 * Register full curriculum so progress % uses correct total lesson count.
 * Call when course tree loads.
 */
export function registerCourseCurriculum(
  userId: string | null | undefined,
  courseId: string,
  lessonIds: string[],
  completedIds?: string[],
): CourseProgressSummary {
  const ids = lessonIds.filter(Boolean);
  const prev = loadCourseProgress(userId, courseId) || emptyCourse(courseId);
  const lessons = { ...prev.lessons };
  for (const id of ids) {
    if (!lessons[id]) lessons[id] = { t: 0, d: 0, done: false };
    // Merge any saved watch blob
    const w = loadWatchProgress(userId, id);
    if (w) {
      lessons[id] = {
        t: Math.max(lessons[id]!.t, w.t),
        d: Math.max(lessons[id]!.d, w.d),
        done: lessons[id]!.done,
      };
    }
  }
  if (completedIds?.length) {
    for (const id of completedIds) {
      const cur = lessons[id] || { t: 0, d: 0, done: false };
      lessons[id] = { ...cur, done: true };
    }
  }
  const summary = recomputeCourse({
    courseId,
    totalLessons: ids.length,
    lessonIds: ids,
    lessons,
    pct: 0,
    completedCount: 0,
    updatedAt: Date.now(),
  });
  saveCourseProgress(userId, summary);
  notifyLmsProgress();
  return summary;
}

/** Mark a lesson complete in the course summary (+ clear resume). */
export function markLessonDoneLocal(
  userId: string | null | undefined,
  courseId: string,
  lessonId: string,
): void {
  clearWatchProgress(userId, lessonId);
  patchCourseLesson(userId, courseId, lessonId, { done: true });
  notifyLmsProgress();
}

/** Read % for UI (0–100). */
export function getCourseProgressPct(
  userId: string | null | undefined,
  courseId: string,
): number {
  return loadCourseProgress(userId, courseId)?.pct ?? 0;
}

/** Map of courseId → pct for enrolled list. */
export function loadAllCourseProgressMap(
  userId: string | null | undefined,
): Record<string, CourseProgressSummary> {
  if (typeof window === "undefined") return {};
  const out: Record<string, CourseProgressSummary> = {};
  const prefix = `${COURSE_PREFIX}:${userId || "anon"}:`;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      try {
        const s = recomputeCourse(JSON.parse(raw) as CourseProgressSummary);
        if (s.courseId) out[s.courseId] = s;
      } catch {
        /* skip */
      }
    }
  } catch {
    /* ignore */
  }
  return out;
}
