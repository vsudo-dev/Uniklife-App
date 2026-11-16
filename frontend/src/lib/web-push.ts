"use client";

/* ---------------------------------------------------------------------------
   Browser push subscription.

   The service worker gained a `push` handler; this is the half that gets the
   browser a subscription and stores it where send-notification can find it.

   Subscriptions land in `devices` alongside the Expo tokens rather than in a
   table of their own: same per-user RLS, same cleanup when a profile is
   deleted, and the fan-out reads one place. A web row is
   `platform = 'web'`, `push_token` = the endpoint URL, plus the two client keys.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type PushState =
  | "unsupported"   // no service worker or no Push API
  | "denied"        // permission refused — only the user can undo this
  | "subscribed"
  | "unsubscribed";

/** base64url → Uint8Array, the form applicationServerKey wants. */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalised);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bufToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* ------------------------------ device identity --------------------------- */

const DEVICE_KEY = "ub.push.device";

/**
 * A stable id for this browser profile.
 *
 * The `devices` row keyed by this id IS the enrolment intent: present means
 * "this install should receive push", absent means it should not. That
 * distinction cannot be read from the browser — permission granted with no
 * subscription means both "the service rotated it" and "the member switched it
 * off" — and conflating them made turning push off last only until the next
 * page load.
 *
 * Returns "" when storage is unavailable (private mode). Callers then skip
 * automatic re-subscription rather than guessing, which is the safe direction:
 * a member who turned push off stays off, and the cost is that rotation is not
 * silently recovered in a session whose subscription would not persist anyway.
 */
function deviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const fresh =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_KEY, fresh);
    return localStorage.getItem(DEVICE_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * Persist this install's subscription.
 *
 * THE ORDER HERE IS THE WHOLE POINT. Migration 0145 put a unique index on
 * (user_id, device_id), while the upsert targets (user_id, push_token). On
 * rotation the endpoint is new, so the upsert becomes an INSERT — and that
 * insert collides with the row still holding the old endpoint for this same
 * device_id. Pruning afterwards never ran, because the insert had already
 * failed with a unique violation. So rotation recovery hard-failed, broken by
 * the very index added to make revocation work.
 *
 * Clearing this install's stale rows first leaves nothing to collide with. It is
 * scoped by device_id, so another device's live subscription is never touched.
 */
async function storeSubscription(
  uid: string,
  did: string,
  endpoint: string,
  p256dh: string,
  authKey: string,
): Promise<string | null> {
  if (!supabase) return "Service unavailable";

  if (did) {
    const { error: pruneError } = await supabase
      .from("devices")
      .delete()
      .eq("user_id", uid)
      .eq("device_id", did)
      .neq("push_token", endpoint);
    if (pruneError) return pruneError.message;
  }

  const { error } = await supabase.from("devices").upsert(
    {
      user_id: uid,
      push_token: endpoint,
      platform: "web",
      p256dh,
      auth: authKey,
      device_id: did || null,
      user_agent: navigator.userAgent.slice(0, 300),
      last_seen_at: new Date().toISOString(),
      failure_count: 0,
    },
    { onConflict: "user_id,push_token" },
  );
  return error ? error.message : null;
}

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** The VAPID public key, published in system_settings so rotating it does not
    need a web redeploy. */
export async function fetchVapidPublicKey(): Promise<string> {
  if (!supabase) return "";
  const { data } = await supabase
    .from("system_settings")
    .select("value")
    .eq("key", "web_push")
    .maybeSingle();
  const value = (data as { value?: { publicKey?: string; enabled?: boolean } } | null)?.value;
  if (!value?.enabled) return "";
  return String(value.publicKey ?? "");
}

export async function currentPushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub ? "subscribed" : "unsubscribed";
  } catch {
    return "unsupported";
  }
}

/**
 * Ask for permission, subscribe, and persist the subscription.
 *
 * Upserts on (user_id, push_token) — the endpoint is the natural key, so
 * re-running this on every page load would be idempotent rather than piling up
 * duplicate rows.
 */
