import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import worker, { type Env } from "../src/index.ts";
import { hashIp, routeFor } from "../src/auth.ts";

const SECRET = "test-secret-test-secret-test-secret-0123456789";
const VID = "7b0f3f0e-5c1c-4d2a-9d3e-2f1f6a7c9b11";
const ORIGIN = "https://unikbiz.com";

/* A tiny R2 stand-in: just enough of get() for the Worker. */
function bucket(files: Record<string, string>) {
  return {
    async get(key: string, opts?: { range?: Headers }) {
      const data = files[key];
      if (data === undefined) return null;
      const bytes = new TextEncoder().encode(data);
      let range: { offset: number; length: number } | undefined;
      let slice = bytes;
      const rh = opts?.range?.get("Range");
      if (rh) {
        const m = /bytes=(\d+)-(\d*)/.exec(rh)!;
        const start = Number(m[1]);
        const end = m[2] ? Number(m[2]) : bytes.length - 1;
        slice = bytes.slice(start, end + 1);
        range = { offset: start, length: slice.length };
      }
      return { body: new Blob([slice]).stream(), size: bytes.length, httpEtag: '"abc"', range };
    },
  };
}

const env = (over: Partial<Env> = {}): Env =>
  ({
    JWT_SECRET: SECRET,
    JWT_ISSUER: "unikbiz-lms",
    JWT_AUDIENCE: "unikbiz-media",
    ALLOWED_ORIGINS: `${ORIGIN},https://www.unikbiz.com`,
    MEDIA_HOST: "media.test",
    IP_BINDING: "off",
    IP_HASH_SALT: "salt",
    MEDIA_BUCKET: bucket({
      [`${VID}/master.m3u8`]: "#EXTM3U master",
      [`${VID}/v0/index.m3u8`]: "#EXTM3U v0",
      [`${VID}/v0/seg_0000.ts`]: "0123456789",
    }),
    KEY_BUCKET: bucket({ [`${VID}.key`]: "KEYKEYKEYKEY1234" }),
    ...over,
  }) as unknown as Env;

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

async function token(
  typ: "playlist" | "segment",
  over: { vid?: string; secret?: string; ttl?: number; iat?: number; iph?: string; aud?: string } = {},
) {
  const iat = over.iat ?? Math.floor(Date.now() / 1000);
  const ttl = over.ttl ?? (typ === "playlist" ? 3600 : 300);
  const claims: Record<string, unknown> = { typ, vid: over.vid ?? VID, cid: "course-1", email: "a@b.co" };
  if (over.iph) claims.iph = over.iph;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("unikbiz-lms")
    .setAudience(over.aud ?? "unikbiz-media")
    .setSubject("user-1")
    .setIssuedAt(iat)
    .setExpirationTime(iat + ttl)
    .sign(new TextEncoder().encode(over.secret ?? SECRET));
}

const get = (path: string, tok?: string | null, init: RequestInit = {}, e: Env = env()) =>
  worker.fetch(
    new Request(`https://media.test${path}${tok ? `?token=${tok}` : ""}`, init),
    e,
    ctx,
  );

const body = async (r: Response) => (await r.json()) as { error: string };

test("routeFor: only the known HLS shapes are routed", () => {
  assert.equal(routeFor(`/${VID}/master.m3u8`)?.kind, "playlist");
  assert.equal(routeFor(`/${VID}/v2/index.m3u8`)?.kind, "playlist");
  assert.equal(routeFor(`/${VID}/v3/seg_0042.ts`)?.kind, "segment");
  assert.equal(routeFor(`/keys/${VID}.key`)?.kind, "key");
  for (const bad of [
    "/", `/${VID}/`, `/${VID}/../x.ts`, `/${VID}/master.m3u8/extra`, `/${VID}/v0/seg_0000.mp4`,
    `/keys/${VID}.key/x`, "/keys/../secret.key", `/${VID}/%2e%2e/master.m3u8`, "/a/master.m3u8",
  ]) assert.equal(routeFor(bad), null, bad);
});

test("no token → 401", async () => {
  const r = await get(`/${VID}/master.m3u8`);
  assert.equal(r.status, 401);
  assert.equal((await body(r)).error, "token_required");
});

test("unknown path → 404 before any token work", async () => {
  assert.equal((await get("/whatever", await token("playlist"))).status, 404);
  assert.equal((await get(`/${VID}/v0/seg_0000.mp4`, await token("segment"))).status, 404);
});

test("valid playlist token serves master + variant playlists", async () => {
  const t = await token("playlist");
  const r = await get(`/${VID}/master.m3u8`, t);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/vnd.apple.mpegurl");
  assert.equal(await r.text(), "#EXTM3U master");
  assert.equal((await get(`/${VID}/v0/index.m3u8`, t)).status, 200);
});

test("valid segment token serves segments and the key; key is never cacheable", async () => {
  const t = await token("segment");
  const seg = await get(`/${VID}/v0/seg_0000.ts`, t);
  assert.equal(seg.status, 200);
  assert.equal(seg.headers.get("content-type"), "video/mp2t");
  assert.equal(await seg.text(), "0123456789");
  const key = await get(`/keys/${VID}.key`, t);
  assert.equal(key.status, 200);
  assert.equal(key.headers.get("cache-control"), "private, no-store");
  assert.equal(await key.text(), "KEYKEYKEYKEY1234");
});

