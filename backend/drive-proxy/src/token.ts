/* HS256 JWT verification with Web Crypto only (no dependencies), so the same code runs in the Worker
   and in Node tests. Deny-by-default: every check must pass. Tokens are minted by the `lesson-stream`
   edge function (jose) after lesson_access_state() allowed the member to watch. */

export const MAX_TTL_SECONDS = 6 * 3600;

export type DriveClaims = {
  /** Member (or staff previewer) the token was issued to. */
  sub: string;
  /** Lesson the token was minted for. */
  vid: string;
  /** The ONLY Drive file this token may read. */
  fid: string;
  /** Staff user whose Google connection can read that file. */
  own: string;
  iat: number;
  exp: number;
};

export type VerifyResult =
  | { ok: true; claims: DriveClaims }
  | { ok: false; status: 401 | 403; error: string };

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FID = /^[A-Za-z0-9_-]{10,128}$/;

export async function verifyDriveToken(
  token: string | null | undefined,
  secret: string | undefined,
  opts: { issuer: string; audience: string; now?: number; clockToleranceSeconds?: number },
): Promise<VerifyResult> {
  if (!token) return { ok: false, status: 401, error: "token_required" };
  if (!secret || secret.length < 32) return { ok: false, status: 401, error: "not_configured" };
  const parts = token.split(".");
  if (parts.length !== 3 || token.length > 4096) return { ok: false, status: 401, error: "invalid_token" };

  let header: { alg?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(dec.decode(b64urlToBytes(parts[0])));
    payload = JSON.parse(dec.decode(b64urlToBytes(parts[1])));
  } catch {
    return { ok: false, status: 401, error: "invalid_token" };
  }
  if (header.alg !== "HS256") return { ok: false, status: 401, error: "invalid_token" }; // never "none", never RS/ES

  let valid = false;
  try {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    valid = await crypto.subtle.verify("HMAC", key, b64urlToBytes(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, status: 401, error: "invalid_token" };

  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const tol = opts.clockToleranceSeconds ?? 5;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== opts.issuer || !aud.includes(opts.audience) || payload.typ !== "drive") {
    return { ok: false, status: 401, error: "invalid_token" };
  }
  const iat = payload.iat;
  const exp = payload.exp;
  if (typeof iat !== "number" || typeof exp !== "number") return { ok: false, status: 401, error: "invalid_token" };
  if (exp + tol < now) return { ok: false, status: 403, error: "token_expired" };
  if (iat - tol > now) return { ok: false, status: 401, error: "invalid_token" };
  if (exp - iat > MAX_TTL_SECONDS) return { ok: false, status: 403, error: "ttl_too_long" };

  const { sub, vid, fid, own } = payload as Record<string, unknown>;
  if (
    typeof sub !== "string" || !sub ||
    typeof vid !== "string" || !UUID.test(vid) ||
    typeof fid !== "string" || !FID.test(fid) ||
    typeof own !== "string" || !UUID.test(own)
  ) {
    return { ok: false, status: 401, error: "invalid_token" };
  }
  return { ok: true, claims: { sub, vid, fid, own, iat, exp } };
}
