import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT, decodeJwt } from "jose";
import worker, { type Env } from "../src/index.ts";
import { embedTtl, hashIp, rewritePlaylist } from "../src/auth.ts";

const SECRET = "test-secret-test-secret-test-secret-0123456789";
const VID = "7b0f3f0e-5c1c-4d2a-9d3e-2f1f6a7c9b11";

const MASTER = [
  "#EXTM3U",
  "#EXT-X-VERSION:6",
  '#EXT-X-STREAM-INF:BANDWIDTH=620400,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"',
  "v0/index.m3u8",
  "",
  '#EXT-X-STREAM-INF:BANDWIDTH=1205600,RESOLUTION=854x480,CODECS="avc1.4d401e,mp4a.40.2"',
  "v1/index.m3u8",
  "",
].join("\n");

const VARIANT = [
  "#EXTM3U",
  "#EXT-X-VERSION:6",
  "#EXT-X-TARGETDURATION:6",
  "#EXT-X-PLAYLIST-TYPE:VOD",
  `#EXT-X-KEY:METHOD=AES-128,URI="/keys/${VID}.key",IV=0xfa19a894d6c74d7537d87d6237e9b066`,
  "#EXTINF:6.000000,",
  "seg_0000.ts",
  "#EXTINF:6.000000,",
  "seg_0001.ts",
  "#EXT-X-ENDLIST",
  "",
].join("\n");

function bucket(files: Record<string, string>) {
  return {
    async get(key: string) {
      const data = files[key];
      if (data === undefined) return null;
      const bytes = new TextEncoder().encode(data);
      return {
        body: new Blob([bytes]).stream(),
        text: async () => data,
        size: bytes.length,
        httpEtag: '"abc"',
      };
    },
  };
}

const env = (over: Partial<Env> = {}): Env =>
  ({
    JWT_SECRET: SECRET,
    JWT_ISSUER: "unikbiz-lms",
    JWT_AUDIENCE: "unikbiz-media",
    ALLOWED_ORIGINS: "https://unikbiz.com",
    MEDIA_HOST: "media.test",
    IP_BINDING: "off",
    IP_HASH_SALT: "salt",
    MEDIA_BUCKET: bucket({
      [`${VID}/master.m3u8`]: MASTER,
      [`${VID}/v0/index.m3u8`]: VARIANT,
      [`${VID}/v0/seg_0000.ts`]: "0123456789",
    }),
    KEY_BUCKET: bucket({ [`${VID}.key`]: "KEYKEYKEYKEY1234" }),
    ...over,
  }) as unknown as Env;

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