export async function subscribeToPush(): Promise<{ ok: boolean; error?: string }> {
  if (!pushSupported()) return { ok: false, error: "This browser cannot receive push notifications." };
  if (!supabase) return { ok: false, error: "Service unavailable" };

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { ok: false, error: "Sign in to enable push" };

  const key = await fetchVapidPublicKey();
  if (!key) return { ok: false, error: "Push is not configured on this platform yet." };

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      error:
        permission === "denied"
          ? "Notifications are blocked for this site. Allow them in your browser settings to turn this on."
          : "Permission was dismissed.",
    };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        // Chrome refuses a subscription without this, and a push that shows no
        // notification is a violation — the service worker always shows one.
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      }));

    const p256dh = bufToBase64Url(sub.getKey("p256dh"));
    const authKey = bufToBase64Url(sub.getKey("auth"));
    if (!p256dh || !authKey) return { ok: false, error: "Browser returned an incomplete subscription." };

    const did = deviceId();
    const err = await storeSubscription(uid, did, sub.endpoint, p256dh, authKey);
    if (err) return { ok: false, error: err };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not subscribe" };
  }
}

/**
 * Reconcile the stored subscription with what the browser actually holds.
 *
 * This is what makes push survive a rotated subscription. The service worker's
 * `pushsubscriptionchange` handler posts a message to open clients, but that is
 * not recovery on its own: the event fires precisely when the page is usually
 * closed, and until now nothing listened for the message anyway — so the
 * endpoint rotated, the stored one started returning 410, and the member
 * silently stopped receiving push with no way back short of toggling it by hand.
 *
 * Called on app start and on the worker's message, this self-heals — but only
 * for an install that is still enrolled, which is what the `devices` row keyed
 * by device_id records:
 *   · no row            → revoked. Do not subscribe; unsubscribe the browser so
 *                         the two sides agree. Without this check, turning push
 *                         off lasted until the next page load, and removing a
 *                         device was undone when that device next opened the app.
 *   · row, no sub       → rotated. Subscribe again (no user gesture is needed
 *                         once permission exists) and store the new endpoint.
 *   · row and a sub     → re-upsert, idempotent on the endpoint.
 *
 * It only ever touches THIS install's rows — see the note at the end for the
 * multi-device breakage that a broader prune caused.
 */
export async function syncPushSubscription(): Promise<{ ok: boolean; changed: boolean; error?: string }> {
  if (!pushSupported()) return { ok: false, changed: false, error: "unsupported" };
  if (Notification.permission !== "granted") return { ok: false, changed: false, error: "not granted" };
  if (!supabase) return { ok: false, changed: false, error: "Service unavailable" };

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { ok: false, changed: false, error: "not signed in" };

  const did = deviceId();
  if (!did) return { ok: false, changed: false, error: "no device id (storage unavailable)" };

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    let changed = false;

    /* The stored row is the intent. No row means this install was revoked —
        either the member turned push off here, or an admin/another device
        removed it — and re-subscribing would undo that. Enrolment only ever
        happens from an explicit subscribeToPush(). */
    const { data: enrolled, error: lookupError } = await supabase
      .from("devices")
      .select("id")
      .eq("user_id", uid)
      .eq("device_id", did)
      .maybeSingle();
    if (lookupError) return { ok: false, changed: false, error: lookupError.message };

    if (!enrolled) {
      /* Revoked. Converge the browser to match rather than leaving a live
         subscription the server will never send to. */
      if (sub) {
        await sub.unsubscribe();
        changed = true;
      }
      return { ok: true, changed };
    }

    if (!sub) {
      // Enrolled but the subscription is gone — this is the rotation case.
      const key = await fetchVapidPublicKey();
      if (!key) return { ok: false, changed: false, error: "push not configured" };
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      });
      changed = true;
    }

    const p256dh = bufToBase64Url(sub.getKey("p256dh"));
    const authKey = bufToBase64Url(sub.getKey("auth"));
    if (!p256dh || !authKey) return { ok: false, changed, error: "incomplete subscription" };

    const err = await storeSubscription(uid, did, sub.endpoint, p256dh, authKey);
    if (err) return { ok: false, changed, error: err };

    /* NOTHING IS PRUNED HERE, deliberately.
     *
     * The first version deleted every other `platform='web'` row for this
     * member, meaning to clear a rotated endpoint. But a member enrolled on a
     * laptop and a phone has two valid subscriptions with different endpoints,
     * and this code cannot tell "my own previous endpoint" from "my other
     * device's current one". So opening the app on the laptop deleted the
     * phone's subscription and vice versa: they ping-ponged, and only the
     * most recently visited device ever received a push — while the settings
     * screen promised that each browser is enrolled separately.
     *
     * A dead endpoint does not need guessing at. The push service reports it:
     * sendWebPush() collects 404/410 responses and deliverPush() deletes those
     * exact rows. That is per-endpoint, authoritative, and costs one wasted
     * attempt rather than someone else's working subscription.
     */
    return { ok: true, changed };
  } catch (e) {
    return { ok: false, changed: false, error: e instanceof Error ? e.message : "sync failed" };
  }
}

