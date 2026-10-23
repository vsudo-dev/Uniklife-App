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
    default:
      return fallback && !/googleapis|token|secret/i.test(fallback) ? fallback : "Something went wrong talking to Google. Try again.";
  }
}

export const SHARE_CONFIRM_COPY =
  "Anyone who has the link will be able to watch this video, signed in or not. This is not DRM — it can be downloaded or forwarded. For protected content use the secure lesson video (encrypted HLS) instead.";

export const DRIVE_BUSY_BADGE = "Drive-hosted (may hit Google limits with many viewers)";
