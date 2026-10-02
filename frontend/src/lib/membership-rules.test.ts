import { describe, expect, it } from "vitest";
import { courseAllowsLevel, courseAudienceLabel } from "./lms";
import { describeBatchRules, monthsLabel, validityState } from "./admin-membership";

const open = { all: true, levels: [] as never[] };
const course = (over: Record<string, unknown> = {}) => ({ audience: open, audienceTiers: [] as string[], audienceBatches: [] as string[], ...over });

describe("course audience: level AND membership AND batch", () => {
  it("an unrestricted course is open to everyone, known membership or not", () => {
    expect(courseAllowsLevel(course(), "boss", null)).toBe(true);
    expect(courseAllowsLevel(course(), "boss", { tierKey: "general", batchId: null })).toBe(true);
  });

  it("membership not yet loaded never blocks (no flash-shut)", () => {
    expect(courseAllowsLevel(course({ audienceTiers: ["diamond"] }), "boss", null)).toBe(true);
    expect(courseAllowsLevel(course({ audienceTiers: ["diamond"] }), "boss", undefined)).toBe(true);
  });

  it("a tier-limited course admits only those memberships", () => {
    const c = course({ audienceTiers: ["diamond", "gold"] });
    expect(courseAllowsLevel(c, "boss", { tierKey: "diamond", batchId: null })).toBe(true);
    expect(courseAllowsLevel(c, "boss", { tierKey: "gold", batchId: null })).toBe(true);
    expect(courseAllowsLevel(c, "boss", { tierKey: "general", batchId: null })).toBe(false);
  });

  it("a batch-limited course admits only members of those batches; no batch = no", () => {
    const c = course({ audienceBatches: ["b1", "b2"] });
    expect(courseAllowsLevel(c, "boss", { tierKey: "general", batchId: "b2" })).toBe(true);
    expect(courseAllowsLevel(c, "boss", { tierKey: "general", batchId: "b9" })).toBe(false);
    expect(courseAllowsLevel(c, "boss", { tierKey: "general", batchId: null })).toBe(false);
  });

  it("all three rules must pass together", () => {
    const c = course({ audience: { all: false, levels: ["ubm"] }, audienceTiers: ["gold"], audienceBatches: ["b1"] });
    const ok = { tierKey: "gold", batchId: "b1" };
    expect(courseAllowsLevel(c, "ubm", ok)).toBe(true);
    expect(courseAllowsLevel(c, "boss", ok)).toBe(false);
    expect(courseAllowsLevel(c, "ubm", { ...ok, tierKey: "general" })).toBe(false);
    expect(courseAllowsLevel(c, "ubm", { ...ok, batchId: "b2" })).toBe(false);
  });

  it("the label names the membership and batches", () => {
    expect(courseAudienceLabel(course({ audienceTiers: ["diamond", "platinum-plus"], audienceBatches: ["b1"] }))).toContain("Diamond / Platinum Plus membership");
    expect(courseAudienceLabel(course({ audienceBatches: ["b1"] }))).toContain("selected batches");
  });
});

describe("validity helpers", () => {
  const now = Date.parse("2026-10-02T00:00:00Z");
  it("classifies an end date", () => {
    expect(validityState(null, now)).toBe("none");
    expect(validityState("2026-09-01T00:00:00Z", now)).toBe("expired");
    expect(validityState("2026-10-20T00:00:00Z", now)).toBe("soon");
    expect(validityState("2027-03-31T00:00:00Z", now)).toBe("active");
  });
  it("words periods and rules", () => {
    expect(monthsLabel(null)).toBe("No limit");
    expect(monthsLabel(6)).toBe("6 months");
    expect(monthsLabel(12)).toBe("1 year");
    expect(monthsLabel(24)).toBe("2 years");
    expect(monthsLabel(1)).toBe("1 month");
    expect(describeBatchRules({ startsOn: null, validityMonths: null, endsOn: null })).toBe("No time limit");
    expect(describeBatchRules({ startsOn: null, validityMonths: 3, endsOn: null })).toBe("3 months from when a member is added");
    expect(describeBatchRules({ startsOn: null, validityMonths: 3, endsOn: "2027-03-31" })).toMatch(/^Access ends .*2027/);
  });
});
