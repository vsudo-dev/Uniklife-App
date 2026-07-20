"use client";

/* Learner streaks + points for LMS. Local source of truth; synced to
   learning_scores for the Learning-page leaderboard. */

import { LMS_STATS_EVENT, notifyLmsStats } from "@/lib/lms-watch-progress";

const KEY = "ub-lms-gamify-v1";
const LESSON_POINTS = 4;
const COURSE_POINTS = 30;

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

export { LMS_STATS_EVENT };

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
    // Reconcile counters with completedLessons map (fixes stale UI)
    const map = parsed.completedLessons ?? {};
    let lessons = 0;
    let courses = 0;
    for (const k of Object.keys(map)) {
      if (k.startsWith("course:")) courses += 1;
      else lessons += 1;
    }
    const pointsFromMap = lessons * LESSON_POINTS + courses * COURSE_POINTS;
    // A streak only survives if the last active day was today or yesterday.
    // Without this the last value was shown forever, so a long-broken streak
    // still read "12d".
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const alive =
      parsed.lastActiveDay === dayKey() || parsed.lastActiveDay === dayKey(yest);
    return {
      ...empty(),
      ...parsed,
      completedLessons: map,
      lessonsCompleted: Math.max(parsed.lessonsCompleted ?? 0, lessons),
      coursesCompleted: Math.max(parsed.coursesCompleted ?? 0, courses),
      points: Math.max(parsed.points ?? 0, pointsFromMap),
      streak: alive ? (parsed.streak ?? 0) : 0,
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
  notifyLmsStats();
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

/** Award points when a lesson is marked complete (idempotent per lesson). */
export function awardLessonComplete(lessonId: string): {
  stats: LearningStats;
  gained: number;
  isNew: boolean;
} {
  let stats = loadLearningStats();
  const today = dayKey();
  if (stats.completedLessons[lessonId]) {
    // Already-finished lesson still counts as activity for TODAY — the streak
    // used to early-return here, so a daily learner revisiting finished
    // lessons never advanced it.
    stats = bumpStreak(stats, today);
    save(stats);
    return { stats, gained: 0, isNew: false };
  }
  stats = bumpStreak(stats, today);
  stats = {
    ...stats,
    points: (stats.points || 0) + LESSON_POINTS,
    lessonsCompleted: (stats.lessonsCompleted || 0) + 1,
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
    stats = bumpStreak(stats, dayKey());
    save(stats);
    return { stats, gained: 0 };
  }
  const today = dayKey();
  stats = bumpStreak(stats, today);
  stats = {
    ...stats,
    points: (stats.points || 0) + COURSE_POINTS,
    coursesCompleted: (stats.coursesCompleted || 0) + 1,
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

/**
 * No-ops, kept so existing call sites stay valid.
 *
 * Points and streak are now derived in the database from lesson_views
 * (migration 0064) and learning_scores is no longer client-writable. Pushing
 * localStorage up here is what zeroed every learner's row: these ran on mount
 * unconditionally, so a cold browser wrote points=0/streak=0 over real
 * progress, and the leaderboard SELECT then raced the unawaited write.
 * Progress reaches the server through recordLessonView / markLessonComplete.
 */
export async function syncScoreToCloud(): Promise<boolean> {
  return true;
}

export function pushLocalScoreToLeaderboard() {
  /* server-derived — nothing to push */
}
