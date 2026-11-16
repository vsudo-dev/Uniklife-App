/* unikbiz-drive — streams a lesson video straight from Google Drive to a member, through a cache.

     GET|HEAD  /drive/<fileId>?token=<jwt>      (or Authorization: Bearer <jwt>)   Range supported

   The token is minted by the `lesson-stream` edge function only after lesson_access_state() said this member may
   watch THIS lesson, and names exactly one Drive file. The Worker serves no other file: it is not an open proxy.
   The Google credential never reaches the Worker as a refresh token — see drive.ts.

   Client ranges are normalised to aligned 4 MiB blocks. Each block is read from the colo's Cache API, else
   (optionally) from R2, else fetched from Drive with a Range request, then cached keyed by file + version + index.
   A response is streamed lazily block by block (read-ahead of one), so the memory per request is two blocks however long
   the range is, and a client that leaves stops the fetching. */

import {
  MAX_SPAN,
  RateLimiter,
  contentRange,
  defaultWindow,
  ifRangeAllows,
  parseRange,
  planBlocks,
  routeFor,
  sliceBlock,
  versionTag,
  type BlockPart,
} from "./blocks.ts";
import { DriveFail, getBlock, getMeta, type Block, type DriveEnv, type Meta } from "./drive.ts";
import { verifyDriveToken } from "./token.ts";

export interface Env extends DriveEnv {
  /** HMAC secret shared with the lesson-stream edge function (DRIVE_JWT_SECRET there). */
  JWT_SECRET: string;
  JWT_ISSUER?: string;
  JWT_AUDIENCE?: string;
  /** Comma separated exact origins allowed to read bytes with fetch(). <video src> needs no CORS. */
  ALLOWED_ORIGINS?: string;
  /** Reject any other Host header (belt and braces next to the route). */
  DRIVE_HOST?: string;
  /** Requests per minute per member+file+isolate (default 240). */
  RATE_LIMIT_PER_MIN?: string;
  ANALYTICS?: AnalyticsEngineDataset;
}

const limiters = new Map<number, RateLimiter>();
function limiter(env: Env): RateLimiter {
  const n = Number(env.RATE_LIMIT_PER_MIN);
  const limit = Number.isFinite(n) && n > 0 ? Math.round(n) : 240;
  let l = limiters.get(limit);
  if (!l) limiters.set(limit, (l = new RateLimiter(limit, 60_000)));
  return l;
}

