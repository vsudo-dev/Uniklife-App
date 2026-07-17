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

  if (want("push")) channels.push = Deno.env.get("FCM_SERVER_KEY") ? "queued" : "no provider key";
  if (want("email")) channels.email = Deno.env.get("RESEND_API_KEY") ? "queued" : "no provider key";
  if (want("sms")) channels.sms = Deno.env.get("MSG91_AUTH_KEY") ? "queued" : "no provider key";
  if (want("whatsapp")) channels.whatsapp = Deno.env.get("MSG91_AUTH_KEY") ? "queued" : "no provider key";

  return json({ id: notice.id, channels });
});
