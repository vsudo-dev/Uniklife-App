/**
 * URLs in post bodies: make them clickable, and give the ones we can actually
 * play a real player instead of a favicon card.
 *
 * No backend and no OG scraping — every provider here is recognised from the URL
 * alone and embedded through its own public iframe endpoint. That keeps posting a
 * link instant (nothing to fetch server-side before the post renders) and means
 * an unreachable third party degrades to a plain link rather than a hung post.
 *
 * Mirrored by `frontend/src/lib/link-embed.ts`, which must classify identically — the
 * same post has to look like the same post in both clients. The one field that
 * legitimately differs is the Instagram `thumb`: the web proxies it through
 * `/api/ig-cover`, because Instagram's CDN serves covers with
 * `Cross-Origin-Resource-Policy: same-origin` and a browser therefore discards
 * them. That header binds browsers only, so native loads the cover directly and
 * must NOT be "fixed" to match the web.
 */

export type LinkEmbed =
  | { kind: "youtube"; url: string; id: string; thumb: string; embedUrl: string }
  | {
      kind: "instagram";
      url: string;
      /** reel | p | tv — Instagram's own path segment, kept for the label. */
      variant: "reel" | "p" | "tv";
      shortcode: string;
      embedUrl: string;
      /** Cover image. Redirects to the CDN; <img> follows it, fetch() need not. */
      thumb: string;
      /** Portrait for reels, closer to square for feed posts. */
      portrait: boolean;
    }
  | {
      kind: "vimeo";
      url: string;
      id: string;
      embedUrl: string;
      /** Vimeo publishes no thumbnail at a guessable URL; this returns one as JSON. */
      oembedUrl: string;
    }
  | { kind: "link"; url: string; domain: string; favicon: string; label: string };

/* Stops at whitespace and at the characters that usually *contain* a URL rather
   than belong to it. Trailing sentence punctuation is trimmed separately, since
   "see example.com." must not linkify the full stop. */
const URL_RE = /https?:\/\/[^\s<>"')\]]+/i;
const URL_RE_G = new RegExp(URL_RE.source, "gi");

const trimTrailing = (u: string) => u.replace(/[.,;:!?)\]]+$/, "");

/** First http(s) URL in the text, trailing punctuation stripped. */
export function firstUrl(text: string): string | null {
  const m = (text || "").match(URL_RE);
  return m ? trimTrailing(m[0]) : null;
}

/* ------------------------------- linkify -------------------------------- */

export type TextPart =
  | { type: "text"; value: string }
  | { type: "url"; value: string; href: string };

/**
 * Split a body into plain-text and URL runs so a renderer can wrap the URLs in
 * links. Every URL is returned, not just the first — a post listing three
 * sources should have three working links.
 *
 * `value` keeps the URL exactly as typed (that is what the reader recognises);
 * `href` is what to navigate to.
 */
export function linkifyParts(text: string): TextPart[] {
  const src = text || "";
  const parts: TextPart[] = [];
  let last = 0;

  for (const m of src.matchAll(URL_RE_G)) {
    const raw = m[0];
    const start = m.index ?? 0;
    const url = trimTrailing(raw);
    if (start > last) parts.push({ type: "text", value: src.slice(last, start) });
    parts.push({ type: "url", value: url, href: url });
    // Punctuation trimmed off the match stays as text so nothing is swallowed.
    last = start + url.length;
  }
  if (last < src.length) parts.push({ type: "text", value: src.slice(last) });
  return parts;
}

/** True when the body contains at least one link. */
export function hasUrl(text: string): boolean {
  return URL_RE.test(text || "");
}

/**
 * Remove a URL from a body once its card is rendering it — but only when the URL
 * stands on its own line.
 *
 * The rule is line-based on purpose, because the two cases read completely
 * differently:
 *
 *   "Great reel on exports\n\nhttps://…"   the link is the payload. The card
 *                                          shows it, so the raw URL above is
 *                                          the same thing said twice, the
 *                                          second time as a tracking string.
 *
 *   "Watch https://… today."               the link is part of a sentence.
 *                                          Deleting it leaves "Watch today.",
 *                                          which reads like a typo. It stays,
 *                                          clickable, and the card sits below.
 *
 * A whole-body URL is the first case with nothing left over: the text block
 * disappears and only the card remains. Any other link in the post is untouched
 * either way.
 */
