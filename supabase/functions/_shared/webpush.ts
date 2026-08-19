/* Web Push (RFC 8030 / 8291 / 8292) for browsers.
 *
 * A browser subscription is an endpoint URL plus two client keys, and the
 * payload must be encrypted to those keys (aes128gcm) and the request signed
 * with a VAPID JWT. That is genuinely fiddly, so the `web-push` library does it
 * rather than a hand-rolled ECDH/HKDF implementation nobody can test here.
 *
 * IT IS LOADED LAZILY AND DEFENSIVELY. If the npm specifier fails to resolve in
 * the edge runtime, the failure must degrade to "web push unavailable" — not
 * take down send-notification, which also writes the in-app notification every
 * member depends on. So the import lives inside try/catch and the module never
 * throws at load time.
 */

export type WebPushTarget = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type WebPushOutcome = {
  sent: number;
  /** device ids whose subscription the push service reported as gone. */
  expired: string[];
  error?: string;
};

export function vapidConfigured(): boolean {
  return !!(Deno.env.get("VAPID_PUBLIC_KEY") && Deno.env.get("VAPID_PRIVATE_KEY"));
}

// deno-lint-ignore no-explicit-any
let cached: any | null = null;
let loadFailed = false;

// deno-lint-ignore no-explicit-any
async function lib(): Promise<any | null> {
  if (cached) return cached;
  if (loadFailed) return null;
  try {
    const mod = await import("npm:web-push@3.6.7");
    // deno-lint-ignore no-explicit-any
    cached = (mod as any).default ?? mod;
    return cached;
  } catch {
    loadFailed = true;
    return null;
  }
}

/**
 * Push to every browser subscription for one member.
 *
 * 404 and 410 mean the subscription is permanently gone (the browser was
 * uninstalled, the user revoked permission, the endpoint rotated). Those ids come
 * back so the caller can prune them; leaving them would make every future send
 * report failures forever.
 */
export async function sendWebPush(
  targets: WebPushTarget[],
  payload: { title: string; body: string; data: Record<string, unknown> },
): Promise<WebPushOutcome> {
  if (!targets.length) return { sent: 0, expired: [] };

  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  if (!publicKey || !privateKey) {
    return { sent: 0, expired: [], error: "VAPID keys not configured" };
  }

  const webpush = await lib();
  if (!webpush) return { sent: 0, expired: [], error: "web-push unavailable in this runtime" };

  const subject = Deno.env.get("VAPID_SUBJECT") ??
    `mailto:${Deno.env.get("SUPPORT_EMAIL") ?? "support@unikbiz.com"}`;

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  } catch (e) {
    return { sent: 0, expired: [], error: `VAPID setup failed: ${e instanceof Error ? e.message : "unknown"}` };
  }

  const body = JSON.stringify(payload);
  let sent = 0;
  const expired: string[] = [];
  let firstError: string | undefined;

  await Promise.all(
    targets.map(async (t) => {
      try {
        await webpush.sendNotification(
          { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
          body,
          { TTL: 60 * 60 * 24 },
        );
        sent += 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          expired.push(t.id);
          return;
        }
        firstError ??= `${status ?? "err"}: ${e instanceof Error ? e.message.slice(0, 120) : "unknown"}`;
      }
    }),
  );

  return { sent, expired, error: sent === 0 ? firstError : undefined };
}
