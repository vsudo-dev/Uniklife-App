import { describe, expect, it } from "vitest";
import { cleanEmail, cleanImportRows, cleanName, cleanPhone } from "./import-clean";

describe("cleanEmail", () => {
  it.each([
    ["mallesh.nandu831@gmail.con", "mallesh.nandu831@gmail.com"],
    ["ravi@gmail.co", "ravi@gmail.com"],
    ["ravi@gamil.com", "ravi@gmail.com"],
    ["ravi@gmial.com", "ravi@gmail.com"],
    ["  Ravi@Gmail.COM ", "ravi@gmail.com"],
    ["ravi@gmail.com.", "ravi@gmail.com"],
    ["ravi@gmail,com", "ravi@gmail.com"],
    ["mailto:ravi@gmail.com", "ravi@gmail.com"],
    ["ravi@yahoo.con", "ravi@yahoo.com"],
    ["ravi@hotmail.co", "ravi@hotmail.com"],
    ["ravi@company.con", "ravi@company.com"],
  ])("%s -> %s", (a, b) => expect(cleanEmail(a)).toBe(b));

  it.each(["ravi@yahoo.co.in", "ravi@yahoo.in", "ravi@startup.co", "ravi@firm.co.in", "ravi@gmail.com"])(
    "leaves real domain %s alone",
    (e) => expect(cleanEmail(e)).toBe(e),
  );
});

describe("cleanPhone", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["+91 98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["00919876543210", "+919876543210"],
    ["9.87654321E+09", "+919876543210"],
    ["9876543210.0", "+919876543210"],
    ["9876543210, 9123456789", "+919876543210"],
    ["+1 415 555 2671", "+14155552671"],
  ])("%s -> %s", (a, b) => expect(cleanPhone(a)).toEqual({ value: b, suspect: false }));

  it("keeps a landline as typed and flags it", () => {
    expect(cleanPhone("0484 2345678")).toEqual({ value: "0484 2345678", suspect: true });
  });
  it("flags a short number", () => expect(cleanPhone("12345").suspect).toBe(true));
});

describe("cleanName", () => {
  it.each([
    ["SAIKANTH VANGA", "Saikanth Vanga"],
    ["Sai Sai Saikanth", "Sai Saikanth"],
    ["SAI SAI SAIKANTH", "Sai Saikanth"],
    ["ravi  kumar", "Ravi Kumar"],
    ["K.ABHISHEK REDDY", "K. Abhishek Reddy"],
    ["K ABHISHEK REDDY", "K Abhishek Reddy"],
    ["P.V.S. RAO", "P.V.S. Rao"],
    ["RAVI REDDY-NAIDU", "Ravi Reddy-Naidu"],
    ["Ravi Ravi", "Ravi"],
  ])("%s -> %s", (a, b) => expect(cleanName(a)).toBe(b));

  it.each(["Sai Saikanth", "Ravi McDonald", "Anil DSouza", "Deepak Menon"])("leaves %s alone", (n) =>
    expect(cleanName(n)).toBe(n),
  );
});

describe("cleanImportRows", () => {
  it("cleans mapped columns and reports each change", () => {
    const r = cleanImportRows(
      [["SAI SAI SAIKANTH", "sai@gmail.con", "98765 43210"], ["Asha Nair", "asha@gmail.com", "+919876543211"]],
      { name: 0, email: 1, phone: 2 },
    );
    expect(r.rows[0]).toEqual(["Sai Saikanth", "sai@gmail.com", "+919876543210"]);
    expect(r.rows[1]).toEqual(["Asha Nair", "asha@gmail.com", "+919876543211"]);
    expect(r.changes.map((c) => c.field)).toEqual(["name", "email", "phone"]);
  });
});