export function stripUrl(text: string, url: string): string {
  if (!text || !url) return text || "";

  // Trailing sentence punctuation is not part of the URL we classified, so a
  // line reading "https://x.test/y." still counts as that URL alone.
  const bare = (line: string) => line.trim().replace(/[.,;:!?)\]]+$/, "");
  const lines = text.split("\n");
  const kept = lines.filter((line) => bare(line) !== url);

  // Nothing removed means the URL was inside a sentence — leave the body exactly
  // as written rather than reflowing someone's paragraph for no reason.
  if (kept.length === lines.length) return text;

  return kept
    .join("\n")
    // The link's own blank line closes; deeper gaps the author made survive.
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ------------------------------ providers ------------------------------- */

function youtubeId(url: string): string | null {
  const m = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([\w-]{6,})/i,
  );
  return m ? m[1] : null;
}

/** instagram.com/reel/<code> · /p/<code> · /tv/<code>, with or without a trailing segment. */
function instagram(url: string): { variant: "reel" | "p" | "tv"; shortcode: string } | null {
  const m = url.match(/instagram\.com\/(reel|reels|p|tv)\/([\w-]+)/i);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  return { variant: raw === "reels" ? "reel" : (raw as "reel" | "p" | "tv"), shortcode: m[2] };
}

function vimeoId(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d{6,})/i);
  return m ? m[1] : null;
}

function parseHostPath(url: string): { domain: string; path: string } | null {
  const m = url.match(/^https?:\/\/([^/?#]+)([^?#]*)/i);
  if (!m) return null;
  return { domain: m[1].replace(/^www\./i, "").toLowerCase(), path: m[2] || "" };
}

export function classifyUrl(url: string): LinkEmbed | null {
  const yt = youtubeId(url);
  if (yt) {
    return {
      kind: "youtube",
      url,
      id: yt,
      thumb: `https://img.youtube.com/vi/${yt}/hqdefault.jpg`,
      embedUrl: `https://www.youtube.com/embed/${yt}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
    };
  }

  const ig = instagram(url);
  if (ig) {
    return {
      kind: "instagram",
      url,
      variant: ig.variant,
      shortcode: ig.shortcode,
      // Instagram's public embed. No API key, but it only renders public posts —
      // a private one shows Instagram's own "unavailable" card, which is the
      // truthful outcome and better than us guessing.
      embedUrl: `https://www.instagram.com/${ig.variant}/${ig.shortcode}/embed/captioned/`,
      // Always the /p/ path: Instagram serves this redirect for every media type
      // but 404s on /reel/<code>/media/, so using the post's own variant here
      // would leave exactly the reels without a cover.
      thumb: `https://www.instagram.com/p/${ig.shortcode}/media/?size=l`,
      portrait: ig.variant !== "p",
    };
  }

  const vm = vimeoId(url);
  if (vm) {
    return {
      kind: "vimeo",
      url,
      id: vm,
      embedUrl: `https://player.vimeo.com/video/${vm}?autoplay=1&title=0&byline=0`,
      oembedUrl: `https://vimeo.com/api/oembed.json?url=https://vimeo.com/${vm}`,
    };
  }

  const hp = parseHostPath(url);
  if (!hp) return null;
  const cleanPath = hp.path.replace(/\/+$/, "");
  const label =
    cleanPath && cleanPath !== "/"
      ? `${hp.domain}${decodeURIComponent(cleanPath)}`.slice(0, 90)
      : hp.domain;
  return {
    kind: "link",
    url,
    domain: hp.domain,
    favicon: `https://www.google.com/s2/favicons?domain=${hp.domain}&sz=128`,
    label,
  };
}

/** Every http(s) URL in the text, in order, trailing punctuation stripped. */
export function allUrls(text: string): string[] {
  return [...(text || "").matchAll(URL_RE_G)].map((m) => trimTrailing(m[0]));
}

/**
 * The one link worth building a card around.
 *
 * Not simply the first URL. "See our pricing <link>, and here's the walkthrough
 * <youtube link>" would otherwise render a favicon card for the pricing page and
 * bury the video — the post's actual payload. A provider we can play always wins
 * over a generic link, whatever order they appear in; among playable ones the
 * first still wins.
 */
export function detectEmbed(text: string): LinkEmbed | null {
  const urls = allUrls(text);
  if (urls.length === 0) return null;

  for (const u of urls) {
    const e = classifyUrl(u);
    if (e && e.kind !== "link") return e;
  }
  return classifyUrl(urls[0]);
}