const allowedOrigin = (req: Request, env: Env): string | null => {
  const o = req.headers.get("Origin");
  if (!o) return null;
  return (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(o) ? o : null;
};

function baseHeaders(req: Request, env: Env): Headers {
  const h = new Headers();
  const o = allowedOrigin(req, env);
  if (o) {
    h.set("Access-Control-Allow-Origin", o);
    h.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges, X-Cache, Retry-After");
  }
  h.append("Vary", "Origin");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("Cross-Origin-Resource-Policy", "cross-origin"); // so a page with COEP can still play it
  return h;
}

function fail(req: Request, env: Env, status: number, error: string, retryAfter?: number): Response {
  const h = baseHeaders(req, env);
  h.set("Content-Type", "application/json");
  h.set("Cache-Control", "no-store");
  if (retryAfter) h.set("Retry-After", String(Math.round(retryAfter)));
  return new Response(JSON.stringify({ error }), { status, headers: h });
}

/** Drive trouble → a status the player and a human can act on. Never echoes anything from Google. */
function failFromDrive(req: Request, env: Env, e: unknown): Response {
  const f = e instanceof DriveFail ? e : new DriveFail("upstream");
  switch (f.kind) {
    case "reconnect": return fail(req, env, 503, "drive_reconnect_required", f.retryAfter);
    case "rate": return fail(req, env, 503, "drive_busy", f.retryAfter);
    case "quota": return fail(req, env, 503, "drive_quota", f.retryAfter);
    case "not_found":
    case "forbidden": return fail(req, env, 404, "file_unavailable");
    case "unsupported": return fail(req, env, 415, "unsupported_format");
    case "config": return fail(req, env, 503, "not_configured", f.retryAfter);
    default: return fail(req, env, 502, "drive_error", f.retryAfter);
  }
}

/** Counters without PII: Workers Analytics Engine when bound, else a sampled console line. */
function record(env: Env, tally: { edge: number; r2: number; drive: number; err: number }, bytes: number) {
  try {
    env.ANALYTICS?.writeDataPoint({
      indexes: ["drive"],
      blobs: [tally.err ? "error" : tally.drive ? "miss" : "hit"],
      doubles: [tally.edge, tally.r2, tally.drive, tally.err, bytes],
    });
  } catch {
    /* analytics must never break playback */
  }
  if (!env.ANALYTICS && (tally.drive > 0 || tally.err > 0 || Math.random() < 0.02)) {
    console.log(JSON.stringify({ evt: "drive_req", ...tally, bytes }));
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      const h = baseHeaders(req, env);
      if (allowedOrigin(req, env)) {
        h.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Authorization, Range, If-Range");
        h.set("Access-Control-Max-Age", "86400");
      }
      return new Response(null, { status: 204, headers: h });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return fail(req, env, 405, "method_not_allowed");
    if (env.DRIVE_HOST && url.hostname !== env.DRIVE_HOST) return fail(req, env, 404, "not_found");

    // Unknown shapes are 404 before any token work and say nothing about what exists.
    const route = routeFor(url.pathname);
    if (!route) return fail(req, env, 404, "not_found");

    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "")?.[1] ?? null;
    const auth = await verifyDriveToken(url.searchParams.get("token") || bearer, env.JWT_SECRET, {
      issuer: env.JWT_ISSUER || "unikbiz-lms",
      audience: env.JWT_AUDIENCE || "unikbiz-drive",
    });
    if (!auth.ok) return fail(req, env, auth.status, auth.error);
    const { claims } = auth;
    // The token names ONE file. Asking for any other id is refused, whatever Google would say.
    if (claims.fid !== route.fileId) return fail(req, env, 403, "wrong_file");

    if (!limiter(env).allow(`${claims.sub}:${claims.fid}`)) return fail(req, env, 429, "slow_down", 10);

    let meta: Meta;
    try {
      meta = await getMeta(env, ctx, claims.own, claims.fid);
    } catch (e) {
      record(env, { edge: 0, r2: 0, drive: 0, err: 1 }, 0);
      return failFromDrive(req, env, e);
    }

    const etag = `"${versionTag(meta.version)}-${meta.size}"`;
    const h = baseHeaders(req, env);
    h.set("Content-Type", meta.mime);
    h.set("Accept-Ranges", "bytes");
    h.set("ETag", etag);
    h.set("Content-Disposition", "inline");
    // The URL carries a member token, so no shared cache may keep this response. The Worker's own block cache
    // (keyed without the token) is what takes load off Google.
    h.set("Cache-Control", "private, max-age=3600");

    const range = ifRangeAllows(req.headers.get("If-Range"), etag) ? parseRange(req.headers.get("Range"), meta.size) : ({ kind: "full" } as const);
    if (range.kind === "unsatisfiable") {
      h.set("Content-Range", `bytes */${meta.size}`);
      h.set("Content-Type", "application/json");
      return new Response(JSON.stringify({ error: "range_not_satisfiable" }), { status: 416, headers: h });
    }

    let start: number;
    let end: number;
    let status: 200 | 206;
    if (range.kind === "range") {
      ({ start, end } = range);
      status = 206;
    } else {
      const w = defaultWindow(meta.size);
      start = w.start;
      end = w.end;
      // Only a file bigger than MAX_SPAN (2 GiB) gets a first-window 206 for a request with no Range.
      status = w.whole ? 200 : 206;
    }
    h.set("Content-Length", String(end - start + 1));
    if (status === 206) h.set("Content-Range", contentRange(start, end, meta.size));

    if (req.method === "HEAD") {
      // HEAD describes the whole resource, not a window.
      h.set("Content-Length", String(meta.size));
      h.delete("Content-Range");
      return new Response(null, { status: 200, headers: h });
    }

    const parts = planBlocks(start, end, meta.size);
    if (!parts.length || end - start + 1 > MAX_SPAN) return fail(req, env, 416, "range_not_satisfiable");

    const tally = { edge: 0, r2: 0, drive: 0, err: 0 };
    const count = (b: Block) => { tally[b.src]++; };

    // Fetch the FIRST block before any header is sent, so Drive trouble is a real 503 with Retry-After, not a
    // broken 206.
    const fetchBlock = (p: BlockPart) => getBlock(env, ctx, claims.own, claims.fid, meta, p);
    let firstBlock: Block;
    try {
      firstBlock = await fetchBlock(parts[0]);
    } catch (e) {
      tally.err++;
      record(env, tally, 0);
      return failFromDrive(req, env, e);
    }
    count(firstBlock);
    h.set("X-Cache", firstBlock.src === "drive" ? "MISS" : "HIT");

    let i = 0;
    let cancelled = false;
    let bytes = 0;
    let current: Promise<Block> = Promise.resolve(firstBlock);
    let next: Promise<Block> | null = null;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (cancelled) return;
        if (i >= parts.length) {
          controller.close();
          record(env, tally, bytes);
          return;
        }
        try {
          // Start the next block while this one is being written (depth-1 pipeline).
          if (i + 1 < parts.length && !next) {
            next = fetchBlock(parts[i + 1]);
            next.catch(() => undefined); // surfaced when awaited; avoid an unhandled rejection if the client leaves
          }
          const block = await current;
          if (i > 0) count(block);
          const chunk = sliceBlock(block.data, parts[i]);
          bytes += chunk.length;
          controller.enqueue(chunk);
          i++;
          current = next ?? Promise.resolve(block);
          next = null;
        } catch (e) {
          tally.err++;
          record(env, tally, bytes);
          controller.error(e); // headers are gone: reset the connection so the player re-requests
        }
      },
      cancel() {
        cancelled = true; // an aborted client; any in-flight block still lands in the cache via waitUntil
      },
    });

    return new Response(body, { status, headers: h });
  },
} satisfies ExportedHandler<Env>;
