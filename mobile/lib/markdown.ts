/**
 * A small Markdown parser for assistant answers.
 *
 * Models reply in Markdown — headings, tables, bold, fenced code. The AI screen
 * used to split replies on newlines and render every line as a bullet, which
 * turned a table into a list of `|---|---|` and a heading into a bullet reading
 * `# ZUNAX ENERGY PRODUCTS LLP`. This turns the text into blocks the UI can
 * render as what they actually are.
 *
 * Deliberately small: block-level structure plus the inline marks that show up
 * in real answers. No HTML is parsed or emitted — the renderers walk this tree
 * and build elements, so nothing here can inject markup.
 *
 * Mirror of frontend/src/lib/markdown.ts on the web. Change both.
 */

export type Inline =
  | { t: "text"; v: string }
  | { t: "bold"; v: string }
  | { t: "italic"; v: string }
  | { t: "code"; v: string }
  | { t: "link"; v: string; href: string };

export type MdBlock =
  | { kind: "heading"; level: 1 | 2 | 3; spans: Inline[] }
  | { kind: "paragraph"; spans: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] }
  | { kind: "code"; text: string; lang?: string }
  | { kind: "quote"; spans: Inline[] }
  | { kind: "rule" };

const BOLD = /\*\*([^*]+)\*\*|__([^_]+)__/;
const ITALIC = /(?<![*\w])\*([^*\n]+)\*(?!\*)|(?<![_\w])_([^_\n]+)_(?!_)/;
const CODE = /`([^`]+)`/;
const LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/;
const BARE_URL = /(https?:\/\/[^\s<>()]+)/;

/** Split one line into styled runs. Order matters: code wins over emphasis. */
export function parseInline(input: string): Inline[] {
  const out: Inline[] = [];
  let rest = input;

  while (rest) {
    const candidates: { i: number; len: number; node: Inline }[] = [];

    const code = CODE.exec(rest);
    if (code) candidates.push({ i: code.index, len: code[0].length, node: { t: "code", v: code[1] } });

    const link = LINK.exec(rest);
    if (link) {
      candidates.push({
        i: link.index,
        len: link[0].length,
        node: { t: "link", v: link[1], href: link[2] },
      });
    }

    const bold = BOLD.exec(rest);
    if (bold) {
      candidates.push({
        i: bold.index,
        len: bold[0].length,
        node: { t: "bold", v: bold[1] ?? bold[2] },
      });
    }

    const italic = ITALIC.exec(rest);
    if (italic) {
      candidates.push({
        i: italic.index,
        len: italic[0].length,
        node: { t: "italic", v: italic[1] ?? italic[2] },
      });
    }

    if (!candidates.length) {
      const bare = BARE_URL.exec(rest);
      if (bare) {
        if (bare.index > 0) out.push({ t: "text", v: rest.slice(0, bare.index) });
        out.push({ t: "link", v: bare[1], href: bare[1] });
        rest = rest.slice(bare.index + bare[0].length);
        continue;
      }
      out.push({ t: "text", v: rest });
      break;
    }

    candidates.sort((a, b) => a.i - b.i);
    const first = candidates[0];
    if (first.i > 0) out.push({ t: "text", v: rest.slice(0, first.i) });
    out.push(first.node);
    rest = rest.slice(first.i + first.len);
  }

  return out.filter((s) => s.t !== "text" || s.v.length > 0);
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isTableDivider = (l: string) => /^\s*\|?[\s:-]*-[-\s:|]*\|?\s*$/.test(l) && l.includes("-");
const splitCells = (l: string) =>
  l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function parseMarkdown(input: string): MdBlock[] {
  const lines = (input ?? "").replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];

  const flushParagraph = () => {
    if (!para.length) return;
    // Lines inside a paragraph keep their breaks. A post is typed line by line
    // (an emoji-led list, a sign-off, a block of hashtags) and joining those
    // lines with spaces turned it into one run-on paragraph. Renderers show
    // the "\n" with white-space: pre-line.
    blocks.push({ kind: "paragraph", spans: parseInline(para.join("\n").trim()) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    // Fenced code — taken verbatim to the closing fence.
    const fence = /^```(\w+)?\s*$/.exec(trimmed);
    if (fence) {
      flushParagraph();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        body.push(lines[i]);
        i++;
      }
      blocks.push({ kind: "code", text: body.join("\n"), lang: fence[1] });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      const level = Math.min(3, heading[1].length) as 1 | 2 | 3;
      blocks.push({ kind: "heading", level, spans: parseInline(heading[2]) });
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed.replace(/\s/g, "")) || /^--+$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ kind: "rule" });
      continue;
    }

    // A table needs a header row followed by the dashed divider.
    if (isTableRow(trimmed) && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      flushParagraph();
      const head = splitCells(trimmed).map(parseInline);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitCells(lines[i]).map(parseInline));
        i++;
      }
      i--;
      blocks.push({ kind: "table", head, rows });
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(trimmed);
    if (quote) {
      flushParagraph();
      blocks.push({ kind: "quote", spans: parseInline(quote[1]) });
      continue;
    }

    const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (bullet || numbered) {
      flushParagraph();
      const ordered = !!numbered;
      const items: Inline[][] = [parseInline((bullet ?? numbered)![1])];
      while (i + 1 < lines.length) {
        const nextRaw = lines[i + 1].trim();
        const nextItem = ordered
          ? /^\d+[.)]\s+(.*)$/.exec(nextRaw)
          : /^[-*•]\s+(.*)$/.exec(nextRaw);
        if (!nextItem) break;
        items.push(parseInline(nextItem[1]));
        i++;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }

    para.push(trimmed);
  }

  flushParagraph();
  return blocks;
}

