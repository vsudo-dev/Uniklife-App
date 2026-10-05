/**
 * WYSIWYG model for the post composer.
 *
 * The input shows plain text with styled runs (bold looks bold, no `**`), but
 * a post is still STORED as the small Markdown dialect lib/markdown.ts renders:
 * `**bold**`, `*italic*`, `- ` bullets and `1. ` numbered lines. This module
 * converts between the two:
 *
 *   doc = { text, styles }   text is what the user sees, styles[i] is the
 *                            style bitmask of text[i] (BOLD | ITALIC)
 *   toMarkdown(doc)          on every change, so drafts/counter/submit keep
 *                            working on the stored format
 *   fromMarkdown(md)         on draft restore / edit load
 *
 * Bullets are shown as "• " (stored "- "); numbered lines are shown as typed.
 * Bold and italic are exclusive because the feed renderer cannot nest them.
 */

export const BOLD = 1;
export const ITALIC = 2;

export type RichDoc = { text: string; styles: number[] };
export type InlineFlag = typeof BOLD | typeof ITALIC;

const BULLET_SHOWN = "• ";
const MD_BULLET = /^[-*•]\s+/;
const NUMBERED = /^\d+[.)]\s+/;
const SHOWN_BULLET = /^•\s/;

/* ---------- markdown -> doc ---------- */

const BOLD_RE = /\*\*([^*\n]+)\*\*|__([^_\n]+)__/;
const ITALIC_RE = /(?<![*\w])\*([^*\n]+)\*(?!\*)|(?<![_\w])_([^_\n]+)_(?!_)/;

function parseLine(line: string, out: RichDoc) {
  let rest = line;
  while (rest) {
    const b = BOLD_RE.exec(rest);
    const it = ITALIC_RE.exec(rest);
    let m: RegExpExecArray | null = null;
    let flag = 0;
    if (b && (!it || b.index <= it.index)) {
      m = b;
      flag = BOLD;
    } else if (it) {
      m = it;
      flag = ITALIC;
    }
    if (!m) {
      push(out, rest, 0);
      return;
    }
    push(out, rest.slice(0, m.index), 0);
    push(out, m[1] ?? m[2], flag);
    rest = rest.slice(m.index + m[0].length);
  }
}

function push(doc: RichDoc, s: string, style: number) {
  doc.text += s;
  for (let i = 0; i < s.length; i++) doc.styles.push(style);
}

export function fromMarkdown(md: string): RichDoc {
  const doc: RichDoc = { text: "", styles: [] };
  const lines = (md ?? "").replace(/\r\n/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    if (i > 0) push(doc, "\n", 0);
    let line = raw;
    const bullet = MD_BULLET.exec(line);
    if (bullet) {
      push(doc, BULLET_SHOWN, 0);
      line = line.slice(bullet[0].length);
    }
    parseLine(line, doc);
  });
  return doc;
}

/* ---------- doc -> markdown ---------- */

function wrapRun(s: string, style: number): string {
  const mark = style & BOLD ? "**" : style & ITALIC ? "*" : "";
  if (!mark) return s;
  // Markers must hug non-space text or the renderer will not pick them up.
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  if (!m[2]) return s;
  return `${m[1]}${mark}${m[2]}${mark}${m[3]}`;
}

export function toMarkdown(doc: RichDoc): string {
  const out: string[] = [];
  let start = 0;
  const { text, styles } = doc;
  const lines = text.split("\n");
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    let s = line;
    let base = start;
    let prefix = "";
    if (SHOWN_BULLET.test(s)) {
      prefix = "- ";
      s = s.slice(2);
      base += 2;
    }
    let md = "";
    let i = 0;
    while (i < s.length) {
      const st = styles[base + i] ?? 0;
      let j = i + 1;
      while (j < s.length && (styles[base + j] ?? 0) === st) j++;
      md += wrapRun(s.slice(i, j), st);
      i = j;
    }
    out.push(prefix + md);
    start += line.length + 1;
  }
  return out.join("\n");
}

/* ---------- editing ---------- */

/** Pending caret style set by tapping B/I with no selection. */
export type Pending = { pos: number; style: number } | null;

/**
 * Re-sync styles after the native input reports new text. The change is the
 * span between the common prefix and suffix; inserted characters take the
 * pending style when the caret is where it was set, else the style of the
 * character before them. Also continues / ends lists on Enter.
 */
export function applyTextChange(
  doc: RichDoc,
  next: string,
  pending: Pending,
): { doc: RichDoc; caret: number | null } {
  const prev = doc.text;
  let p = 0;
  const max = Math.min(prev.length, next.length);
  while (p < max && prev[p] === next[p]) p++;
  let q = 0;
  while (q < max - p && prev[prev.length - 1 - q] === next[next.length - 1 - q]) q++;
  const inserted = next.slice(p, next.length - q);
  const insStyle =
    pending && pending.pos === p ? pending.style : p > 0 ? doc.styles[p - 1] ?? 0 : doc.styles[0] ?? 0;
  const styles = [
    ...doc.styles.slice(0, p),
    ...inserted.split("").map((ch) => (ch === "\n" ? 0 : insStyle)),
    ...doc.styles.slice(prev.length - q),
  ];
  let out: RichDoc = { text: next, styles };
  let caret: number | null = null;

  // Enter pressed at the end of a list line: continue or end the list.
  if (inserted === "\n" && prev.length + 1 === next.length) {
    const lineStart = next.lastIndexOf("\n", p - 1) + 1;
    const line = next.slice(lineStart, p);
    const bullet = SHOWN_BULLET.test(line);
    const num = NUMBERED.exec(line);
    if (bullet || num) {
      const marker = bullet ? BULLET_SHOWN : num![0];
      if (line.trim() === marker.trim()) {
        // Empty item: Enter ends the list (drop marker and the new line).
        out = splice(out, lineStart, p + 1 - lineStart, "");
        caret = lineStart;
      } else {
        const ins = bullet ? BULLET_SHOWN : `${parseInt(num![0], 10) + 1}. `;
        out = splice(out, p + 1, 0, ins);
        caret = p + 1 + ins.length;
      }
    }
  }
  return { doc: out, caret };
}

