import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { type Env } from "../src/index.ts";
import { BLOCK_SIZE } from "../src/blocks.ts";

/* End-to-end through the Worker with Google, the edge function and the Cache API replaced by in-memory fakes.
   What is NOT covered here (needs real Cloudflare / Google): see docs/DRIVE_STREAMING.md "What was not verified". */

const SECRET = "test-secret-test-secret-test-secret-0123456789";
const OWNER = "7b0f3f0e-5c1c-4d2a-9d3e-2f1f6a7c9b11";
const LESSON = "0b0f3f0e-5c1c-4d2a-9d3e-2f1f6a7c9b22";
const ORIGIN = "https://unikbiz.com";
const SIZE = BLOCK_SIZE + 1024 * 1024 + 123; // 2 blocks, the last one short
const enc = new TextEncoder();

/* ------------------------------------------------------------------------------- helpers */
const b64u = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? enc.encode(b) : new Uint8Array(b);
  return Buffer.from(bytes).toString("base64url");
};
async function mint(over: Record<string, unknown> = {}, o: { secret?: string; ttl?: number; iat?: number } = {}) {
  const iat = o.iat ?? Math.floor(Date.now() / 1000);
  const payload = { typ: "drive", vid: LESSON, own: OWNER, sub: "member-1", iss: "unikbiz-lms", aud: "unikbiz-drive", iat, exp: iat + (o.ttl ?? 7200), ...over };
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify(payload));
  const key = await crypto.subtle.importKey("raw", enc.encode(o.secret ?? SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

let counter = 0;
const newId = () => `F${String(++counter).padStart(6, "0")}abcdefghijklmnop`; // 10-128 chars of [A-Za-z0-9_-]

function fileBytes(id: string): Uint8Array {
  const seed = id.charCodeAt(3);
  return new Uint8Array(SIZE).map((_, i) => (i * 31 + seed) & 0xff);
}

type World = {
  mediaCalls: number;
  metaCalls: number;
  tokenCalls: number;
  forcedTokenCalls: number;
  mediaRanges: string[];
  /** next media responses to force (consumed in order): status + reason */
  mediaFail: { status: number; reason: string }[];
  /** media: 401 once, then OK, to exercise the token refresh */
  media401Once: boolean;
  tokenStatus: number;
  mime: string;
  pending: Promise<unknown>[];
  /** Each test uses its own staff owner so the Worker's per-owner access-token cache does not leak between tests. */
  owner: string;
};
function makeWorld(): World {
  return { mediaCalls: 0, metaCalls: 0, tokenCalls: 0, forcedTokenCalls: 0, mediaRanges: [], mediaFail: [], media401Once: false, tokenStatus: 200, mime: "video/mp4", pending: [], owner: crypto.randomUUID() };
}

class FakeCache {
  store = new Map<string, { body: Uint8Array; headers: [string, string][] }>();
  async match(req: Request) {
    const e = this.store.get(req.url);
    return e ? new Response(e.body.slice(), { headers: e.headers }) : undefined;
  }
  async put(req: Request, res: Response) {
    this.store.set(req.url, { body: new Uint8Array(await res.arrayBuffer()), headers: Array.from(res.headers as unknown as Iterable<[string, string]>) });
  }
  clear() { this.store.clear(); }
}

function install(world: World, cache: FakeCache) {
  (globalThis as unknown as { caches: { default: FakeCache } }).caches = { default: cache };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://sb.test/functions/v1/google-drive")) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.action, "proxy_token");
      assert.equal((init?.headers as Record<string, string>)["x-internal-secret"], "internal-secret");
      world.tokenCalls++;
      if (body.force) world.forcedTokenCalls++;
      if (world.tokenStatus !== 200) return Response.json({ code: "reconnect_required" }, { status: world.tokenStatus });
      return Response.json({ access_token: `at-${world.tokenCalls}`, expires_in: 2400 });
    }
    const m = /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([A-Za-z0-9_-]+)\?(.*)$/.exec(url);
    assert.ok(m, `unexpected fetch ${url}`);
    const id = m[1];
    const auth = (init?.headers as Record<string, string>).authorization;
    assert.match(auth, /^Bearer at-\d+$/);
    if (m[2].includes("alt=media")) {
      world.mediaCalls++;
      const range = (init?.headers as Record<string, string>).range;
      world.mediaRanges.push(range);
      if (world.media401Once) {
        world.media401Once = false;
        return Response.json({ error: { code: 401 } }, { status: 401 });
      }
      const fail = world.mediaFail.shift();
      if (fail) return Response.json({ error: { errors: [{ reason: fail.reason }] } }, { status: fail.status });
      const mm = /^bytes=(\d+)-(\d+)$/.exec(range)!;
      const s = Number(mm[1]);
      const e = Number(mm[2]);
      const data = fileBytes(id).subarray(s, e + 1);
      return new Response(data.slice(), { status: 206, headers: { "content-range": `bytes ${s}-${e}/${SIZE}` } });
    }
    world.metaCalls++;
    return Response.json({ id, mimeType: world.mime, size: String(SIZE), md5Checksum: "md5" + id.slice(0, 6), modifiedTime: "2026-01-01T00:00:00Z", version: "3" });
  }) as typeof fetch;
}

