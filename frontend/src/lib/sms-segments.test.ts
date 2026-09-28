import { describe, expect, it } from "vitest";
import { smsSegments } from "./sms-segments";

describe("smsSegments", () => {
  it("counts an empty message as zero segments", () => {
    expect(smsSegments("")).toMatchObject({ encoding: "GSM-7", length: 0, segments: 0 });
  });

  it("fits 160 GSM-7 characters in one segment and splits at 153 after", () => {
    expect(smsSegments("a".repeat(160))).toMatchObject({ segments: 1, perSegment: 160 });
    expect(smsSegments("a".repeat(161))).toMatchObject({ segments: 2, perSegment: 153 });
    expect(smsSegments("a".repeat(307))).toMatchObject({ segments: 3 });
  });

  it("counts GSM extension characters as two slots", () => {
    expect(smsSegments("{}").length).toBe(4);
    expect(smsSegments("€".repeat(80))).toMatchObject({ encoding: "GSM-7", length: 160, segments: 1 });
  });

  it("switches to UCS-2 for any non-GSM character", () => {
    expect(smsSegments("₹" + "a".repeat(69))).toMatchObject({ encoding: "UCS-2", segments: 1, perSegment: 70 });
    expect(smsSegments("₹" + "a".repeat(70))).toMatchObject({ encoding: "UCS-2", segments: 2, perSegment: 67 });
  });

  it("keeps the recommended OTP text in one GSM-7 segment", () => {
    const otp =
      "Your Uniklife verification code is 123456. It is valid for 10 minutes. Do not share it with anyone.";
    expect(smsSegments(otp)).toMatchObject({ encoding: "GSM-7", segments: 1 });
  });
});
