import { describe, expect, it } from "vitest";
import { checkCommission, normaliseSetupPlan, parseModelJson, type SetupContext } from "./affiliate-setup";

const ctx: SetupContext = {
  levels: [
    { level: "boss", code: "BOSS", currentPrice: 4000, current: { price_inr: 4000, commission_kind: "percent", commission_value: 10, max_commission_inr: null, hold_days: 14, active: true } },
    { level: "ubm", code: "UBM" },
  ],
  courses: [
    { courseId: "c1", title: "Sales 101", currentPrice: 2000, isFree: false },
    { courseId: "c2", title: "Free intro", isFree: true },
  ],
};

describe("parseModelJson", () => {
  it("strips code fences and surrounding prose", () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseModelJson('Here you go: {"a":2} thanks')).toEqual({ a: 2 });
  });
  it("returns null for junk", () => {
    expect(parseModelJson("no json here")).toBeNull();
    expect(parseModelJson("{broken")).toBeNull();
  });
});

describe("normaliseSetupPlan", () => {
  it("returns null when the reply is not JSON", () => {
    expect(normaliseSetupPlan("sorry", ctx)).toBeNull();
  });

  it("accepts codes, clamps percent and hold, and notes it", () => {
    const plan = normaliseSetupPlan(
      JSON.stringify({
        levels: [{ level: "UBM", price_inr: "₹10,000", commission_kind: "percent", commission_value: 80, max_commission_inr: 5000, hold_days: 400, active: true }],
        courses: [],
        notes: ["ok"],
      }),
      ctx,
    )!;
    expect(plan.levels).toEqual([
      { level: "ubm", price_inr: 10000, commission_kind: "percent", commission_value: 50, max_commission_inr: 5000, hold_days: 180, active: true },
    ]);
    expect(plan.notes[0]).toBe("ok");
    expect(plan.notes.some((n) => n.includes("50%"))).toBe(true);
    expect(plan.notes.some((n) => n.includes("180"))).toBe(true);
  });

  it("drops unknown ids and duplicates", () => {
    const plan = normaliseSetupPlan(
      JSON.stringify({
        levels: [{ level: "gold", price_inr: 1 }, { level: "boss", price_inr: 5000 }, { level: "boss", price_inr: 6000 }],
        courses: [{ course_id: "nope", price_inr: 100 }],
      }),
      ctx,
    )!;
    expect(plan.levels.map((l) => l.price_inr)).toEqual([5000]);
    expect(plan.courses).toEqual([]);
    expect(plan.notes.filter((n) => /Dropped|twice/.test(n))).toHaveLength(3);
  });

  it("keeps current values for fields the model left out", () => {
    const plan = normaliseSetupPlan(JSON.stringify({ levels: [{ level: "boss", commission_value: 20 }] }), ctx)!;
    expect(plan.levels[0]).toEqual({
      level: "boss", price_inr: 4000, commission_kind: "percent", commission_value: 20, max_commission_inr: null, hold_days: 14, active: true,
    });
  });

  it("defaults hold to 30, lowers flat above price, drops cap on flat", () => {
    const plan = normaliseSetupPlan(
      JSON.stringify({ courses: [{ course_id: "c1", price_inr: 1500, commission_kind: "flat", commission_value: 2000, max_commission_inr: 300 }] }),
      ctx,
    )!;
    expect(plan.courses[0]).toMatchObject({ price_inr: 1500, commission_value: 1500, max_commission_inr: null, hold_days: 30 });
  });

  it("allows a free course but refuses a zero-priced level", () => {
    const plan = normaliseSetupPlan(
      JSON.stringify({ levels: [{ level: "ubm", price_inr: 0 }], courses: [{ course_id: "c1", price_inr: 0 }] }),
      ctx,
    )!;
    expect(plan.levels).toEqual([]);
    expect(plan.courses[0].price_inr).toBe(0);
    expect(plan.notes.some((n) => n.includes("UBM"))).toBe(true);
  });
});

describe("checkCommission", () => {
  it("applies the Pricing tab rules", () => {
    expect(checkCommission(1000, "percent", 20, 30)).toBeNull();
    expect(checkCommission(1000, "percent", 51, 30)).toMatch(/50%/);
    expect(checkCommission(1000, "flat", 1001, 30)).toMatch(/exceed/);
    expect(checkCommission(1000, "flat", 100, 181)).toMatch(/180/);
    expect(checkCommission(1000, "percent", -1, 30)).toMatch(/zero or more/);
  });
});
