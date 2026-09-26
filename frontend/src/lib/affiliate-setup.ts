/* ---------------------------------------------------------------------------
   AI affiliate setup — the pure half.

   `draftAffiliateSetup()` in affiliate-ai.ts asks the platform AI to turn one
   plain-language prompt ("BOSS ₹5,000 … 20% capped at ₹5,000 …") into prices
   and commissions for every membership level and course. This file holds the
   parts that must not trust the model: parsing its reply, dropping ids it
   invented, and forcing every number into the same bands the Pricing &
   commission tab enforces. It has no Supabase/browser imports so vitest can
   exercise it directly.
--------------------------------------------------------------------------- */

export type CommissionKind = "percent" | "flat";

export type SetupRow = {
  price_inr: number;
  commission_kind: CommissionKind;
  commission_value: number;
  max_commission_inr: number | null;
  hold_days: number;
  active: boolean;
};

export type SetupLevelRow = SetupRow & { level: string };
export type SetupCourseRow = SetupRow & { course_id: string };

export type SetupPlan = {
  levels: SetupLevelRow[];
  courses: SetupCourseRow[];
  notes: string[];
};

/** Current saved values, when known — used as the fallback for any field the
    model leaves out. */
export type CurrentValues = Partial<SetupRow>;

export type SetupContext = {
  levels: { level: string; code: string; currentPrice?: number; current?: CurrentValues }[];
  courses: {
    courseId: string;
    title: string;
    currentPrice?: number;
    isFree: boolean;
    current?: CurrentValues;
  }[];
};

export const MAX_PERCENT = 50;
export const MAX_HOLD_DAYS = 180;
export const DEFAULT_HOLD_DAYS = 30;

/**
 * The Pricing & commission rules, shared by that tab and the AI review table.
 * Returns a human message for the first problem, or null when the row is fine.
 */
export function checkCommission(
  priceInr: number,
  kind: CommissionKind,
  value: number,
  holdDays: number,
): string | null {
  if (!Number.isFinite(value) || value < 0) return "Commission must be a number of zero or more.";
  if (kind === "percent" && value > MAX_PERCENT)
    return "A commission over 50% is refused — check the decimal point.";
  if (kind === "flat" && priceInr > 0 && value > priceInr) return "A flat commission cannot exceed the price.";
  if (!Number.isFinite(holdDays) || holdDays < 0 || holdDays > MAX_HOLD_DAYS)
    return "Hold days must be between 0 and 180.";
  return null;
}

/** Pull the first JSON object out of a model reply that may be fenced. */
export function parseModelJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```\s*$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(cleaned.slice(start, end + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Numbers may come back as "5,000" or "₹5000" — accept those, nothing else. */
function toNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const s = v.replace(/[₹,\s%]/g, "").replace(/^inr/i, "");
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function normaliseRow(
  o: Record<string, unknown>,
  label: string,
  current: CurrentValues | undefined,
  currentPrice: number | undefined,
  allowFree: boolean,
  notes: string[],
): SetupRow | null {
  let price = toNum(o.price_inr);
  if (price == null) price = currentPrice ?? current?.price_inr ?? null;
  if (price == null) {
    notes.push(`${label}: no price given and none on file — left out.`);
    return null;
  }
  if (price < 0) {
    notes.push(`${label}: negative price ${price} — left out.`);
    return null;
  }
  price = Math.round(price);
  if (price === 0 && !allowFree) {
    notes.push(`${label}: a level cannot be priced at ₹0 — left out.`);
    return null;
  }

  const kindRaw = typeof o.commission_kind === "string" ? o.commission_kind.toLowerCase() : "";
  const kind: CommissionKind =
    kindRaw === "flat" ? "flat" : kindRaw === "percent" ? "percent" : current?.commission_kind ?? "percent";

  let value = toNum(o.commission_value);
  if (value == null) value = current?.commission_value ?? (kind === "percent" ? 20 : 0);
  if (value < 0) {
    notes.push(`${label}: negative commission raised to 0.`);
    value = 0;
  }
  if (kind === "percent" && value > MAX_PERCENT) {
    notes.push(`${label}: commission ${value}% lowered to the ${MAX_PERCENT}% ceiling.`);
    value = MAX_PERCENT;
  }
  if (kind === "flat" && price > 0 && value > price) {
    notes.push(`${label}: flat commission ₹${value} lowered to the ₹${price} price.`);
    value = price;
  }
  value = kind === "percent" ? Math.round(value * 100) / 100 : Math.round(value);

  let cap: number | null;
  if ("max_commission_inr" in o) {
    const c = toNum(o.max_commission_inr);
    cap = c != null && c > 0 ? Math.round(c) : null;
    if (c != null && c < 0) notes.push(`${label}: negative cap removed.`);
  } else {
    cap = current?.max_commission_inr ?? null;
  }
  if (kind === "flat") cap = null;

  let hold = toNum(o.hold_days);
  if (hold == null) hold = current?.hold_days ?? DEFAULT_HOLD_DAYS;
  const clampedHold = Math.min(MAX_HOLD_DAYS, Math.max(0, Math.round(hold)));
  if (clampedHold !== Math.round(hold)) {
    notes.push(`${label}: hold of ${hold} days clamped to ${clampedHold}.`);
  }

  const active =
    typeof o.active === "boolean" ? o.active : current?.active ?? true;

  return {
    price_inr: price,
    commission_kind: kind,
    commission_value: value,
    max_commission_inr: cap,
    hold_days: clampedHold,
    active,
  };
}

/**
 * Turn the model's reply into a plan that only names real levels and courses
 * and only carries numbers the save API will accept. Anything dropped or
 * clamped is explained in `notes`. Returns null if the reply is not JSON.
 */
export function normaliseSetupPlan(raw: string, ctx: SetupContext): SetupPlan | null {
  const j = parseModelJson(raw);
  if (!j) return null;

  const notes: string[] = Array.isArray(j.notes)
    ? j.notes.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
    : [];

  const levels: SetupLevelRow[] = [];
  const seenLevels = new Set<string>();
  for (const item of Array.isArray(j.levels) ? j.levels : []) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const key = typeof o.level === "string" ? o.level.trim().toLowerCase() : "";
    const hit = ctx.levels.find((l) => l.level.toLowerCase() === key || l.code.toLowerCase() === key);
    if (!hit) {
      notes.push(`Dropped unknown level "${String(o.level ?? "")}".`);
      continue;
    }
    if (seenLevels.has(hit.level)) {
      notes.push(`${hit.code}: listed twice — kept the first.`);
      continue;
    }
    seenLevels.add(hit.level);
    const row = normaliseRow(o, hit.code, hit.current, hit.currentPrice, false, notes);
    if (row) levels.push({ level: hit.level, ...row });
  }

  const courses: SetupCourseRow[] = [];
  const seenCourses = new Set<string>();
  for (const item of Array.isArray(j.courses) ? j.courses : []) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.course_id === "string" ? o.course_id.trim() : "";
    const hit = ctx.courses.find((c) => c.courseId === id);
    if (!hit) {
      notes.push(`Dropped unknown course id "${id || "(missing)"}".`);
      continue;
    }
    if (seenCourses.has(id)) {
      notes.push(`${hit.title}: listed twice — kept the first.`);
      continue;
    }
    seenCourses.add(id);
    const row = normaliseRow(
      o,
      hit.title,
      hit.current,
      hit.isFree ? 0 : hit.currentPrice,
      true,
      notes,
    );
    if (row) courses.push({ course_id: id, ...row });
  }

  return { levels, courses, notes };
}
