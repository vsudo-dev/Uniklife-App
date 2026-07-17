/** Weekly business hours helpers — shared by edit form, directory, map, profile. */

export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export type DayHours = {
  open: string; // "09:00"
  close: string; // "18:00"
  closed?: boolean;
};

export type BusinessHours = Record<DayKey, DayHours> & { note?: string };

export const DAY_KEYS: DayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const DAY_LABELS: Record<DayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export function defaultBusinessHours(): BusinessHours {
  const day = (open: string, close: string, closed = false): DayHours => ({
    open,
    close,
    closed,
  });
  return {
    mon: day("09:00", "18:00"),
    tue: day("09:00", "18:00"),
    wed: day("09:00", "18:00"),
    thu: day("09:00", "18:00"),
    fri: day("09:00", "18:00"),
    sat: day("10:00", "16:00"),
    sun: day("00:00", "00:00", true),
    note: "",
  };
}

export function parseBusinessHours(raw: unknown): BusinessHours {
  const base = defaultBusinessHours();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  for (const k of DAY_KEYS) {
    const d = o[k];
    if (d && typeof d === "object" && !Array.isArray(d)) {
      const row = d as Record<string, unknown>;
      base[k] = {
        open: typeof row.open === "string" ? row.open : base[k].open,
        close: typeof row.close === "string" ? row.close : base[k].close,
        closed: row.closed === true,
      };
    }
  }
  if (typeof o.note === "string") base.note = o.note;
  return base;
}

function minutesNowLocal(): { day: DayKey; mins: number } {
  const now = new Date();
  const js = now.getDay(); // 0 Sun
  const map: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return { day: map[js], mins: now.getHours() * 60 + now.getMinutes() };
}

function parseHm(hm: string): number {
  const [h, m] = hm.split(":").map((x) => Number(x));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Whether the business is open right now (local browser time). */
export function isOpenNow(hours?: BusinessHours | null): boolean | null {
  if (!hours) return null;
  const { day, mins } = minutesNowLocal();
  const d = hours[day];
  if (!d || d.closed) return false;
  const open = parseHm(d.open);
  const close = parseHm(d.close);
  if (close <= open) {
    // overnight e.g. 22:00–06:00
    return mins >= open || mins < close;
  }
  return mins >= open && mins < close;
}

export function todayHoursLabel(hours?: BusinessHours | null): string {
  if (!hours) return "Hours not set";
  const { day } = minutesNowLocal();
  const d = hours[day];
  if (!d || d.closed) return "Closed today";
  return `Today ${d.open} – ${d.close}`;
}

export function openStatusLabel(hours?: BusinessHours | null): {
  label: string;
  open: boolean | null;
} {
  const open = isOpenNow(hours);
  if (open === null) return { label: "Hours not set", open: null };
  if (open) return { label: `Open · ${todayHoursLabel(hours)}`, open: true };
  return { label: `Closed · ${todayHoursLabel(hours)}`, open: false };
}

/** "09:00" → "9:00 AM" */
export function formatTime12(hm: string): string {
  if (!hm || !/^\d{1,2}:\d{2}$/.test(hm)) return hm || "—";
  const [hRaw, m] = hm.split(":").map(Number);
  if (!Number.isFinite(hRaw) || !Number.isFinite(m)) return hm;
  const period = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

export function formatDayRange(d?: DayHours | null): string {
  if (!d || d.closed) return "Closed";
  return `${formatTime12(d.open)} – ${formatTime12(d.close)}`;
}

export function currentDayKey(): DayKey {
  return minutesNowLocal().day;
}

/** Compact status for chips / hero lines. */
export function openStatusChip(hours?: BusinessHours | null): {
  open: boolean | null;
  title: string;
  subtitle: string;
} {
  if (!hours) return { open: null, title: "Hours not set", subtitle: "Owner hasn’t published a schedule" };
  const open = isOpenNow(hours);
  const { day } = minutesNowLocal();
  const d = hours[day];
  if (open) {
    return {
      open: true,
      title: "Open now",
      subtitle: d && !d.closed ? `Until ${formatTime12(d.close)}` : "Open today",
    };
  }
  // Find next open day
  const order = DAY_KEYS;
  const start = order.indexOf(day);
  for (let i = 0; i < 7; i++) {
    const k = order[(start + i) % 7];
    const row = hours[k];
    if (row && !row.closed) {
      if (i === 0) {
        return {
          open: false,
          title: "Closed now",
          subtitle: `Opens ${formatTime12(row.open)} today`,
        };
      }
      return {
        open: false,
        title: "Closed now",
        subtitle: `Opens ${DAY_LABELS[k].slice(0, 3)} ${formatTime12(row.open)}`,
      };
    }
  }
  return { open: false, title: "Closed", subtitle: "No open hours this week" };
}

/** True when any day has usable open hours. */
export function hasBusinessHours(hours?: BusinessHours | null): boolean {
  if (!hours) return false;
  return DAY_KEYS.some((k) => hours[k] && !hours[k].closed);
}

export type HoursPreset = {
  id: string;
  label: string;
  desc: string;
  apply: () => BusinessHours;
};

export const HOURS_PRESETS: HoursPreset[] = [
  {
    id: "weekdays",
    label: "Weekdays 9–6",
    desc: "Mon–Fri open, weekends closed",
    apply: () => {
      const h = defaultBusinessHours();
      for (const k of ["mon", "tue", "wed", "thu", "fri"] as DayKey[]) {
        h[k] = { open: "09:00", close: "18:00", closed: false };
      }
      h.sat = { open: "00:00", close: "00:00", closed: true };
      h.sun = { open: "00:00", close: "00:00", closed: true };
      return h;
    },
  },
  {
    id: "retail",
    label: "Retail 10–8",
    desc: "Every day 10 AM – 8 PM",
    apply: () => {
      const h = defaultBusinessHours();
      for (const k of DAY_KEYS) {
        h[k] = { open: "10:00", close: "20:00", closed: false };
      }
      return h;
    },
  },
  {
    id: "half-sat",
    label: "Half Saturday",
    desc: "Weekdays 9–6 · Sat 10–2",
    apply: () => {
      const h = defaultBusinessHours();
      for (const k of ["mon", "tue", "wed", "thu", "fri"] as DayKey[]) {
        h[k] = { open: "09:00", close: "18:00", closed: false };
      }
      h.sat = { open: "10:00", close: "14:00", closed: false };
      h.sun = { open: "00:00", close: "00:00", closed: true };
      return h;
    },
  },
  {
    id: "always",
    label: "24 / 7",
    desc: "Always open",
    apply: () => {
      const h = defaultBusinessHours();
      for (const k of DAY_KEYS) {
        h[k] = { open: "00:00", close: "23:59", closed: false };
      }
      return h;
    },
  },
];
