"use client";

/* Learner streaks + points for LMS. Points feed the Learning section of the
   reputation guide; values are stored per-browser and optionally echoed to
   profiles when a points column exists. */

const KEY = "ub-lms-gamify-v1";

export type LearningStats = {
  points: number;
  streak: number;
  longestStreak: number;
  lastActiveDay: string | null; // YYYY-MM-DD local
  lessonsCompleted: number;
  coursesCompleted: number;
  /** lessonId → day completed */
  completedLessons: Record<string, string>;
};

function dayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function empty(): LearningStats {
  return {
    points: 0,
    streak: 0,
    longestStreak: 0,
    lastActiveDay: null,
    lessonsCompleted: 0,
    coursesCompleted: 0,
    completedLessons: {},
  };
}

export function loadLearningStats(): LearningStats {
  if (typeof window === "undefined") return empty();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as Partial<LearningStats>;
    return {
      ...empty(),
      ...parsed,
      completedLessons: parsed.completedLessons ?? {},
    };
  } catch {
    return empty();
  }
}

function save(stats: LearningStats) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(stats));
  } catch {
    /* ignore */
  }
}

function bumpStreak(stats: LearningStats, today: string): LearningStats {
  if (stats.lastActiveDay === today) return stats;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = dayKey(y);
  let streak = 1;
  if (stats.lastActiveDay === yesterday) streak = (stats.streak || 0) + 1;
  return {
    ...stats,
    streak,
    longestStreak: Math.max(stats.longestStreak || 0, streak),
    lastActiveDay: today,
  };
}

const LESSON_POINTS = 4;
const COURSE_POINTS = 30;

/** Award points when a lesson is marked complete (idempotent per lesson). */
export function awardLessonComplete(lessonId: string): {
  stats: LearningStats;
  gained: number;
  isNew: boolean;
} {
  let stats = loadLearningStats();
  const today = dayKey();
  if (stats.completedLessons[lessonId]) {
    return { stats, gained: 0, isNew: false };
  }
  stats = bumpStreak(stats, today);
  stats = {
    ...stats,
    points: stats.points + LESSON_POINTS,
    lessonsCompleted: stats.lessonsCompleted + 1,
    completedLessons: { ...stats.completedLessons, [lessonId]: today },
  };
  save(stats);
  return { stats, gained: LESSON_POINTS, isNew: true };
}

/** Award when every lesson in a course is complete (once). */
export function awardCourseComplete(courseId: string): {
  stats: LearningStats;
  gained: number;
} {
  let stats = loadLearningStats();
  const flag = `course:${courseId}`;
  if (stats.completedLessons[flag]) {
    return { stats, gained: 0 };
  }
  const today = dayKey();
  stats = bumpStreak(stats, today);
  stats = {
    ...stats,
    points: stats.points + COURSE_POINTS,
    coursesCompleted: stats.coursesCompleted + 1,
    completedLessons: { ...stats.completedLessons, [flag]: today },
  };
  save(stats);
  return { stats, gained: COURSE_POINTS };
}

export function learningPointsBreakdown() {
  return {
    lesson: LESSON_POINTS,
    course: COURSE_POINTS,
  };
}
