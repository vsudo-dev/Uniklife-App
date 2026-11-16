/* The lesson marker for a Drive video that plays through the drive-proxy Worker (video_provider = 'drive_stream').
   Dependency-free so the edge function, the web app tests and the Worker tests all share one definition.

     drive://<fileId>?owner=<staff user id>

   `owner` is the staff user whose Google connection can read the file: with the drive.file scope a file is only
   reachable by the Google account that picked it, so the lesson has to remember whose it is. */

export const DRIVE_STREAM_PROVIDER = "drive_stream";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const RE = new RegExp(`^drive://([A-Za-z0-9_-]{10,128})\\?owner=(${UUID})$`, "i");

export const driveStreamUrl = (fileId: string, ownerUserId: string) => `drive://${fileId}?owner=${ownerUserId.toLowerCase()}`;

export function parseDriveStreamUrl(url: string | null | undefined): { fileId: string; owner: string } | null {
  const m = RE.exec((url ?? "").trim());
  return m ? { fileId: m[1], owner: m[2].toLowerCase() } : null;
}

/** Stream token lifetime: env DRIVE_STREAM_TTL_SECONDS, default 2 h, clamped to 15 min .. 6 h. */
export function driveStreamTtl(raw: string | null | undefined): number {
  const n = Number(raw);
  return Math.min(6 * 3600, Math.max(900, Number.isFinite(n) && n > 0 ? Math.round(n) : 7200));
}

/* ------------------------------------------------------------------ format check */
export type FormatLevel = "ok" | "warn" | "block";
export type FormatAdvice = { level: FormatLevel; reasons: string[] };

/** Drive serves the ORIGINAL bytes (no transcoding), so only what a browser / expo-video decodes from a plain
    progressive URL can work. The container is all Drive tells us (it does not report codecs):
      mp4 / m4v / webm      ok     (still must be H.264+AAC or VP9/Opus — said in the copy)
      mov (quicktime)       warn   (iPhone .mov is often HEVC, which fails in many browsers)
      mkv, avi, wmv, flv…   block  (no browser plays these) — import to R2 instead
    A very high bitrate or resolution only warns: it plays, but slowly on mobile data. */
export function classifyVideoFormat(
  f: { mimeType?: string | null; name?: string | null; size?: number | string | null; durationMs?: number | string | null; width?: number | null; height?: number | null },
): FormatAdvice {
  const mime = (f.mimeType ?? "").toLowerCase();
  const ext = /\.([a-z0-9]{2,5})$/i.exec(f.name ?? "")?.[1]?.toLowerCase() ?? "";
  const reasons: string[] = [];
  if (!mime.startsWith("video/")) return { level: "block", reasons: ["That file is not a video."] };
  if (["video/mp4", "video/x-m4v", "video/webm"].includes(mime) && !["mkv", "avi", "wmv", "flv"].includes(ext)) {
    // fall through to the size / resolution hints
  } else if (mime === "video/quicktime" || ext === "mov") {
    reasons.push("This is a .mov file. Phone recordings are often HEVC, which many browsers cannot play. Test it, or import a copy to R2.");
    return { level: "warn", reasons: reasons.concat(hints(f)) };
  } else {
    return {
      level: "block",
      reasons: ["Browsers can't play this format straight from Drive (only MP4 with H.264/AAC, or WebM). Import a copy to R2, or convert it to MP4 first."],
    };
  }
  const extra = hints(f);
  return { level: extra.length ? "warn" : "ok", reasons: extra };
}

function hints(f: { size?: number | string | null; durationMs?: number | string | null; height?: number | null }): string[] {
  const out: string[] = [];
  const size = Number(f.size);
  const secs = Number(f.durationMs) / 1000;
  if (size > 0 && secs > 0) {
    const mbps = (size * 8) / secs / 1_000_000;
    if (mbps > 10) out.push(`High bitrate (about ${mbps.toFixed(0)} Mbps): members on mobile data will buffer. A 1080p export at 4-6 Mbps is ideal.`);
  }
  if (Number(f.height) > 1440) out.push("Larger than 1440p: many phones can't decode it smoothly. 1080p is plenty for lessons.");
  return out;
}
