/**
 * The weekly submission state machine and points.
 *
 *   (none) --submit--> pending --approve--> approved
 *                        |  ^                  |
 *                        |  +---resubmit-------+   (approved/rejected → pending)
 *                        +----reject---> rejected
 *
 * Points are awarded only on approval, only for build weeks, and only within
 * the scoring window. The same rules are enforced by a trigger in the database;
 * this copy exists so the UI can show the right number before the round trip.
 */

import type { ProgramConfig, ProofStatus, WeekDef, WeeklyProgressRow } from "./types";
import { weekDef } from "./program";

export type WeekState = "locked" | "open" | "pending" | "approved" | "rejected";

export function canTransition(from: ProofStatus | null, to: ProofStatus): boolean {
  if (to === "pending") return true; // submit or resubmit always reopens review
  if (to === "approved" || to === "rejected") return from === "pending";
  return false;
}

export function isScoringWeek(program: ProgramConfig, week: number, overrides?: WeekDef[]): boolean {
  if (week < 1 || week > program.scoringWeeks) return false;
  return weekDef(program, week, overrides)?.mode !== "reflect";
}

/** Points an approval of this week should award. */
export function pointsForWeek(program: ProgramConfig, week: number, overrides?: WeekDef[]): number {
  return isScoringWeek(program, week, overrides) ? program.points.weeklyProof : 0;
}

/** What the UI should show for a week given today's week and the row. */
export function weekState(row: WeeklyProgressRow | undefined, week: number, currentWeek: number): WeekState {
  if (week > currentWeek) return "locked";
  if (!row || !row.proof_status) return "open";
  return row.proof_status;
}

export type ProgressSummary = {
  approved: number;
  pending: number;
  rejected: number;
  points: number;
  /** 0..1 over the scoring weeks. */
  ratio: number;
};

export function progressSummary(program: ProgramConfig, rows: WeeklyProgressRow[]): ProgressSummary {
  let approved = 0;
  let pending = 0;
  let rejected = 0;
  let points = 0;
  for (const r of rows) {
    if (r.proof_status === "approved") approved++;
    else if (r.proof_status === "pending") pending++;
    else if (r.proof_status === "rejected") rejected++;
    points += r.points ?? 0;
  }
  const denom = Math.max(1, program.scoringWeeks);
  return { approved, pending, rejected, points, ratio: Math.min(1, approved / denom) };
}

/** Validation for a submission before it is sent. */
export function validateSubmission(input: { note: string; files: number; requireEvidence: boolean }): string | null {
  const note = input.note.trim();
  if (input.requireEvidence && !note && input.files === 0) return "Add a note or attach a file.";
  if (note.length > 2000) return "Keep the note under 2,000 characters.";
  if (input.files > 10) return "Up to 10 files per submission.";
  return null;
}
