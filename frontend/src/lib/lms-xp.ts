"use client";

/**
 * Learning XP — admin-configured amounts, claimed through claim_learning_xp.
 * The leaderboard sums learning_xp_events; the client only decides WHEN to
 * claim (25/50/75/100 of a lesson, half a chapter, a finished course).
 */

import { supabase } from "@/lib/supabase/client";

export type LmsXpKind =
  | "lesson_25"
  | "lesson_50"
  | "lesson_75"
  | "lesson_complete"
  | "chapter_50"
  | "course_complete";

export type LmsXpConfig = {
  lesson25: number;
  lesson50: number;
  lesson75: number;
  lessonComplete: number;
  chapter50: number;
  courseComplete: number;
};

export const DEFAULT_LMS_XP: LmsXpConfig = {
  lesson25: 2,
  lesson50: 4,
  lesson75: 6,
  lessonComplete: 10,
  chapter50: 8,
  courseComplete: 50,
};

export type XpBurst = {
  kind: LmsXpKind;
  xp: number;
  title: string;
  detail: string;
};

const KIND_COPY: Record<LmsXpKind, { title: string; detail: string }> = {
  lesson_25: { title: "Keep going", detail: "25% of this lesson" },
  lesson_50: { title: "Halfway", detail: "50% of this lesson" },
  lesson_75: { title: "Almost there", detail: "75% of this lesson" },
  lesson_complete: { title: "Lesson complete", detail: "You finished the lesson" },
  chapter_50: { title: "Chapter halfway", detail: "50% of this chapter" },
  course_complete: { title: "Course complete", detail: "You finished the course" },
};

const LESSON_PCT: { pct: number; kind: LmsXpKind }[] = [
  { pct: 25, kind: "lesson_25" },
  { pct: 50, kind: "lesson_50" },
  { pct: 75, kind: "lesson_75" },
  { pct: 100, kind: "lesson_complete" },
];

export function parseLmsXp(raw: unknown): LmsXpConfig {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const n = (k: keyof LmsXpConfig, fb: number) => {
    const v = Number(o[k]);
    if (!Number.isFinite(v)) return fb;
    return Math.max(0, Math.min(10000, Math.round(v)));
  };
  return {
    lesson25: n("lesson25", DEFAULT_LMS_XP.lesson25),
    lesson50: n("lesson50", DEFAULT_LMS_XP.lesson50),
    lesson75: n("lesson75", DEFAULT_LMS_XP.lesson75),
    lessonComplete: n("lessonComplete", DEFAULT_LMS_XP.lessonComplete),
    chapter50: n("chapter50", DEFAULT_LMS_XP.chapter50),
    courseComplete: n("courseComplete", DEFAULT_LMS_XP.courseComplete),
  };
}

export async function fetchLmsXpConfig(): Promise<LmsXpConfig> {
  if (!supabase) return DEFAULT_LMS_XP;
  const { data } = await supabase
    .from("system_settings")
    .select("value")
    .eq("key", "lms_xp")
    .maybeSingle();
  return parseLmsXp(data?.value);
}

export async function saveLmsXpConfig(next: LmsXpConfig): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const value = parseLmsXp(next);
  const { error } = await supabase
    .from("system_settings")
    .upsert({ key: "lms_xp", value }, { onConflict: "key" });
  if (error) return { error: error.message };
  return {};
}

export function crossedLessonMilestones(
  prevPct: number,
  nextPct: number,
): LmsXpKind[] {
  const from = Number.isFinite(prevPct) ? prevPct : 0;
  const to = Number.isFinite(nextPct) ? nextPct : 0;
  return LESSON_PCT.filter((m) => from < m.pct && to >= m.pct).map((m) => m.kind);
}

export async function claimLearningXp(
  kind: LmsXpKind,
  subjectId: string,
): Promise<XpBurst | null> {
  if (!supabase || !subjectId) return null;
  const { data, error } = await supabase.rpc("claim_learning_xp", {
    p_kind: kind,
    p_subject_id: subjectId,
  });
  if (error) return null;
  const row = (data ?? {}) as { awarded?: boolean; xp?: number };
  if (!row.awarded || !row.xp) return null;
  const copy = KIND_COPY[kind];
  return { kind, xp: row.xp, title: copy.title, detail: copy.detail };
}

export function mergeBursts(bursts: XpBurst[]): XpBurst | null {
  if (!bursts.length) return null;
  if (bursts.length === 1) return bursts[0];
  const xp = bursts.reduce((s, b) => s + b.xp, 0);
  const last = bursts[bursts.length - 1];
  return {
    kind: last.kind,
    xp,
    title: last.title,
    detail: bursts.map((b) => `+${b.xp}`).join(" · "),
  };
}
