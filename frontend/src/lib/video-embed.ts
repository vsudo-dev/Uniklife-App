/* Turn a pasted video link into something a lesson can play.

   Two outcomes:
     • an EMBED  — an iframe src for services that only offer a player page
                   (Google Drive, Loom, Wistia, Dailymotion, …) plus YouTube / Vimeo
     • a DIRECT  — a plain file URL a <video> can play (Dropbox share links)

   Pure functions, no DOM — covered by video-embed.test.ts. The same logic lives in
   mobile/lib/video-embed.ts (the app is a separate package, so it is a copy: keep the
   two in step).

   Every host an embed can land on must ALSO be in the site's Content-Security-Policy
   `frame-src` (next.config.ts), or the browser blocks the frame with "This content is
   blocked" — which is exactly what a Google Drive link did before drive.google.com
   was listed. FRAME_HOSTS below is that list, and a test pins every embed to it. */

export type EmbedKind =
  | "youtube"
  | "vimeo"
  | "drive"
  | "loom"
  | "wistia"
  | "dailymotion"
  | "streamable"
  | "facebook"
  | "bunny"
  | "cloudflare"
  | "vidyard";

export type Embed = {
  kind: EmbedKind;
  /** The iframe src. */
  src: string;
  /** Shown under the frame when the service has a common gotcha. */
  hint?: string;
};

/** Every origin an embed src can have — mirrored in next.config.ts `frame-src`. */
export const FRAME_HOSTS = [
  "https://www.youtube.com",
  "https://www.youtube-nocookie.com",
  "https://player.vimeo.com",
  "https://drive.google.com",
  "https://docs.google.com",
  "https://www.loom.com",
  "https://fast.wistia.net",
  "https://fast.wistia.com",
  "https://*.wistia.com",
  "https://www.dailymotion.com",
  "https://geo.dailymotion.com",
  "https://streamable.com",
  "https://www.facebook.com",
  "https://iframe.mediadelivery.net",
  "https://*.cloudflarestream.com",
  "https://play.vidyard.com",
] as const;

const parse = (raw: string): URL | null => {
  const t = raw.trim();
  if (!t) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
};
const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");
const seg = (u: URL) => u.pathname.split("/").filter(Boolean);
const ID = /^[A-Za-z0-9_-]{4,}$/;

