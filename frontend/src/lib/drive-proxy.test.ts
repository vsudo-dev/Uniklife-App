import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import {
  BLOCK_SIZE, MAX_BLOCKS_PER_REQUEST, MAX_SPAN, RateLimiter, backoffMs, blockCacheUrl, blockLength, blockR2Key, classifyDriveError,
  contentRange, defaultWindow, ifRangeAllows, isFileId, isStreamableMime, metaCacheUrl, parseRange, planBlocks, routeFor, sliceBlock, versionTag,
} from "../../../backend/drive-proxy/src/blocks";
import { verifyDriveToken } from "../../../backend/drive-proxy/src/token";
import {
  classifyVideoFormat as serverClassify, driveStreamTtl, driveStreamUrl, parseDriveStreamUrl as serverParse,
} from "../../../backend/supabase/functions/_shared/drive-stream";
import {
  classifyVideoFormat, driveStreamLessonUrl, lessonVideoPatch, mergeVideoPatch, parseDriveStreamUrl,
} from "./google-drive";

const FID = "1AbCdEfGhIjKlMnOpQrStUvWxYz_-0123";
const OWNER = "7b0f3f0e-5c1c-4d2a-9d3e-2f1f6a7c9b11";
const LESSON = "0b0f3f0e-5c1c-4d2a-9d3e-2f1f6a7c9b22";
const SECRET = "test-secret-test-secret-test-secret-0123456789";

/* ----------------------------------------------------------------------------------- ranges */
describe("parseRange", () => {
  const size = 100 * 1024 * 1024;
  it("no header / garbage / multi-range / reversed → full (served as the default window)", () => {
    expect(parseRange(null, size)).toEqual({ kind: "full" });
    expect(parseRange("", size)).toEqual({ kind: "full" });
    expect(parseRange("bytes=", size)).toEqual({ kind: "full" });
    expect(parseRange("items=0-5", size)).toEqual({ kind: "full" });
    expect(parseRange("bytes=0-1,5-6", size)).toEqual({ kind: "full" });
    expect(parseRange("bytes=9-2", size)).toEqual({ kind: "full" });
  });
  it("closed, open-ended and suffix ranges", () => {
    expect(parseRange("bytes=0-99", size)).toEqual({ kind: "range", start: 0, end: 99 });
    expect(parseRange("bytes=100-199", size)).toEqual({ kind: "range", start: 100, end: 199 });
    expect(parseRange("bytes=-500", size)).toEqual({ kind: "range", start: size - 500, end: size - 1 });
    expect(parseRange("bytes=-999999999999", 1000)).toEqual({ kind: "range", start: 0, end: 999 });
  });
  it("an open-ended range (what <video> sends) runs to the END of the file — never a short window, which ExoPlayer would read as the end of the video", () => {
    expect(parseRange("bytes=0-", size)).toEqual({ kind: "range", start: 0, end: size - 1 });
    const seek = parseRange(`bytes=${50 * 1024 * 1024}-`, size);
    expect(seek).toEqual({ kind: "range", start: 50 * 1024 * 1024, end: size - 1 });
  });
  it("an absurd end is clamped to the file; one response never exceeds MAX_SPAN (2 GiB)", () => {
    expect(parseRange("bytes=0-99999999999999", 1000)).toEqual({ kind: "range", start: 0, end: 999 });
    expect(parseRange(`bytes=0-${size * 10}`, size)).toEqual({ kind: "range", start: 0, end: size - 1 });
    const huge = 5 * 1024 ** 3;
    const r = parseRange("bytes=0-", huge);
    expect(r.kind === "range" && r.end - r.start + 1).toBe(MAX_SPAN);
  });
  it("past the end / zero-length suffix / unsafe numbers → unsatisfiable", () => {
    expect(parseRange(`bytes=${size}-`, size)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=-0", size)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=99999999999999999999-", size)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=0-1", 0)).toEqual({ kind: "unsatisfiable" });
  });
  it("defaultWindow: small file whole, big file first window", () => {
    expect(defaultWindow(1000)).toEqual({ start: 0, end: 999, whole: true });
    expect(defaultWindow(MAX_SPAN)).toEqual({ start: 0, end: MAX_SPAN - 1, whole: true });
    expect(defaultWindow(MAX_SPAN + 1)).toEqual({ start: 0, end: MAX_SPAN - 1, whole: false });
  });
  it("If-Range honours the range only for the current ETag", () => {
    expect(ifRangeAllows(null, '"a"')).toBe(true);
    expect(ifRangeAllows('"a"', '"a"')).toBe(true);
    expect(ifRangeAllows('"b"', '"a"')).toBe(false);
    expect(ifRangeAllows("Wed, 21 Oct 2015 07:28:00 GMT", '"a"')).toBe(false);
  });
  it("formats Content-Range", () => {
    expect(contentRange(0, 9, 100)).toBe("bytes 0-9/100");
  });
});

