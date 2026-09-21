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
    certificate_id?: string;
    reason?: string | null;
    /** grant_plan */
    plan_key?: string;
    cycle?: string;
    months?: number;
    /** bulk / course access */
    user_ids?: string[];
    course_ids?: string[];
    op?: "grant" | "revoke";
    /** create_member */
    email?: string;
    name?: string;
    phone?: string;
    uniklife_journey?: string;
    /** set_signup_policy */
    enabled?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const action = body.action ?? "";
  const sb = serviceClient();

  /* ---- add one member by hand -------------------------------------------
     The counterpart to closing public signup: if nobody can register
     themselves, staff need a way to let a real person in. Bulk CSV import
     already existed; adding a single person did not.

     The account is created with NO password and `created_by_admin` in its
     user metadata — the marker `check_oauth_signup_allowed` looks for, and
     the only thing that distinguishes this from a self-serve signup, since
     both run as service_role. `must_set_password` then makes the member
     choose their own credential on first sign-in, because until they do, the
     only thing standing between their account and anyone else is access to
     the invite mailbox. */
  if (action === "create_member") {
    const can =
      (await hasStaffPermission(user, "users.create")) ||
      (await hasStaffPermission(user, "users.write")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — users.create required" }, 403);

    const email = String(body.email ?? "").trim().toLowerCase();
    const name = String(body.name ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const level = String(body.uniklife_journey ?? "boss").trim().toLowerCase();
    const LEVELS = ["boss", "ubm", "msgb", "sip", "vkm"];

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "A valid email is required" }, 400);
    if (!name) return json({ error: "Name is required" }, 400);
    if (!LEVELS.includes(level)) {
      return json({ error: `Level must be one of ${LEVELS.join(", ").toUpperCase()}` }, 400);
    }

    // Already a member? Say so plainly rather than creating a second account.
    const { data: existing } = await sb.from("profiles").select("id").eq("email", email).maybeSingle();
    if (existing) return json({ error: "Someone already uses that email address" }, 409);

    const { data: created, error: cErr } = await sb.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { created_by_admin: "true", name },
    });
    if (cErr || !created?.user) {
      return json({ error: cErr?.message || "Could not create the account" }, 500);
    }
    const newId = created.user.id;

    // A handle must be unique and not null; fall back rather than fail a
    // whole invite over a display name collision.
    const base = (email.split("@")[0] || "member").toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 24) || "member";
    let handle = base;
    for (let i = 0; i < 25; i++) {
      const candidate = i === 0 ? base : `${base}${i}`;
      const { data: taken } = await sb.from("profiles").select("id").eq("handle", candidate).maybeSingle();
      if (!taken) { handle = candidate; break; }
    }

    const { error: pErr } = await sb.from("profiles").upsert(
      {
        id: newId,
        email,
        name,
        handle,
        phone: phone || null,
        uniklife_journey: level,
        uniklife_enrolled: true,
        must_set_password: true,
        updated_by_origin: "admin",
      },
      { onConflict: "id" },
    );
    if (pErr) {
      // Do not leave an auth row with no profile behind.
      await sb.auth.admin.deleteUser(newId);
      return json({ error: pErr.message }, 500);
    }

    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: "Member added by staff",
      subject_type: "user",
      subject_id: newId,
      meta: { email, level, handle },
    });

    return json({ ok: true, user_id: newId, email, handle });
  }

  /* ---- the public-signup switch ----------------------------------------- */
  if (action === "get_signup_policy") {
    const can =
      (await hasStaffPermission(user, "users.read")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden" }, 403);
    const { data } = await sb
      .from("platform_auth_config")
      .select("public_signup_enabled")
      .eq("scope", "global")
      .maybeSingle();
    return json({ public_signup_enabled: (data as { public_signup_enabled?: boolean } | null)?.public_signup_enabled !== false });
  }

  if (action === "set_signup_policy") {
    /* security.configure rather than users.write: this decides whether
       strangers can join the platform at all, which is a security posture
       decision rather than a user-management one. */
    const can =
      (await hasStaffPermission(user, "security.configure")) ||
      (await hasStaffPermission(user, "security.write")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — security.configure required" }, 403);

    const enabled = body.enabled === true;
    const { error } = await sb
      .from("platform_auth_config")
      .update({ public_signup_enabled: enabled, updated_at: new Date().toISOString(), updated_by: user.id })
      .eq("scope", "global");
    if (error) return json({ error: error.message }, 500);

    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: enabled ? "Public signup opened" : "Public signup closed",
      subject_type: "platform",
      subject_id: "auth",
      meta: { public_signup_enabled: enabled },
    });
    return json({ ok: true, public_signup_enabled: enabled });
  }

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

  /* There is no lms_delete_review action any more. Migration 0155 dropped the
     `reviews` table, so nothing can be reviewed and nothing can be deleted —
     the handler could only ever have returned an error. */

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
    const uids = body.user_ids && body.user_ids.length ? body.user_ids : body.user_id ? [body.user_id.trim()] : [];
    const cids = body.course_ids && body.course_ids.length ? body.course_ids : body.course_id ? [body.course_id.trim()] : [];
    if (!uids.length || !cids.length) return json({ error: "user_id and course_id required" }, 400);

    const { error } = await sb
      .from("enrollments")
      .delete()
      .in("user_id", uids)
      .in("course_id", cids);
    if (error) return json({ error: error.message }, 400);
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Enrollment Removed",
        subject_type: "course",
        subject_id: cids.length === 1 ? cids[0] : null,
        reason: body.reason ?? null,
        meta: { user_ids: uids, course_ids: cids },
      });
    } catch { /* audit optional */ }
    return json({ ok: true, removed: { users: uids.length, courses: cids.length } });
  }

  if (action === "lms_grant_enrollment" || action === "lms_bulk_enrollment") {
    if (!(await canLms())) return json({ error: "Forbidden — learning.write required" }, 403);
    const op = body.op === "revoke" ? "revoke" : "grant";
    const uids = body.user_ids && body.user_ids.length ? body.user_ids : body.user_id ? [body.user_id.trim()] : [];
    const cids = body.course_ids && body.course_ids.length ? body.course_ids : body.course_id ? [body.course_id.trim()] : [];
    if (!uids.length || !cids.length) return json({ error: "user_id(s) and course_id(s) required" }, 400);

    if (op === "revoke") {
      const { error } = await sb
        .from("enrollments")
        .delete()
        .in("user_id", uids)
        .in("course_id", cids);
      if (error) return json({ error: error.message }, 400);
      try {
        await sb.from("audit_logs").insert({
          actor_id: user.id,
          action: "Course Access Revoked (Admin)",
          subject_type: "course",
          subject_id: cids.length === 1 ? cids[0] : null,
          reason: body.reason ?? null,
          meta: { user_count: uids.length, course_count: cids.length, user_ids: uids.slice(0, 50), course_ids: cids },
        });
      } catch { /* audit optional */ }
      return json({ ok: true, revoked: { users: uids.length, courses: cids.length } });
    } else {
      const rows: { user_id: string; course_id: string; enrolled_at: string }[] = [];
      const now = new Date().toISOString();
      for (const u of uids) {
        for (const c of cids) {
          rows.push({ user_id: u, course_id: c, enrolled_at: now });
        }
      }
      const { error } = await sb
        .from("enrollments")
        .upsert(rows, { onConflict: "course_id,user_id", ignoreDuplicates: true });
      if (error) return json({ error: error.message }, 400);
      try {
        await sb.from("audit_logs").insert({
          actor_id: user.id,
          action: "Course Access Granted (Admin)",
          subject_type: "course",
          subject_id: cids.length === 1 ? cids[0] : null,
          reason: body.reason ?? null,
          meta: { user_count: uids.length, course_count: cids.length, user_ids: uids.slice(0, 50), course_ids: cids },
        });
      } catch { /* audit optional */ }
      return json({ ok: true, granted: { users: uids.length, courses: cids.length } });
    }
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

  /* ── User admin detail (users.read) ─────────────────────────────────────── */
  const canReadUsers = async () =>
    (await hasStaffPermission(user, "users.read")) ||
    (await hasStaffPermission(user, "users.write")) ||
    (await hasStaffPermission(user, "admin.access"));

  if (action === "user_admin_view") {
    if (!(await canReadUsers())) return json({ error: "Forbidden — users.read required" }, 403);
    const uid = body.user_id?.trim();
    if (!uid) return json({ error: "user_id required" }, 400);

    const { data: prof } = await sb
      .from("profiles")
      .select("email, phone, name")
      .eq("id", uid)
      .maybeSingle();
    const email = (prof?.email ?? "").toLowerCase();

    // Subscription + active complimentary grant
    const { data: sub } = await sb
      .from("user_subscriptions")
      .select("plan_key, cycle, status, source, current_period_end, coupon_code, updated_at")
      .eq("user_id", uid)
      .maybeSingle();
    const { data: compRows } = await sb
      .from("complimentary_memberships")
      .select("plan_key, active, expires_at, reason, months, created_at, granted_by")
      .eq("user_id", uid)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(1);
    const comp = (compRows ?? [])[0] ?? null;

    /* Content lists (bounded).
       Products and RFQs used to be pulled here as well. 0151 dropped both
       tables, and a requirement is now an ordinary post with kind
       'requirement' — so the posts list already carries them. */
    const { data: posts } = await sb
      .from("posts")
      .select("id, kind, text, like_count, comment_count, share_count, visibility, created_at, edited_at")
      .eq("author_id", uid)
      .order("created_at", { ascending: false })
      .limit(50);

    // Payments — by user_id, fall back to email
    const { data: paysByUser } = await sb
      .from("payments")
      .select("id, plan_key, cycle, amount_inr, discount_inr, status, gateway_vendor, method, coupon_code, created_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false })
      .limit(50);
    let payments = paysByUser ?? [];
    if (payments.length === 0 && email) {
      const { data: paysByEmail } = await sb
        .from("payments")
        .select("id, plan_key, cycle, amount_inr, discount_inr, status, gateway_vendor, method, coupon_code, created_at")
        .eq("email", email)
        .order("created_at", { ascending: false })
        .limit(50);
      payments = paysByEmail ?? [];
    }

    // Devices / sessions
    const { data: devices } = await sb
      .from("user_devices")
      .select("session_id, platform, device_name, os_name, os_version, client, app_version, last_seen, created_at")
      .eq("user_id", uid)
      .order("last_seen", { ascending: false })
      .limit(50);

    // Activity — this user as subject or actor
    const { data: activity } = await sb
      .from("audit_logs")
      .select("id, actor_id, action, subject_type, subject_id, reason, meta, created_at")
      .or(`subject_id.eq.${uid},actor_id.eq.${uid}`)
      .order("created_at", { ascending: false })
      .limit(60);

    // Security posture
    const { data: settings } = await sb
      .from("user_settings")
      .select("twofa_enabled, passkey_enabled")
      .eq("user_id", uid)
      .maybeSingle();
    const { count: passkeyCount } = await sb
      .from("user_passkeys")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid);
    let lastSignInAt: string | null = null;
    let emailConfirmed = false;
    let phone: string | null = prof?.phone ? String(prof.phone) : null;
    try {
      const { data: au } = await sb.auth.admin.getUserById(uid);
      lastSignInAt = au.user?.last_sign_in_at ?? null;
      emailConfirmed = !!au.user?.email_confirmed_at;
      phone = au.user?.phone || phone;
    } catch {
      /* auth admin optional */
    }

    // Counts (head-only)
    const headCount = async (table: string, col: string, val: string) => {
      const { count } = await sb.from(table).select("id", { count: "exact", head: true }).eq(col, val);
      return count ?? 0;
    };
    const postsCount = await headCount("posts", "author_id", uid);

    return json({
      ok: true,
      subscription: sub
        ? {
            planKey: String((sub as Record<string, unknown>).plan_key ?? "free"),
            cycle: String((sub as Record<string, unknown>).cycle ?? "monthly"),
            status: String((sub as Record<string, unknown>).status ?? "active"),
            source: String((sub as Record<string, unknown>).source ?? ""),
            currentPeriodEnd: (sub as Record<string, unknown>).current_period_end
              ? String((sub as Record<string, unknown>).current_period_end)
              : null,
            couponCode: (sub as Record<string, unknown>).coupon_code
              ? String((sub as Record<string, unknown>).coupon_code)
              : null,
            updatedAt: (sub as Record<string, unknown>).updated_at
              ? String((sub as Record<string, unknown>).updated_at)
              : null,
          }
        : null,
      comp: comp
        ? {
            planKey: String((comp as Record<string, unknown>).plan_key ?? ""),
            active: (comp as Record<string, unknown>).active === true,
            expiresAt: (comp as Record<string, unknown>).expires_at
              ? String((comp as Record<string, unknown>).expires_at)
              : null,
            reason: String((comp as Record<string, unknown>).reason ?? ""),
            months: Number((comp as Record<string, unknown>).months ?? 0),
          }
        : null,
      security: {
        twofaEnabled: (settings as Record<string, unknown> | null)?.twofa_enabled === true,
        passkeyEnabled: (settings as Record<string, unknown> | null)?.passkey_enabled === true,
        passkeyCount: passkeyCount ?? 0,
        phone,
        lastSignInAt,
        emailConfirmed,
      },
      counts: {
        posts: postsCount,
        payments: payments.length,
        devices: (devices ?? []).length,
      },
      posts: posts ?? [],
      payments,
      devices: devices ?? [],
      activity: activity ?? [],
    });
  }

  /* ── Admin plan grant (billing.write) ───────────────────────────────────── */
  if (action === "grant_plan") {
    const can =
      (await hasStaffPermission(user, "billing.write")) ||
      (await hasStaffPermission(user, "users.write")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — billing.write required" }, 403);

    const uid = body.user_id?.trim();
    const planKey = (body.plan_key ?? "").trim();
    if (!uid || !planKey) return json({ error: "user_id and plan_key required" }, 400);

    const { data: prof } = await sb.from("profiles").select("id, name, email").eq("id", uid).maybeSingle();
    if (!prof) return json({ error: "User not found" }, 404);

    // Free = revoke any grant and reset the subscription.
    if (planKey === "free") {
      await sb.from("complimentary_memberships").update({ active: false }).eq("user_id", uid).eq("active", true);
      const { error } = await sb.from("user_subscriptions").upsert({
        user_id: uid,
        plan_key: "free",
        cycle: "monthly",
        status: "active",
        source: "admin",
        current_period_end: null,
        updated_at: new Date().toISOString(),
      });
      if (error) return json({ error: error.message }, 400);
      try {
        await sb.from("audit_logs").insert({
          actor_id: user.id,
          action: "Plan Set to Free (admin)",
          subject_type: "user",
          subject_id: uid,
          reason: body.reason ?? null,
          meta: { plan_key: "free" },
        });
      } catch {
        /* audit optional */
      }
      return json({ ok: true, plan_key: "free", cycle: "monthly", months: 0, current_period_end: null });
    }

    const cycle = body.cycle === "yearly" ? "yearly" : "monthly";
    const months = Math.max(1, Math.min(120, Math.round(Number(body.months) || 12)));
    const expires = new Date();
    expires.setMonth(expires.getMonth() + months);
    const expiresIso = expires.toISOString();

    // Supersede prior grants, then record the new one.
    await sb.from("complimentary_memberships").update({ active: false }).eq("user_id", uid).eq("active", true);
    await sb.from("complimentary_memberships").insert({
      name: String((prof as Record<string, unknown>).name ?? ""),
      email: String((prof as Record<string, unknown>).email ?? "").toLowerCase(),
      user_id: uid,
      plan_key: planKey,
      months,
      reason: body.reason || "Granted by admin",
      active: true,
      expires_at: expiresIso,
      granted_by: user.id,
    });

    const { error } = await sb.from("user_subscriptions").upsert({
      user_id: uid,
      plan_key: planKey,
      cycle,
      status: "comp",
      source: "admin",
      current_period_end: expiresIso,
      updated_at: new Date().toISOString(),
    });
    if (error) return json({ error: error.message }, 400);

    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Plan Granted (admin)",
        subject_type: "user",
        subject_id: uid,
        reason: body.reason ?? null,
        meta: { plan_key: planKey, cycle, months, expires_at: expiresIso },
      });
    } catch {
      /* audit optional */
    }

    return json({ ok: true, plan_key: planKey, cycle, months, current_period_end: expiresIso });
  }

  return json({ error: `Unknown action: ${action}` }, 400);
});
