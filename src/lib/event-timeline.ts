/**
 * Events as a calendar reads them: grouped by day, in order.
 *
 * A grid of cards asks the reader to scan every card for its date. A timeline
 * answers the only question people bring to an events page — "what's on, and
 * when" — by putting the date once, on the left, and letting the eye run down.
 * This is the shape Luma settled on, and it is the shape a calendar has always
 * had.
 *
 * Pure: no React, no store. `mobile/lib/event-timeline.ts` mirrors it so both
 * lists group and label the same way.
 */

import { getEventCountdown, parseEventStart, type EventDateFields } from "@/lib/events";

export type DayGroup<T> = {
  /** YYYY-MM-DD in the viewer's zone, or "tba" for undated events. */
  key: string;
  /** "Today", "Tomorrow", or the weekday. */
  label: string;
  /** "Sat, 14 Sep" — empty for Today/Tomorrow, where the weekday says enough. */
  sub: string;
  items: T[];
};

function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function labelFor(d: Date, now: Date): { label: string; sub: string } {
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const k = dayKey(d);
  const weekday = d.toLocaleDateString("en-IN", { weekday: "long" });
  const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (k === today) return { label: "Today", sub: `${weekday}, ${date}` };
  if (k === tomorrow) return { label: "Tomorrow", sub: `${weekday}, ${date}` };
  const sameYear = d.getFullYear() === now.getFullYear();
  return {
    label: weekday,
    sub: sameYear ? date : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
  };
}

export function eventStartMs(e: EventDateFields): number {
  const d = parseEventStart(e);
  return d ? d.getTime() : Number.POSITIVE_INFINITY;
}

/** Ended events go to the Past tab; everything else — including "date TBA" — is upcoming. */
export function isPastEvent(e: EventDateFields, now = Date.now()): boolean {
  return getEventCountdown(e.startsAt, now).status === "ended";
}

/**
 * Group a list by calendar day.
 *
 * `direction: "asc"` for what is coming (soonest first); `"desc"` for what has
 * happened (most recent first). Undated events sit in one "Date to be
 * announced" group at the end, whichever way the list runs.
 */
export function groupEventsByDay<T extends EventDateFields>(
  events: T[],
  opts: { now?: Date; direction?: "asc" | "desc" } = {},
): DayGroup<T>[] {
  const now = opts.now ?? new Date();
  const direction = opts.direction ?? "asc";
  const sorted = events.slice().sort((a, b) => {
    const ta = eventStartMs(a);
    const tb = eventStartMs(b);
    if (ta === tb) return 0;
    if (!Number.isFinite(ta)) return 1;
    if (!Number.isFinite(tb)) return -1;
    return direction === "asc" ? ta - tb : tb - ta;
  });

  const groups: DayGroup<T>[] = [];
  const byKey = new Map<string, DayGroup<T>>();
  for (const e of sorted) {
    const d = parseEventStart(e);
    const key = d ? dayKey(d) : "tba";
    let g = byKey.get(key);
    if (!g) {
      const l = d ? labelFor(d, now) : { label: "Date to be announced", sub: "" };
      g = { key, label: l.label, sub: l.sub, items: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    g.items.push(e);
  }
  return groups;
}
