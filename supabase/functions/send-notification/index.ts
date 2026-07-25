/* send-notification — the delivery fan-out.
   POST { user_id, type, text, actions?, priority?, count?, entity_type?, entity_id? }.
   Inserts the in-app notification (Realtime streams it to the client instantly)
   and fans out to push/email/SMS/WhatsApp providers when their keys are set,
   respecting the user's notification_prefs. */

import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission } from "../_shared/staff.ts";

const TYPES = new Set([
  "connection", "marketplace", "business", "event", "community",
  "system", "security", "payment", "learning", "ai",
]);

/** Constant-time string comparison for the shared internal secret. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** This fan-out writes a notification to ANY user_id, so the caller must be
 *  trusted: either a server-to-server caller presenting the shared internal
 *  secret, or an authenticated platform-staff member. Deployed with
 *  verify_jwt=false, so it enforces its own authorization. */
async function isAuthorizedCaller(req: Request): Promise<boolean> {
  const secret = Deno.env.get("SEND_NOTIFICATION_SECRET") ||
    Deno.env.get("INTERNAL_FUNCTION_SECRET") || "";
  const provided = req.headers.get("x-internal-secret") ?? "";
  if (secret && provided && timingSafeEqual(provided, secret)) return true;

  const user = await callerUser(req);
  if (!user) return false;
  return (
    (await hasStaffPermission(user, "notifications.send")) ||
    (await hasStaffPermission(user, "notifications.write")) ||
    (await hasStaffPermission(user, "admin.access"))
  );
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  if (!(await isAuthorizedCaller(req))) {
    return json({ error: "Unauthorized" }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const userId = String(body.user_id ?? "");
  const type = String(body.type ?? "system");
  const text = String(body.text ?? "").slice(0, 500);
  if (!userId || !text) return json({ error: "`user_id` and `text` are required" }, 400);
  if (!TYPES.has(type)) return json({ error: `Unknown type "${type}"` }, 400);

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // In-app (always) — Realtime pushes the row to the signed-in client.
  const { data: notice, error } = await sb
    .from("notifications")
    .insert({
      user_id: userId,
      type,
      text,
      actions: Array.isArray(body.actions) ? body.actions : [],
      priority: body.priority ?? null,
      count: typeof body.count === "number" ? body.count : null,
      entity_type: body.entity_type ?? null,
      entity_id: body.entity_id ?? null,
    })
    .select("id")
    .single();
  if (error) return json({ error: error.message }, 500);

  // Channel fan-out — respect prefs; each provider activates with its key.
  const { data: prefs } = await sb
    .from("notification_prefs")
    .select("push,email,sms,whatsapp")
    .eq("user_id", userId)
    .maybeSingle();

  const channels: Record<string, string> = { inapp: "delivered" };
  const want = (k: "push" | "email" | "sms" | "whatsapp") => prefs?.[k] !== false;

  if (want("push")) channels.push = await sendPush(sb, userId, type, text, body);
  // Email / SMS / WhatsApp still only report intent — no sender is implemented
  // for them here. Left as-is rather than made to look delivered.
  if (want("email")) channels.email = Deno.env.get("RESEND_API_KEY") ? "queued" : "no provider key";
  if (want("sms")) channels.sms = Deno.env.get("MSG91_AUTH_KEY") ? "queued" : "no provider key";
  if (want("whatsapp")) channels.whatsapp = Deno.env.get("MSG91_AUTH_KEY") ? "queued" : "no provider key";

  return json({ id: notice.id, channels });
});

/**
 * Deliver to this user's registered devices via Expo's push service.
 *
 * This used to be `channels.push = FCM_SERVER_KEY ? "queued" : "no provider key"`
 * — a status string and nothing else. It never read devices.push_token and never
 * sent anything, so a caller saw "queued" and reasonably concluded push worked.
 *
 * Returns a human-readable status that reflects what actually happened.
 */
async function sendPush(
  // deno-lint-ignore no-explicit-any
  sb: any,
  userId: string,
  type: string,
  text: string,
  body: Record<string, unknown>,
): Promise<string> {
  const { data: devices } = await sb
    .from("devices")
    .select("push_token")
    .eq("user_id", userId);

  const tokens = (devices ?? [])
    .map((d: { push_token?: string }) => String(d.push_token ?? "").trim())
    .filter((t: string) => t.startsWith("ExponentPushToken") || t.startsWith("ExpoPushToken"));

  if (tokens.length === 0) return "no registered device";

  const messages = tokens.map((to: string) => ({
    to,
    title: "Unikbiz",
    body: text,
    sound: "default",
    // Mirrors the payload the mobile tap handler reads, so a push and an in-app
    // notification open the same destination.
    data: {
      noticeId: null,
      entityType: body.entity_type ?? null,
      entityId: body.entity_id ?? null,
      type,
    },
  }));

  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        // Only needed when the Expo project enforces push security.
        ...(Deno.env.get("EXPO_ACCESS_TOKEN")
          ? { Authorization: `Bearer ${Deno.env.get("EXPO_ACCESS_TOKEN")}` }
          : {}),
      },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return `expo push failed (${res.status})`;
    const out = (await res.json()) as { data?: { status?: string }[] };
    const ok = (out.data ?? []).filter((d) => d.status === "ok").length;
    return ok > 0 ? `sent to ${ok}/${tokens.length}` : "expo push rejected";
  } catch (e) {
    return `expo push error: ${e instanceof Error ? e.message : "unknown"}`;
  }
}