/* ----------------------------------------------------------------------------------- blocks */
describe("planBlocks / sliceBlock", () => {
  it("a range inside one block", () => {
    const p = planBlocks(10, 99, 10 * BLOCK_SIZE);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ index: 0, blockStart: 0, blockEnd: BLOCK_SIZE - 1, from: 10, to: 99 });
  });
  it("a range spanning a boundary", () => {
    const p = planBlocks(BLOCK_SIZE - 5, BLOCK_SIZE + 4, 10 * BLOCK_SIZE);
    expect(p.map((x) => [x.index, x.from, x.to])).toEqual([[0, BLOCK_SIZE - 5, BLOCK_SIZE - 1], [1, 0, 4]]);
  });
  it("the last block is short and the plan never reads past the file", () => {
    const size = 2 * BLOCK_SIZE + 123;
    const p = planBlocks(size - 10, size + 1000, size);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ index: 2, blockStart: 2 * BLOCK_SIZE, blockEnd: size - 1, to: 122 });
    expect(blockLength(p[0])).toBe(123);
  });
  it("a response never spans more than MAX_BLOCKS_PER_REQUEST + 1 blocks (unaligned start)", () => {
    const size = 1000 * BLOCK_SIZE;
    const r = parseRange(`bytes=${BLOCK_SIZE / 2}-`, size);
    expect(r.kind).toBe("range");
    if (r.kind !== "range") return;
    expect(planBlocks(r.start, r.end, size).length).toBeLessThanOrEqual(MAX_BLOCKS_PER_REQUEST + 1);
  });
  it("empty / invalid inputs plan nothing", () => {
    expect(planBlocks(5, 2, 100)).toEqual([]);
    expect(planBlocks(0, 10, 0)).toEqual([]);
    expect(planBlocks(200, 300, 100)).toEqual([]);
  });
  it("assembling the slices of the planned blocks reproduces exactly the requested bytes (small blocks, many ranges)", () => {
    const bs = 64;
    const file = new Uint8Array(1000).map((_, i) => (i * 7 + 3) & 0xff);
    const cases: [number, number][] = [[0, 0], [0, 63], [0, 64], [63, 64], [10, 500], [64, 127], [900, 999], [999, 999], [0, 999], [127, 128]];
    for (const [s, e] of cases) {
      const parts = planBlocks(s, e, file.length, bs);
      const out: number[] = [];
      for (const part of parts) {
        const block = file.subarray(part.blockStart, part.blockEnd + 1); // what a cached block would hold
        expect(block.length).toBe(blockLength(part));
        out.push(...sliceBlock(block, part));
      }
      expect(Uint8Array.from(out)).toEqual(file.subarray(s, e + 1));
    }
  });
});

