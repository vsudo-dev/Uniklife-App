/* Shared helpers for the API & Integrations edge functions:
   crypto (key hashing, HMAC signing), secret masking, and the canonical
   event-topic / API-scope catalogs. */

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256Hex(input: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(input)));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(sig);
}

export function randomHex(bytes = 24): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Full API key shown once: ub_live_<48hex> / ub_test_<48hex>. */
export function newApiKey(env: "live" | "test"): string {
  return `ub_${env}_${randomHex(24)}`;
}

/** Webhook signing secret. */
export function newWebhookSecret(): string {
  return `whsec_${randomHex(24)}`;
}

export const MASK = "••••••••";
export function isMask(v?: string | null): boolean {
  return !v || v === MASK || /^•+$/.test(v);
}
/** Show only that a secret exists, never its value. */
export function maskSecret(v?: string | null): string {
  return v ? MASK : "";
}

/** Canonical outbound event topics (matches the admin webhook catalog). */
export const EVENT_TOPICS = [
  "user.created",
  "business.verified",
  "post.created",
  "post.published",
  "rfq.created",
  "quote.created",
  "quote.accepted",
  "payment.succeeded",
  "subscription.updated",
] as const;

/** REST scopes the api-gateway understands. */
export const API_SCOPES = [
  "businesses:read",
  "businesses:write",
  "products:read",
  "products:write",
  "posts:read",
  "posts:write",
  "rfqs:read",
  "rfqs:write",
  "users:read",
  "events:write",
] as const;

/** Payment webhook emits payment.<gateway_event>; treat any as payment.succeeded. */
export function normalizeTopic(topic: string): string {
  if (topic.startsWith("payment.")) return "payment.succeeded";
  return topic;
}

/** Does an endpoint/connector subscribed to `events` want `topic`? */
export function subscribes(events: string[] | null | undefined, topic: string): boolean {
  if (!events || events.length === 0) return false;
  if (events.includes("*")) return true;
  return events.includes(topic) || events.includes(normalizeTopic(topic));
}
