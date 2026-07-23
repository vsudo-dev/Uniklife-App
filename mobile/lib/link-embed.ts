/**
 * Detect the first URL in a post body and classify it for a rich embed.
 * Client-side only — YouTube gets a real thumbnail/player, everything else a
 * favicon link card. No backend / OG scraping required.
 */

export type LinkEmbed =
  | { kind: "youtube"; url: string; id: string; thumb: string }
  | { kind: "link"; url: string; domain: string; favicon: string; label: string };

const URL_RE = /https?:\/\/[^\s<>"')\]]+/i;

/** First http(s) URL in the text, trailing punctuation stripped. */
export function firstUrl(text: string): string | null {
  const m = (text || "").match(URL_RE);
  if (!m) return null;
  return m[0].replace(/[.,;:!?)]+$/, "");
}

function youtubeId(url: string): string | null {
  const m = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([\w-]{6,})/i,
  );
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

export function detectEmbed(text: string): LinkEmbed | null {
  const u = firstUrl(text);
  return u ? classifyUrl(u) : null;
}
