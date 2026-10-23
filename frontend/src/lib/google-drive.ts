/* Google Drive helpers shared by the lesson editor: link/ID parsing, the lesson URL a Drive file
   becomes, size/duration labels, error copy and resumable-upload chunk maths. Pure (no DOM). */

import { driveId, resolveEmbed } from "@/lib/video-embed";

export type DriveMode = "internal" | "picker" | "readonly";

/** What the lesson stores for a Drive file: a plain view link. driveId() reads the id back out of
    it, so the lesson can always be re-validated, and resolveEmbed() turns it into the /preview player. */
export const driveLessonUrl = (fileId: string) => `https://drive.google.com/file/d/${fileId}/view`;

/** Id from a stored lesson URL (or any pasted Drive link); null when it is not a Drive file. */
export const driveFileIdFromUrl = (url: string): string | null => driveId(url);

/** The iframe src a member's player ends up with for a stored Drive lesson URL. */
export function drivePlayerSrc(url: string): string | null {
  const e = resolveEmbed(url);
  return e && e.kind === "drive" ? e.src : null;
}

/* ---- "Stream from Drive" lesson marker + format check (mirrors backend/supabase/functions/_shared/drive-stream.ts;
       a test keeps the two in step) ------------------------------------------------------------------------- */
export const DRIVE_STREAM_PROVIDER = "drive_stream";
const STREAM_RE = /^drive:\/\/([A-Za-z0-9_-]{10,128})\?owner=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** What a streamed lesson stores in content_url. The real URL is requested per play (lesson-stream). */
export const driveStreamLessonUrl = (fileId: string, ownerUserId: string) => `drive://${fileId}?owner=${ownerUserId.toLowerCase()}`;
export function parseDriveStreamUrl(url: string | null | undefined): { fileId: string; owner: string } | null {
  const m = STREAM_RE.exec((url ?? "").trim());
  return m ? { fileId: m[1], owner: m[2].toLowerCase() } : null;
}

export type FormatLevel = "ok" | "warn" | "block";
export type FormatAdvice = { level: FormatLevel; reasons: string[] };
function streamHints(f: { size?: number | string | null; durationMs?: number | string | null; height?: number | null }): string[] {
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
/** Drive serves the ORIGINAL bytes, so only MP4 (H.264/AAC) and WebM play from a plain URL. Same rules as the server. */
export function classifyVideoFormat(
  f: { mimeType?: string | null; name?: string | null; size?: number | string | null; durationMs?: number | string | null; width?: number | null; height?: number | null },
): FormatAdvice {
  const mime = (f.mimeType ?? "").toLowerCase();
  const ext = /\.([a-z0-9]{2,5})$/i.exec(f.name ?? "")?.[1]?.toLowerCase() ?? "";
  if (!mime.startsWith("video/")) return { level: "block", reasons: ["That file is not a video."] };
  if (["video/mp4", "video/x-m4v", "video/webm"].includes(mime) && !["mkv", "avi", "wmv", "flv"].includes(ext)) {
    const extra = streamHints(f);
    return { level: extra.length ? "warn" : "ok", reasons: extra };
  }
  if (mime === "video/quicktime" || ext === "mov") {
    return {
      level: "warn",
      reasons: ["This is a .mov file. Phone recordings are often HEVC, which many browsers cannot play. Test it, or import a copy to R2.", ...streamHints(f)],
    };
  }
  return {
    level: "block",
    reasons: ["Browsers can't play this format straight from Drive (only MP4 with H.264/AAC, or WebM). Import a copy to R2, or convert it to MP4 first."],
  };
}

export const isVideoMime = (m: string | undefined | null) => /^video\//i.test(m || "");

export function formatBytes(n: number | string | undefined | null): string {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < u.length - 1) {
    x /= 1024;
    i++;
  }
  return `${x >= 100 || i === 0 ? Math.round(x) : x.toFixed(1)} ${u[i]}`;
}

