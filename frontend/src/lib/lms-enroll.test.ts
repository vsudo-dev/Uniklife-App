import { describe, expect, it } from "vitest";
import { enrollResultFromError, withTimeout } from "./lms-enroll";

describe("enrollResultFromError", () => {
  it("no error is a fresh enrolment", () => {
    expect(enrollResultFromError(null)).toEqual({ ok: true, already: false });
  });
  it("a duplicate row counts as already enrolled", () => {
    expect(enrollResultFromError({ code: "23505", message: "duplicate key" })).toEqual({ ok: true, already: true });
  });
  it("names the paid gate", () => {
    const r = enrollResultFromError({ code: "42501", hint: "purchase_required", message: "This course needs to be purchased" });
    expect(r).toEqual({ ok: false, error: "This course needs to be purchased first." });
  });
  it("passes the level gate message through", () => {
    const r = enrollResultFromError({ code: "42501", hint: "level_required", message: "This course is not open to BOSS members" });
    expect(r).toEqual({ ok: false, error: "This course is not open to BOSS members" });
  });
  it("reports a timeout plainly", () => {
    const r = enrollResultFromError({ code: "timeout" });
    expect(r.ok).toBe(false);
  });
});

describe("withTimeout", () => {
  it("returns the value when it settles in time", async () => {
    await expect(withTimeout(Promise.resolve(1), 50, 2)).resolves.toBe(1);
  });
  it("returns the fallback when it hangs", async () => {
    await expect(withTimeout(new Promise<number>(() => {}), 10, 2)).resolves.toBe(2);
  });
});
