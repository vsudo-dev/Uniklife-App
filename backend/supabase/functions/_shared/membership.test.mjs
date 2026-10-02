// Run: cd backend/media-worker && node --import tsx --test ../supabase/functions/_shared/membership.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { batchOf, normCode, parseDay, parseMonths, parseValidUntil, tierKeyOf, tierNameOk, tierOf } from "./membership.ts";

test("dates the way staff type them (day first)", () => {
  for (const [input, day] of [
    ["2027-03-31", "2027-03-31"], ["31/03/2027", "2027-03-31"], ["31-03-2027", "2027-03-31"],
    ["31.03.2027", "2027-03-31"], ["1/4/2027", "2027-04-01"], ["31 Mar 2027", "2027-03-31"],
    ["31 March 2027", "2027-03-31"], ["5-Jan-2028", "2028-01-05"], ["29/02/2028", "2028-02-29"],
    ["2027-03-31T10:00:00Z", "2027-03-31"], ["  31/03/2027  ", "2027-03-31"],
  ]) assert.equal(parseDay(input), day, input);
});

test("not a real date is refused, never guessed", () => {
  for (const bad of ["31/02/2027", "29/02/2027", "13/13/2027", "00/01/2027", "2027-13-01", "31 Foo 2027", "tomorrow", "12/2027", "1999-01-01", "2101-01-01", "32/01/2027"]) {
    assert.equal(parseDay(bad), null, bad);
  }
});

test("a bare date means the END of that day in India", () => {
  assert.deepEqual(parseValidUntil("31/03/2027"), { ok: true, value: "2027-03-31T23:59:59+05:30" });
  assert.deepEqual(parseValidUntil(""), { ok: true, value: null });
  assert.equal(parseValidUntil("31/02/2027").ok, false);
  assert.match(parseValidUntil("soon").error, /not a date/);
});

test("validity months", () => {
  for (const [v, n] of [["6", 6], ["12", 12], ["3 months", 3], ["6m", 6], ["1 month", 1], [" 24 ", 24], ["120", 120]]) {
    assert.deepEqual(parseMonths(v), { ok: true, value: n }, v);
  }
  assert.deepEqual(parseMonths(""), { ok: true, value: null });
  for (const bad of ["0", "121", "-3", "six", "1.5", "3 years", "1000"]) assert.equal(parseMonths(bad).ok, false, bad);
});

const tiers = [
  { key: "general", name: "General", rank: 10, validity_months: null, color: null, active: true },
  { key: "gold", name: "Gold", rank: 20, validity_months: 6, color: null, active: true },
  { key: "diamond", name: "Diamond", rank: 30, validity_months: 12, color: null, active: true },
  { key: "platinum-plus", name: "Platinum Plus", rank: 40, validity_months: 24, color: null, active: true },
];
test("tiers match by key or name, any case", () => {
  assert.equal(tierOf("Diamond", tiers), "diamond");
  assert.equal(tierOf(" GOLD ", tiers), "gold");
  assert.equal(tierOf("general", tiers), "general");
  assert.equal(tierOf("platinum  plus", tiers), "platinum-plus"); // spacing / case-insensitive on the name
  assert.equal(tierOf("platinum-plus", tiers), "platinum-plus");
  assert.equal(tierOf("silver", tiers), null);
  assert.equal(tierOf("", tiers), null);
  assert.equal(tierOf("BOSS", tiers), null); // a Uniklife level is not a tier
});

const batches = [
  { id: "11111111-1111-4111-8111-111111111111", code: "Batch 12", name: "May 2026 Hyderabad", starts_on: null, validity_months: 6, ends_on: null, active: true },
  { id: "22222222-2222-4222-8222-222222222222", code: "2026-A", name: null, starts_on: null, validity_months: null, ends_on: null, active: true },
];
test("batches match by code (case and spacing insensitive), id, or exact name", () => {
  assert.equal(batchOf("batch 12", batches)?.id, batches[0].id);
  assert.equal(batchOf("  BATCH   12 ", batches)?.id, batches[0].id);
  assert.equal(batchOf("2026-a", batches)?.id, batches[1].id);
  assert.equal(batchOf(batches[1].id, batches)?.id, batches[1].id);
  assert.equal(batchOf("May 2026 Hyderabad", batches)?.id, batches[0].id);
  assert.equal(batchOf("Batch 13", batches), null);
  assert.equal(batchOf("", batches), null);
  assert.equal(normCode("  A   B "), "a b");
});

test("membership names: one membership however it is typed", () => {
  const tiers = [{ key: "general", name: "General" }, { key: "platinum-plus", name: "Platinum Plus" }];
  for (const v of ["Platinum Plus", "platinum  plus", "PLATINUM-PLUS", "platinum_plus", "Platinum Plus!"]) assert.equal(tierOf(v, tiers), "platinum-plus", v);
  assert.equal(tierOf("Gold", tiers), null);
  assert.equal(tierOf("MSCB", tiers), null);
});

test("a new membership gets the same key the admin form would give it", () => {
  assert.equal(tierKeyOf("Platinum Plus"), "platinum-plus");
  assert.equal(tierKeyOf("  VIP / Founders "), "vip-founders");
});

test("which cells may become a membership name", () => {
  for (const ok of ["Platinum", "Gold Plus", "VIP", "Founders (2026)", "Silver & Bronze", "Tier 3"]) assert.equal(tierNameOk(ok), true, ok);
  for (const bad of ["", "x", "https://example.com/pay", "a".repeat(41), "12,500", "Hello, this is a long note about the member", "$$$", "தமிழ்"]) assert.equal(tierNameOk(bad), false, bad);
});