async function token(typ: "playlist" | "segment" | "embed", over: { ttl?: number; iph?: string } = {}) {
  const iat = Math.floor(Date.now() / 1000);
  const ttl = over.ttl ?? (typ === "playlist" ? 3600 : 300);
  return new SignJWT({ typ, vid: VID, ...(over.iph ? { iph: over.iph } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("unikbiz-lms")
    .setAudience("unikbiz-media")
    .setSubject("user-1")
    .setIssuedAt(iat)
    .setExpirationTime(iat + ttl)
    .sign(new TextEncoder().encode(SECRET));
}

const get = (path: string, init: RequestInit = {}, e: Env = env()) =>
  worker.fetch(new Request(`https://media.test${path}`, init), e, ctx);

test("rewritePlaylist: master variants carry the playlist token + embed flag", () => {
  const out = rewritePlaylist(MASTER, { playlistToken: "PT" });
  assert.match(out, /^v0\/index\.m3u8\?token=PT&embed=1$/m);
  assert.match(out, /^v1\/index\.m3u8\?token=PT&embed=1$/m);
  // everything else is untouched
  assert.ok(out.includes('#EXT-X-STREAM-INF:BANDWIDTH=620400,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"'));
});

test("rewritePlaylist: variant segments and the key URI carry the embed token", () => {
  const out = rewritePlaylist(VARIANT, { playlistToken: "PT", embedToken: "ET" });
  assert.match(out, /^seg_0000\.ts\?token=ET$/m);
  assert.match(out, /^seg_0001\.ts\?token=ET$/m);
  assert.ok(out.includes(`URI="/keys/${VID}.key?token=ET",IV=0xfa19a894d6c74d7537d87d6237e9b066`));
  // tags, durations and the IV are untouched
  assert.ok(out.includes("#EXTINF:6.000000,"));
  assert.ok(out.endsWith("#EXT-X-ENDLIST\n"));
  assert.ok(!out.includes("embed=1"));
});

test("rewritePlaylist: CRLF files and URIs that already have a query survive", () => {
  const crlf = "#EXTM3U\r\n#EXTINF:6,\r\nseg_0.ts\r\nseg_1.ts?x=1\r\n";
  const out = rewritePlaylist(crlf, { playlistToken: "PT", embedToken: "ET" });
  assert.equal(out, "#EXTM3U\r\n#EXTINF:6,\r\nseg_0.ts?token=ET\r\nseg_1.ts?x=1&token=ET\r\n");
});

test("embed master: variants rewritten, never cached, no raw token leak beyond the caller's own", async () => {
  const pt = await token("playlist");
  const r = await get(`/${VID}/master.m3u8?token=${pt}&embed=1`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  assert.equal(r.headers.get("content-type"), "application/vnd.apple.mpegurl");
  const body = await r.text();
  assert.ok(body.includes(`v0/index.m3u8?token=${pt}&embed=1`));
});

test("embed variant: carries a worker-minted embed token that opens segments and the key", async () => {
  const pt = await token("playlist");
  const r = await get(`/${VID}/v0/index.m3u8?token=${pt}&embed=1`);
  assert.equal(r.status, 200);
  const body = await r.text();
  const et = /^seg_0000\.ts\?token=(.+)$/m.exec(body)![1];
  const claims = decodeJwt(et);
  assert.equal(claims.typ, "embed");
  assert.equal(claims.vid, VID);
  assert.equal(claims.sub, "user-1");
  assert.equal((claims.exp as number) - (claims.iat as number), 1800);

  const seg = await get(`/${VID}/v0/seg_0000.ts?token=${et}`);
  assert.equal(seg.status, 200);
  const key = await get(`/keys/${VID}.key?token=${et}`);
  assert.equal(key.status, 200);
  assert.equal(await key.text(), "KEYKEYKEYKEY1234");
  assert.ok(body.includes(`/keys/${VID}.key?token=${et}`));
});

test("an embed token cannot open playlists", async () => {
  const et = await token("embed", { ttl: 1800 });
  const r = await get(`/${VID}/master.m3u8?token=${et}`);
  assert.equal(r.status, 403);
  assert.equal(((await r.json()) as { error: string }).error, "wrong_token_type");
  assert.equal((await get(`/${VID}/v0/index.m3u8?token=${et}&embed=1`)).status, 403);
});

test("embed=1 needs a PLAYLIST token — a segment token cannot mint more", async () => {
  const st = await token("segment");
  const r = await get(`/${VID}/v0/index.m3u8?token=${st}&embed=1`);
  assert.equal(r.status, 403);
});

test("an embed token that lives too long is refused even if signed correctly", async () => {
  const et = await token("embed", { ttl: 7200 });
  const r = await get(`/${VID}/v0/seg_0000.ts?token=${et}`);
  assert.equal(r.status, 403);
  assert.equal(((await r.json()) as { error: string }).error, "ttl_too_long");
});

test("EMBED_TTL_SECONDS is honoured and clamped to 5 min – 1 h", async () => {
  assert.equal(embedTtl({}), 1800);
  assert.equal(embedTtl({ EMBED_TTL_SECONDS: "900" }), 900);
  assert.equal(embedTtl({ EMBED_TTL_SECONDS: "10" }), 300);
  assert.equal(embedTtl({ EMBED_TTL_SECONDS: "999999" }), 3600);
  assert.equal(embedTtl({ EMBED_TTL_SECONDS: "abc" }), 1800);
  const pt = await token("playlist");
  const r = await get(`/${VID}/v0/index.m3u8?token=${pt}&embed=1`, {}, env({ EMBED_TTL_SECONDS: "600" } as Partial<Env>));
  const et = /^seg_0000\.ts\?token=(.+)$/m.exec(await r.text())![1];
  const c = decodeJwt(et);
  assert.equal((c.exp as number) - (c.iat as number), 600);
});

test("without embed=1 playlists are served raw and a missing playlist is 404", async () => {
  const pt = await token("playlist");
  const raw = await (await get(`/${VID}/v0/index.m3u8?token=${pt}`)).text();
  assert.equal(raw, VARIANT);
  const missing = await get(`/${VID}/v9/index.m3u8?token=${pt}&embed=1`);
  assert.equal(missing.status, 404);
});

test("IP binding carries through: the baked embed token only works from the issuing IP", async () => {
  const iph = await hashIp("203.0.113.7", "salt");
  const on = env({ IP_BINDING: "on" });
  const pt = await token("playlist", { iph });
  const ok = await get(
    `/${VID}/v0/index.m3u8?token=${pt}&embed=1`,
    { headers: { "CF-Connecting-IP": "203.0.113.7" } },
    on,
  );
  assert.equal(ok.status, 200);
  const et = /^seg_0000\.ts\?token=(.+)$/m.exec(await ok.text())![1];
  assert.equal(decodeJwt(et).iph, iph);
  assert.equal((await get(`/${VID}/v0/seg_0000.ts?token=${et}`, { headers: { "CF-Connecting-IP": "203.0.113.7" } }, on)).status, 200);
  const other = await get(`/${VID}/v0/seg_0000.ts?token=${et}`, { headers: { "CF-Connecting-IP": "198.51.100.9" } }, on);
  assert.equal(other.status, 403);
});

test("HEAD on an embed playlist returns headers and no body", async () => {
  const pt = await token("playlist");
  const r = await get(`/${VID}/master.m3u8?token=${pt}&embed=1`, { method: "HEAD" });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "");
});
