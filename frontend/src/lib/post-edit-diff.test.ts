import { describe, expect, it } from "vitest";
import { diffEdit, hasEditChanges, type EditSnapshot } from "./post-edit-diff";

const base: EditSnapshot = {
  text: "Hello **world**",
  visibility: "public",
  media: ["https://cdn/a.jpg", "https://cdn/b.jpg"],
};

describe("diffEdit", () => {
  it("reports nothing for an untouched draft", () => {
    expect(hasEditChanges(base, { ...base, media: [...base.media] })).toBe(false);
  });

  it("ignores trailing whitespace and CRLF", () => {
    expect(hasEditChanges(base, { ...base, text: "Hello **world**  \n" })).toBe(false);
    const multi = { ...base, text: "a\nb" };
    expect(hasEditChanges(multi, { ...multi, text: "a\r\nb" })).toBe(false);
  });

  it("treats a text change as content", () => {
    const d = diffEdit(base, { ...base, text: "Hello there" });
    expect(d.text && d.content && d.any).toBe(true);
  });

  it("treats removing, adding or reordering media as content", () => {
    expect(diffEdit(base, { ...base, media: ["https://cdn/a.jpg"] }).content).toBe(true);
    expect(diffEdit(base, { ...base, media: [...base.media, "local:1"] }).content).toBe(true);
    expect(diffEdit(base, { ...base, media: ["https://cdn/b.jpg", "https://cdn/a.jpg"] }).content).toBe(true);
  });

  it("an audience change is a change but not an edit of the content", () => {
    const d = diffEdit(base, { ...base, visibility: "connections" });
    expect(d.any).toBe(true);
    expect(d.content).toBe(false);
  });

  it("compares poll question and filled options only when the poll is editable", () => {
    const withPoll = { ...base, poll: { question: "Q?", options: ["A", "B"] } };
    expect(hasEditChanges(withPoll, { ...withPoll, poll: { question: "Q?", options: ["A", "B", " "] } })).toBe(false);
    expect(diffEdit(withPoll, { ...withPoll, poll: { question: "Q2?", options: ["A", "B"] } }).poll).toBe(true);
    expect(diffEdit(base, { ...base, poll: { question: "x", options: [] } }).poll).toBe(false);
  });
});