/** Drive reports durationMillis as a string. "11 min" style, matching the lesson duration label. */
export function durationLabel(ms: number | string | undefined | null): string {
  const s = Math.round(Number(ms) / 1000);
  if (!Number.isFinite(s) || s <= 0) return "";
  if (s < 60) return `${s} sec`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} hr${m ? ` ${m} min` : ""}` : `${Math.max(1, m)} min`;
}

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  size?: string;
  durationMs?: string;
  width?: number;
  height?: number;
  thumbnailLink?: string;
  owner?: string;
  modifiedTime?: string;
  /** "anyone" = link-shared; "restricted" = not; "unknown" = Google did not say. */
  link: "anyone" | "restricted" | "unknown";
};

/* ---- resumable upload chunk maths (Google: chunks are multiples of 256 KiB, last may be smaller) */
export const CHUNK_UNIT = 256 * 1024;
export const DEFAULT_CHUNK = 8 * 1024 * 1024; // 32 x 256 KiB
export const MAX_UPLOAD_BYTES = 20 * 1024 ** 3; // 20 GiB guard rail in the UI

export function chunkRange(offset: number, total: number, chunk = DEFAULT_CHUNK): { start: number; end: number; header: string } {
  const size = Math.max(CHUNK_UNIT, Math.floor(chunk / CHUNK_UNIT) * CHUNK_UNIT);
  const end = Math.min(offset + size, total); // exclusive
  return { start: offset, end, header: `bytes ${offset}-${end - 1}/${total}` };
}

/** Parse the `Range: bytes=0-N` Google answers a 308 with → next offset to send. */
export function nextOffsetFrom308(range: string | null): number {
  if (!range) return 0;
  const m = /bytes=0-(\d+)/.exec(range);
  return m ? Number(m[1]) + 1 : 0;
}

/** Header for asking Google how much it already has (status check of a resumable session). */
export const statusCheckHeader = (total: number) => `bytes */${total}`;

export function validateUploadFile(f: { type: string; size: number; name: string }): string | null {
  if (!isVideoMime(f.type) && !/\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(f.name)) return "Choose a video file (MP4, MOV, WebM or MKV).";
  if (f.size <= 0) return "That file is empty.";
  if (f.size > MAX_UPLOAD_BYTES) return "That file is over 20 GB — compress it or split it first.";
  return null;
}

/** Backoff for 429/5xx: 1s, 2s, 4s … capped at 30s, honouring Retry-After (seconds) when present. */
export function backoffMs(attempt: number, retryAfter?: string | null): number {
  const ra = Number(retryAfter);
  if (Number.isFinite(ra) && ra > 0) return Math.min(ra * 1000, 60_000);
  return Math.min(1000 * 2 ** attempt, 30_000);
}

/** Friendly copy for the function's error codes — never a raw Google message. */
export function driveErrorCopy(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "reconnect_required":
      return "Google access ended (expired or revoked). Reconnect Google to continue.";
    case "rate_limited":
      return "Google is busy right now. Wait a moment and try again.";
    case "quota":
      return "Google Drive storage or download quota is full for this account.";
    case "not_found":
      return "That file isn't available — it may have been moved, deleted or not shared with this account.";
    case "forbidden":
      return "This Google account can't do that with this file.";
    case "not_configured":
      return "Google Drive isn't set up yet. The owner needs to add the Google credentials (see docs/GOOGLE_DRIVE_SETUP.md).";
    case "not_allowed":
      return "Only the owner or a super admin can use Google Drive.";
    case "wrong_mode":
      return "This action isn't available in the current Google Drive mode.";
    case "unsupported_format":
      return "Browsers can't play this video format straight from Drive. Import a copy to R2, or convert it to MP4 first.";
    default:
      return fallback && !/googleapis|token|secret/i.test(fallback) ? fallback : "Something went wrong talking to Google. Try again.";
  }
}

export const SHARE_CONFIRM_COPY =
  "Anyone who has the link will be able to watch this video, signed in or not. This is not DRM — it can be downloaded or forwarded. For protected content use the secure lesson video (encrypted HLS) instead.";

/** Honest description of the default "Stream from Drive" option, shown in the admin UI. */
export const STREAM_HONEST_COPY =
  "Plays through Uniklife's player from your Drive; cached at the edge. Drive quotas still apply on a cold cache. The file does not need to be shared publicly.";

export const DRIVE_BUSY_BADGE = "Drive-hosted (may hit Google limits with many viewers)";

/* ---- Drive → R2 copy progress (pure) ---------------------------------------------------------- */
export type CopyJobLike = { size_bytes: number; copied_bytes: number };

/** Percent (0-100, integer) of a copy; never NaN, never over 100. */
export function copyPercent(j: CopyJobLike | null | undefined): number {
  if (!j) return 0;
  const size = Number(j.size_bytes);
  const done = Number(j.copied_bytes);
  if (!Number.isFinite(size) || size <= 0 || !Number.isFinite(done) || done <= 0) return 0;
  return Math.min(100, Math.floor((done / size) * 100));
}

/** Like formatBytes but "0 B" instead of blank, so "X of Y" never renders as "( of 99.8 MB)". */
export const formatBytesOr0 = (n: number | string | undefined | null) => formatBytes(n) || "0 B";

/** "12 s", "3 min", "1 hr 5 min" */
export function formatEta(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "";
  if (sec < 60) return `${Math.max(1, Math.round(sec))} s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} hr${m % 60 ? ` ${m % 60} min` : ""}`;
}

/** Speed (bytes/s) and ETA from the bytes copied since this tab started watching. Empty until there is a sample. */
export function copySpeed(startBytes: number, startMs: number, nowBytes: number, nowMs: number, size: number): { bps: number; eta: string; speed: string } | null {
  const dt = (nowMs - startMs) / 1000;
  const db = nowBytes - startBytes;
  if (!(dt > 0.5) || !(db > 0)) return null;
  const bps = db / dt;
  return { bps, speed: `${formatBytes(bps)}/s`, eta: formatEta(Math.max(0, size - nowBytes) / bps) };
}

/** Errors worth another try inside the stepping loop (server says "retry", Google/R2 hiccups, rate limits). */
export const RETRYABLE_STEP_CODES = ["rate_limited", "network", "google_error", "r2_error", "internal"] as const;
export const isRetryableStepError = (code: string | undefined) => !!code && (RETRYABLE_STEP_CODES as readonly string[]).includes(code);

/* ---- What a Drive pick does to a lesson (pure) ------------------------------------------------ */
export type DriveVideoChoice =
  | { kind: "drive"; fileId: string; name: string; durationMs?: string }
  | { kind: "stream"; fileId: string; ownerUid: string; name: string; durationMs?: string }
  | { kind: "r2"; url: string; name: string; durationMs?: string };

export type LessonVideoPatch = {
  type: "video";
  contentUrl: string;
  videoProvider: "upload" | "gdrive" | "drive_stream";
  durationLabel: string;
  title?: string;
};

/** The columns a pick writes. Exactly what "Upload video file" stores for R2 ("upload" + the public URL); the Drive
    embed escape hatch stores "gdrive" + the /view link. Only video fields (plus the title when it is still empty) are
    included, so unsaved edits to the description, poster, preview flag etc. are never clobbered. The duration always
    follows the new video (Drive's value, or blank when unknown) so the old video's length never sticks. */
export function lessonVideoPatch(c: DriveVideoChoice, draft: { title: string }): LessonVideoPatch {
  const name = c.name.trim().replace(/\.[^.]+$/, "").trim();
  return {
    type: "video",
    contentUrl: c.kind === "r2" ? c.url : c.kind === "stream" ? driveStreamLessonUrl(c.fileId, c.ownerUid) : driveLessonUrl(c.fileId),
    videoProvider: c.kind === "r2" ? "upload" : c.kind === "stream" ? "drive_stream" : "gdrive",
    durationLabel: durationLabel(c.durationMs),
    ...(!draft.title.trim() && name ? { title: name } : {}),
  };
}

/** Merge a saved patch into the editor's draft: patched fields win, everything else (unsaved typing) is kept. */
export function mergeVideoPatch<T extends { title: string; type: string; contentUrl: string; provider: string; duration: string }>(
  draft: T, p: LessonVideoPatch,
): T {
  return { ...draft, type: p.type, contentUrl: p.contentUrl, provider: p.videoProvider, duration: p.durationLabel, title: p.title ?? draft.title };
}