/* ----------------------------------------------------------------- Drive */
/** Google Drive file id from any of its link shapes; null for folders and non-files. */
export function driveId(raw: string): string | null {
  const u = parse(raw);
  if (!u) return null;
  const h = host(u);
  if (h !== "drive.google.com" && h !== "docs.google.com") return null;
  const p = u.pathname;
  if (/\/folders\//.test(p) || /\/drive\/(u\/\d+\/)?folders/.test(p)) return null;
  // docs.google.com/document|spreadsheets|presentation|forms are not videos.
  if (h === "docs.google.com" && !/^\/file\//.test(p)) return null;
  const m = /\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(p) || /\/d\/([A-Za-z0-9_-]{10,})/.exec(p);
  if (m) return m[1];
  const q = u.searchParams.get("id");
  return q && /^[A-Za-z0-9_-]{10,}$/.test(q) ? q : null;
}

/* ----------------------------------------------------------------- Vimeo */
export function vimeoParts(raw: string): { id: string; hash: string | null } | null {
  const u = parse(raw);
  if (!u) return null;
  const h = host(u);
  if (h === "player.vimeo.com") {
    const id = /\/video\/(\d+)/.exec(u.pathname)?.[1];
    return id ? { id, hash: u.searchParams.get("h") } : null;
  }
  if (h !== "vimeo.com") return null;
  // vimeo.com/123456789, /123456789/abcdef0123 (unlisted), /channels/x/123, /showcase/1/video/123, /groups/x/videos/123
  const parts = seg(u);
  // …/video/<id> or …/videos/<id> names the video; otherwise the first long number does
  // (a showcase or album id can come earlier in the path and must not be mistaken for it).
  const marker = parts.findIndex((s, k) => (s === "video" || s === "videos") && /^\d{5,}$/.test(parts[k + 1] ?? ""));
  const i = marker >= 0 ? marker + 1 : parts.findIndex((s) => /^\d{5,}$/.test(s));
  if (i < 0) return null;
  const next = parts[i + 1];
  const hash = u.searchParams.get("h") || (next && /^[0-9a-f]{8,}$/i.test(next) ? next : null);
  return { id: parts[i], hash };
}

/* --------------------------------------------------------------- YouTube */
export function youtubeId(raw: string): string | null {
  const u = parse(raw);
  if (!u) return null;
  const h = host(u);
  if (h === "youtu.be") {
    const id = seg(u)[0];
    return id && ID.test(id) ? id : null;
  }
  if (h !== "youtube.com" && h !== "m.youtube.com" && h !== "music.youtube.com" && h !== "youtube-nocookie.com") return null;
  const v = u.searchParams.get("v");
  if (v && ID.test(v)) return v;
  const parts = seg(u);
  if (["embed", "shorts", "live", "v"].includes(parts[0]) && parts[1] && ID.test(parts[1])) return parts[1];
  return null;
}

/* ------------------------------------------------------------- the rest */
export function resolveEmbed(raw: string): Embed | null {
  const u = parse(raw);
  if (!u) return null;
  const h = host(u);

  const yt = youtubeId(raw);
  if (yt) return { kind: "youtube", src: `https://www.youtube.com/embed/${yt}?rel=0&playsinline=1` };

  const vm = vimeoParts(raw);
  if (vm) {
    return { kind: "vimeo", src: `https://player.vimeo.com/video/${vm.id}${vm.hash ? `?h=${vm.hash}` : ""}` };
  }

  const d = driveId(raw);
  if (d) {
    return {
      kind: "drive",
      src: `https://drive.google.com/file/d/${d}/preview`,
      hint: "Google Drive videos only play when the file is shared as “Anyone with the link”.",
    };
  }

  if (h === "loom.com") {
    const parts = seg(u);
    const id = parts[0] === "share" || parts[0] === "embed" ? parts[1] : null;
    if (id && /^[A-Za-z0-9]{8,}$/.test(id)) return { kind: "loom", src: `https://www.loom.com/embed/${id}` };
  }

  // Wistia: wistia.com/medias/ID · <account>.wistia.com/medias/ID · wi.st/medias/ID · fast.wistia.net/embed/iframe/ID
  if (h === "wistia.com" || h.endsWith(".wistia.com") || h === "wistia.net" || h.endsWith(".wistia.net") || h === "wi.st") {
    const parts = seg(u);
    const id = parts[0] === "medias" ? parts[1] : parts[0] === "embed" && parts[1] === "iframe" ? parts[2] : null;
    if (id && /^[a-z0-9]{6,}$/i.test(id)) return { kind: "wistia", src: `https://fast.wistia.net/embed/iframe/${id}` };
  }

  if (h === "dailymotion.com" || h === "geo.dailymotion.com") {
    const m = /\/(?:embed\/)?video\/([A-Za-z0-9]+)/.exec(u.pathname);
    if (m) return { kind: "dailymotion", src: `https://www.dailymotion.com/embed/video/${m[1]}` };
  }
  if (h === "dai.ly") {
    const id = seg(u)[0];
    if (id && /^[A-Za-z0-9]+$/.test(id)) return { kind: "dailymotion", src: `https://www.dailymotion.com/embed/video/${id}` };
  }

  if (h === "streamable.com") {
    const parts = seg(u);
    const id = parts[0] === "e" || parts[0] === "o" || parts[0] === "s" ? parts[1] : parts[0];
    if (id && /^[a-z0-9]{4,}$/i.test(id)) return { kind: "streamable", src: `https://streamable.com/e/${id}` };
  }

  if (h === "facebook.com" || h === "m.facebook.com" || h === "web.facebook.com") {
    if (/\/(videos?|reel|watch)\b/.test(u.pathname) || u.searchParams.has("v")) {
      const clean = `https://www.facebook.com${u.pathname}${u.searchParams.get("v") ? `?v=${u.searchParams.get("v")}` : ""}`;
      return {
        kind: "facebook",
        src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(clean)}&show_text=false&width=734`,
        hint: "Facebook videos only play when they are public.",
      };
    }
  }

  // Bunny Stream: iframe.mediadelivery.net/{play|embed}/<library>/<video guid>
  if (h === "iframe.mediadelivery.net") {
    const parts = seg(u);
    if ((parts[0] === "play" || parts[0] === "embed") && parts[1] && parts[2]) {
      return { kind: "bunny", src: `https://iframe.mediadelivery.net/embed/${parts[1]}/${parts[2]}?autoplay=false&preload=true` };
    }
  }

  // Cloudflare Stream: iframe.cloudflarestream.com/<id> · customer-xxx.cloudflarestream.com/<id>/(watch|iframe)
  if (h.endsWith(".cloudflarestream.com")) {
    const id = seg(u).find((s) => /^[0-9a-f]{32}$/i.test(s));
    if (id) {
      return h.startsWith("customer-")
        ? { kind: "cloudflare", src: `https://${h}/${id}/iframe` }
        : { kind: "cloudflare", src: `https://iframe.cloudflarestream.com/${id}` };
    }
  }

  if (h === "share.vidyard.com" || h === "play.vidyard.com" || h === "vidyard.com") {
    const parts = seg(u);
    const id = parts[0] === "watch" ? parts[1] : parts[0];
    if (id && /^[A-Za-z0-9_-]{10,}$/.test(id)) return { kind: "vidyard", src: `https://play.vidyard.com/${id}` };
  }

  return null;
}

/** A link a plain <video> can play after a rewrite (Dropbox share links). */
export function resolveDirect(raw: string): string | null {
  const u = parse(raw);
  if (!u) return null;
  const h = host(u);
  if (h === "dropbox.com" || h === "dl.dropbox.com") {
    // ?dl=0 shows an HTML page; raw=1 redirects to the file itself.
    u.searchParams.delete("dl");
    u.searchParams.set("raw", "1");
    return u.toString();
  }
  return null;
}

/** True for a link that only ever makes sense as a player page, never as a file. */
export const isEmbedOnly = (e: Embed | null): boolean => !!e && e.kind !== "youtube" && e.kind !== "vimeo";
