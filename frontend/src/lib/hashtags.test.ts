import { describe, expect, it } from "vitest";
import { extractHashtags, hashtagHref, hasHashtag, splitHashtags } from "./hashtags";

describe("splitHashtags", () => {
  it("finds tags and keeps surrounding text", () => {
    expect(splitHashtags("Join us #UBM, now")).toEqual([
      { type: "text", value: "Join us " },
      { type: "tag", value: "#UBM", tag: "ubm" },
      { type: "text", value: ", now" },
    ]);
  });

  it("ignores # after a word character or slash", () => {
    expect(extractHashtags("abc#x C# site.com/#part")).toEqual([]);
  });

  it("needs a letter or digit after #", () => {
    expect(extractHashtags("# heading #_x ##")).toEqual([]);
    expect(extractHashtags("#2026 #a_b")).toEqual(["2026", "a_b"]);
  });

  it("handles Telugu and Hindi with combining marks", () => {
    expect(extractHashtags("#తెలుగు and #व्यापार!")).toEqual(["తెలుగు", "व्यापार"]);
  });

  it("stops at punctuation and newlines", () => {
    expect(extractHashtags("#one. #two,\n#three")).toEqual(["one", "two", "three"]);
  });
});

describe("hasHashtag", () => {
  it("matches exactly, case-insensitively", () => {
    expect(hasHashtag("Go #UBMx", "ubm")).toBe(false);
    expect(hasHashtag("Go #Ubm", "#UBM")).toBe(true);
  });
});

describe("hashtagHref", () => {
  it("lowercases and encodes", () => {
    expect(hashtagHref("#UBM")).toBe("/hashtag/ubm");
    expect(hashtagHref("తెలుగు")).toBe(`/hashtag/${encodeURIComponent("తెలుగు")}`);
  });
});