function splice(doc: RichDoc, at: number, del: number, ins: string): RichDoc {
  return {
    text: doc.text.slice(0, at) + ins + doc.text.slice(at + del),
    styles: [...doc.styles.slice(0, at), ...ins.split("").map(() => 0), ...doc.styles.slice(at + del)],
  };
}

/** Style that applies at the selection: every selected char, or the caret. */
export function styleAt(doc: RichDoc, start: number, end: number, pending: Pending): number {
  const s = Math.min(start, end);
  const e = Math.max(start, end);
  if (s === e) {
    if (pending && pending.pos === s) return pending.style;
    if (s === 0) return 0;
    return doc.text[s - 1] === "\n" ? 0 : doc.styles[s - 1] ?? 0;
  }
  let acc = BOLD | ITALIC;
  for (let i = s; i < e; i++) if (doc.text[i] !== "\n") acc &= doc.styles[i] ?? 0;
  return acc;
}

/** Toggle bold/italic over a selection. Returns the new doc. */
export function toggleInline(doc: RichDoc, start: number, end: number, flag: InlineFlag): RichDoc {
  const s = Math.min(start, end);
  const e = Math.max(start, end);
  const on = (styleAt(doc, s, e, null) & flag) === flag;
  const styles = doc.styles.slice();
  for (let i = s; i < e; i++) styles[i] = on ? 0 : flag; // exclusive: bold XOR italic
  return { text: doc.text, styles };
}

export type LineKind = "bullet" | "numbered" | null;

export function lineKindAt(doc: RichDoc, pos: number): LineKind {
  const from = doc.text.lastIndexOf("\n", pos - 1) + 1;
  const line = doc.text.slice(from);
  if (SHOWN_BULLET.test(line)) return "bullet";
  if (NUMBERED.test(line)) return "numbered";
  return null;
}

/** Turn the lines in the selection into (or out of) a bullet/numbered list. */
export function toggleList(
  doc: RichDoc,
  start: number,
  end: number,
  ordered: boolean,
): { doc: RichDoc; start: number; end: number } {
  const v = doc.text;
  const s = Math.min(start, end);
  let e = Math.max(start, end);
  if (e > s && v[e - 1] === "\n") e -= 1;
  const from = v.lastIndexOf("\n", s - 1) + 1;
  const nl = v.indexOf("\n", e);
  const to = nl === -1 ? v.length : nl;
  const lines = v.slice(from, to).split("\n");
  const re = ordered ? NUMBERED : SHOWN_BULLET;
  const allSet = lines.every((l) => !l.trim() || re.test(l));
  let text = v.slice(0, from);
  let styles = doc.styles.slice(0, from);
  let cursor = from;
  let k = 0;
  let delta = 0;
  lines.forEach((l, i) => {
    if (i > 0) {
      text += "\n";
      styles.push(0);
      cursor += 1;
    }
    const lineStyles = doc.styles.slice(cursor, cursor + l.length);
    cursor += l.length;
    const old = SHOWN_BULLET.exec(l)?.[0] ?? NUMBERED.exec(l)?.[0] ?? "";
    let prefix = old;
    if (allSet) prefix = "";
    else if (l.trim() || lines.length === 1) {
      k += 1;
      prefix = ordered ? `${k}. ` : BULLET_SHOWN;
    }
    text += prefix + l.slice(old.length);
    styles = styles.concat(prefix.split("").map(() => 0), lineStyles.slice(old.length));
    delta += prefix.length - old.length;
  });
  text += v.slice(to);
  styles = styles.concat(doc.styles.slice(to));
  const caretOnly = start === end && lines.length === 1;
  const newTo = to + delta;
  return {
    doc: { text, styles },
    start: caretOnly ? Math.max(from, start + delta) : from,
    end: caretOnly ? Math.max(from, start + delta) : newTo,
  };
}

/** Insert a hashtag marker at the caret (with a leading space if needed). */
export function insertHashtag(doc: RichDoc, start: number, end: number): { doc: RichDoc; caret: number } {
  const s = Math.min(start, end);
  const e = Math.max(start, end);
  const before = doc.text.slice(0, s);
  const ins = before && !/\s$/.test(before) ? " #" : "#";
  return { doc: splice(doc, s, e - s, ins), caret: s + ins.length };
}

/** Consecutive same-style runs, for rendering nested <Text> children. */
export function runs(doc: RichDoc): { text: string; style: number }[] {
  const out: { text: string; style: number }[] = [];
  const { text, styles } = doc;
  let i = 0;
  while (i < text.length) {
    const st = styles[i] ?? 0;
    let j = i + 1;
    while (j < text.length && (styles[j] ?? 0) === st) j++;
    out.push({ text: text.slice(i, j), style: st });
    i = j;
  }
  return out;
}
