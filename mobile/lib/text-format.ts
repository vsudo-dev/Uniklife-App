/**
 * Composer formatting as pure text edits: take the text and the selection,
 * return the new text and where the selection should land. The web toolbar
 * and the Expo composer both call this, so a post formatted on either renders
 * the same through lib/markdown.ts.
 *
 * Mirror of frontend/src/lib/text-format.ts on the web. Change both.
 */

export type FormatAction = "bold" | "italic" | "bullet" | "numbered" | "hashtag";

export type FormatResult = { value: string; start: number; end: number };

function wrap(v: string, s: number, e: number, mark: string): FormatResult {
  const n = mark.length;
  // Already wrapped exactly by this mark: take it off again.
  if (s >= n && v.slice(s - n, s) === mark && v.slice(e, e + n) === mark) {
    return { value: v.slice(0, s - n) + v.slice(s, e) + v.slice(e + n), start: s - n, end: e - n };
  }
  return { value: v.slice(0, s) + mark + v.slice(s, e) + mark + v.slice(e), start: s + n, end: e + n };
}

const BULLET = /^[-*•]\s+/;
const NUMBERED = /^\d+[.)]\s+/;

function prefixLines(v: string, s: number, e: number, ordered: boolean): FormatResult {
  const from = v.lastIndexOf("\n", s - 1) + 1;
  // A selection ending just after a newline does not include the next line.
  const stop = e > s && v[e - 1] === "\n" ? e - 1 : e;
  const nl = v.indexOf("\n", stop);
  const to = nl === -1 ? v.length : nl;
  const lines = v.slice(from, to).split("\n");
  const re = ordered ? NUMBERED : BULLET;
  const allSet = lines.every((l) => !l.trim() || re.test(l));
  let k = 0;
  const next = lines
    .map((l) => {
      if (!l.trim()) return l;
      if (allSet) return l.replace(re, "");
      const bare = l.replace(BULLET, "").replace(NUMBERED, "");
      k += 1;
      return `${ordered ? `${k}.` : "-"} ${bare}`;
    })
    .join("\n");
  const value = v.slice(0, from) + next + v.slice(to);
  // Caret only: keep it at the end of the line. Otherwise select the block.
  if (s === e && lines.length === 1) {
    const pos = from + next.length;
    return { value, start: pos, end: pos };
  }
  return { value, start: from, end: from + next.length };
}

export function applyFormat(value: string, start: number, end: number, action: FormatAction): FormatResult {
  const v = value ?? "";
  const s = Math.max(0, Math.min(start, end, v.length));
  const e = Math.min(v.length, Math.max(start, end));
  switch (action) {
    case "bold":
      return wrap(v, s, e, "**");
    case "italic":
      return wrap(v, s, e, "*");
    case "bullet":
      return prefixLines(v, s, e, false);
    case "numbered":
      return prefixLines(v, s, e, true);
    case "hashtag": {
      // A tag needs a space (or line start) before its #, or it will not parse.
      const before = v.slice(0, s);
      const ins = before && !/\s$/.test(before) ? " #" : "#";
      const pos = s + ins.length;
      return { value: before + ins + v.slice(e), start: pos, end: pos };
    }
  }
}
