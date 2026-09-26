/* One-click unsubscribe tokens.
 *
 * The link in an email footer has to work with no session — the reader is in
 * their inbox, not signed in, possibly on another device. So the link carries
 * proof instead of relying on auth: an HMAC over the member id, scoped to a
 * purpose string, signed with a server-only secret.
 *
 * No table is needed. The token is verifiable from the id alone, cannot be
 * guessed without the secret, and cannot be replayed against a different member
 * because the id it authorises is the id it is computed from.
 */

const enc = new TextEncoder();

function secret(): string {
  return (
    Deno.env.get("UNSUBSCRIBE_SECRET") ??
    Deno.env.get("INTERNAL_FUNCTION_SECRET") ??
    ""
  );
}

/** True when no secret is configured — callers must not mint or accept tokens. */
export function unsubscribeDisabled(): boolean {
  return secret().length < 16;
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sign(userId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`unsubscribe:${userId}`));
  // 32 hex chars is 128 bits — unguessable, and short enough to survive the
  // line-wrapping some clients apply to long URLs.
  return toHex(mac).slice(0, 32);
}

export async function unsubscribeToken(userId: string): Promise<string> {
  if (!userId || unsubscribeDisabled()) return "";
  return sign(userId);
}

/** Constant-time compare so a wrong token cannot be refined byte by byte. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyUnsubscribeToken(
  userId: string,
  token: string,
): Promise<boolean> {
  if (!userId || !token || unsubscribeDisabled()) return false;
  const expected = await sign(userId);
  if (!expected) return false;
  return timingSafeEqual(expected, token);
}

/** The footer link. Empty when unsubscribe is not configured, so the compiler's
    footer renders a dead `href=""` rather than a link that 400s — callers pass
    the settings page instead. */
export async function unsubscribeUrl(appUrl: string, userId: string): Promise<string> {
  const token = await unsubscribeToken(userId);
  if (!token) return "";
  return `${appUrl}/unsubscribe?u=${encodeURIComponent(userId)}&t=${token}`;
}
