"use client";

import type { DayStatus } from "@uniklife/tracker-core";

function stateOf(s: DayStatus, today: number): string {
  if (s.day === today) return "today";
  if (s.day > today) return "future";
  if (s.exempt) return "exempt";
  if (s.complete) return "complete";
  if (s.done > 0) return "partial";
  if (s.day < today) return "missed";
  return "open";
}

/**
 * The whole program as week rows: label + seven day cells + a count.
 * Click a past or current day to open it.
 */
export function HabitGrid({ statuses, today, onPick }: { statuses: DayStatus[]; today: number; onPick?: (day: number) => void }) {
  const weeks: DayStatus[][] = [];
  for (let i = 0; i < statuses.length; i += 7) weeks.push(statuses.slice(i, i + 7));

  return (
    <div className="tk-weekrows" role="grid" aria-label="Habit days">
      {weeks.map((days, wi) => {
        const complete = days.filter((d) => d.complete).length;
        const active = today >= days[0].day && today <= days[days.length - 1].day;
        return (
          <div key={wi} className="tk-weekrow" data-active={active}>
            <div className="tk-between">
              <strong style={{ fontSize: 14, fontWeight: 500 }}>
                Week {wi + 1}
                {active ? " · you are here" : ""}
              </strong>
              <span className="tk-muted">
                {complete}/{days.length} days · {days[0].day}–{days[days.length - 1].day}
              </span>
            </div>
            <div className="tk-daycells">
              {days.map((s) => {
                const st = stateOf(s, today);
                return (
                  <button
                    key={s.day}
                    type="button"
                    role="gridcell"
                    className="tk-daycell"
                    data-state={st}
                    title={`Day ${s.day}: ${s.done}/${s.applicable}${s.exempt ? " (protected)" : ""}`}
                    disabled={st === "future"}
                    onClick={() => onPick?.(s.day)}
                  >
                    <span>{s.day}</span>
                    <span style={{ fontSize: 9, fontWeight: 600 }}>
                      {st === "complete" ? "✓" : st === "today" ? "●" : st === "exempt" ? "❄" : st === "future" ? "·" : s.done > 0 ? `${s.done}/${s.applicable}` : "○"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="tk-muted">✓ complete · ● today · ❄ protected · ○ to revisit</div>
    </div>
  );
}