function env(over: Partial<Env> = {}): Env {
  return {
    JWT_SECRET: SECRET,
    DRIVE_PROXY_SECRET: "internal-secret",
    SUPABASE_URL: "https://sb.test",
    ALLOWED_ORIGINS: ORIGIN,
    DRIVE_HOST: "drive.test",
    RATE_LIMIT_PER_MIN: "10000",
    ...over,
  } as Env;
}

async function call(world: World, e: Env, id: string, init: { token?: string | null; range?: string; method?: string; headers?: Record<string, string> } = {}) {
  const token = init.token === undefined ? await mint({ fid: id, own: world.owner }) : init.token;
  const req = new Request(`https://drive.test/drive/${id}${token ? `?token=${token}` : ""}`, {
    method: init.method ?? "GET",
    headers: { Origin: ORIGIN, ...(init.range ? { Range: init.range } : {}), ...init.headers },
  });
  const res = await worker.fetch(req, e, { waitUntil: (p: Promise<unknown>) => void world.pending.push(p), passThroughOnException() {} } as unknown as ExecutionContext);
  const body = new Uint8Array(await res.arrayBuffer());
  await Promise.all(world.pending.splice(0));
  return { res, body };
}

function setup() {
  const world = makeWorld();
  const cache = new FakeCache();
  install(world, cache);
  return { world, cache };
}

/* ------------------------------------------------------------------------------- tests */
test("a Range request is answered 206 with exactly the requested bytes; the second is a cache hit with no Drive call", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const a = await call(world, e, id, { range: "bytes=100-199" });
  assert.equal(a.res.status, 206);
  assert.equal(a.res.headers.get("content-range"), `bytes 100-199/${SIZE}`);
  assert.equal(a.res.headers.get("content-length"), "100");
  assert.equal(a.res.headers.get("accept-ranges"), "bytes");
  assert.equal(a.res.headers.get("content-type"), "video/mp4");
  assert.equal(a.res.headers.get("x-cache"), "MISS");
  assert.equal(a.res.headers.get("access-control-allow-origin"), ORIGIN);
  assert.deepEqual(a.body, fileBytes(id).subarray(100, 200));
  assert.equal(world.mediaCalls, 1);
  assert.deepEqual(world.mediaRanges, [`bytes=0-${BLOCK_SIZE - 1}`]); // normalised to the aligned block, not 100-199

  const b = await call(world, e, id, { range: "bytes=5000-5999" });
  assert.equal(b.res.headers.get("x-cache"), "HIT");
  assert.deepEqual(b.body, fileBytes(id).subarray(5000, 6000));
  assert.equal(world.mediaCalls, 1, "same block: no second Drive request");
  assert.equal(world.metaCalls, 1, "metadata is cached too");
});

