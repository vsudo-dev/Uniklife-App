/* Pure helpers for the google-drive function: token encryption, OAuth state, PKCE and Drive query
   escaping. Web Crypto only (no Deno APIs, no imports), so vitest in frontend/ can test them. */

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const pad = text.length % 4 === 0 ? "" : "=".repeat(4 - (text.length % 4));
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomUrlSafe(bytes = 32): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** AES-256 key derived from the secret + a purpose label, so the token key and the state key differ. */
async function deriveKey(secret: string, purpose: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32) throw new Error("encryption secret must be at least 32 characters");
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`${purpose}\u0000${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** "v1.<iv>.<ciphertext+tag>", all base64url. `aad` binds the blob to a context (e.g. the user id). */
export async function seal(plain: string, secret: string, purpose: string, aad = ""): Promise<string> {
  const key = await deriveKey(secret, purpose);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, enc.encode(plain)),
  );
  return `v1.${b64urlEncode(iv)}.${b64urlEncode(ct)}`;
}

/** Returns null for anything tampered, truncated, wrongly keyed or bound to a different aad. */
export async function open(blob: string, secret: string, purpose: string, aad = ""): Promise<string | null> {
  try {
    const [v, iv, ct] = blob.split(".");
    if (v !== "v1" || !iv || !ct) return null;
    const key = await deriveKey(secret, purpose);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64urlDecode(iv), additionalData: enc.encode(aad) },
      key,
      b64urlDecode(ct),
    );
    return dec.decode(pt);
  } catch {
    return null;
  }
}

export const encryptToken = (t: string, secret: string, userId: string) => seal(t, secret, "token", userId);
export const decryptToken = (b: string, secret: string, userId: string) => open(b, secret, "token", userId);

export type OAuthState = { uid: string; exp: number; verifier: string };

/** The state is an authenticated-encrypted blob: unforgeable, bound to the staff user, short-lived. */
export async function sealState(s: OAuthState, secret: string): Promise<string> {
  return seal(JSON.stringify(s), secret, "state", s.uid);
}
/** `uid` is the caller; a state minted for someone else (or expired, or tampered) opens to null. */
export async function openState(blob: string, secret: string, uid: string, now = Date.now()): Promise<OAuthState | null> {
  const raw = await open(blob, secret, "state", uid);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as OAuthState;
    if (s.uid !== uid || typeof s.verifier !== "string" || typeof s.exp !== "number" || s.exp < now) return null;
    return s;
  } catch {
    return null;
  }
}

/** PKCE S256 challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))));
}

/** Escape a value for a Drive `q` string literal. */
export function driveQuote(v: string): string {
  return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** Drive ids are [A-Za-z0-9_-]; anything else must never reach a URL or query. */
export const isDriveId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{10,128}$/.test(v);

export type DriveMode = "internal" | "picker" | "readonly";
export const parseMode = (v: string | undefined | null): DriveMode =>
  v === "picker" || v === "readonly" ? v : "internal";

export const SCOPE_OPENID = ["openid", "email"];
export const SCOPE_FILE = "https://www.googleapis.com/auth/drive.file";
export const SCOPE_READONLY = "https://www.googleapis.com/auth/drive.readonly";
/** Minimal scopes per mode: picker needs only the non-sensitive drive.file. */
export function scopesFor(mode: DriveMode): string[] {
  return mode === "picker" ? [...SCOPE_OPENID, SCOPE_FILE] : [...SCOPE_OPENID, SCOPE_FILE, SCOPE_READONLY];
}

/** Only an exact allow-listed origin is ever reflected in CORS. */
export function allowedOrigin(origin: string | null, allow: string[]): string | null {
  if (!origin) return null;
  return allow.includes(origin) ? origin : null;
}
