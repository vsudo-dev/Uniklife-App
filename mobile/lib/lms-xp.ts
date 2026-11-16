/**
 * Learning XP — same contract as web `frontend/src/lib/lms-xp.ts`.
 * Claims go through claim_learning_xp; amounts live in system_settings.lms_xp.
 */

import { supabase } from "@/lib/supabase";

export type LmsXpKind =
  | "lesson_25"
  | "lesson_50"
  | "lesson_75"
  | "lesson_complete"
  | "chapter_50"
  | "course_complete";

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