test("a range across a block boundary is assembled from both blocks and the short last block is correct", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const start = BLOCK_SIZE - 10;
  const r = await call(world, e, id, { range: `bytes=${start}-${start + 99}` });
  assert.equal(r.res.status, 206);
  assert.deepEqual(r.body, fileBytes(id).subarray(start, start + 100));
  assert.equal(world.mediaCalls, 2);
  assert.deepEqual(world.mediaRanges.sort(), [`bytes=0-${BLOCK_SIZE - 1}`, `bytes=${BLOCK_SIZE}-${SIZE - 1}`].sort());
  const tail = await call(world, e, id, { range: "bytes=-50" });
  assert.equal(tail.res.headers.get("content-range"), `bytes ${SIZE - 50}-${SIZE - 1}/${SIZE}`);
  assert.deepEqual(tail.body, fileBytes(id).subarray(SIZE - 50));
});

test("open-ended Range (what <video> sends) returns one window; a seek far into the file fetches only that block", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const a = await call(world, e, id, { range: "bytes=0-" });
  assert.equal(a.res.status, 206);
  assert.equal(a.body.length, SIZE); // file is smaller than one window here
  assert.equal(a.res.headers.get("content-range"), `bytes 0-${SIZE - 1}/${SIZE}`);
  const calls = world.mediaCalls;
  const seek = await call(world, e, id, { range: `bytes=${BLOCK_SIZE + 5}-` });
  assert.equal(seek.res.status, 206);
  assert.equal(world.mediaCalls, calls, "already cached");
  assert.deepEqual(seek.body, fileBytes(id).subarray(BLOCK_SIZE + 5));
});

test("concurrent identical requests cause ONE Drive request per block (single-flight)", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const results = await Promise.all(Array.from({ length: 8 }, () => call(world, e, id, { range: "bytes=0-1023" })));
  for (const r of results) {
    assert.equal(r.res.status, 206);
    assert.deepEqual(r.body, fileBytes(id).subarray(0, 1024));
  }
  assert.equal(world.mediaCalls, 1);
  assert.equal(world.metaCalls, 1);
  assert.equal(world.tokenCalls, 1);
});

test("HEAD describes the whole resource; no range → whole small file as 200", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const h = await call(world, e, id, { method: "HEAD" });
  assert.equal(h.res.status, 200);
  assert.equal(h.res.headers.get("content-length"), String(SIZE));
  assert.equal(h.res.headers.get("accept-ranges"), "bytes");
  assert.equal(h.body.length, 0);
  assert.equal(world.mediaCalls, 0, "HEAD never touches a block");
  const full = await call(world, e, id);
  assert.equal(full.res.status, 200);
  assert.equal(full.body.length, SIZE);
  assert.deepEqual(full.body, fileBytes(id));
});

test("If-Range with a stale validator ignores the Range", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const first = await call(world, e, id, { range: "bytes=0-9" });
  const etag = first.res.headers.get("etag")!;
  const ok = await call(world, e, id, { range: "bytes=0-9", headers: { "If-Range": etag } });
  assert.equal(ok.res.status, 206);
  const stale = await call(world, e, id, { range: "bytes=0-9", headers: { "If-Range": '"old"' } });
  assert.equal(stale.res.status, 200);
  assert.equal(stale.body.length, SIZE);
});

test("unsatisfiable range → 416 with Content-Range */size", async () => {
  const { world } = setup();
  const id = newId();
  const r = await call(world, env(), id, { range: `bytes=${SIZE + 10}-` });
  assert.equal(r.res.status, 416);
  assert.equal(r.res.headers.get("content-range"), `bytes */${SIZE}`);
});

