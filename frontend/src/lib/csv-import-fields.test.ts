import { describe, expect, it } from "vitest";
import { guessMapping, sniffColumns } from "./csv";

const map = (header: string[]) => guessMapping(header) as Record<string, number>;
const col = (header: string[], key: string) => header[map(header)[key]] ?? null;

describe("batch, membership and LMS validity columns", () => {
  it("recognises the headers staff really use", () => {
    const h = ["Full Name", "Email ID", "Mobile No", "Batch No", "Membership Type", "Valid Till", "Validity (Months)", "Level"];
    expect(col(h, "name")).toBe("Full Name");
    expect(col(h, "email")).toBe("Email ID");
    expect(col(h, "batch")).toBe("Batch No");
    expect(col(h, "membership_tier")).toBe("Membership Type");
    expect(col(h, "valid_until")).toBe("Valid Till");
    expect(col(h, "validity_months")).toBe("Validity (Months)");
    expect(col(h, "uniklife_journey")).toBe("Level");
  });

  it("'Batch' alone is the BATCH column now — it is no longer swallowed by Member level", () => {
    const h = ["Name", "Email", "Batch"];
    expect(col(h, "batch")).toBe("Batch");
    expect(col(h, "uniklife_journey")).toBeNull();
  });

  it.each([["Cohort No."], ["Batch Number"], ["Batch Code"], ["Cohort"]])("%s → batch", (header) => {
    expect(col(["Name", "Email", header], "batch")).toBe(header);
  });

  it.each([["Expiry Date"], ["Access Until"], ["LMS Valid Until"], ["End Date"], ["Expires On"]])("%s → LMS valid until", (header) => {
    expect(col(["Name", "Email", header], "valid_until")).toBe(header);
  });

  it.each([["Membership Tier"], ["Membership Level"], ["Package"], ["Member Tier"]])("%s → membership", (header) => {
    expect(col(["Name", "Email", header], "membership_tier")).toBe(header);
  });

  it("old sheets still map: Plan / Tier / Membership are the Member level, Type is the business type", () => {
    for (const h of ["Plan", "Tier", "Membership"]) expect(col(["Name", "Email", h], "uniklife_journey")).toBe(h);
    const withType = ["Name", "Email", "Type"];
    expect(col(withType, "business_type")).toBe("Type");
    expect(col(withType, "membership_tier")).toBeNull();
  });

  it("'Membership Type' goes to membership, not to Business type", () => {
    const h = ["Name", "Email", "Business Type", "Membership Type"];
    expect(col(h, "business_type")).toBe("Business Type");
    expect(col(h, "membership_tier")).toBe("Membership Type");
  });

  it("every other existing column still maps as before", () => {
    const h = ["Name", "Email", "Phone", "Business Name", "City", "District", "Groups", "Communities", "GSTIN"];
    for (const [k, header] of [["phone", "Phone"], ["business_name", "Business Name"], ["city", "City"], ["district", "District"], ["groups", "Groups"], ["communities", "Communities"], ["gstin", "GSTIN"]] as const) {
      expect(col(h, k)).toBe(header);
    }
  });
});

describe("sniffColumns: look at the values, not just the header", () => {
  const tiers = ["general", "gold", "diamond"];
  const rowsOf = (vals: string[]) => vals.map((v) => ["x", v]);

  it("an old sheet's 'batch' column that holds BOSS/UBM/… is the Member level", () => {
    const header = ["Name", "Batch"];
    const guess = guessMapping(header);
    const out = sniffColumns(header, rowsOf(["BOSS", "UBM", "boss", "SIP", "VKM"]), guess, tiers);
    expect(out.uniklife_journey).toBe(1);
    expect(out.batch).toBe(-1);
  });

  it("a real batch column ('Batch 12') is left alone", () => {
    const header = ["Name", "Batch"];
    const out = sniffColumns(header, rowsOf(["Batch 12", "Batch 12", "Batch 13", "Batch 13"]), guessMapping(header), tiers);
    expect(out.batch).toBe(1);
    expect(out.uniklife_journey).toBe(-1);
  });

  it("a 'Membership' / 'Tier' column holding Diamond / Gold becomes MEMBERSHIP, not level", () => {
    for (const h of ["Membership", "Tier", "Plan"]) {
      const header = ["Name", h];
      const out = sniffColumns(header, rowsOf(["Diamond", "Gold", "diamond", "General", "Gold"]), guessMapping(header), tiers);
      expect(out.membership_tier, h).toBe(1);
      expect(out.uniklife_journey, h).toBe(-1);
    }
  });

  it("a Membership column that holds levels (an old sheet) stays the Member level", () => {
    const header = ["Name", "Membership"];
    const out = sniffColumns(header, rowsOf(["BOSS", "UBM", "SIP", "VKM", "MSGB"]), guessMapping(header), tiers);
    expect(out.uniklife_journey).toBe(1);
    expect(out.membership_tier).toBe(-1);
  });

  it("one stray cell cannot hijack a column (needs 80% to fit)", () => {
    const header = ["Name", "Membership"];
    const out = sniffColumns(header, rowsOf(["BOSS", "UBM", "SIP", "Diamond", "VKM", "MSGB"]), guessMapping(header), tiers);
    expect(out.uniklife_journey).toBe(1);
  });

  it("never moves a column onto a field that already has one", () => {
    // The sheet already has a real Membership Tier column, so a Level column full of
    // tier names is left where it is (the server still reads such cells as membership
    // when the membership column is blank, but the mapping is not silently rearranged).
    const header = ["Name", "Level", "Membership Tier"];
    const rows = [["a", "Diamond", "Gold"], ["b", "Gold", "Gold"], ["c", "Diamond", "Diamond"], ["d", "Gold", "General"]];
    const out = sniffColumns(header, rows, guessMapping(header), tiers);
    expect(out.membership_tier).toBe(2);
    expect(out.uniklife_journey).toBe(1);
  });

  it("a Level column full of tier names, with no membership column, IS moved", () => {
    const header = ["Name", "Level"];
    const out = sniffColumns(header, rowsOf(["Diamond", "Gold", "Gold", "Diamond"]), guessMapping(header), tiers);
    expect(out.membership_tier).toBe(1);
    expect(out.uniklife_journey).toBe(-1);
  });

  it("tiny samples are not guessed from", () => {
    const header = ["Name", "Membership"];
    const out = sniffColumns(header, rowsOf(["Diamond", "Gold"]), guessMapping(header), tiers);
    expect(out.uniklife_journey).toBe(1);
  });

  it("custom memberships staff added are recognised too", () => {
    const header = ["Name", "Tier"];
    const out = sniffColumns(header, rowsOf(["Platinum Plus", "platinum plus", "Gold", "Platinum Plus"]), guessMapping(header), [...tiers, "platinum plus"]);
    expect(out.membership_tier).toBe(1);
  });
});