describe("cache keys, routes, ids", () => {
  it("keys include file, version tag, block size and index; a new version is a new key", () => {
    const a = blockCacheUrl(FID, "md5abc", 3);
    expect(a).toContain(FID);
    expect(a).toContain("/md5abc/");
    expect(a.endsWith(`/${BLOCK_SIZE}/3`)).toBe(true);
    expect(blockCacheUrl(FID, "md5xyz", 3)).not.toBe(a);
    expect(blockCacheUrl(FID, "md5abc", 4)).not.toBe(a);
    expect(blockCacheUrl("other-file-id-123", "md5abc", 3)).not.toBe(a);
    expect(metaCacheUrl(FID)).not.toBe(a);
    expect(blockR2Key(FID, "md5abc", 3)).toBe(`blocks/${FID}/md5abc/${BLOCK_SIZE}/3`);
  });
  it("version strings are made URL-safe and bounded", () => {
    expect(versionTag("2026-01-01T00:00:00.000Z-12")).toBe("20260101T000000000Z12");
    expect(versionTag("../../etc/passwd")).toBe("etcpasswd");
    expect(versionTag("")).toBe("v0");
    expect(versionTag("a".repeat(500)).length).toBe(40);
  });
  it("only /drive/<id> is routed", () => {
    expect(routeFor(`/drive/${FID}`)).toEqual({ fileId: FID });
    for (const bad of ["/", "/drive", "/drive/", `/drive/${FID}/x`, `/drive/${FID}.mp4`, "/drive/short", `/x/${FID}`, `/drive/${FID}%2F..`, "/drive/a b c d e f g h i j k"]) {
      expect(routeFor(bad)).toBeNull();
    }
    expect(isFileId(FID)).toBe(true);
    expect(isFileId("a/b")).toBe(false);
  });
  it("streamable mimes", () => {
    expect(isStreamableMime("video/mp4")).toBe(true);
    expect(isStreamableMime("VIDEO/WEBM")).toBe(true);
    expect(isStreamableMime("video/x-matroska")).toBe(false);
    expect(isStreamableMime(null)).toBe(false);
  });
});

describe("Drive errors, backoff, rate limit", () => {
  it("classifies", () => {
    expect(classifyDriveError(401, "")).toBe("auth");
    expect(classifyDriveError(404, "notFound")).toBe("not_found");
    expect(classifyDriveError(429, "")).toBe("rate");
    expect(classifyDriveError(403, "userRateLimitExceeded")).toBe("rate");
    expect(classifyDriveError(403, "rateLimitExceeded")).toBe("rate");
    expect(classifyDriveError(403, "downloadQuotaExceeded")).toBe("quota");
    expect(classifyDriveError(403, "cannotDownloadFile")).toBe("quota");
    expect(classifyDriveError(403, "forbidden")).toBe("forbidden");
    expect(classifyDriveError(500, "")).toBe("upstream");
  });
  it("backoff grows, is capped, jittered, and honours Retry-After", () => {
    expect(backoffMs(0, null, () => 0)).toBe(125);
    expect(backoffMs(0, null, () => 1)).toBe(250);
    expect(backoffMs(3, null, () => 1)).toBe(2000);
    expect(backoffMs(20, null, () => 1)).toBe(4000);
    expect(backoffMs(0, "3")).toBe(3000);
    expect(backoffMs(0, "9999")).toBe(10_000);
    expect(backoffMs(0, "abc", () => 0)).toBe(125);
  });
  it("rate limiter allows N per window per key, then recovers", () => {
    const rl = new RateLimiter(3, 1000);
    expect([1, 2, 3, 4].map(() => rl.allow("a", 0))).toEqual([true, true, true, false]);
    expect(rl.allow("b", 0)).toBe(true);
    expect(rl.allow("a", 999)).toBe(false);
    expect(rl.allow("a", 1000)).toBe(true);
  });
  it("rate limiter memory is bounded", () => {
    const rl = new RateLimiter(1, 1000, 10);
    for (let i = 0; i < 100; i++) rl.allow(`k${i}`, 0);
    expect(rl.allow("fresh", 0)).toBe(true);
  });
});

