/* Everything that talks to Google or to the edge function that holds the Google credential.

   The Worker NEVER sees a refresh token. It asks the `google-drive` edge function (authenticated by the shared
   DRIVE_PROXY_SECRET) for a short-lived drive access token for the staff user who picked the file, keeps it in
   isolate memory only (never in the Cache API, never logged), and refreshes it on a 401. */

import {
  backoffMs,
  blockCacheUrl,
  blockLength,
  blockR2Key,
  classifyDriveError,
  metaCacheUrl,
  type BlockPart,
  type DriveFailure,
} from "./blocks.ts";

export interface DriveEnv {
  SUPABASE_URL: string;
  DRIVE_PROXY_SECRET: string;
  /** "on" = write-through of blocks to BLOCK_BUCKET (and read-through before Drive). Default off. */
  R2_TIER?: string;
  BLOCK_BUCKET?: R2Bucket;
  /** Edge cache lifetime of a block, seconds (default 7 days). Blocks are immutable per version. */
  BLOCK_TTL_SECONDS?: string;
}

export class DriveFail extends Error {
  constructor(
    public kind: DriveFailure | "reconnect" | "unsupported" | "config",
    public retryAfter = 5,
  ) {
    super(kind);
  }
}

export type Meta = { size: number; mime: string; version: string; fetchedAt: number };

const DRIVE = "https://www.googleapis.com/drive/v3";
const META_FRESH_MS = 5 * 60_000;
const NEG_MS = 30_000;

type Cacheish = Pick<Cache, "match" | "put">;
const edgeCache = (): Cacheish | undefined => (globalThis as { caches?: { default?: Cache } }).caches?.default;

/* ---------------------------------------------------------------- access token */
const tokens = new Map<string, { token: string; exp: number }>();
const tokenInflight = new Map<string, Promise<string>>();

