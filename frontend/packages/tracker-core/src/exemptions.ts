/**
 * Sick / travel day requests. A member asks for a range of days; staff approve
 * or reject. Approved days are skipped by the streak. The monthly allowance is
 * counted by the calendar month the days fall in, not the month the request
 * was made, so a request spanning month end draws from both.
 */

import type { ExemptionRow, ProgramConfig } from "./types";
import { monthKeyOfDay } from "./days";

export type ExemptionValidation = { ok: true } | { ok: false; reason: string };

export function validateExemption(
  program: ProgramConfig,
  start: string,
  input: { fromDay: number; toDay: number; reason: string },
  existing: ExemptionRow[],
  limitPerMonth: number = program.exemptionsPerMonth,
): ExemptionValidation {
  const { fromDay, toDay } = input;
  if (!Number.isInteger(fromDay) || !Number.isInteger(toDay)) return { ok: false, reason: "Pick the days." };
  if (fromDay < 1 || toDay > program.habitDays) return { ok: false, reason: "Days must be inside the program." };
  if (toDay < fromDay) return { ok: false, reason: "The last day is before the first." };
  if (toDay - fromDay + 1 > 14) return { ok: false, reason: "Ask for at most 14 days at a time." };
  if (input.reason.trim().length < 3) return { ok: false, reason: "Say why, in a few words." };

  const used = new Map<string, number>();
  for (const e of existing) {
    if (e.status === "rejected") continue;
    for (let d = e.from_day; d <= e.to_day; d++) {
      if (d >= fromDay && d <= toDay) return { ok: false, reason: "Those days already have a request." };
      const k = monthKeyOfDay(start, d);
      used.set(k, (used.get(k) ?? 0) + 1);
    }
  }
  const asking = new Map<string, number>();
  for (let d = fromDay; d <= toDay; d++) {
    const k = monthKeyOfDay(start, d);
    asking.set(k, (asking.get(k) ?? 0) + 1);
  }
  for (const [k, n] of asking) {
    if ((used.get(k) ?? 0) + n > limitPerMonth) {
      return { ok: false, reason: `Only ${limitPerMonth} exemption days a month.` };
    }
  }
  return { ok: true };
}