test("no open proxy: missing / bad / expired / wrong-file / wrong-secret tokens are refused before Drive is touched", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  assert.equal((await call(world, e, id, { token: null })).res.status, 401);
  assert.equal((await call(world, e, id, { token: "garbage" })).res.status, 401);
  assert.equal((await call(world, e, id, { token: await mint({ fid: id }, { secret: "z".repeat(40) }) })).res.status, 401);
  const expired = await call(world, e, id, { token: await mint({ fid: id }, { iat: Math.floor(Date.now() / 1000) - 9000, ttl: 7200 }) });
  assert.equal(expired.res.status, 403);
  assert.equal(JSON.parse(new TextDecoder().decode(expired.body)).error, "token_expired");
  const other = newId();
  const wrongFile = await call(world, e, other, { token: await mint({ fid: id }) });
  assert.equal(wrongFile.res.status, 403);
  assert.equal(JSON.parse(new TextDecoder().decode(wrongFile.body)).error, "wrong_file");
  // a media-Worker token (other audience) is not accepted here
  assert.equal((await call(world, e, id, { token: await mint({ fid: id, aud: "unikbiz-media" }) })).res.status, 401);
  // other paths are not routed at all
  const res = await worker.fetch(new Request("https://drive.test/anything", { headers: { Origin: ORIGIN } }), e, { waitUntil() {} } as unknown as ExecutionContext);
  assert.equal(res.status, 404);
  assert.equal(world.tokenCalls + world.metaCalls + world.mediaCalls, 0);
});

test("wrong host and method are refused; CORS reflects only allowed origins", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const bad = await worker.fetch(new Request(`https://evil.test/drive/${id}`), e, { waitUntil() {} } as unknown as ExecutionContext);
  assert.equal(bad.status, 404);
  const post = await worker.fetch(new Request(`https://drive.test/drive/${id}`, { method: "POST" }), e, { waitUntil() {} } as unknown as ExecutionContext);
  assert.equal(post.status, 405);
  const r = await call(world, e, id, { range: "bytes=0-1", headers: { Origin: "https://evil.example" } });
  assert.equal(r.res.headers.get("access-control-allow-origin"), null);
  const pre = await worker.fetch(new Request(`https://drive.test/drive/${id}`, { method: "OPTIONS", headers: { Origin: ORIGIN } }), e, { waitUntil() {} } as unknown as ExecutionContext);
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get("access-control-allow-headers") ?? "", /Range/);
});

test("per-token rate limit → 429 slow_down", async () => {
  const { world } = setup();
  const id = newId();
  const e = env({ RATE_LIMIT_PER_MIN: "3" });
  const token = await mint({ fid: id, own: world.owner, sub: "rate-limited-member" });
  const codes: number[] = [];
  for (let i = 0; i < 5; i++) codes.push((await call(world, e, id, { token, range: "bytes=0-9" })).res.status);
  assert.deepEqual(codes, [206, 206, 206, 429, 429]);
});

test("Drive quota exceeded on a cold block → friendly 503 + Retry-After, no retry storm; cached blocks still play", async () => {
  const { world } = setup();
  const id = newId();
  const e = env();
  const warm = await call(world, e, id, { range: "bytes=0-99" }); // caches block 0
  assert.equal(warm.res.status, 206);
  world.mediaFail.push({ status: 403, reason: "downloadQuotaExceeded" });
  const before = world.mediaCalls;
  const cold = await call(world, e, id, { range: `bytes=${BLOCK_SIZE + 1}-${BLOCK_SIZE + 10}` });
  assert.equal(cold.res.status, 503);
  assert.equal(JSON.parse(new TextDecoder().decode(cold.body)).error, "drive_quota");
  assert.ok(Number(cold.res.headers.get("retry-after")) >= 60);
  assert.equal(world.mediaCalls, before + 1, "quota is not retried");
  world.mediaFail.push({ status: 403, reason: "downloadQuotaExceeded" });
  const stillWorks = await call(world, e, id, { range: "bytes=10-20" });
  assert.equal(stillWorks.res.status, 206);
  assert.deepEqual(stillWorks.body, fileBytes(id).subarray(10, 21));
  assert.equal(world.mediaFail.length, 1, "the cached block never asked Drive");
});

test("Drive rate limit (429) is retried with backoff and then succeeds", async () => {
  const { world } = setup();
  const id = newId();
  world.mediaFail.push({ status: 429, reason: "rateLimitExceeded" });
  const r = await call(world, env(), id, { range: "bytes=0-9" });
  assert.equal(r.res.status, 206);
  assert.equal(world.mediaCalls, 2);
});

