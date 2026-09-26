"use client";

/**
 * Paste from Word, Google Docs, a PDF or a web page and keep the formatting.
 *
 * Every rich source puts two flavours on the clipboard: `text/plain`, which is
 * the words with all structure thrown away, and `text/html`, which still knows
 * what was a heading and what was bold. Pasting into a plain `<textarea>` takes
 * the first, which is why a pasted brief arrived as one grey wall — the
 * headings, the bold lead-ins and the bullet list all flattened into prose.
 *
 * This reads the HTML and writes Markdown, because Markdown is what the rest of
 * this platform already renders: `src/lib/markdown.ts` parses it and
 * `MarkdownView` / `AiMarkdown` draw it, on web and in the app, from one parser
 * that emits no HTML of its own.
 *
 * WHY NOT KEEP THE HTML
 *
 * Storing pasted HTML means storing whatever Word felt like emitting — `<span
 * style="mso-fareast-font-family">` and forty lines of `<o:p>` — and then
 * sanitising it on the way out forever. Markdown is a few characters, it is
 * readable in the database, it degrades to sensible plain text anywhere that
 * does not render it, and it cannot carry a script tag.
 *
 * Deliberately narrow: the marks people actually paste. Anything unrecognised
 * contributes its text and nothing else, so a strange document loses its
 * styling rather than producing garbage.
 */

/** Collapse runs of whitespace the way HTML does, but keep deliberate breaks. */
function squash(s: string): string {
  return s.replace(/[ \t\r\f\v]+/g, " ").replace(/ /g, " ");
}

