"use client";

import type { DayStatus } from "@uniklife/tracker-core";

function stateOf(s: DayStatus, today: number): string {
  if (s.day > today) return "future";
  if (s.exempt) return "exempt";
  if (s.complete) return "complete";
  if (s.done > 0) return "partial";
  if (s.day < today) return "missed";
  return "open";
}

/** The whole program, one cell per day. Click a past or current day to open it. */
export function HabitGrid({ statuses, today, onPick }: { statuses: DayStatus[]; today: number; onPick?: (day: number) => void }) {
  return (
    <div className="tk-grid" role="grid" aria-label="Habit days">
      {statuses.map((s) => {
        const st = stateOf(s, today);
        return (
          <button
            key={s.day}
            type="button"
            className="tk-cell"
            data-state={st}
            data-today={s.day === today}
            title={`Day ${s.day}: ${s.done}/${s.applicable}${s.exempt ? " (exempt)" : ""}`}
            disabled={st === "future"}
            onClick={() => onPick?.(s.day)}
          >
            {s.day}
          </button>
        );
      })}
    </div>
  );
}
