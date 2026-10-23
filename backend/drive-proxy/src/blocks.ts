/* Pure logic for the drive-proxy Worker — no Workers APIs, no imports, so it is unit-tested
   from Node/vitest. Everything that decides WHAT bytes to fetch and HOW to cache them lives here:
   Range parsing, aligned-block planning, cache keys, error classification, backoff, rate limiting. */

/** Aligned block size. One Drive request per block per cache miss; one cache entry per block. */
export const BLOCK_SIZE = 4 * 1024 * 1024;
/** Most blocks ONE response may span (2 GiB). A response is streamed lazily — a block is fetched only when the client
    has consumed the previous one, with a read-ahead of one — so a long span costs nothing until it is read, and a
    client that goes away stops the fetching. It is deliberately NOT small: answering `Range: bytes=0-` with a short 206
    makes ExoPlayer / AVPlayer treat the end of the window as the end of the video. */
export const MAX_BLOCKS_PER_REQUEST = 512;
/** Most bytes one response carries. */
export const MAX_SPAN = BLOCK_SIZE * MAX_BLOCKS_PER_REQUEST;

/** Drive ids are [A-Za-z0-9_-]; anything else never reaches a URL. */
export const FILE_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;
export const isFileId = (v: unknown): v is string => typeof v === "string" && FILE_ID_RE.test(v);

/** Only `/drive/<fileId>` is routed. Nothing else is ever read. */
export function routeFor(pathname: string): { fileId: string } | null {
  const m = /^\/drive\/([A-Za-z0-9_-]{10,128})$/.exec(pathname);
  return m ? { fileId: m[1] } : null;
}

/* ------------------------------------------------------------------------- Range */
export type RangeResult =
  | { kind: "full" } // no (usable) Range header
  | { kind: "range"; start: number; end: number } // inclusive, already clamped to the file and to MAX_SPAN
  | { kind: "unsatisfiable" };

/** RFC 9110 single-range parsing. Multi-range and malformed headers are ignored (served as the
    default window), which the RFC allows. `end` is clamped to the file size and to MAX_SPAN. */
export function parseRange(header: string | null | undefined, size: number): RangeResult {
  if (!header) return { kind: "full" };
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header);
  if (!m || (m[1] === "" && m[2] === "")) return { kind: "full" };
  if (!(size > 0)) return { kind: "unsatisfiable" };
  let start: number;
  let end: number;
  if (m[1] === "") {
    // suffix: last N bytes
    const n = Number(m[2]);
    if (!Number.isSafeInteger(n) || n <= 0) return { kind: "unsatisfiable" };
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Number(m[2]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return { kind: "unsatisfiable" };
    if (start >= size) return { kind: "unsatisfiable" };
    if (end < start) return { kind: "full" }; // syntactically invalid range-spec: ignore the header
    end = Math.min(end, size - 1);
  }
  end = Math.min(end, start + MAX_SPAN - 1);
  return { kind: "range", start, end };
}

/** The default window when no usable Range was sent: the whole file (up to MAX_SPAN). */
export function defaultWindow(size: number): { start: number; end: number; whole: boolean } {
  if (size <= MAX_SPAN) return { start: 0, end: Math.max(0, size - 1), whole: true };
  return { start: 0, end: MAX_SPAN - 1, whole: false };
}

/** If-Range: the Range is honoured only when the validator still matches our strong ETag. */
export function ifRangeAllows(ifRange: string | null | undefined, etag: string): boolean {
  if (!ifRange) return true;
  return ifRange.trim() === etag; // dates are not supported: a date validator fails closed (full response)
}

export const contentRange = (start: number, end: number, size: number) => `bytes ${start}-${end}/${size}`;

/* ------------------------------------------------------------------------ blocks */
export type BlockPart = {
  index: number;
  /** Inclusive byte range of the whole block in the file. */
  blockStart: number;
  blockEnd: number;
  /** Inclusive range of the slice of the block that the client asked for, relative to the block. */
  from: number;
  to: number;
};