test("token type is enforced both ways", async () => {
  const seg = await get(`/${VID}/master.m3u8`, await token("segment"));
  assert.equal(seg.status, 403);
  assert.equal((await body(seg)).error, "wrong_token_type");
  const pl = await get(`/${VID}/v0/seg_0000.ts`, await token("playlist"));
  assert.equal(pl.status, 403);
  assert.equal((await get(`/keys/${VID}.key`, await token("playlist"))).status, 403);
});

test("token is for one lesson only", async () => {
  const other = "11111111-2222-4333-8444-555555555555";
  const r = await get(`/${VID}/v0/seg_0000.ts`, await token("segment", { vid: other }));
  assert.equal(r.status, 403);
  assert.equal((await body(r)).error, "wrong_video");
});

test("expired → 403 token_expired (the player's cue to refresh)", async () => {
  const past = Math.floor(Date.now() / 1000) - 1000;
  const r = await get(`/${VID}/v0/seg_0000.ts`, await token("segment", { iat: past, ttl: 300 }));
  assert.equal(r.status, 403);
  assert.equal((await body(r)).error, "token_expired");
});

test("forged / wrong-secret / wrong-audience / garbage tokens → 401", async () => {
  for (const t of [
    await token("segment", { secret: "another-secret-another-secret-another-secret" }),
    await token("segment", { aud: "someone-else" }),
    "not.a.jwt",
    "x",
  ]) {
    const r = await get(`/${VID}/v0/seg_0000.ts`, t);
    assert.equal(r.status, 401);
    assert.equal((await body(r)).error, "invalid_token");
  }
});

test("a correctly signed token that lives too long is refused", async () => {
  const r = await get(`/${VID}/v0/seg_0000.ts`, await token("segment", { ttl: 3600 }));
  assert.equal(r.status, 403);
  assert.equal((await body(r)).error, "ttl_too_long");
  const p = await get(`/${VID}/master.m3u8`, await token("playlist", { ttl: 86400 }));
  assert.equal(p.status, 403);
});

test("Authorization: Bearer works as well as ?token=", async () => {
  const t = await token("segment");
  const r = await get(`/${VID}/v0/seg_0000.ts`, null, { headers: { Authorization: `Bearer ${t}` } });
  assert.equal(r.status, 200);
});

test("IP binding: off by default; when on, only the issuing IP passes", async () => {
  const iph = await hashIp("203.0.113.7", "salt");
  const on = env({ IP_BINDING: "on" });
  const t = await token("segment", { iph });
  const ok = await get(`/${VID}/v0/seg_0000.ts`, t, { headers: { "CF-Connecting-IP": "203.0.113.7" } }, on);
  assert.equal(ok.status, 200);
  const bad = await get(`/${VID}/v0/seg_0000.ts`, t, { headers: { "CF-Connecting-IP": "198.51.100.9" } }, on);
  assert.equal(bad.status, 403);
  assert.equal((await body(bad)).error, "ip_mismatch");
  const none = await get(`/${VID}/v0/seg_0000.ts`, await token("segment"), { headers: { "CF-Connecting-IP": "203.0.113.7" } }, on);
  assert.equal(none.status, 403); // no iph claim while binding is on
  // off: a different IP is fine
  const off = await get(`/${VID}/v0/seg_0000.ts`, t, { headers: { "CF-Connecting-IP": "198.51.100.9" } });
  assert.equal(off.status, 200);
});

test("CORS only for the listed origins; preflight answered", async () => {
  const t = await token("segment");
  const good = await get(`/${VID}/v0/seg_0000.ts`, t, { headers: { Origin: ORIGIN } });
  assert.equal(good.headers.get("access-control-allow-origin"), ORIGIN);
  const evil = await get(`/${VID}/v0/seg_0000.ts`, t, { headers: { Origin: "https://evil.example" } });
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
  const pre = await worker.fetch(
    new Request(`https://media.test/${VID}/v0/seg_0000.ts`, { method: "OPTIONS", headers: { Origin: ORIGIN } }),
    env(),
    ctx,
  );
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get("access-control-allow-headers") ?? "", /Authorization/);
});

test("Range requests get 206 with Content-Range", async () => {
  const r = await get(`/${VID}/v0/seg_0000.ts`, await token("segment"), { headers: { Range: "bytes=2-5" } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 2-5/10");
  assert.equal(await r.text(), "2345");
});

test("missing object → 404; wrong host → 404; bad method → 405", async () => {
  const t = await token("segment");
  assert.equal((await get(`/${VID}/v0/seg_9999.ts`, t)).status, 404);
  const wrongHost = await worker.fetch(new Request(`https://other.test/${VID}/v0/seg_0000.ts?token=${t}`), env(), ctx);
  assert.equal(wrongHost.status, 404);
  const post = await worker.fetch(new Request(`https://media.test/${VID}/v0/seg_0000.ts`, { method: "POST" }), env(), ctx);
  assert.equal(post.status, 405);
});

test("responses carry nosniff and never a wildcard origin", async () => {
  const r = await get(`/${VID}/v0/seg_0000.ts`, await token("segment"), { headers: { Origin: ORIGIN } });
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.notEqual(r.headers.get("access-control-allow-origin"), "*");
});
