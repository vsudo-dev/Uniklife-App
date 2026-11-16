import { describe, expect, it } from "vitest";
import { applyFormat } from "./text-format";

describe("applyFormat", () => {
  it("wraps a selection in bold and toggles it off", () => {
    const on = applyFormat("say hi now", 4, 6, "bold");
    expect(on).toEqual({ value: "say **hi** now", start: 6, end: 8 });
    expect(applyFormat(on.value, on.start, on.end, "bold")).toEqual({ value: "say hi now", start: 4, end: 6 });
  });

  it("inserts italic markers at a caret", () => {
    expect(applyFormat("ab", 1, 1, "italic")).toEqual({ value: "a**b", start: 2, end: 2 });
  });

  it("prefixes selected lines as a bullet or numbered list", () => {
    expect(applyFormat("one\ntwo\nthree", 0, 7, "bullet").value).toBe("- one\n- two\nthree");
    expect(applyFormat("one\n\ntwo", 0, 8, "numbered").value).toBe("1. one\n\n2. two");
    expect(applyFormat("- one\n- two", 0, 11, "bullet").value).toBe("one\ntwo");
  });

  it("inserts a hashtag with a leading space when needed", () => {
    expect(applyFormat("hello", 5, 5, "hashtag")).toEqual({ value: "hello #", start: 7, end: 7 });
    expect(applyFormat("", 0, 0, "hashtag").value).toBe("#");
  });
});