/** The aligned blocks covering [start, end] (inclusive), with the slice needed from each. */
export function planBlocks(start: number, end: number, size: number, blockSize = BLOCK_SIZE): BlockPart[] {
  if (!(size > 0) || start < 0 || end < start || start >= size) return [];
  const last = Math.min(end, size - 1);
  const parts: BlockPart[] = [];
  for (let i = Math.floor(start / blockSize); i * blockSize <= last; i++) {
    const blockStart = i * blockSize;
    const blockEnd = Math.min(blockStart + blockSize, size) - 1;
    parts.push({
      index: i,
      blockStart,
      blockEnd,
      from: Math.max(start, blockStart) - blockStart,
      to: Math.min(last, blockEnd) - blockStart,
    });
  }
  return parts;
}

/** Cut the requested slice out of a block. Returns a view, no copy. */
export function sliceBlock(block: Uint8Array, part: Pick<BlockPart, "from" | "to">): Uint8Array {
  return block.subarray(part.from, part.to + 1);
}

/** Bytes a block must have (the last block is short). */
export const blockLength = (p: Pick<BlockPart, "blockStart" | "blockEnd">) => p.blockEnd - p.blockStart + 1;

/* --------------------------------------------------------------------- cache keys */
/** A short, URL-safe token for a version string (md5 / modifiedTime / anything Drive gives us). */
export function versionTag(v: string): string {
  const clean = v.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  return clean || "v0";
}
const CACHE_ORIGIN = "https://drive-proxy.cache.invalid"; // never resolved: Cache API only needs a URL-shaped key
export const blockCacheUrl = (fileId: string, version: string, index: number) =>
  `${CACHE_ORIGIN}/b/${fileId}/${versionTag(version)}/${BLOCK_SIZE}/${index}`;
export const metaCacheUrl = (fileId: string) => `${CACHE_ORIGIN}/m/${fileId}`;
/** R2 object key for the optional persistent tier. */
export const blockR2Key = (fileId: string, version: string, index: number) =>
  `blocks/${fileId}/${versionTag(version)}/${BLOCK_SIZE}/${index}`;

/* ------------------------------------------------------------------- Drive errors */
export type DriveFailure = "auth" | "rate" | "quota" | "not_found" | "forbidden" | "upstream";

/** Map a Drive response to a failure class. Only the machine `reason` is ever read. */
export function classifyDriveError(status: number, reason: string): DriveFailure {
  if (status === 401) return "auth";
  if (status === 404) return "not_found";
  if (status === 429) return "rate";
  if (/downloadQuotaExceeded|dailyLimitExceeded|quotaExceeded|cannotDownloadFile|storageQuota/i.test(reason)) return "quota";
  if (/rateLimit|RATE_LIMIT|userRateLimit|sharingRateLimit|backendError/i.test(reason)) return "rate";
  if (status === 403) return "forbidden";
  return "upstream";
}

/** Exponential backoff with jitter, honouring Retry-After (seconds). */
export function backoffMs(attempt: number, retryAfter?: string | null, rand: () => number = Math.random): number {
  const ra = Number(retryAfter);
  if (Number.isFinite(ra) && ra > 0) return Math.min(ra * 1000, 10_000);
  const cap = Math.min(250 * 2 ** attempt, 4000);
  return Math.round(cap / 2 + rand() * (cap / 2));
}

/* -------------------------------------------------------------------- rate limit */
/** Fixed-window limiter, per isolate. Approximate by design (isolates are many); it exists to stop one
    leaked or misbehaving token from turning the Worker into a bulk downloader. */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(private limit: number, private windowMs: number, private maxKeys = 5000) {}
  allow(key: string, now = Date.now()): boolean {
    let h = this.hits.get(key);
    if (!h || h.reset <= now) {
      if (this.hits.size >= this.maxKeys) {
        for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
        if (this.hits.size >= this.maxKeys) this.hits.clear(); // pathological: forget rather than grow
      }
      h = { n: 0, reset: now + this.windowMs };
      this.hits.set(key, h);
    }
    h.n++;
    return h.n <= this.limit;
  }
}

/* ----------------------------------------------------------------------- formats */
/** Containers browsers/expo-video play from a plain progressive URL. */
export const STREAMABLE_MIMES = ["video/mp4", "video/webm", "video/x-m4v"];
export const isStreamableMime = (m: string | undefined | null) => !!m && STREAMABLE_MIMES.includes(m.toLowerCase());