/* ------------------------------------------------------------------------------------ token */
describe("verifyDriveToken", () => {
  const opts = { issuer: "unikbiz-lms", audience: "unikbiz-drive" };
  const now = Math.floor(Date.now() / 1000);
  async function mint(claims: Record<string, unknown> = {}, o: { secret?: string; ttl?: number; aud?: string; iss?: string; iat?: number } = {}) {
    const iat = o.iat ?? now;
    return new SignJWT({ typ: "drive", vid: LESSON, fid: FID, own: OWNER, ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(o.iss ?? "unikbiz-lms")
      .setAudience(o.aud ?? "unikbiz-drive")
      .setSubject("user-1")
      .setIssuedAt(iat)
      .setExpirationTime(iat + (o.ttl ?? 7200))
      .sign(new TextEncoder().encode(o.secret ?? SECRET));
  }
  it("accepts a token minted the way lesson-stream mints it (jose) and returns the bound claims", async () => {
    const r = await verifyDriveToken(await mint(), SECRET, opts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.claims).toMatchObject({ sub: "user-1", vid: LESSON, fid: FID, own: OWNER });
  });
  it("refuses: missing, wrong secret, short secret, tampered payload, wrong audience/issuer/type, none-alg", async () => {
    expect(await verifyDriveToken(null, SECRET, opts)).toMatchObject({ ok: false, status: 401, error: "token_required" });
    expect(await verifyDriveToken(await mint({}, { secret: "x".repeat(40) }), SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    expect(await verifyDriveToken(await mint(), "short", opts)).toMatchObject({ ok: false, error: "not_configured" });
    const t = await mint();
    const [h, , s] = t.split(".");
    const forged = btoa(JSON.stringify({ typ: "drive", vid: LESSON, fid: "AAAAAAAAAAAAAAAA", own: OWNER, sub: "user-1", iss: "unikbiz-lms", aud: "unikbiz-drive", iat: now, exp: now + 100 }))
      .replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    expect(await verifyDriveToken(`${h}.${forged}.${s}`, SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    expect(await verifyDriveToken(await mint({}, { aud: "unikbiz-media" }), SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    expect(await verifyDriveToken(await mint({}, { iss: "someone" }), SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    expect(await verifyDriveToken(await mint({ typ: "segment" }), SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    const none = `${btoa(JSON.stringify({ alg: "none", typ: "JWT" })).replace(/=+$/, "")}.${t.split(".")[1]}.`;
    expect(await verifyDriveToken(none, SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
  });
  it("expiry (403 token_expired so the player refreshes), over-long lifetime, future iat", async () => {
    expect(await verifyDriveToken(await mint({}, { iat: now - 8000, ttl: 7200 }), SECRET, opts)).toMatchObject({ ok: false, status: 403, error: "token_expired" });
    expect(await verifyDriveToken(await mint({}, { ttl: 7 * 3600 }), SECRET, opts)).toMatchObject({ ok: false, status: 403, error: "ttl_too_long" });
    expect(await verifyDriveToken(await mint({}, { iat: now + 3600, ttl: 600 }), SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    expect((await verifyDriveToken(await mint({}, { ttl: 6 * 3600 }), SECRET, opts)).ok).toBe(true);
  });
  it("requires a well-formed lesson, file and owner", async () => {
    for (const bad of [{ vid: "nope" }, { fid: "../x" }, { fid: "short" }, { own: "not-a-uuid" }, { fid: undefined }, { own: undefined }]) {
      expect(await verifyDriveToken(await mint(bad), SECRET, opts)).toMatchObject({ ok: false, error: "invalid_token" });
    }
  });
  it("rejects garbage and oversize input without throwing", async () => {
    for (const t of ["a", "a.b", "a.b.c", "....", "x".repeat(5000)]) {
      expect((await verifyDriveToken(t, SECRET, opts)).ok).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------- lesson marker + formats */
describe("drive:// marker (server and web copies agree)", () => {
  it("round-trips and normalises case", () => {
    const url = driveStreamLessonUrl(FID, OWNER.toUpperCase());
    expect(url).toBe(`drive://${FID}?owner=${OWNER}`);
    expect(url).toBe(driveStreamUrl(FID, OWNER));
    expect(parseDriveStreamUrl(url)).toEqual({ fileId: FID, owner: OWNER });
    expect(serverParse(url)).toEqual({ fileId: FID, owner: OWNER });
  });
  it("rejects anything else, identically on both sides", () => {
    const bad = [
      "", null, undefined, "https://drive.google.com/file/d/abc/view", `drive://${FID}`, `drive://${FID}?owner=x`,
      `drive://${FID}?owner=${OWNER}&x=1`, `drive://a/b?owner=${OWNER}`, `drive://short?owner=${OWNER}`, `secure:${LESSON}`,
    ];
    for (const b of bad) {
      expect(parseDriveStreamUrl(b)).toBeNull();
      expect(serverParse(b)).toBeNull();
    }
  });
  it("token lifetime is clamped to 15 min .. 6 h, default 2 h", () => {
    expect(driveStreamTtl(undefined)).toBe(7200);
    expect(driveStreamTtl("abc")).toBe(7200);
    expect(driveStreamTtl("10")).toBe(900);
    expect(driveStreamTtl("999999")).toBe(21600);
    expect(driveStreamTtl("3600")).toBe(3600);
  });
});

describe("format check (browser MP4/WebM only)", () => {
  const cases: Parameters<typeof classifyVideoFormat>[0][] = [
    { mimeType: "video/mp4", name: "lesson.mp4", size: 100e6, durationMs: 600_000, height: 1080 },
    { mimeType: "video/webm", name: "a.webm" },
    { mimeType: "video/x-m4v", name: "a.m4v" },
    { mimeType: "video/quicktime", name: "IMG_1.MOV" },
    { mimeType: "video/mp4", name: "weird.mov" },
    { mimeType: "video/x-matroska", name: "a.mkv" },
    { mimeType: "video/mp4", name: "mislabelled.mkv" },
    { mimeType: "video/x-msvideo", name: "a.avi" },
    { mimeType: "video/x-ms-wmv", name: "a.wmv" },
    { mimeType: "application/pdf", name: "a.pdf" },
    { mimeType: "video/mp4", name: "huge.mp4", size: 3e9, durationMs: 600_000, height: 2160 },
  ];
  it("ok / warn / block, and the web copy equals the server copy", () => {
    expect(classifyVideoFormat(cases[0]).level).toBe("ok");
    expect(classifyVideoFormat(cases[1]).level).toBe("ok");
    expect(classifyVideoFormat(cases[2]).level).toBe("ok");
    expect(classifyVideoFormat(cases[3]).level).toBe("warn");
    expect(classifyVideoFormat(cases[4]).level).toBe("ok");
    expect(classifyVideoFormat(cases[5]).level).toBe("block");
    expect(classifyVideoFormat(cases[6]).level).toBe("block");
    expect(classifyVideoFormat(cases[7]).level).toBe("block");
    expect(classifyVideoFormat(cases[8]).level).toBe("block");
    expect(classifyVideoFormat(cases[9]).level).toBe("block");
    const big = classifyVideoFormat(cases[10]);
    expect(big.level).toBe("warn");
    expect(big.reasons.length).toBe(2);
    for (const c of cases) expect(serverClassify(c)).toEqual(classifyVideoFormat(c));
  });
  it("a block always explains itself and recommends R2", () => {
    const r = classifyVideoFormat(cases[5]);
    expect(r.reasons[0]).toMatch(/R2/);
  });
});

describe("lessonVideoPatch for a streamed pick", () => {
  it("stores the drive:// marker with provider drive_stream and the Drive duration", () => {
    const p = lessonVideoPatch({ kind: "stream", fileId: FID, ownerUid: OWNER, name: "Week 1.mp4", durationMs: "125000" }, { title: "" });
    expect(p).toEqual({
      type: "video", contentUrl: `drive://${FID}?owner=${OWNER}`, videoProvider: "drive_stream", durationLabel: "2 min", title: "Week 1",
    });
    const merged = mergeVideoPatch({ title: "x", type: "article", contentUrl: "", provider: "", duration: "" }, p);
    expect(merged).toMatchObject({ type: "video", provider: "drive_stream", contentUrl: p.contentUrl, title: "Week 1" });
  });
  it("keeps the other two choices unchanged", () => {
    expect(lessonVideoPatch({ kind: "r2", url: "https://x/y.mp4", name: "a" }, { title: "t" }).videoProvider).toBe("upload");
    expect(lessonVideoPatch({ kind: "drive", fileId: FID, name: "a" }, { title: "t" }).videoProvider).toBe("gdrive");
  });
});
