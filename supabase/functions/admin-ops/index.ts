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
    course_id?: string;
    review_id?: string;
    certificate_id?: string;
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

  /* ── LMS moderation / management (learning.write) ───────────────────────── */
  const canLms = async () =>
    (await hasStaffPermission(user, "learning.write")) ||
    (await hasStaffPermission(user, "admin.access"));

  if (action === "lms_delete_review") {
    if (!(await canLms())) return json({ error: "Forbidden — learning.write required" }, 403);
    const id = body.review_id?.trim();
    if (!id) return json({ error: "review_id required" }, 400);
    const { data: before } = await sb
      .from("reviews")
      .select("id, subject_id, author_id")
      .eq("id", id)
      .maybeSingle();
    const { error } = await sb.from("reviews").delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Course Review Removed",
        subject_type: "course",
        subject_id: before?.subject_id ?? null,
        reason: body.reason ?? null,
        meta: { review_id: id, author_id: before?.author_id },
      });
    } catch { /* audit optional */ }
    return json({ ok: true, deleted_review_id: id });
  }

  if (action === "lms_revoke_certificate") {
    if (!(await canLms())) return json({ error: "Forbidden — learning.write required" }, 403);
    const id = body.certificate_id?.trim();
    if (!id) return json({ error: "certificate_id required" }, 400);
    const { data: before } = await sb
      .from("certificates")
      .select("id, user_id, course_id")
      .eq("id", id)
      .maybeSingle();
    const { error } = await sb.from("certificates").delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Certificate Revoked",
        subject_type: "course",
        subject_id: before?.course_id ?? null,
        reason: body.reason ?? null,
        meta: { certificate_id: id, user_id: before?.user_id },
      });
    } catch { /* audit optional */ }
    return json({ ok: true, revoked_certificate_id: id });
  }

  if (action === "lms_issue_certificate") {
    if (!(await canLms())) return json({ error: "Forbidden — learning.write required" }, 403);
    const uid = body.user_id?.trim();
    const cid = body.course_id?.trim();
    if (!uid || !cid) return json({ error: "user_id and course_id required" }, 400);
    // Idempotent — one certificate per (user, course).
    const { data: existing } = await sb
      .from("certificates")
      .select("id")
      .eq("user_id", uid)
      .eq("course_id", cid)
      .maybeSingle();
    if (existing?.id) return json({ ok: true, certificate_id: existing.id, already: true });
    const rand = Math.abs(Math.round(Math.sin(Date.now()) * 1e9)).toString(36).toUpperCase().slice(0, 8);
    const verify_code = `UB-${rand}`;
    const { data: ins, error } = await sb
      .from("certificates")
      .insert({ user_id: uid, course_id: cid, verify_code })
      .select("id")
      .single();
    if (error) return json({ error: error.message }, 400);
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Certificate Issued (manual)",
        subject_type: "course",
        subject_id: cid,
        reason: body.reason ?? null,
        meta: { certificate_id: ins.id, user_id: uid },
      });
    } catch { /* audit optional */ }
    return json({ ok: true, certificate_id: ins.id });
  }

  if (action === "lms_remove_enrollment") {
    if (!(await canLms())) return json({ error: "Forbidden — learning.write required" }, 403);
    const uid = body.user_id?.trim();
    const cid = body.course_id?.trim();
    if (!uid || !cid) return json({ error: "user_id and course_id required" }, 400);
    const { error } = await sb
      .from("enrollments")
      .delete()
      .eq("user_id", uid)
      .eq("course_id", cid);
    if (error) return json({ error: error.message }, 400);
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Enrollment Removed",
        subject_type: "course",
        subject_id: cid,
        reason: body.reason ?? null,
        meta: { user_id: uid },
      });
    } catch { /* audit optional */ }
    return json({ ok: true, removed: { user_id: uid, course_id: cid } });
  }

  if (action === "lms_wishlist_counts") {
    if (!(await canLms()) && !(await hasStaffPermission(user, "learning.read"))) {
      return json({ error: "Forbidden — learning.read required" }, 403);
    }
    // saved_entities is owner-scoped by RLS; aggregate wishlist demand per course
    // with the service role. Bounded fetch keeps this cheap on early data.
    const { data, error } = await sb
      .from("saved_entities")
      .select("entity_id")
      .eq("entity_type", "course")
      .limit(20000);
    if (error) return json({ error: error.message }, 400);
    const counts: Record<string, number> = {};
    for (const r of data ?? []) {
      const id = String((r as { entity_id: string }).entity_id);
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return json({ ok: true, counts });
  }

  return json({ error: `Unknown action: ${action}` }, 400);
});