function escapeMd(s: string): string {
  // Only the marks that would otherwise be read back as formatting. Escaping
  // more than this makes pasted prose look like it is full of backslashes.
  return s.replace(/([*_`])/g, "\\$1");
}

/** Is this element laid out as its own block? Drives blank-line separation. */
const BLOCK = new Set([
  "P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "ASIDE",
  "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE",
  "TABLE", "TR", "HR", "FIGURE", "FIGCAPTION",
]);

type Ctx = { listDepth: number; ordinal: number[] };

/**
 * What emphasis, if any, this element carries.
 *
 * An inline style beats the tag, because Google Docs wraps an entire pasted
 * document in `<b style="font-weight:normal">` — a `<b>` that explicitly is not
 * bold. Trusting the tag there bolds the whole paste and strands a `**` at each
 * end of the document, which is exactly what it did before this.
 */
function inlineMarks(el: HTMLElement): { open: string; close: string } {
  const tag = el.tagName;
  const style = el.getAttribute("style") ?? "";

  const weight = /font-weight:\s*([a-z]+|\d{3})/i.exec(style)?.[1]?.toLowerCase();
  const bold =
    weight === undefined
      ? tag === "STRONG" || tag === "B"
      : weight === "bold" || weight === "bolder" || Number(weight) >= 600;

  const slant = /font-style:\s*([a-z]+)/i.exec(style)?.[1]?.toLowerCase();
  const italic =
    slant === undefined ? tag === "EM" || tag === "I" : slant === "italic" || slant === "oblique";

  if (bold) return { open: "**", close: "**" };
  if (italic) return { open: "_", close: "_" };
  if (tag === "CODE" || tag === "KBD" || tag === "SAMP") return { open: "`", close: "`" };
  return { open: "", close: "" };
}

function walk(node: Node, ctx: Ctx): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeMd(squash(node.textContent ?? ""));
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const el = node as HTMLElement;
  const tag = el.tagName;

  // Things that carry no prose.
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "HEAD" || tag === "NOSCRIPT") return "";
  // Word litters the clipboard with these.
  if (tag === "O:P" || tag.startsWith("W:")) return "";

  if (tag === "BR") return "\n";
  if (tag === "HR") return "\n\n---\n\n";

  if (tag === "A") {
    const href = (el.getAttribute("href") ?? "").trim();
    const text = childrenOf(el, ctx).trim();
    if (!text) return "";
    // A bare link, or a link whose text is the URL, reads better unwrapped.
    if (!/^https?:\/\//i.test(href) || text === href) return text;
    return `[${text}](${href})`;
  }

  if (/^H[1-6]$/.test(tag)) {
    const level = Math.min(3, Number(tag[1])); // the parser renders 1–3
    const text = childrenOf(el, ctx).trim();
    return text ? `\n\n${"#".repeat(level)} ${text}\n\n` : "";
  }

  if (tag === "BLOCKQUOTE") {
    const text = childrenOf(el, ctx).trim();
    if (!text) return "";
    return `\n\n${text.split("\n").map((l) => `> ${l}`).join("\n")}\n\n`;
  }

  if (tag === "PRE") {
    const text = el.textContent ?? "";
    return text.trim() ? `\n\n\`\`\`\n${text.replace(/\s+$/, "")}\n\`\`\`\n\n` : "";
  }

  if (tag === "UL" || tag === "OL") {
    const ordered = tag === "OL";
    const next: Ctx = { listDepth: ctx.listDepth + 1, ordinal: [...ctx.ordinal, 0] };
    const items: string[] = [];
    for (const child of Array.from(el.children)) {
      if (child.tagName !== "LI") continue;
      next.ordinal[next.ordinal.length - 1] += 1;
      const n = next.ordinal[next.ordinal.length - 1];
      const indent = "  ".repeat(Math.max(0, next.listDepth - 1));
      const body = walk(child, next).trim().replace(/\n/g, `\n${indent}  `);
      if (!body) continue;
      items.push(`${indent}${ordered ? `${n}. ` : "- "}${body}`);
    }
    return items.length ? `\n\n${items.join("\n")}\n\n` : "";
  }

  if (tag === "LI") return childrenOf(el, ctx);

  const marks = inlineMarks(el);
  const inner = childrenOf(el, ctx);
  if (marks.open) {
    // Marks must wrap visible text, or the output is `** **`.
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    const lead = inner.slice(0, inner.length - inner.trimStart().length);
    const tail = inner.slice(inner.trimEnd().length);
    return `${lead}${marks.open}${trimmed}${marks.close}${tail}`;
  }

  return BLOCK.has(tag) && inner.trim() ? `\n\n${inner.trim()}\n\n` : inner;
}

function childrenOf(el: HTMLElement, ctx: Ctx): string {
  let out = "";
  for (const child of Array.from(el.childNodes)) out += walk(child, ctx);
  return out;
}

/** Tidy the spacing so the result reads like something a person typed. */
function normalise(md: string): string {
  return md
    .replace(/ /g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");
}

/** Convert a clipboard HTML fragment to Markdown. */
export function htmlToMarkdown(html: string): string {
  if (typeof document === "undefined" || !html.trim()) return "";
  const doc = document.implementation.createHTMLDocument("paste");
  doc.body.innerHTML = html;
  return normalise(childrenOf(doc.body, { listDepth: 0, ordinal: [] }));
}

/**
 * Handle a paste into a plain text field, preserving formatting as Markdown.
 *
 * Returns true when it handled the paste — the caller has already been given
 * the new value and should not let the browser insert anything itself. Returns
 * false for a plain-text paste, which the browser does correctly on its own.
 */
export function handleRichPaste(
  e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>,
  apply: (next: string) => void,
): boolean {
  const html = e.clipboardData.getData("text/html");
  if (!html.trim()) return false;

  const md = htmlToMarkdown(html);
  const plain = e.clipboardData.getData("text/plain");
  // If the conversion found no structure worth keeping, let the plain paste
  // happen — inserting an identical string would only cost the undo stack.
  if (!md || md === plain.trim()) return false;

  e.preventDefault();
  const el = e.currentTarget;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const next = el.value.slice(0, start) + md + el.value.slice(end);
  apply(next);

  // Put the caret after what was just pasted, on the next frame — React has to
  // write the new value first or the position is measured against the old one.
  requestAnimationFrame(() => {
    const at = start + md.length;
    try {
      el.setSelectionRange(at, at);
    } catch {
      /* input types that do not support selection */
    }
  });
  return true;
}
