/* Pure, dependency-free helpers for LMS video duration detection.
   Mirrored in backend/supabase/functions/video-meta/index.ts (Deno can't import
   from frontend/) — keep the two in step. Unit-tested in
   src/lib/video-duration-parse.test.ts. */

export type MetaProvider =
  | "youtube"
  | "vimeo"
  | "wistia"
  | "dailymotion"
  | "loom"
  | "gdrive"
  | "hls"
  | "file"
  | "unknown";

export type ParsedVideoUrl = { provider: MetaProvider; id?: string };

/** ISO-8601 duration (PT1H2M3S, P1DT2H) → seconds; 0 when unparseable. */
export function iso8601ToSeconds(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(iso.trim());
  if (!m) return 0;
  const [, d, h, mi, s] = m;
  return Math.round(Number(d || 0) * 86400 + Number(h || 0) * 3600 + Number(mi || 0) * 60 + Number(s || 0));
}

/** Sum of #EXTINF durations in a media playlist (seconds, rounded). */
export function sumExtinf(playlist: string): number {
  let total = 0;
  for (const m of playlist.matchAll(/#EXTINF:\s*([\d.]+)/g)) total += Number(m[1]) || 0;
  return Math.round(total);
}

/** First variant URI of a master playlist, resolved against its URL; null if not a master. */
export function firstVariantUri(playlist: string, base: string): string | null {
  const lines = playlist.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF")) {
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j].trim();
        if (l && !l.startsWith("#")) return new URL(l, base).toString();
      }
    }
  }
  return null;
}

/** Identify provider + video id from any supported URL form. */
export function parseVideoUrl(raw: string): ParsedVideoUrl {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { provider: "unknown" };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const path = u.pathname;

  if (host === "youtu.be") {
    const id = path.split("/")[1];
    return id ? { provider: "youtube", id } : { provider: "youtube" };
  }
  if (host === "youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    const v = u.searchParams.get("v");
    if (v) return { provider: "youtube", id: v };
    const m = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/.exec(path);
    return m ? { provider: "youtube", id: m[1] } : { provider: "youtube" };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = /\/(?:video\/)?(\d+)/.exec(path);
    return m ? { provider: "vimeo", id: m[1] } : { provider: "vimeo" };
  }
  if (host === "wi.st" || host.endsWith("wistia.com") || host.endsWith("wistia.net")) {
    const m = /\/(?:medias|embed\/iframe|embed\/medias|iframe)\/([A-Za-z0-9]+)/.exec(path) ||
      (host === "wi.st" ? /\/(?:medias\/)?([A-Za-z0-9]+)/.exec(path) : null);
    return m ? { provider: "wistia", id: m[1] } : { provider: "wistia" };
  }
  if (host === "dai.ly") {
    const id = path.split("/")[1];
    return id ? { provider: "dailymotion", id } : { provider: "dailymotion" };
  }
  if (host === "dailymotion.com" || host === "geo.dailymotion.com") {
    const m = /\/(?:embed\/)?video\/([A-Za-z0-9]+)/.exec(path);
    const q = u.searchParams.get("video");
    const id = m?.[1] ?? q ?? undefined;
    return id ? { provider: "dailymotion", id } : { provider: "dailymotion" };
  }
  if (host === "loom.com") {
    const m = /\/(?:share|embed)\/([A-Za-z0-9]+)/.exec(path);
    return m ? { provider: "loom", id: m[1] } : { provider: "loom" };
  }
  if (host === "drive.google.com" || host === "docs.google.com") return { provider: "gdrive" };
  if (/\.m3u8$/i.test(path)) return { provider: "hls" };
  if (/\.(mp4|webm|mov|m4v|ogg)$/i.test(path)) return { provider: "file" };
  return { provider: "unknown" };
}

export const PROVIDER_LABEL: Record<MetaProvider, string> = {
  youtube: "YouTube",
  vimeo: "Vimeo",
  wistia: "Wistia",
  dailymotion: "Dailymotion",
  loom: "Loom",
  gdrive: "Google Drive",
  hls: "HLS stream",
  file: "video file",
  unknown: "this link",
};
