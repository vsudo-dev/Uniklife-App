/* Local LMS points + streaks (AsyncStorage), synced to learning_scores like web. */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { syncLearningScore } from "@/lib/lms";
import { supabase } from "@/lib/supabase";

const KEY = "ub-lms-gamify-v1";
const LESSON_POINTS = 4;
const COURSE_POINTS = 30;

export type LearningStats = {
  points: number;
  streak: number;
  longestStreak: number;
  lastActiveDay: string | null;
  lessonsCompleted: number;
  coursesCompleted: number;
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

export async function loadLearningStats(): Promise<LearningStats> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as Partial<LearningStats>;
    const map = parsed.completedLessons ?? {};
    let lessons = 0;
    let courses = 0;
    for (const k of Object.keys(map)) {
      if (k.startsWith("course:")) courses += 1;
      else lessons += 1;
    }
    const pointsFromMap = lessons * LESSON_POINTS + courses * COURSE_POINTS;
    return {
      ...empty(),
      ...parsed,
      completedLessons: map,
      lessonsCompleted: Math.max(parsed.lessonsCompleted ?? 0, lessons),
      coursesCompleted: Math.max(parsed.coursesCompleted ?? 0, courses),
      points: Math.max(parsed.points ?? 0, pointsFromMap),
    };
  } catch {
    return empty();
  }
}

async function save(stats: LearningStats) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(stats));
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

export async function awardLessonComplete(lessonId: string): Promise<{
  stats: LearningStats;
  gained: number;
  isNew: boolean;
}> {
  let stats = await loadLearningStats();
  const today = dayKey();
  if (stats.completedLessons[lessonId]) {
    void pushLocalScoreToLeaderboard(stats);
    return { stats, gained: 0, isNew: false };
  }
  stats = bumpStreak(stats, today);
  stats = {
    ...stats,
    points: (stats.points || 0) + LESSON_POINTS,
    lessonsCompleted: (stats.lessonsCompleted || 0) + 1,
    completedLessons: { ...stats.completedLessons, [lessonId]: today },
  };
  await save(stats);
  void pushLocalScoreToLeaderboard(stats);
  return { stats, gained: LESSON_POINTS, isNew: true };
}

export async function awardCourseComplete(courseId: string): Promise<{
  stats: LearningStats;
  gained: number;
}> {
  let stats = await loadLearningStats();
  const flag = `course:${courseId}`;
  if (stats.completedLessons[flag]) {
    void pushLocalScoreToLeaderboard(stats);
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
  await save(stats);
  void pushLocalScoreToLeaderboard(stats);
  return { stats, gained: COURSE_POINTS };
}

export function learningPointsBreakdown() {
  return { lesson: LESSON_POINTS, course: COURSE_POINTS };
}

export async function pushLocalScoreToLeaderboard(stats?: LearningStats): Promise<void> {
  try {
    const s = stats ?? (await loadLearningStats());
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) return;
    await syncLearningScore({
      userId: uid,
      points: s.points,
      streak: s.streak,
      longestStreak: s.longestStreak,
      lessonsCompleted: s.lessonsCompleted,
      coursesCompleted: s.coursesCompleted,
    });
  } catch {
    /* ignore */
  }
}
