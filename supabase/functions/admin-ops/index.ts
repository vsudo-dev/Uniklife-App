/* admin-ops — staff-only destructive ops that need the service role.
   POST { action, ... }

   delete_user_profile { user_id, reason? }
     → deletes Auth user + profile only
     → businesses are kept (owner_id SET NULL via FK)
     → does NOT delete business rows
*/

import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  let body: {
    action?: string;
    user_id?: string;
    business_id?: string;
    reason?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const action = body.action ?? "";
  const sb = serviceClient();

  if (action === "delete_user_profile") {
    const can =
      (await hasStaffPermission(user, "users.delete")) ||
      (await hasStaffPermission(user, "users.ban")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — users.delete required" }, 403);

    const targetId = body.user_id?.trim();
    if (!targetId) return json({ error: "user_id required" }, 400);
    if (targetId === user.id) return json({ error: "Cannot delete your own account from admin" }, 400);

    // Snapshot businesses count for audit — we keep them
    const { count: bizCount } = await sb
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", targetId);

    // Detach ownership so delete of profile never cascades into businesses
    // (FK is ON DELETE SET NULL already; this makes intent explicit)
    await sb.from("businesses").update({ owner_id: null }).eq("owner_id", targetId);

    // Remove membership rows for this user only (not whole businesses)
    await sb.from("business_members").delete().eq("user_id", targetId);

    // Delete Auth user → profiles row cascades
    const { error } = await sb.auth.admin.deleteUser(targetId);
    if (error) return json({ error: error.message }, 400);

    // Audit
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "User Profile Hard-Deleted",
        subject_type: "user",
        subject_id: targetId,
        reason: body.reason ?? null,
        meta: {
          businesses_kept: bizCount ?? 0,
          note: "Business profiles preserved; owner_id cleared",
        },
      });
    } catch {
      /* audit optional */
    }

    return json({
      ok: true,
      deleted_user_id: targetId,
      businesses_kept: bizCount ?? 0,
    });
  }

  if (action === "delete_business") {
    const can =
      (await hasStaffPermission(user, "businesses.write")) ||
      (await hasStaffPermission(user, "businesses.suspend")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — businesses.write required" }, 403);

    const bid = body.business_id?.trim();
    if (!bid) return json({ error: "business_id required" }, 400);

    // Hard delete business only — never touches profiles / auth users
    const { data: before } = await sb
      .from("businesses")
      .select("id, name, owner_id")
      .eq("id", bid)
      .maybeSingle();

    const { error } = await sb.from("businesses").delete().eq("id", bid);
    if (error) return json({ error: error.message }, 400);

    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Business Profile Hard-Deleted",
        subject_type: "business",
        subject_id: bid,
        reason: body.reason ?? null,
        meta: { name: before?.name, owner_id: before?.owner_id },
      });
    } catch {
      /* optional */
    }

    return json({ ok: true, deleted_business_id: bid, owner_preserved: true });
  }

  return json({ error: `Unknown action: ${action}` }, 400);
});
