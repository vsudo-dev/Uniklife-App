/**
 * Day and week arithmetic. Pure functions over ISO date strings, no Date
 * timezone surprises: every "day" is a local calendar date written YYYY-MM-DD.
 *
 * `day_no` is 1-based and counts calendar days from the program's day zero.
 * Day 1 is the start date itself. Anything before the start is day 0 or
 * negative and is never logged.
 */

import type { ProgramConfig } from "./types";

export type IsoDate = string; // YYYY-MM-DD

const MS_DAY = 86_400_000;

export function isoDate(d: Date): IsoDate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseIso(s: IsoDate): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Whole calendar days from `a` to `b` (b - a). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  const da = Date.UTC(parseIso(a).getFullYear(), parseIso(a).getMonth(), parseIso(a).getDate());
  const db = Date.UTC(parseIso(b).getFullYear(), parseIso(b).getMonth(), parseIso(b).getDate());
  return Math.round((db - da) / MS_DAY);
}

export function addDays(s: IsoDate, n: number): IsoDate {
  const d = parseIso(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** 1-based day number for a date, given the start date. Day 1 == start. */
export function dayNo(start: IsoDate, date: IsoDate): number {
  return daysBetween(start, date) + 1;
}

/** The calendar date of a day number. */
export function dateOfDay(start: IsoDate, day: number): IsoDate {
  return addDays(start, day - 1);
}

/** Days 1..habitDays only. */
export function isTrackableDay(program: ProgramConfig, day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= program.habitDays;
}

/** Today's day number, clamped so a late enrolment still lands on a real day. */
export function todayDayNo(program: ProgramConfig, start: IsoDate, today: IsoDate): number {
  const n = dayNo(start, today);
  if (n < 1) return 1;
  if (n > program.habitDays) return program.habitDays;
  return n;
}

/** 1-based week number for a day number. Day 1..7 → week 1. */
export function weekOfDay(day: number): number {
  return Math.max(1, Math.ceil(day / 7));
}

/** The current program week for a date, clamped to the program length. */
export function currentWeek(program: ProgramConfig, start: IsoDate, today: IsoDate): number {
  const n = dayNo(start, today);
  const w = weekOfDay(Math.max(1, n));
  return Math.min(program.weeks, Math.max(1, w));
}

/** First and last day_no of a week. */
export function weekDayRange(week: number): { from: number; to: number } {
  return { from: (week - 1) * 7 + 1, to: week * 7 };
}

/** Weekday (0 = Sunday) of a day number. */
export function weekdayOfDay(start: IsoDate, day: number): number {
  return parseIso(dateOfDay(start, day)).getDay();
}

/** "YYYY-MM" of a day number, for monthly exemption limits. */
export function monthKeyOfDay(start: IsoDate, day: number): string {
  return dateOfDay(start, day).slice(0, 7);
}
