/* Auth core for the media Worker — no Workers-only APIs, so it is unit-tested in
   Node. Everything here is deny-by-default: a path that does not match the
   allow-list is not routed at all, and a token is accepted only if every check
   passes. */

import { errors, jwtVerify, SignJWT } from "jose";

/** playlist: opens playlists. segment: opens segments + the key (web player, 5 min).
 *  embed: opens segments + the key too, but is minted BY this Worker into the
 *  playlists it hands the mobile app (which cannot add a token per request), so
 *  it lives longer — see rewritePlaylist and docs/secure-lesson-video.md. */
export type TokenType = "playlist" | "segment" | "embed";
export type RouteKind = "playlist" | "segment" | "key";

export interface Route {
  kind: RouteKind;
  /** Lesson id the object belongs to. */
  vid: string;
  /** Key inside the bucket. */
  objectKey: string;
  bucket: "media" | "keys";
}

/** Longest a token of each type may live (exp - iat), enforced here as well as
 *  at issue time so a long-lived token minted by mistake is still refused. */
export const MAX_TTL: Record<TokenType, number> = { playlist: 3600, segment: 300, embed: 3600 };

/** How long a token baked into a mobile playlist lives (env EMBED_TTL_SECONDS). */
export const DEFAULT_EMBED_TTL = 1800;
export function embedTtl(env: { EMBED_TTL_SECONDS?: string }): number {
  const n = Number(env.EMBED_TTL_SECONDS);
  const v = Number.isFinite(n) && n > 0 ? n : DEFAULT_EMBED_TTL;
  return Math.min(MAX_TTL.embed, Math.max(300, Math.round(v)));
}

/* Allow-list, not a deny-list: only these exact shapes are ever read from R2, so
   there is no path to traverse out of. `vid` is a lesson uuid. */
const ID = "[A-Za-z0-9_-]{8,64}";
const MEDIA_RE = new RegExp(`^/(${ID})/(master\\.m3u8|v\\d{1,2}/(?:index\\.m3u8|seg_\\d{4,6}\\.ts))$`);
const KEY_RE = new RegExp(`^/keys/(${ID})\\.key$`);

export function routeFor(pathname: string): Route | null {
  const k = KEY_RE.exec(pathname);
  if (k) return { kind: "key", vid: k[1], objectKey: `${k[1]}.key`, bucket: "keys" };
  const m = MEDIA_RE.exec(pathname);
  if (m) {
    const kind: RouteKind = m[2].endsWith(".m3u8") ? "playlist" : "segment";
    return { kind, vid: m[1], objectKey: pathname.slice(1), bucket: "media" };
  }
  return null;
}

export const CONTENT_TYPE: Record<RouteKind, string> = {
  playlist: "application/vnd.apple.mpegurl",
  segment: "video/mp2t",
  key: "application/octet-stream",
};

export interface AuthEnv {
  JWT_SECRET: string;
  EMBED_TTL_SECONDS?: string;
  JWT_ISSUER?: string;
  JWT_AUDIENCE?: string;
  IP_BINDING?: string;
  IP_HASH_SALT?: string;
}

export type AuthResult =
  | { ok: true; sub: string; vid: string; typ: TokenType; iph?: string }
  | { ok: false; status: 401 | 403; error: string };

const enc = new TextEncoder();

