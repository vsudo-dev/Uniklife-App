/**
 * Tests for the mapper. Run: deno test --allow-none sync-map.test.ts
 *
 * The cases here are the ones that cost real money when they are wrong: an
 * unmapped member level, a partner changing its payload shape, and a diff that
 * never settles and so loops forever.
 */
import { assertEquals } from "jsr:@std/assert@1";
import {
  applyMapping,
  diffForUpdate,
  normalizeForCompare,
  readPath,
  validateMapping,
  type MappingDoc,
} from "./sync-map.ts";

const ALLOW = ["handle", "name", "email", "phone", "uniklife_journey", "city", "company"];

const LEVELS = {
  member_level: {
    "mscb": "msgb",
    "msgb": "msgb",
    "boss bcm": "boss",
    "boss": "boss",
    "ubm": "ubm",
    "sip": "sip",
    "vkm": "vkm",
  },
};

const MAPPING: MappingDoc = {
  fields: [
    { target: "email", source: "$.contact.email", required: true },
    { target: "handle", source: "username", required: true },
    { target: "phone", source: "contact.mobile" },
    { target: "uniklife_journey", source: "membership.tier", value_map: "member_level", required: true },
  ],
};

Deno.test("readPath handles dotted, $-prefixed and indexed paths", () => {
  const p = { a: { b: { c: 1 } }, list: [{ x: "first" }, { x: "second" }] };
  assertEquals(readPath(p, "a.b.c"), 1);
  assertEquals(readPath(p, "$.a.b.c"), 1);
  assertEquals(readPath(p, "list[1].x"), "second");
  assertEquals(readPath(p, "a.missing.c"), undefined);
  assertEquals(readPath(p, ""), undefined);
});

Deno.test("maps a well-formed partner record", () => {
  const r = applyMapping(
    {
      username: "ravi_textiles",
      contact: { email: "ravi@example.com", mobile: "+91 98765 43210" },
      membership: { tier: "MSCB" },
    },
    MAPPING,
    LEVELS,
    ALLOW,
  );
  assertEquals(r.errors, []);
  assertEquals(r.values.email, "ravi@example.com");
  assertEquals(r.values.handle, "ravi_textiles");
  // The whole point: MSCB is translated, not stored verbatim and not defaulted.
  assertEquals(r.values.uniklife_journey, "msgb");
});

Deno.test("an unmapped member level fails the row instead of defaulting to boss", () => {
  const r = applyMapping(
    {
      username: "x",
      contact: { email: "x@example.com" },
      membership: { tier: "PLATINUM" },
    },
    MAPPING,
    LEVELS,
    ALLOW,
  );
  assertEquals(r.values.uniklife_journey, undefined);
  assertEquals(r.errors.length, 1);
  assertEquals(r.errors[0].includes("PLATINUM"), true);
});

Deno.test("canonical level names need no value map entry", () => {
  // The partner uses BOSS/UBM/MSGB/SIP/VKM — the same words this platform
  // uses — so identity rows would be pure friction.
  for (const [sent, expected] of [
    ["MSGB", "msgb"],
    ["msgb", "msgb"],
    [" Vkm ", "vkm"],
    ["BOSS", "boss"],
  ]) {
    const r = applyMapping(
      { username: "u", contact: { email: "u@e.com" }, membership: { tier: sent } },
      MAPPING,
      {},                    // deliberately empty: no value map configured
      ALLOW,
    );
    assertEquals(r.errors, []);
    assertEquals(r.values.uniklife_journey, expected);
  }
});

Deno.test("a near-miss still fails — recognising the five is not a fallback", () => {
  // MSCB is not a level. It must not be quietly read as MSGB.
  for (const bad of ["MSCB", "PLATINUM", "Boss BCM", "tier-3"]) {
    const r = applyMapping(
      { username: "u", contact: { email: "u@e.com" }, membership: { tier: bad } },
      MAPPING,
      {},
      ALLOW,
    );
    assertEquals(r.values.uniklife_journey, undefined);
    assertEquals(r.errors.length, 1);
  }
});

