/**
 * Formatted body text — descriptions, event briefs, anything a person may have
 * pasted from a document.
 *
 * This is `AiMarkdown` under a name that says what it is for. That component
 * was written for assistant replies but has never been about the assistant: it
 * takes Markdown and draws headings, bold, italic, lists, quotes and tables.
 * Member-written text now goes through the same parser, so a brief pasted from
 * Word keeps the shape the author gave it instead of arriving as one grey
 * paragraph.
 *
 * Importing it through this name keeps the call sites honest — an event
 * description rendered by something called `AiMarkdown` reads like a bug.
 */
export { AiMarkdown as RichText } from "@/components/ai-markdown";