test("persistent Drive rate limiting → 503 drive_busy with Retry-After", async () => {
  const { world } = setup();
  const id = newId();
  for (let i = 0; i < 6; i++) world.mediaFail.push({ status: 429, reason: "rateLimitExceeded" });
  const r = await call(world, env(), id, { range: "bytes=0-9" });
  assert.equal(r.res.status, 503);
  assert.equal(JSON.parse(new TextDecoder().decode(r.body)).error, "drive_busy");
  assert.ok(r.res.headers.get("retry-after"));
});

test("a 401 from Drive refreshes the access token once and retries", async () => {
  const { world } = setup();
  const id = newId();
  world.media401Once = true;
  const r = await call(world, env(), id, { range: "bytes=0-9" });
  assert.equal(r.res.status, 206);
  assert.equal(world.forcedTokenCalls, 1);
});

test("revoked Google connection (invalid_grant → 409 from the edge function) → 503 drive_reconnect_required", async () => {
  const { world } = setup();
  world.tokenStatus = 409;
  const id = newId();
  const r = await call(world, env(), id, { range: "bytes=0-9" });
  assert.equal(r.res.status, 503);
  assert.equal(JSON.parse(new TextDecoder().decode(r.body)).error, "drive_reconnect_required");
});

test("a non-video file id is refused (415) and is not retried every request", async () => {
  const { world } = setup();
  world.mime = "application/pdf";
  const id = newId();
  const e = env();
  const a = await call(world, e, id, { range: "bytes=0-9" });
  assert.equal(a.res.status, 415);
  const b = await call(world, e, id, { range: "bytes=0-9" });
  assert.equal(b.res.status, 415);
  assert.equal(world.metaCalls, 1, "negative result is cached briefly");
  assert.equal(world.mediaCalls, 0);
});

test("a new file version (md5) uses new cache keys, so an edited video is never served from old blocks", async () => {
  const { world, cache } = setup();
  const id = newId();
  const e = env();
  await call(world, e, id, { range: "bytes=0-9" });
  const keys = [...cache.store.keys()].filter((k) => k.includes("/b/"));
  assert.equal(keys.length, 1);
  assert.match(keys[0], new RegExp(`/b/${id}/md5${id.slice(0, 6)}/${BLOCK_SIZE}/0$`));
});

test("optional R2 tier: write-through, then served from R2 after the edge cache is gone, with no Drive call", async () => {
  const { world, cache } = setup();
  const objects = new Map<string, Uint8Array>();
  const bucket = {
    async get(k: string) { const v = objects.get(k); return v ? { arrayBuffer: async () => v.slice().buffer } : null; },
    async put(k: string, v: Uint8Array) { objects.set(k, v.slice()); },
  } as unknown as R2Bucket;
  const id = newId();
  const e = env({ R2_TIER: "on", BLOCK_BUCKET: bucket });
  await call(world, e, id, { range: "bytes=0-9" });
  assert.equal(objects.size, 1);
  cache.clear();
  const calls = world.mediaCalls;
  // metadata is cached in memory in this isolate, blocks are not in the edge cache any more
  const r = await call(world, e, id, { range: "bytes=0-9" });
  assert.equal(r.res.status, 206);
  assert.equal(world.mediaCalls, calls, "R2 answered");
  assert.deepEqual(r.body, fileBytes(id).subarray(0, 10));
  // and with the tier OFF (default) nothing is written
  const id2 = newId();
  const off = env({ R2_TIER: "off", BLOCK_BUCKET: bucket });
  const before = objects.size;
  await call(world, off, id2, { range: "bytes=0-9" });
  assert.equal(objects.size, before);
});

test("a client that aborts mid-body does not break the cache fill", async () => {
  const { world, cache } = setup();
  const id = newId();
  const e = env();
  const token = await mint({ fid: id, own: world.owner });
  const req = new Request(`https://drive.test/drive/${id}?token=${token}`, { headers: { Range: "bytes=0-" } });
  const res = await worker.fetch(req, e, { waitUntil: (p: Promise<unknown>) => void world.pending.push(p) } as unknown as ExecutionContext);
  assert.equal(res.status, 206);
  await res.body!.cancel(); // the player went away
  await Promise.all(world.pending.splice(0));
  assert.ok([...cache.store.keys()].some((k) => k.includes("/b/")), "the block that was being fetched still landed in the cache");
});