/** HMAC-SHA256(salt, ip) as hex. The edge function computes the same value. */
export async function hashIp(ip: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(ip));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string compare. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function authorize(
  token: string | null,
  route: Route,
  clientIp: string | null,
  env: AuthEnv,
): Promise<AuthResult> {
  if (!token) return { ok: false, status: 401, error: "token_required" };
  if (!env.JWT_SECRET) return { ok: false, status: 401, error: "not_configured" };

  let payload;
  try {
    ({ payload } = await jwtVerify(token, enc.encode(env.JWT_SECRET), {
      algorithms: ["HS256"],
      issuer: env.JWT_ISSUER || "unikbiz-lms",
      audience: env.JWT_AUDIENCE || "unikbiz-media",
      clockTolerance: 5,
    }));
  } catch (e) {
    // Expired is the one case the player can recover from by asking for a new
    // token, so it gets its own status and code.
    if (e instanceof errors.JWTExpired) return { ok: false, status: 403, error: "token_expired" };
    return { ok: false, status: 401, error: "invalid_token" };
  }

  const typ = payload.typ as TokenType | undefined;
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const vid = typeof payload.vid === "string" ? payload.vid : "";
  if ((typ !== "playlist" && typ !== "segment" && typ !== "embed") || !sub || !vid) {
    return { ok: false, status: 401, error: "invalid_token" };
  }

  // A playlist token opens playlists; a segment (or embed) token opens segments
  // and the key. Neither opens the other's objects.
  const okType = route.kind === "playlist" ? typ === "playlist" : typ === "segment" || typ === "embed";
  if (!okType) return { ok: false, status: 403, error: "wrong_token_type" };

  // The token is for exactly one lesson.
  if (vid !== route.vid) return { ok: false, status: 403, error: "wrong_video" };

  // Refuse over-long tokens even if correctly signed.
  const iat = typeof payload.iat === "number" ? payload.iat : 0;
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (!iat || !exp || exp - iat > MAX_TTL[typ]) return { ok: false, status: 403, error: "ttl_too_long" };

  if ((env.IP_BINDING ?? "off").toLowerCase() === "on") {
    const claimed = typeof payload.iph === "string" ? payload.iph : "";
    if (!clientIp || !env.IP_HASH_SALT || !claimed) return { ok: false, status: 403, error: "ip_mismatch" };
    if (!same(claimed, await hashIp(clientIp, env.IP_HASH_SALT))) return { ok: false, status: 403, error: "ip_mismatch" };
  }

  return { ok: true, sub, vid, typ, iph: typeof payload.iph === "string" ? payload.iph : undefined };
}

/** Mint the long-ish segment token that goes into a mobile playlist. */
export async function signEmbedToken(
  env: AuthEnv,
  who: { sub: string; vid: string; iph?: string },
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ typ: "embed", vid: who.vid, ...(who.iph ? { iph: who.iph } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(env.JWT_ISSUER || "unikbiz-lms")
    .setAudience(env.JWT_AUDIENCE || "unikbiz-media")
    .setSubject(who.sub)
    .setIssuedAt(now)
    .setExpirationTime(now + embedTtl(env))
    .sign(enc.encode(env.JWT_SECRET));
}

/* Put tokens into a playlist so a plain native HLS player (ExoPlayer, AVPlayer)
   can play it without any per-request header or rewriting of its own.
     master  → every variant URI gets  ?token=<playlist token>&embed=1  (so the
               variant playlist is rewritten in turn)
     variant → every segment URI and the #EXT-X-KEY URI get ?token=<embed token>
   Only URI lines and URI="…" attributes are touched; everything else is passed
   through byte for byte. */
export function rewritePlaylist(
  text: string,
  tokens: { playlistToken: string; embedToken?: string },
): string {
  const isMaster = text.includes("#EXT-X-STREAM-INF");
  const add = (uri: string, query: string) => (uri.includes("?") ? `${uri}&${query}` : `${uri}?${query}`);
  const masterQuery = `token=${tokens.playlistToken}&embed=1`;
  const mediaQuery = tokens.embedToken ? `token=${tokens.embedToken}` : "";
  const setUri = (line: string, query: string) =>
    line.replace(/URI="([^"]*)"/, (_m, u: string) => `URI="${add(u, query)}"`);

  return text
    .split("\n")
    .map((raw) => {
      const cr = raw.endsWith("\r") ? "\r" : "";
      const line = cr ? raw.slice(0, -1) : raw;
      if (line.startsWith("#")) {
        // Tags that carry a URI: the AES key (variant), alternate renditions (master).
        if (!isMaster && mediaQuery && line.startsWith("#EXT-X-KEY")) return setUri(line, mediaQuery) + cr;
        if (isMaster && line.startsWith("#EXT-X-MEDIA")) return setUri(line, masterQuery) + cr;
        return raw;
      }
      if (line.trim() === "") return raw;
      if (isMaster) return add(line, masterQuery) + cr;
      return mediaQuery ? add(line, mediaQuery) + cr : raw;
    })
    .join("\n");
}