export async function accessToken(env: DriveEnv, owner: string, force = false): Promise<string> {
  const hit = tokens.get(owner);
  if (!force && hit && hit.exp > Date.now() + 60_000) return hit.token;
  const running = tokenInflight.get(owner);
  if (running && !force) return running;
  const p = (async () => {
    let res: Response;
    try {
      res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/google-drive`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-internal-secret": env.DRIVE_PROXY_SECRET },
        body: JSON.stringify({ action: "proxy_token", owner, force }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new DriveFail("upstream", 5);
    }
    if (res.status === 409) {
      tokens.delete(owner);
      throw new DriveFail("reconnect", 300);
    }
    if (res.status === 503) throw new DriveFail("config", 60);
    if (!res.ok) throw new DriveFail("upstream", 5);
    const j = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!j?.access_token) throw new DriveFail("upstream", 5);
    // Keep it for at most 50 minutes, and never past what the edge function said is left.
    const life = Math.min(Number(j.expires_in) || 2400, 3000) * 1000;
    tokens.set(owner, { token: j.access_token, exp: Date.now() + life });
    return j.access_token;
  })().finally(() => {
    tokenInflight.delete(owner);
  });
  tokenInflight.set(owner, p);
  return p;
}

/* ------------------------------------------------------------- Drive fetch + retry */
async function reasonOf(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: { errors?: { reason?: string }[]; status?: string } | string };
    if (typeof j.error === "string") return j.error;
    return String(j.error?.errors?.[0]?.reason ?? j.error?.status ?? "");
  } catch {
    return "";
  }
}

/** One Drive call: a forced token refresh on 401, jittered exponential backoff on rate limits / 5xx,
    no retry on quota (it will not clear in seconds). Returns an OK response or throws DriveFail. */
export async function driveFetch(env: DriveEnv, owner: string, url: string, init: RequestInit = {}, timeoutMs = 30_000): Promise<Response> {
  let token = await accessToken(env, owner);
  let refreshed = false;
  let last: DriveFail = new DriveFail("upstream");
  for (let attempt = 0; attempt < 4; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      last = new DriveFail("upstream", 5);
      await sleep(backoffMs(attempt));
      continue;
    }
    if (res.ok) return res;
    const reason = await reasonOf(res);
    const kind = classifyDriveError(res.status, reason);
    if (kind === "auth") {
      if (refreshed) throw new DriveFail("reconnect", 300);
      refreshed = true;
      token = await accessToken(env, owner, true);
      attempt--; // the refresh is not a retry
      continue;
    }
    if (kind === "rate") {
      last = new DriveFail("rate", Number(res.headers.get("retry-after")) || 10);
      await sleep(backoffMs(attempt, res.headers.get("retry-after")));
      continue;
    }
    if (kind === "upstream" && res.status >= 500) {
      last = new DriveFail("upstream", 5);
      await sleep(backoffMs(attempt));
      continue;
    }
    throw new DriveFail(kind, kind === "quota" ? 600 : 5);
  }
  throw last;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ----------------------------------------------------------------------- metadata */
const metaMem = new Map<string, Meta>();
const negMem = new Map<string, { until: number; fail: DriveFail }>();
const metaInflight = new Map<string, Promise<Meta>>();

async function readStoredMeta(fileId: string): Promise<Meta | null> {
  const c = edgeCache();
  if (!c) return null;
  try {
    const hit = await c.match(new Request(metaCacheUrl(fileId)));
    if (!hit) return null;
    const m = (await hit.json()) as Meta;
    return m && Number.isFinite(m.size) ? m : null;
  } catch {
    return null;
  }
}

/** File facts (size, mime, version). Fresh for 5 minutes; if Google is unhappy a STALE copy is still used,
    so a throttled Drive does not stop blocks that are already cached from playing. */
export async function getMeta(env: DriveEnv, ctx: ExecutionContext, owner: string, fileId: string): Promise<Meta> {
  const now = Date.now();
  const neg = negMem.get(fileId);
  if (neg && neg.until > now) throw neg.fail;
  const mem = metaMem.get(fileId);
  if (mem && now - mem.fetchedAt < META_FRESH_MS) return mem;
  const stored = mem ?? (await readStoredMeta(fileId));
  if (stored && now - stored.fetchedAt < META_FRESH_MS) {
    metaMem.set(fileId, stored);
    return stored;
  }
  const running = metaInflight.get(fileId);
  if (running) return running;

  const p = (async () => {
    try {
      const res = await driveFetch(
        env,
        owner,
        `${DRIVE}/files/${fileId}?supportsAllDrives=true&fields=${encodeURIComponent("id,mimeType,size,md5Checksum,modifiedTime,version,trashed")}`,
        {},
        15_000,
      );
      const f = (await res.json()) as { mimeType?: string; size?: string; md5Checksum?: string; modifiedTime?: string; version?: string; trashed?: boolean };
      const size = Number(f.size);
      if (f.trashed || !Number.isFinite(size) || size <= 0) throw new DriveFail("not_found");
      if (!/^video\//i.test(f.mimeType ?? "")) throw new DriveFail("unsupported");
      const meta: Meta = {
        size,
        mime: String(f.mimeType).toLowerCase(),
        version: f.md5Checksum || `${f.modifiedTime ?? ""}-${f.version ?? ""}`,
        fetchedAt: Date.now(),
      };
      metaMem.set(fileId, meta);
      if (metaMem.size > 500) metaMem.delete(metaMem.keys().next().value as string);
      const c = edgeCache();
      if (c) {
        ctx.waitUntil(
          c.put(
            new Request(metaCacheUrl(fileId)),
            new Response(JSON.stringify(meta), { headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" } }),
          ).catch(() => undefined),
        );
      }
      return meta;
    } catch (e) {
      const fail = e instanceof DriveFail ? e : new DriveFail("upstream");
      if (fail.kind === "not_found" || fail.kind === "forbidden" || fail.kind === "unsupported") {
        negMem.set(fileId, { until: Date.now() + NEG_MS, fail });
        metaMem.delete(fileId);
        throw fail;
      }
      if (stored) return stored; // stale beats nothing: cached blocks keep playing
      throw fail;
    }
  })().finally(() => {
    metaInflight.delete(fileId);
  });
  metaInflight.set(fileId, p);
  return p;
}

/* ------------------------------------------------------------------------- blocks */
export type BlockSource = "edge" | "r2" | "drive";
export type Block = { data: Uint8Array; src: BlockSource };

const blockInflight = new Map<string, Promise<Block>>();

const ttl = (env: DriveEnv) => {
  const n = Number(env.BLOCK_TTL_SECONDS);
  return Number.isFinite(n) && n >= 60 ? Math.min(Math.round(n), 30 * 86400) : 7 * 86400;
};

/** Edge cache → (optional) R2 → Drive. Concurrent requests for the same block in one isolate share ONE
    Drive request (single-flight); across isolates of a colo the Cache API makes later requests hit. */
export function getBlock(env: DriveEnv, ctx: ExecutionContext, owner: string, fileId: string, meta: Meta, part: BlockPart): Promise<Block> {
  const key = blockCacheUrl(fileId, meta.version, part.index);
  const running = blockInflight.get(key);
  if (running) return running;

  const want = blockLength(part);
  const p = (async (): Promise<Block> => {
    const c = edgeCache();
    if (c) {
      try {
        const hit = await c.match(new Request(key));
        if (hit) {
          const buf = new Uint8Array(await hit.arrayBuffer());
          if (buf.length === want) return { data: buf, src: "edge" };
        }
      } catch {
        /* a broken cache entry is just a miss */
      }
    }
    const r2 = env.R2_TIER === "on" ? env.BLOCK_BUCKET : undefined;
    if (r2) {
      try {
        const obj = await r2.get(blockR2Key(fileId, meta.version, part.index));
        if (obj) {
          const buf = new Uint8Array(await obj.arrayBuffer());
          if (buf.length === want) {
            if (c) await putEdge(c, key, buf, env);
            return { data: buf, src: "r2" };
          }
        }
      } catch {
        /* fall through to Drive */
      }
    }

    const res = await driveFetch(
      env,
      owner,
      `${DRIVE}/files/${fileId}?alt=media&supportsAllDrives=true&acknowledgeAbuse=false`,
      { headers: { range: `bytes=${part.blockStart}-${part.blockEnd}` } },
      45_000,
    );
    const wholeFile = res.status === 200 && part.blockStart === 0 && want === meta.size;
    if (res.status !== 206 && !wholeFile) {
      await res.body?.cancel();
      throw new DriveFail("upstream"); // Google ignored the Range: do not pull the whole file into memory
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length !== want) throw new DriveFail("upstream"); // short read: never cache a truncated block
    if (c) await putEdge(c, key, buf, env);
    if (r2) {
      try {
        await r2.put(blockR2Key(fileId, meta.version, part.index), buf);
      } catch {
        /* the persistent tier is best effort */
      }
    }
    return { data: buf, src: "drive" };
  })().finally(() => {
    blockInflight.delete(key);
  });
  blockInflight.set(key, p);
  // The cache write must finish even when the client that triggered it has gone away.
  ctx.waitUntil(p.catch(() => undefined));
  return p;
}

async function putEdge(c: Cacheish, key: string, buf: Uint8Array, env: DriveEnv): Promise<void> {
  try {
    await c.put(
      new Request(key),
      new Response(buf as unknown as BodyInit, {
        headers: { "content-type": "application/octet-stream", "cache-control": `public, max-age=${ttl(env)}, immutable` },
      }),
    );
  } catch {
    /* a failed cache write only costs a later Drive read */
  }
}