Deno.test("a value map still wins over canonical recognition", () => {
  const r = applyMapping(
    { username: "u", contact: { email: "u@e.com" }, membership: { tier: "BOSS" } },
    MAPPING,
    { member_level: { boss: "vkm" } }, // deliberate override
    ALLOW,
  );
  assertEquals(r.values.uniklife_journey, "vkm");
});

Deno.test("level mapped with no value_map at all is still validated", () => {
  const m: MappingDoc = { fields: [{ target: "uniklife_journey", source: "lvl" }] };
  assertEquals(applyMapping({ lvl: "SIP" }, m, {}, ALLOW).values.uniklife_journey, "sip");
  const bad = applyMapping({ lvl: "GOLD" }, m, {}, ALLOW);
  assertEquals(bad.errors.length, 1);
  assertEquals(bad.errors[0].includes("not a member level"), true);
});

Deno.test("a column off the allowlist is refused", () => {
  const r = applyMapping({ x: 1 }, { fields: [{ target: "password_hash", source: "x" }] }, {}, ALLOW);
  assertEquals(Object.keys(r.values).length, 0);
  assertEquals(r.errors[0].includes("not a syncable column"), true);
});

Deno.test("a required field that goes missing is reported, not written as null", () => {
  const r = applyMapping({ username: "x", membership: { tier: "BOSS" } }, MAPPING, LEVELS, ALLOW);
  assertEquals("email" in r.values, false);
  assertEquals(r.errors.some((e) => e.includes("email")), true);
});

Deno.test("objects and arrays are refused rather than stringified", () => {
  const r = applyMapping(
    { username: { first: "a" }, contact: { email: "a@b.c" }, membership: { tier: "BOSS" } },
    MAPPING,
    LEVELS,
    ALLOW,
  );
  assertEquals(r.errors.some((e) => e.includes("expected a single value")), true);
});

Deno.test("phone comparison ignores formatting, so a diff can settle", () => {
  assertEquals(
    normalizeForCompare("phone", "+91 98765-43210"),
    normalizeForCompare("phone", "+919876543210"),
  );
  assertEquals(
    normalizeForCompare("email", "Ravi@Example.com"),
    normalizeForCompare("email", "ravi@example.com"),
  );
});

Deno.test("identical values produce no update — the loop-breaker", () => {
  const d = diffForUpdate(
    { phone: "+91 98765 43210", email: "a@b.c" },
    { phone: "+919876543210", email: "A@B.c" },
    { phone: "remote", email: "remote" },
  );
  assertEquals(Object.keys(d.update).length, 0);
});

Deno.test("ownership decides who wins, and 'both' records a conflict", () => {
  const d = diffForUpdate(
    { phone: "111", uniklife_journey: "vkm", city: "Guntur" },
    { phone: "222", uniklife_journey: "boss", city: "Vijayawada" },
    { phone: "remote", uniklife_journey: "remote", city: "local" },
  );
  assertEquals(d.update.phone, "111");
  assertEquals(d.update.uniklife_journey, "vkm");
  assertEquals("city" in d.update, false);
  assertEquals(d.ignored, ["city"]);
});

Deno.test("unknown fields default to local ownership — do nothing rather than overwrite", () => {
  const d = diffForUpdate({ company: "New Ltd" }, { company: "Old Ltd" }, {});
  assertEquals(Object.keys(d.update).length, 0);
  assertEquals(d.ignored, ["company"]);
});

Deno.test("validateMapping catches the mistakes worth catching early", () => {
  const v = validateMapping(
    {
      fields: [
        { target: "email", source: "a" },
        { target: "email", source: "b" },
        { target: "secret_token", source: "c" },
        { target: "uniklife_journey", source: "d", default: "boss" },
      ],
    },
    ALLOW,
    [],
  );
  assertEquals(v.errors.some((e) => e.includes("more than once")), true);
  assertEquals(v.errors.some((e) => e.includes("not a syncable column")), true);
  // A default on member level is exactly how silent demotions happen.
  assertEquals(v.warnings.some((w) => w.includes("silent demotion")), true);
});
