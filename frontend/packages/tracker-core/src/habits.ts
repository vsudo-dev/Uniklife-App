/**
 * VKM's habit set, as data. A host can pass its own `HabitDef[]`.
 * Icons are string keys; the UI packages map them to lucide / vector-icons.
 */

import type { HabitCategory, HabitDef } from "./types";

export const VKM_HABITS: HabitDef[] = [
  { key: "wake", title: "Wake before 6", category: "body", icon: "sunrise", completion: "check" },
  { key: "steps", title: "Walk 8,000 steps", category: "body", icon: "footprints", completion: "steps" },
  { key: "water", title: "Drink 8 glasses", category: "body", icon: "droplet", completion: "water" },
  { key: "workout", title: "Move for 30 minutes", category: "body", icon: "dumbbell", completion: "workout", optionalProof: true },
  { key: "read", title: "Read 10 pages", category: "mind", icon: "book-open", completion: "check", countTarget: 10 },
  { key: "journal", title: "Journal", category: "mind", icon: "pen-line", completion: "check", optionalProof: true },
  { key: "no_phone", title: "No phone first hour", category: "mind", icon: "smartphone-off", completion: "check" },
  { key: "outreach", title: "Reach three prospects", category: "business", icon: "megaphone", completion: "check", optionalProof: true },
  { key: "numbers", title: "Update the numbers", category: "business", icon: "bar-chart", completion: "check" },
  { key: "learn", title: "One lesson", category: "business", icon: "graduation-cap", completion: "check" },
];

export const HABIT_CATEGORIES: Array<{ key: HabitCategory; title: string }> = [
  { key: "body", title: "Body" },
  { key: "mind", title: "Mind" },
  { key: "business", title: "Business" },
];

export function groupHabits(habits: HabitDef[]): Array<{ key: HabitCategory; title: string; habits: HabitDef[] }> {
  return HABIT_CATEGORIES.map((c) => ({ ...c, habits: habits.filter((h) => h.category === c.key) })).filter(
    (g) => g.habits.length > 0,
  );
}

/** Whether a habit applies on a given calendar weekday (0 = Sunday). */
export function habitAppliesOn(habit: HabitDef, weekday: number): boolean {
  return !habit.days || habit.days.includes(weekday);
}

/**
 * Counter habits (read 10 pages) store the running count in `habit_logs.note`
 * as a whole number. Anything else is treated as zero.
 */
export function countFromNote(note: string | null | undefined): number {
  if (!note) return 0;
  const n = Number.parseInt(note.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