/** Listen for the worker's rotation notice. Registered once by the PWA
    provider; harmless to call twice because the listener is idempotent. */
export function listenForPushResubscribe(): () => void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return () => {};
  const onMessage = (event: MessageEvent) => {
    if (event.data?.type === "PUSH_RESUBSCRIBE") void syncPushSubscription();
  };
  navigator.serviceWorker.addEventListener("message", onMessage);
  return () => navigator.serviceWorker.removeEventListener("message", onMessage);
}

export type PushDevice = {
  id: string;
  platform: string;
  label: string;
  lastSeen: string | null;
  isCurrent: boolean;
};

/** Turn a user-agent string into something a person recognises. */
function deviceLabel(ua: string, platform: string): string {
  if (platform !== "web") return platform === "ios" ? "iPhone app" : "Android app";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : /Firefox\//.test(ua)
            ? "Firefox"
            : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

/**
 * Every device enrolled for push on this account.
 *
 * Exists because per-device enrolment was previously an invisible claim: the
 * settings screen said each browser is separate, and nothing let a member check
 * or act on that. It is also how the multi-device model stays honest after the
 * sync stopped pruning other devices' subscriptions.
 */
export async function listPushDevices(): Promise<PushDevice[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return [];

  let currentEndpoint = "";
  if (pushSupported()) {
    try {
      const reg = await navigator.serviceWorker.ready;
      currentEndpoint = (await reg.pushManager.getSubscription())?.endpoint ?? "";
    } catch {
      /* no worker yet */
    }
  }

  const { data } = await supabase
    .from("devices")
    .select("id, platform, push_token, user_agent, last_seen_at, created_at")
    .eq("user_id", uid)
    .order("last_seen_at", { ascending: false, nullsFirst: false });

  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    const platform = typeof row.platform === "string" ? row.platform : "web";
    return {
      id: String(row.id),
      platform,
      label: deviceLabel(typeof row.user_agent === "string" ? row.user_agent : "", platform),
      lastSeen: typeof row.last_seen_at === "string"
        ? row.last_seen_at
        : typeof row.created_at === "string"
          ? row.created_at
          : null,
      isCurrent: !!currentEndpoint && String(row.push_token ?? "") === currentEndpoint,
    };
  });
}

/** Remove one enrolled device. Deleting the current one also unsubscribes this
    browser, so the two never disagree. */
export async function removePushDevice(id: string, isCurrent: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  if (isCurrent) return unsubscribeFromPush();
  const { error } = await supabase.from("devices").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Unsubscribe in the browser and delete the stored row, so the fan-out stops
    trying rather than accumulating failures against a dead endpoint. */
export async function unsubscribeFromPush(): Promise<{ ok: boolean; error?: string }> {
  if (!pushSupported()) return { ok: true };
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    const endpoint = sub?.endpoint;
    if (sub) await sub.unsubscribe();

    if (supabase && endpoint) {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (uid) {
        await supabase.from("devices").delete().eq("user_id", uid).eq("push_token", endpoint);
      }
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not unsubscribe" };
  }
}
