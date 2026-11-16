import { describe, expect, it } from "vitest";
import { isPickerAppId } from "./google-drive-client";

/* Regression: the check used /^d{6,}$/ (backslash lost), which matched the letter "d" and so warned
   "GOOGLE_PICKER_APP_ID should be the numeric project number" for the correct numeric value. */
describe("isPickerAppId", () => {
  it("accepts a numeric Google Cloud project number", () => {
    expect(isPickerAppId("53190945882")).toBe(true);
    expect(isPickerAppId(" 53190945882 ")).toBe(true);
  });
  it("rejects empty, short, or non-numeric values", () => {
    expect(isPickerAppId("")).toBe(false);
    expect(isPickerAppId(undefined)).toBe(false);
    expect(isPickerAppId("12345")).toBe(false);
    expect(isPickerAppId("uniklife-project")).toBe(false);
    expect(isPickerAppId("dddddd")).toBe(false);
    expect(isPickerAppId("5319094588x")).toBe(false);
  });
});
