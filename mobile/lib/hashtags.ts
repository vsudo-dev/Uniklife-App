/**
 * Hashtags in post bodies — the one tokeniser both clients use.
 *
 * A tag is `#` followed by a Unicode letter or digit, then letters, digits,
 * combining marks (Telugu and Hindi vowel signs are marks, not letters) and
 * underscores. It stops at whitespace or punctuation. The `#` must not follow a
 * word character or a slash, so `abc#x`, `C#` and `site.com/#section` are not
 * tags.
 *
 * Mirror of frontend/src/lib/hashtags.ts on the web. Change both.
 */

export type HashtagPart = { type: "text"; value: string } | { type: "tag"; value: string; tag: string };

const TAG_RE = /(?<![\p{L}\p{N}\p{M}_/&#])#([\p{L}\p{N}][\p{L}\p{N}\p{M}_]*)/gu;

/** Split text into plain runs and `#tag` runs. `tag` is the lowercased name without `#`. */
export function splitHashtags(text: string): HashtagPart[] {
  const src = text || "";
  const parts: HashtagPart[] = [];
  let last = 0;
  for (const m of src.matchAll(TAG_RE)) {
    const start = m.index ?? 0;
    if (start > last) parts.push({ type: "text", value: src.slice(last, start) });
    parts.push({ type: "tag", value: m[0], tag: m[1].toLowerCase() });
    last = start + m[0].length;
  }
  if (last < src.length) parts.push({ type: "text", value: src.slice(last) });
  return parts;
}

/** Every distinct tag in the text, lowercased, without `#`. */
export function extractHashtags(text: string): string[] {
  const seen = new Set<string>();
  for (const p of splitHashtags(text)) if (p.type === "tag") seen.add(p.tag);
  return [...seen];
}

/** Does this body carry exactly this tag (not merely a longer one starting with it)? */
export function hasHashtag(text: string, tag: string): boolean {
  return extractHashtags(text).includes(normalizeHashtag(tag));
}

/** `#UBM`, `UBM` or `ubm` → `ubm`. */
export function normalizeHashtag(tag: string): string {
  return (tag || "").trim().replace(/^#+/, "").toLowerCase();
}

/** The in-app page for a tag. */
export function hashtagHref(tag: string): string {
  return `/hashtag/${encodeURIComponent(normalizeHashtag(tag))}`;
}
