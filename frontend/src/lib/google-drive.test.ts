import { describe, expect, it } from "vitest";
import {
  backoffMs, chunkRange, driveErrorCopy, driveFileIdFromUrl, driveLessonUrl, drivePlayerSrc,
  durationLabel, formatBytes, nextOffsetFrom308, validateUploadFile, CHUNK_UNIT,
} from "./google-drive";
import { FRAME_HOSTS } from "./video-embed";
import {
  allowedOrigin, decryptToken, driveQuote, encryptToken, isDriveId, openState, parseMode,
  pkceChallenge, scopesFor, sealState,
} from "../../../backend/supabase/functions/_shared/drive-crypto";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz_-0123";
const KEY = "k".repeat(40);

describe("drive urls", () => {
  it("round-trips an id through the lesson url and the player src", () => {
    const url = driveLessonUrl(ID);
    expect(driveFileIdFromUrl(url)).toBe(ID);
    const src = drivePlayerSrc(url)!;
    expect(src).toBe(`https://drive.google.com/file/d/${ID}/preview`);
    expect(FRAME_HOSTS).toContain(new URL(src).origin);
  });
  it("parses other link shapes and rejects folders", () => {
    expect(driveFileIdFromUrl(`https://drive.google.com/open?id=${ID}`)).toBe(ID);
    expect(driveFileIdFromUrl(`https://drive.google.com/drive/folders/${ID}`)).toBeNull();
    expect(driveFileIdFromUrl("https://youtu.be/abcdefghijk")).toBeNull();
  });
});

describe("labels and chunks", () => {
  it("formats size and duration", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes("0")).toBe("");
    expect(durationLabel("660000")).toBe("11 min");
    expect(durationLabel(3_900_000)).toBe("1 hr 5 min");
  });
  it("chunks on 256KiB multiples and ends exactly at the total", () => {
    const r = chunkRange(0, 20 * 1024 * 1024, 8 * 1024 * 1024 + 5);
    expect(r.end % CHUNK_UNIT).toBe(0);
    const last = chunkRange(16 * 1024 * 1024, 20 * 1024 * 1024);
    expect(last.header).toBe(`bytes ${16 * 1024 * 1024}-${20 * 1024 * 1024 - 1}/${20 * 1024 * 1024}`);
  });
  it("reads the 308 range and backs off", () => {
    expect(nextOffsetFrom308("bytes=0-524287")).toBe(524288);
    expect(nextOffsetFrom308(null)).toBe(0);
    expect(backoffMs(2)).toBe(4000);
    expect(backoffMs(9)).toBe(30000);
    expect(backoffMs(0, "7")).toBe(7000);
  });
  it("validates uploads", () => {
    expect(validateUploadFile({ type: "video/mp4", size: 5, name: "a.mp4" })).toBeNull();
    expect(validateUploadFile({ type: "application/pdf", size: 5, name: "a.pdf" })).not.toBeNull();
    expect(validateUploadFile({ type: "video/mp4", size: 0, name: "a.mp4" })).not.toBeNull();
  });
  it("never leaks raw google text", () => {
    expect(driveErrorCopy("rate_limited")).toMatch(/busy/);
    expect(driveErrorCopy(undefined, "invalid token abc from googleapis")).toMatch(/Something went wrong/);
  });
});

describe("token + state crypto", () => {
  it("encrypts a token, bound to the user", async () => {
    const blob = await encryptToken("1//refresh", KEY, "u1");
    expect(blob).not.toContain("refresh");
    expect(await decryptToken(blob, KEY, "u1")).toBe("1//refresh");
    expect(await decryptToken(blob, KEY, "u2")).toBeNull();
    expect(await decryptToken(blob, "z".repeat(40), "u1")).toBeNull();
    expect(await decryptToken(blob.slice(0, -4) + "AAAA", KEY, "u1")).toBeNull();
  });
  it("state is bound to the caller, expires, and the key must be long", async () => {
    const s = await sealState({ uid: "u1", exp: Date.now() + 1000, verifier: "v" }, KEY);
    expect((await openState(s, KEY, "u1"))?.verifier).toBe("v");
    expect(await openState(s, KEY, "u2")).toBeNull();
    expect(await openState(s, KEY, "u1", Date.now() + 5000)).toBeNull();
    await expect(encryptToken("x", "short", "u1")).rejects.toThrow();
  });
  it("PKCE matches the RFC 7636 example", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("drive helpers", () => {
  it("escapes query literals and validates ids", () => {
    expect(driveQuote("it's a \\ test")).toBe("'it\\'s a \\\\ test'");
    expect(isDriveId(ID)).toBe(true);
    expect(isDriveId("a' or '1'='1")).toBe(false);
  });
  it("picks minimal scopes per mode and allow-lists origins", () => {
    expect(scopesFor("picker").join(" ")).not.toMatch(/readonly/);
    expect(scopesFor("readonly").join(" ")).toMatch(/drive\.readonly/);
    expect(parseMode("nonsense")).toBe("internal");
    expect(allowedOrigin("https://evil.com", ["https://app.com"])).toBeNull();
    expect(allowedOrigin("https://app.com", ["https://app.com"])).toBe("https://app.com");
  });
});
