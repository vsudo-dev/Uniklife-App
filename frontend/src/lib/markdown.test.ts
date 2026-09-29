import { describe, expect, it } from "vitest";
import { hasMarkdown, markdownToPlain, parseMarkdown } from "./markdown";

describe("parseMarkdown line breaks", () => {
  it("keeps single newlines inside a paragraph", () => {
    const blocks = parseMarkdown("Line one\nLine two\n\nNext");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ kind: "paragraph", spans: [{ t: "text", v: "Line one\nLine two" }] });
    expect(markdownToPlain("a\nb")).toBe("a\nb");
  });
});

describe("hasMarkdown", () => {
  it("is false for plain multi-line text, URLs and hashtags", () => {
    expect(hasMarkdown("Hello\n🔥 Book Your Seat Now\nhttps://x.com/a\n\n#UBM #Growth")).toBe(false);
  });

  it("is true for real formatting", () => {
    expect(hasMarkdown("a **bold** word")).toBe(true);
    expect(hasMarkdown("- one\n- two")).toBe(true);
    expect(hasMarkdown("## Heading")).toBe(true);
    expect(hasMarkdown("see [site](https://x.com)")).toBe(true);
  });
});