/**
 * The same text with its formatting removed.
 *
 * The feed clamps a post to two lines and measures whether it overflowed. A
 * clamped Markdown body cannot be rendered as blocks — a heading and a list do
 * not clamp to two lines the way a paragraph does — and rendering the raw
 * source instead would put literal `**` and `##` in the preview. So the
 * collapsed state shows this: the words, in order, with the marks taken off.
 * Expanding swaps in the real rendering.
 */
export function markdownToPlain(input: string): string {
  const spanText = (spans: Inline[]) => spans.map((s) => s.v).join("");
  const out: string[] = [];
  for (const b of parseMarkdown(input)) {
    if (b.kind === "heading" || b.kind === "paragraph" || b.kind === "quote") {
      out.push(spanText(b.spans));
    } else if (b.kind === "list") {
      for (const item of b.items) out.push(spanText(item));
    } else if (b.kind === "table") {
      out.push(b.head.map(spanText).join(" "));
      for (const row of b.rows) out.push(row.map(spanText).join(" "));
    } else if (b.kind === "code") {
      out.push(b.text);
    }
    // "rule" contributes nothing readable.
  }
  return out.join("\n").trim();
}

/**
 * Does this text carry any formatting worth rendering as blocks?
 *
 * Only real formatting counts: a heading, list, table, code block, quote or
 * rule, or an inline span that is not plain text (bold, italic, code, or a
 * `[label](url)` link whose label is not simply the URL). Bare URLs and
 * hashtags are not formatting. This used to compare the flattened text with
 * the input, which made every multi-line post "Markdown" and sent it down the
 * block renderer, which then lost its line breaks.
 */
export function hasMarkdown(input: string): boolean {
  const richSpan = (spans: Inline[]) =>
    spans.some(
      (s) => s.t === "bold" || s.t === "italic" || s.t === "code" || (s.t === "link" && s.v !== s.href),
    );
  for (const b of parseMarkdown(input ?? "")) {
    if (b.kind !== "paragraph") return true;
    if (richSpan(b.spans)) return true;
  }
  return false;
}
