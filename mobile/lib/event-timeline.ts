/**
 * Events grouped by day — the Expo mirror of `frontend/src/lib/event-timeline.ts`.
 *
 * Pure. Both lists group and label the same way, so "Today" means the same
 * thing on a phone as on the web.
 */

import { getEventCountdown, parseEventStart, type UbEvent } from "@/lib/events";

export type DayGroup<T> = {
  key: string;
  label: string;
  sub: string;
  items: T[];
};

type Dated = Pick<UbEvent, "startsAt" | "day" | "month">;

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

export function eventStartMs(e: Dated): number {
  const d = parseEventStart(e);
  return d ? d.getTime() : Number.POSITIVE_INFINITY;
}

export function isPastEvent(e: Dated, now = Date.now()): boolean {
  return getEventCountdown(e.startsAt, now).status === "ended";
}

export function groupEventsByDay<T extends Dated>(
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
