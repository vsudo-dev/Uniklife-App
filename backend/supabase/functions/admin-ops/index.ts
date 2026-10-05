/* admin-ops — staff-only destructive ops that need the service role.
   POST { action, ... }

   delete_user_profile { user_id, reason? }
     → deletes Auth user + profile only
     → businesses are kept (owner_id SET NULL via FK)
     → does NOT delete business rows
*/

import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import {
  applyMemberships,
  auditMembershipChanges,
  batchOf,
  clean as cleanStr,
  ensureBatch,
  loadBatches,
  loadTiers,
  normCode,
  parseDay,
  parseMonths,
  parseValidUntil,
  snapshot,
  tierOf,
  type MembershipRow,
  EMAIL_OK,
  monthsFromToday,
  normGroup,
  phoneKey,
} from "../_shared/membership.ts";
import {
  configured as gatewayConfigured,
  isGateway,
  webhookUrls as gatewayWebhookUrls,
} from "../_shared/enrol-gateways.ts";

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
    /** update_user_details */
    fields?: Record<string, unknown>;
    /** set_account_state: active | pending | suspended | deactivated | banned */
    state?: string;
    /** delete_user_profile: the member's email, typed by the admin */
    confirm_email?: string;
    /** delete_business: the business name, typed by the admin */
    confirm_name?: string;
    /** notes_* */
    subject_type?: string;
    subject_id?: string;
    note_id?: string;
    text?: string;
    pinned?: boolean;
    /** batches / tiers / bulk member update (migration 0276) */
    batch_id?: string;
    tier_key?: string;
    patch?: Record<string, unknown>;
    batch?: string | null;
    membership_tier?: string;
    valid_until?: string;
    validity_months?: number | string;
    create_batch?: boolean;
    recompute_validity?: boolean;
    /** special programmes (migration 0280) */
    group_id?: string;
    rows?: Record<string, unknown>[];
    dry_run?: boolean;
    create_groups?: boolean;
    clear_validity?: boolean;
    source?: string;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const action = body.action ?? "";
  const sb = serviceClient();

  /** Adds `actor_name` to audit/note rows so the UI can say who did something. */
  async function withActors<T extends Record<string, unknown>>(
    rows: T[],
    keys: string[] = ["actor_id"],
  ): Promise<(T & Record<string, unknown>)[]> {
    const ids = [...new Set(rows.flatMap((r) => keys.map((k) => r[k]).filter((v): v is string => typeof v === "string")))];
    const names = new Map<string, string>();
    if (ids.length) {
      const { data } = await sb.from("profiles").select("id, name").in("id", ids);
      for (const p of data ?? []) names.set(String((p as { id: string }).id), String((p as { name?: string }).name ?? ""));
    }
    return rows.map((r) => {
      const out: Record<string, unknown> = { ...r };
      for (const k of keys) {
        const v = r[k];
        out[k.replace(/_id$/, "_name")] = typeof v === "string" ? names.get(v) || null : null;
      }
      return out as T & Record<string, unknown>;
    });
  }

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

    /* Batch, membership and LMS validity — all checked BEFORE the account is created, so a
       typo in any of them leaves nothing half-made. */
    const wantBatch = cleanStr(body.batch);
    const wantTier = cleanStr(body.membership_tier);
    const [tierList, batchList] = await Promise.all([loadTiers(sb), loadBatches(sb)]);
    let memberTier: string | null = null;
    if (wantTier) {
      memberTier = tierOf(wantTier, tierList);
      if (!memberTier) {
        return json({ error: `Unknown membership "${wantTier}" (expected ${tierList.filter((t) => t.active).map((t) => t.name).join(", ")})` }, 400);
      }
    }
    let memberBatchId: string | null = null;
    if (wantBatch) {
      const b = batchOf(wantBatch, batchList);
      if (b) memberBatchId = b.id;
      else if (body.create_batch !== true) {
        return json({ error: `Unknown batch "${wantBatch}". Create it first, or tick "create this batch".` }, 400);
      }
    }
    const untilParsed = parseValidUntil(body.valid_until);
    if (!untilParsed.ok) return json({ error: untilParsed.error }, 400);
    const monthsParsed = parseMonths(body.validity_months);
    if (!monthsParsed.ok) return json({ error: monthsParsed.error }, 400);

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

    // Batch / membership / validity. The member exists either way, so a failure here is
    // reported, not rolled back.
    let membershipNote: string | null = null;
    if (wantBatch || memberTier || untilParsed.value || monthsParsed.value) {
      if (wantBatch && !memberBatchId) memberBatchId = await ensureBatch(sb, wantBatch, user.id);
      const mr: MembershipRow = { id: newId, source: "manual" };
      if (memberBatchId) mr.batch_id = memberBatchId;
      if (memberTier) mr.tier = memberTier;
      if (untilParsed.value) mr.valid_until = untilParsed.value;
      else if (monthsParsed.value) mr.months = monthsParsed.value;
      const applied = await applyMemberships(sb, [mr], user.id, { recompute_on_change: body.recompute_validity !== false });
      if (applied.error) membershipNote = `Member added, but batch / membership could not be saved: ${applied.error}`;
      else if ((applied.data?.validity_skipped_past ?? 0) > 0) {
        membershipNote = "The batch's access period has already ended, so no LMS end date was set. Set one by hand if needed.";
      }
    }

    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: "Member added by staff",
      subject_type: "user",
      subject_id: newId,
      meta: { email, level, handle },
    });

    return json({ ok: true, user_id: newId, email, handle, note: membershipNote });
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

  /* ---- edit a member's details -------------------------------------------
     Name, handle, city and the like are plain profile columns, but email and
     phone are also the member's LOGIN identity in auth.users, which only the
     service role can change. Both are moved together: auth first (it is the
     one that can be refused, e.g. an address already registered), then the
     profile, and the auth change is rolled back if the profile write fails so
     the two never disagree about who this person is. */
  if (action === "update_user_details") {
    const can =
      (await hasStaffPermission(user, "users.write")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — users.write required" }, 403);

    const uid = body.user_id?.trim();
    if (!uid) return json({ error: "user_id required" }, 400);

    const f = (body.fields ?? {}) as Record<string, unknown>;
    const { data: before } = await sb
      .from("profiles")
      .select("name, email, phone, handle, city, district, company, industry, website, bio, verified, trust_score")
      .eq("id", uid)
      .maybeSingle();
    if (!before) return json({ error: "No such member" }, 404);

    const patch: Record<string, unknown> = {};
    const text = (k: string, max: number) => {
      if (!(k in f)) return;
      const v = String(f[k] ?? "").trim().slice(0, max);
      patch[k] = v === "" ? null : v;
    };

    if ("name" in f) {
      const name = String(f.name ?? "").trim().slice(0, 120);
      if (!name) return json({ error: "Name cannot be empty" }, 400);
      patch.name = name;
    }
    text("city", 80);
    text("district", 80);
    text("company", 160);
    text("industry", 120);
    text("website", 300);
    text("bio", 1000);
    text("phone", 32);

    if ("handle" in f) {
      const handle = String(f.handle ?? "").trim().toLowerCase().replace(/^@/, "");
      if (!/^[a-z0-9_.]{3,30}$/.test(handle)) {
        return json({ error: "Handle must be 3–30 letters, numbers, dots or underscores" }, 400);
      }
      if (handle !== before.handle) {
        const { data: taken } = await sb.from("profiles").select("id").eq("handle", handle).neq("id", uid).maybeSingle();
        if (taken) return json({ error: "That handle is already taken" }, 409);
        patch.handle = handle;
      }
    }

    if ("verified" in f) patch.verified = f.verified === true;
    if ("trust_score" in f) {
      const n = Math.round(Number(f.trust_score));
      if (!Number.isFinite(n) || n < 0 || n > 100) return json({ error: "Trust must be between 0 and 100" }, 400);
      patch.trust_score = n;
    }

    // Email / phone also live in auth.users.
    let newEmail: string | null = null;
    if ("email" in f) {
      const e = String(f.email ?? "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return json({ error: "A valid email is required" }, 400);
      if (e !== String(before.email ?? "").toLowerCase()) {
        const { data: dup } = await sb.from("profiles").select("id").eq("email", e).neq("id", uid).maybeSingle();
        if (dup) return json({ error: "Someone already uses that email address" }, 409);
        newEmail = e;
        patch.email = e;
      }
    }

    if (Object.keys(patch).length === 0) return json({ ok: true, changed: [] });

    const warnings: string[] = [];
    if (newEmail) {
      const { error: aErr } = await sb.auth.admin.updateUserById(uid, { email: newEmail, email_confirm: true });
      if (aErr) return json({ error: aErr.message || "Could not change the sign-in email" }, 400);
    }
    if ("phone" in patch) {
      // Best effort: a phone the auth layer rejects must not block fixing the
      // number staff and the member see on the profile.
      const p = patch.phone as string | null;
      const { error: pErr } = await sb.auth.admin.updateUserById(uid, { phone: p ?? "", phone_confirm: !!p });
      if (pErr) warnings.push(`Phone saved on the profile, but not as a sign-in number: ${pErr.message}`);
    }

    const { error: uErr } = await sb
      .from("profiles")
      .update({ ...patch, updated_by_origin: "admin", updated_at: new Date().toISOString() })
      .eq("id", uid);
    if (uErr) {
      if (newEmail) await sb.auth.admin.updateUserById(uid, { email: String(before.email ?? ""), email_confirm: true });
      return json({ error: uErr.message }, 400);
    }

    const changed = Object.keys(patch);
    const oldValue: Record<string, unknown> = {};
    for (const k of changed) oldValue[k] = (before as Record<string, unknown>)[k] ?? null;
    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: "Member details edited (admin)",
      subject_type: "user",
      subject_id: uid,
      meta: { changed },
      old_value: oldValue,
      new_value: patch,
    });

    return json({ ok: true, changed, warnings });
  }

  /* ---- batches, membership tiers and bulk member updates (migration 0276) ---------
     Batches and tiers are admin-managed lists; a member's batch, tier and LMS end date live
     in member_memberships (readable by the member and staff only, written ONLY here, through
     admin_set_memberships). Editing a batch's length never moves anyone's end date by itself —
     staff recalculate on purpose (batch_recompute) so access is never shortened by accident. */
  const canMembers = async () =>
    (await hasStaffPermission(user, "users.write")) || (await hasStaffPermission(user, "admin.access"));

  if (action === "batch_save") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const f = (body.fields ?? {}) as Record<string, unknown>;
    const id = cleanStr(body.batch_id) || null;
    const patch: Record<string, unknown> = {};

    if (!id || "code" in f) {
      const code = cleanStr(f.code).replace(/\s+/g, " ");
      if (!code) return json({ error: "A batch number or name is required" }, 400);
      if (code.length > 40) return json({ error: "A batch number can be at most 40 characters" }, 400);
      patch.code = code;
    }
    if ("name" in f) patch.name = cleanStr(f.name).slice(0, 120) || null;
    if ("notes" in f) patch.notes = cleanStr(f.notes).slice(0, 1000) || null;
    if ("active" in f) patch.active = f.active === true;
    for (const k of ["starts_on", "ends_on"] as const) {
      if (k in f) {
        const raw = cleanStr(f[k]);
        if (!raw) patch[k] = null;
        else {
          const d = parseDay(raw);
          if (!d) return json({ error: `"${raw}" is not a date for ${k === "starts_on" ? "start" : "end"} (use DD/MM/YYYY or 2027-03-31)` }, 400);
          patch[k] = d;
        }
      }
    }
    if ("validity_months" in f) {
      const m = parseMonths(f.validity_months);
      if (!m.ok) return json({ error: m.error }, 400);
      patch.validity_months = m.value;
    }

    let row: Record<string, unknown> | null = null;
    if (id) {
      const { data: before } = await sb.from("member_batches").select("*").eq("id", id).maybeSingle();
      if (!before) return json({ error: "No such batch" }, 404);
      const merged = { ...before, ...patch } as Record<string, string | null>;
      if (merged.starts_on && merged.ends_on && merged.ends_on < merged.starts_on) {
        return json({ error: "The end date is before the start date" }, 400);
      }
      const { error } = await sb.from("member_batches").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) return json({ error: /duplicate|unique/i.test(error.message) ? "A batch with that number already exists" : error.message }, 409);
      row = before as Record<string, unknown>;
      await sb.from("audit_logs").insert({
        actor_id: user.id, action: "Batch updated", subject_type: "batch", subject_id: id,
        meta: { code: merged.code }, old_value: before, new_value: patch,
      });
      return json({ ok: true, id });
    }
    const { data: created, error } = await sb.from("member_batches").insert({ ...patch, created_by: user.id }).select("id").single();
    if (error) return json({ error: /duplicate|unique/i.test(error.message) ? "A batch with that number already exists" : error.message }, 409);
    row = created as Record<string, unknown>;
    await sb.from("audit_logs").insert({
      actor_id: user.id, action: "Batch created", subject_type: "batch", subject_id: String(row.id),
      meta: { code: patch.code }, new_value: patch,
    });
    return json({ ok: true, id: String(row.id) });
  }

  if (action === "batch_delete") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const id = cleanStr(body.batch_id);
    if (!id) return json({ error: "batch_id required" }, 400);
    const { data: b } = await sb.from("member_batches").select("code").eq("id", id).maybeSingle();
    if (!b) return json({ error: "No such batch" }, 404);
    const { count: members } = await sb.from("member_memberships").select("user_id", { count: "exact", head: true }).eq("batch_id", id);
    const { count: courses } = await sb.from("courses").select("id", { count: "exact", head: true }).contains("audience_batches", [id]);
    if ((members ?? 0) > 0 || (courses ?? 0) > 0) {
      return json({
        error: `This batch has ${members ?? 0} member(s) and is used by ${courses ?? 0} course(s). Mark it inactive instead, or move them first.`,
      }, 409);
    }
    const { error } = await sb.from("member_batches").delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    await sb.from("audit_logs").insert({
      actor_id: user.id, action: "Batch deleted", subject_type: "batch", subject_id: id, meta: { code: (b as { code: string }).code },
    });
    return json({ ok: true });
  }

  /* Work every member's end date out again from the batch's rules. Deliberate and
     separate from editing the batch. Never lengthens or shortens by surprise: a date that
     would land in the past is skipped (counted), and an explicit manual date is replaced
     only when staff ask (include_manual). */
  if (action === "batch_recompute") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const id = cleanStr(body.batch_id);
    if (!id) return json({ error: "batch_id required" }, 400);
    const { data: ms } = await sb.from("member_memberships").select("user_id, validity_source").eq("batch_id", id).limit(10000);
    const includeManual = body.patch?.include_manual === true;
    const ids = ((ms ?? []) as { user_id: string; validity_source: string | null }[])
      .filter((m) => includeManual || m.validity_source !== "manual")
      .map((m) => m.user_id);
    const before = await snapshot(sb, ids);
    let set = 0, skipped = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const r = await applyMemberships(sb, ids.slice(i, i + 500).map((uid) => ({ id: uid, recompute: true, source: "batch" })), user.id);
      if (r.error) return json({ error: r.error }, 400);
      set += r.data?.validity_set ?? 0;
      skipped += r.data?.validity_skipped_past ?? 0;
    }
    const after = await snapshot(sb, ids);
    await auditMembershipChanges(sb, user.id, before, after, "LMS validity recalculated (batch)", null, { batch_id: id });
    return json({ ok: true, members: ids.length, updated: set, skipped_past: skipped, kept_manual: (ms ?? []).length - ids.length });
  }

  if (action === "tier_save") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const f = (body.fields ?? {}) as Record<string, unknown>;
    let key = cleanStr(body.tier_key).toLowerCase();
    const name = cleanStr(f.name);
    const isNew = !key;
    if (isNew) key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
    if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(key)) return json({ error: "Give the membership a name of at least 2 letters or digits" }, 400);
    const patch: Record<string, unknown> = {};
    if (isNew || "name" in f) {
      if (!name) return json({ error: "A name is required" }, 400);
      patch.name = name.slice(0, 60);
    }
    if ("rank" in f) patch.rank = Math.round(Number(f.rank)) || 0;
    if ("color" in f) patch.color = /^#[0-9a-f]{6}$/i.test(cleanStr(f.color)) ? cleanStr(f.color) : null;
    if ("validity_months" in f) {
      const m = parseMonths(f.validity_months);
      if (!m.ok) return json({ error: m.error }, 400);
      patch.validity_months = m.value;
    }
    if ("active" in f) {
      if (key === "general" && f.active !== true) return json({ error: "General is the default membership and cannot be switched off" }, 400);
      patch.active = f.active === true;
    }
    const { data: before } = await sb.from("membership_tiers").select("*").eq("key", key).maybeSingle();
    if (isNew && before) return json({ error: "A membership with that name already exists" }, 409);
    if (!isNew && !before) return json({ error: "No such membership" }, 404);
    const { error } = before
      ? await sb.from("membership_tiers").update({ ...patch, updated_at: new Date().toISOString() }).eq("key", key)
      : await sb.from("membership_tiers").insert({ key, ...patch });
    if (error) return json({ error: error.message }, 400);
    await sb.from("audit_logs").insert({
      actor_id: user.id, action: before ? "Membership updated" : "Membership created", subject_type: "membership_tier", subject_id: key,
      meta: { name: patch.name ?? (before as { name?: string } | null)?.name }, old_value: before ?? null, new_value: patch,
    });
    return json({ ok: true, key });
  }

  if (action === "tier_delete") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const key = cleanStr(body.tier_key).toLowerCase();
    if (!key) return json({ error: "tier_key required" }, 400);
    if (key === "general") return json({ error: "General is the default membership and cannot be deleted" }, 400);
    const { count: members } = await sb.from("member_memberships").select("user_id", { count: "exact", head: true }).eq("membership_tier", key);
    const { count: courses } = await sb.from("courses").select("id", { count: "exact", head: true }).contains("audience_tiers", [key]);
    if ((members ?? 0) > 0 || (courses ?? 0) > 0) {
      return json({ error: `${members ?? 0} member(s) have this membership and ${courses ?? 0} course(s) use it. Switch it off instead, or move them first.` }, 409);
    }
    const { error } = await sb.from("membership_tiers").delete().eq("key", key);
    if (error) return json({ error: error.message }, 400);
    await sb.from("audit_logs").insert({ actor_id: user.id, action: "Membership deleted", subject_type: "membership_tier", subject_id: key });
    return json({ ok: true });
  }

  /* Change level / batch / membership / LMS end date for many members at once.
     Only the keys present in "patch" are applied, so setting a batch cannot touch anyone's
     level, tier or date. Up to 1000 members per call (the screen chunks larger selections).
       patch: level, batch (code | id | null = remove), membership_tier, valid_until, validity_months,
              clear_validity (remove the limit), recompute (work the date out from batch + membership) */
  if (action === "bulk_update_members") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const ids = [...new Set((body.user_ids ?? []).map((x) => cleanStr(x)).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
    if (ids.length === 0) return json({ error: "Select at least one member" }, 400);
    if (ids.length > 1000) return json({ error: "At most 1000 members per request" }, 400);
    const patch = (body.patch ?? {}) as Record<string, unknown>;
    const reason = cleanStr(body.reason) || null;
    const LEVELS = ["boss", "ubm", "msgb", "sip", "vkm"];

    let level: string | null = null;
    if ("level" in patch && cleanStr(patch.level)) {
      level = cleanStr(patch.level).toLowerCase();
      if (!LEVELS.includes(level)) return json({ error: `Level must be one of ${LEVELS.join(", ").toUpperCase()}` }, 400);
    }
    const [tierList, batchList] = await Promise.all([loadTiers(sb), loadBatches(sb)]);
    const row: MembershipRow = { id: "" };
    let touchesMembership = false;
    if ("membership_tier" in patch && cleanStr(patch.membership_tier)) {
      const t = tierOf(patch.membership_tier, tierList);
      if (!t) return json({ error: `Unknown membership "${cleanStr(patch.membership_tier)}"` }, 400);
      row.tier = t; touchesMembership = true;
    }
    if ("batch" in patch) {
      const raw = patch.batch === null ? "" : cleanStr(patch.batch);
      if (!raw) { row.batch_id = null; touchesMembership = true; }
      else {
        let b = batchOf(raw, batchList)?.id ?? null;
        if (!b) {
          if (body.create_batch !== true) return json({ error: `Unknown batch "${raw}". Create it first, or tick "create this batch".` }, 400);
          b = await ensureBatch(sb, raw, user.id);
          if (!b) return json({ error: "Could not create that batch" }, 400);
        }
        row.batch_id = b; touchesMembership = true;
      }
    }
    const vu = parseValidUntil(patch.valid_until);
    if (!vu.ok) return json({ error: vu.error }, 400);
    const vm = parseMonths(patch.validity_months);
    if (!vm.ok) return json({ error: vm.error }, 400);
    if (vu.value) { row.valid_until = vu.value; touchesMembership = true; }
    else if (vm.value) { row.months = vm.value; touchesMembership = true; }
    else if (patch.clear_validity === true) { row.clear_validity = true; touchesMembership = true; }
    else if (patch.recompute === true) { row.recompute = true; touchesMembership = true; }
    if (!level && !touchesMembership) return json({ error: "Nothing to change — pick a level, batch, membership or LMS date" }, 400);

    const out: Record<string, unknown> = { ok: true, selected: ids.length };

    if (level) {
      const { data: lb } = await sb.from("profiles").select("id, uniklife_journey").in("id", ids);
      const was = new Map(((lb ?? []) as { id: string; uniklife_journey: string }[]).map((r) => [r.id, r.uniklife_journey]));
      const { data: n, error } = await sb.rpc("admin_bulk_set_level", { p_ids: ids, p_level: level });
      if (error) return json({ error: error.message }, 400);
      out.level_changed = n;
      const rows = ids
        .filter((id) => was.has(id) && was.get(id) !== level)
        .map((id) => ({
          actor_id: user.id, action: "Member level changed (bulk)", subject_type: "user", subject_id: id, reason,
          old_value: { level: was.get(id) }, new_value: { level },
        }));
      for (let i = 0; i < rows.length; i += 500) await sb.from("audit_logs").insert(rows.slice(i, i + 500));
    }

    if (touchesMembership) {
      const before = await snapshot(sb, ids);
      const applied = await applyMemberships(
        sb,
        ids.map((id) => ({ ...row, id, source: row.valid_until || row.months || row.clear_validity ? "manual" : undefined })),
        user.id,
        { recompute_on_change: body.recompute_validity !== false },
      );
      if (applied.error || !applied.data) return json({ error: applied.error ?? "Could not save" }, 400);
      const after = await snapshot(sb, ids);
      await auditMembershipChanges(sb, user.id, before, after, "Member membership updated (bulk)", reason);
      out.membership_changed = applied.data.changed;
      out.validity_set = applied.data.validity_set;
      out.validity_skipped_past = applied.data.validity_skipped_past;
    }
    return json(out);
  }

  /* ---- special programmes (migration 0280) ------------------------------------------
     A group of hand-picked people, each with their own end date, that a course can be limited
     to (courses.audience_groups). Separate from batch and lms_valid_until on purpose: joining a
     programme must not move anyone out of their batch, and a programme's end date ends only
     that programme's courses. Every write is here (service role) and audit-logged.

     Re-adding or re-importing someone never shortens their access by accident: a blank date
     keeps what is stored; a date replaces it only when one is given. */

  type GroupRow = {
    id: string; name: string; description: string | null; default_valid_until: string | null;
    default_valid_months: number | null; active: boolean; created_at: string;
  };
  const loadGroups = async (): Promise<GroupRow[]> => {
    const { data } = await sb.from("access_groups")
      .select("id, name, description, default_valid_until, default_valid_months, active, created_at")
      .order("created_at", { ascending: false });
    return (data ?? []) as GroupRow[];
  };
  const groupByName = (name: string, groups: GroupRow[]) => groups.find((g) => normGroup(g.name) === normGroup(name)) ?? null;
  const auditGroupMembers = async (
    action: string, group: { id: string; name: string },
    items: { user_id: string; from?: string | null; to?: string | null }[], reason: string | null = null,
  ) => {
    const rows = items.map((it) => ({
      actor_id: user.id, action, subject_type: "user", subject_id: it.user_id, reason,
      meta: { group_id: group.id, group_name: group.name },
      old_value: "from" in it ? { valid_until: it.from ?? null } : null,
      new_value: "to" in it ? { valid_until: it.to ?? null } : null,
    }));
    for (let i = 0; i < rows.length; i += 500) await sb.from("audit_logs").insert(rows.slice(i, i + 500));
  };
  /** Upsert through the SQL rule, in chunks; returns totals and the audit trail. */
  const upsertMembers = async (
    group: GroupRow, rows: { user_id: string; valid_until?: string | null; clear_validity?: boolean }[], source: string,
  ) => {
    const out = { added: 0, updated: 0, unchanged: 0, missing: 0, added_ids: [] as string[], changes: [] as { user_id: string; from: string | null; to: string | null }[], default_valid_until: null as string | null };
    for (let i = 0; i < rows.length; i += 1000) {
      const { data, error } = await sb.rpc("admin_access_group_upsert", {
        p_group: group.id, p_rows: rows.slice(i, i + 1000), p_actor: user.id, p_source: source,
      });
      if (error) return { error: error.message, ...out };
      const d = data as typeof out;
      out.added += d.added; out.updated += d.updated; out.unchanged += d.unchanged; out.missing += d.missing;
      out.added_ids.push(...(d.added_ids ?? [])); out.changes.push(...(d.changes ?? []));
      out.default_valid_until = d.default_valid_until ?? null;
    }
    return { error: null as string | null, ...out };
  };
  /** valid_until / validity_months / clear_validity from a request, as one row patch. */
  const datePatch = (): { ok: true; valid_until?: string; clear_validity?: boolean } | { ok: false; error: string } => {
    if (body.clear_validity === true) return { ok: true, clear_validity: true };
    const vu = parseValidUntil(body.valid_until);
    if (!vu.ok) return { ok: false, error: vu.error };
    if (vu.value) return { ok: true, valid_until: vu.value };
    const vm = parseMonths(body.validity_months);
    if (!vm.ok) return { ok: false, error: vm.error };
    if (vm.value) return { ok: true, valid_until: monthsFromToday(vm.value) };
    return { ok: true };
  };
  const cleanIds = (xs: unknown) =>
    [...new Set(((Array.isArray(xs) ? xs : []) as unknown[]).map((x) => cleanStr(x)).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];

  if (action === "group_list") {
    const can = (await canMembers()) || (await hasStaffPermission(user, "users.read")) || (await hasStaffPermission(user, "learning.write"));
    if (!can) return json({ error: "Forbidden — users.read required" }, 403);
    const [groups, stats] = await Promise.all([loadGroups(), sb.rpc("admin_access_group_stats")]);
    if (stats.error) return json({ error: stats.error.message }, 400);
    const byId = new Map(((stats.data ?? []) as { id: string }[]).map((s) => [s.id, s]));
    return json({ ok: true, groups: groups.map((g) => ({ ...g, ...(byId.get(g.id) ?? {}), id: g.id })) });
  }

  if (action === "group_save") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const f = (body.fields ?? {}) as Record<string, unknown>;
    const id = cleanStr(body.group_id) || null;
    const patch: Record<string, unknown> = {};
    if (!id || "name" in f) {
      const name = cleanStr(f.name).replace(/\s+/g, " ");
      if (!name) return json({ error: "A programme name is required" }, 400);
      if (name.length > 80) return json({ error: "A programme name can be at most 80 characters" }, 400);
      patch.name = name;
    }
    if ("description" in f) patch.description = cleanStr(f.description).slice(0, 1000) || null;
    if ("active" in f) patch.active = f.active === true;
    if ("default_valid_until" in f) {
      const raw = cleanStr(f.default_valid_until);
      if (!raw) patch.default_valid_until = null;
      else {
        const d = parseDay(raw);
        if (!d) return json({ error: `"${raw}" is not a date (use DD/MM/YYYY or 2027-03-31)` }, 400);
        patch.default_valid_until = d;
      }
    }
    if ("default_valid_months" in f) {
      const m = parseMonths(f.default_valid_months);
      if (!m.ok) return json({ error: m.error }, 400);
      patch.default_valid_months = m.value;
    }
    if (id) {
      const { data: before } = await sb.from("access_groups").select("*").eq("id", id).maybeSingle();
      if (!before) return json({ error: "No such programme" }, 404);
      const { error } = await sb.from("access_groups").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) return json({ error: /duplicate|unique/i.test(error.message) ? "A programme with that name already exists" : error.message }, 409);
      await sb.from("audit_logs").insert({
        actor_id: user.id, action: "Special programme updated", subject_type: "access_group", subject_id: id,
        meta: { name: patch.name ?? (before as GroupRow).name }, old_value: before, new_value: patch,
      });
      return json({ ok: true, id });
    }
    const { data: created, error } = await sb.from("access_groups").insert({ ...patch, created_by: user.id }).select("id").single();
    if (error) return json({ error: /duplicate|unique/i.test(error.message) ? "A programme with that name already exists" : error.message }, 409);
    const newId = String((created as { id: string }).id);
    await sb.from("audit_logs").insert({
      actor_id: user.id, action: "Special programme created", subject_type: "access_group", subject_id: newId,
      meta: { name: patch.name }, new_value: patch,
    });
    return json({ ok: true, id: newId });
  }

  if (action === "group_delete") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const id = cleanStr(body.group_id);
    const { data: g } = await sb.from("access_groups").select("name").eq("id", id).maybeSingle();
    if (!g) return json({ error: "No such programme" }, 404);
    const { count: members } = await sb.from("access_group_members").select("user_id", { count: "exact", head: true }).eq("group_id", id);
    const { count: courses } = await sb.from("courses").select("id", { count: "exact", head: true }).contains("audience_groups", [id]);
    if ((members ?? 0) > 0 || (courses ?? 0) > 0) {
      return json({ error: `This programme has ${members ?? 0} member(s) and ${courses ?? 0} course(s). Deactivate it instead, or remove them first.` }, 409);
    }
    const { error } = await sb.from("access_groups").delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    await sb.from("audit_logs").insert({
      actor_id: user.id, action: "Special programme deleted", subject_type: "access_group", subject_id: id, meta: { name: (g as { name: string }).name },
    });
    return json({ ok: true });
  }

  if (action === "group_members") {
    const can = (await canMembers()) || (await hasStaffPermission(user, "users.read"));
    if (!can) return json({ error: "Forbidden — users.read required" }, 403);
    const id = cleanStr(body.group_id);
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await sb.from("access_group_members")
        .select("user_id, valid_until, source, added_at, added_by, profiles!access_group_members_user_id_fkey(name, email, phone, avatar_url)")
        .eq("group_id", id).order("added_at", { ascending: false }).range(from, from + 999);
      if (error) return json({ error: error.message }, 400);
      rows.push(...((data ?? []) as Record<string, unknown>[]));
      if ((data ?? []).length < 1000) break;
    }
    const members = rows.map((r) => {
      const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as Record<string, unknown> | null;
      return {
        user_id: r.user_id, valid_until: r.valid_until, source: r.source, added_at: r.added_at, adder_id: r.added_by,
        name: p?.name ?? null, email: p?.email ?? null, phone: p?.phone ?? null, avatar_url: p?.avatar_url ?? null,
      };
    });
    return json({ ok: true, members: await withActors(members, ["adder_id"]) });
  }

  if (action === "group_add_members" || action === "group_set_validity") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const id = cleanStr(body.group_id);
    const group = (await loadGroups()).find((g) => g.id === id);
    if (!group) return json({ error: "No such programme" }, 404);
    const ids = cleanIds(body.user_ids);
    if (ids.length === 0) return json({ error: "Pick at least one member" }, 400);
    if (ids.length > 10000) return json({ error: "At most 10,000 members per request" }, 400);
    const dp = datePatch();
    if (!dp.ok) return json({ error: dp.error }, 400);
    let target = ids;
    if (action === "group_set_validity") {
      if (!dp.valid_until && !dp.clear_validity) return json({ error: "Pick a date, a number of months, or no limit" }, 400);
      // Only people already in the group: changing a date must not add anyone.
      const inGroup = new Set<string>();
      for (let i = 0; i < ids.length; i += 300) {
        const { data } = await sb.from("access_group_members").select("user_id").eq("group_id", id).in("user_id", ids.slice(i, i + 300));
        for (const r of (data ?? []) as { user_id: string }[]) inGroup.add(r.user_id);
      }
      target = ids.filter((x) => inGroup.has(x));
    }
    const source = body.source === "bulk" ? "bulk" : "manual";
    const r = await upsertMembers(group, target.map((uid) => ({ user_id: uid, valid_until: dp.valid_until, clear_validity: dp.clear_validity })), source);
    if (r.error) return json({ error: r.error }, 400);
    const reason = cleanStr(body.reason) || null;
    await auditGroupMembers("Added to special programme", group, r.added_ids.map((uid) => ({ user_id: uid, to: dp.valid_until ?? (dp.clear_validity ? null : r.default_valid_until) })), reason);
    await auditGroupMembers("Special programme end date changed", group, r.changes, reason);
    return json({ ok: true, added: r.added, updated: r.updated, unchanged: r.unchanged, missing: r.missing });
  }

  if (action === "group_remove_members") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const id = cleanStr(body.group_id);
    const group = (await loadGroups()).find((g) => g.id === id);
    if (!group) return json({ error: "No such programme" }, 404);
    const ids = cleanIds(body.user_ids);
    if (ids.length === 0) return json({ error: "Pick at least one member" }, 400);
    const removed: { user_id: string; from: string | null }[] = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data, error } = await sb.from("access_group_members").delete().eq("group_id", id).in("user_id", ids.slice(i, i + 300)).select("user_id, valid_until");
      if (error) return json({ error: error.message }, 400);
      for (const r of (data ?? []) as { user_id: string; valid_until: string | null }[]) removed.push({ user_id: r.user_id, from: r.valid_until });
    }
    await auditGroupMembers("Removed from special programme", group, removed, cleanStr(body.reason) || null);
    return json({ ok: true, removed: removed.length });
  }

  /* CSV import into one or more programmes. The browser parses the file and maps the headers;
     this matches people and (unless dry_run) applies it.
       rows: [{ email?, phone?, name?, valid_until?, group? }]
       group_id: the programme for rows with no group cell (the screen it was opened from)
       create_groups: a group cell naming a programme that does not exist creates it
     Match: an EXISTING member by email first, then by mobile. Never creates accounts. When
     email and mobile point to different people the row is a conflict and is not added.
     status per row: add | already | not_found | conflict | invalid | duplicate */
  if (action === "group_import") {
    if (!(await canMembers())) return json({ error: "Forbidden — users.write required" }, 403);
    const input = (Array.isArray(body.rows) ? body.rows : []) as Record<string, unknown>[];
    if (input.length === 0) return json({ error: "The file has no rows" }, 400);
    if (input.length > 10000) return json({ error: "At most 10,000 rows per import — split the file" }, 400);
    const dryRun = body.dry_run !== false;
    const createGroups = body.create_groups === true;
    let groups = await loadGroups();
    const defaultGroup = cleanStr(body.group_id) ? groups.find((g) => g.id === cleanStr(body.group_id)) ?? null : null;
    if (cleanStr(body.group_id) && !defaultGroup) return json({ error: "No such programme" }, 404);

    type Out = {
      row: number; email: string; phone: string; name: string; group: string; group_id: string | null; new_group?: boolean;
      status: "add" | "already" | "not_found" | "conflict" | "invalid" | "duplicate";
      reason?: string; user_id?: string; matched_name?: string | null; matched_by?: "email" | "phone";
      valid_until?: string | null; current_valid_until?: string | null; date_change?: boolean;
    };
    const out: Out[] = input.map((r, i) => ({
      row: i + 2, email: cleanStr(r.email).toLowerCase(), phone: cleanStr(r.phone), name: cleanStr(r.name),
      group: cleanStr(r.group), group_id: null, status: "add",
    }));

    // Dates and groups.
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      const vu = parseValidUntil(input[i].valid_until);
      if (!vu.ok) { o.status = "invalid"; o.reason = vu.error; continue; }
      o.valid_until = vu.value;
      if (o.group) {
        const g = groupByName(o.group, groups);
        if (g) { o.group_id = g.id; o.group = g.name; }
        else if (!createGroups) { o.status = "invalid"; o.reason = `No programme called "${o.group}" (tick "create programmes that do not exist")`; continue; }
        else if (o.group.length > 80) { o.status = "invalid"; o.reason = "Programme name is longer than 80 characters"; continue; }
        else o.new_group = true;
      } else if (defaultGroup) { o.group_id = defaultGroup.id; o.group = defaultGroup.name; }
      else { o.status = "invalid"; o.reason = "No programme: add a programme column or import from a programme's screen"; continue; }
      if (o.email && !EMAIL_OK.test(o.email)) { o.status = "invalid"; o.reason = "Not a valid email address"; continue; }
      if (!o.email && !phoneKey(o.phone)) { o.status = "invalid"; o.reason = "No email or mobile number"; continue; }
    }

    // Match existing people in one round per 2000 keys.
    const live = out.filter((o) => o.status === "add");
    const emails = [...new Set(live.map((o) => o.email).filter(Boolean))];
    const phones = [...new Set(live.map((o) => phoneKey(o.phone)).filter((x): x is string => !!x))];
    const byEmail = new Map<string, { id: string; name: string | null }[]>();
    const byPhone = new Map<string, { id: string; name: string | null }[]>();
    for (let i = 0; i < Math.max(emails.length, phones.length); i += 2000) {
      const { data, error } = await sb.rpc("admin_match_people", { p_emails: emails.slice(i, i + 2000), p_phones: phones.slice(i, i + 2000) });
      if (error) return json({ error: error.message }, 400);
      for (const m of (data ?? []) as { kind: string; match_key: string; user_id: string; name: string | null }[]) {
        const map = m.kind === "email" ? byEmail : byPhone;
        const list = map.get(m.match_key) ?? [];
        if (!list.some((x) => x.id === m.user_id)) list.push({ id: m.user_id, name: m.name });
        map.set(m.match_key, list);
      }
    }
    for (const o of live) {
      const e = o.email ? byEmail.get(o.email) ?? [] : [];
      const pk = phoneKey(o.phone);
      const p = pk ? byPhone.get(pk) ?? [] : [];
      if (e.length > 1) { o.status = "conflict"; o.reason = `This email belongs to ${e.length} accounts`; continue; }
      if (e.length === 1) {
        if (p.length > 0 && !p.some((x) => x.id === e[0].id)) {
          o.status = "conflict"; o.reason = `Email is ${e[0].name ?? "one member"}, mobile is ${p.map((x) => x.name ?? "another member").join(" / ")}`; continue;
        }
        o.user_id = e[0].id; o.matched_name = e[0].name; o.matched_by = "email"; continue;
      }
      if (p.length > 1) { o.status = "conflict"; o.reason = `This mobile number belongs to ${p.length} accounts`; continue; }
      if (p.length === 1) { o.user_id = p[0].id; o.matched_name = p[0].name; o.matched_by = "phone"; continue; }
      o.status = "not_found"; o.reason = o.email ? "No member with this email or mobile" : "No member with this mobile";
    }

    // Duplicates (same person, same programme) and who is already in.
    const seen = new Set<string>();
    for (const o of out) {
      if (o.status !== "add" || !o.user_id) continue;
      const k = `${o.group_id ?? normGroup(o.group)}:${o.user_id}`;
      if (seen.has(k)) { o.status = "duplicate"; o.reason = "Same person and programme earlier in the file"; continue; }
      seen.add(k);
    }
    const byGroup = new Map<string, Out[]>();
    for (const o of out) if (o.status === "add" && o.group_id) byGroup.set(o.group_id, [...(byGroup.get(o.group_id) ?? []), o]);
    for (const [gid, list] of byGroup) {
      const current = new Map<string, string | null>();
      const uids = list.map((o) => o.user_id!);
      for (let i = 0; i < uids.length; i += 300) {
        const { data } = await sb.from("access_group_members").select("user_id, valid_until").eq("group_id", gid).in("user_id", uids.slice(i, i + 300));
        for (const r of (data ?? []) as { user_id: string; valid_until: string | null }[]) current.set(r.user_id, r.valid_until);
      }
      for (const o of list) {
        if (!current.has(o.user_id!)) continue;
        o.status = "already";
        o.current_valid_until = current.get(o.user_id!) ?? null;
        o.date_change = !!o.valid_until && new Date(o.valid_until).getTime() !== new Date(o.current_valid_until ?? 0).getTime();
      }
    }

    const counts = { add: 0, already: 0, date_changes: 0, not_found: 0, conflict: 0, invalid: 0, duplicate: 0 };
    for (const o of out) {
      counts[o.status] += 1;
      if (o.status === "already" && o.date_change) counts.date_changes += 1;
    }
    const newGroups = [...new Set(out.filter((o) => o.new_group && (o.status === "add")).map((o) => o.group))];
    if (dryRun) return json({ ok: true, dry_run: true, counts, new_groups: newGroups, rows: out });

    // Apply.
    const created: string[] = [];
    for (const name of newGroups) {
      let g = groupByName(name, groups);
      if (!g) {
        const { error } = await sb.from("access_groups").insert({ name: name.replace(/\s+/g, " "), created_by: user.id });
        groups = await loadGroups();
        g = groupByName(name, groups);
        if (!g) return json({ error: error?.message ?? `Could not create programme "${name}"` }, 400);
        if (!error) {
          created.push(g.name);
          await sb.from("audit_logs").insert({ actor_id: user.id, action: "Special programme created (import)", subject_type: "access_group", subject_id: g.id, meta: { name: g.name } });
        }
      }
      for (const o of out) if (o.new_group && normGroup(o.group) === normGroup(name)) { o.group_id = g.id; o.group = g.name; }
    }
    const apply = new Map<string, Out[]>();
    for (const o of out) {
      if (!o.group_id || !o.user_id) continue;
      if (o.status === "add" || (o.status === "already" && o.date_change)) apply.set(o.group_id, [...(apply.get(o.group_id) ?? []), o]);
    }
    let added = 0, updated = 0;
    for (const [gid, list] of apply) {
      const group = groups.find((g) => g.id === gid)!;
      const r = await upsertMembers(group, list.map((o) => ({ user_id: o.user_id!, valid_until: o.valid_until ?? undefined })), "import");
      if (r.error) return json({ error: `${r.error} — ${added + updated} change(s) were saved before it stopped. It is safe to run the import again.` }, 400);
      added += r.added; updated += r.updated;
      await auditGroupMembers("Added to special programme (import)", group, r.added_ids.map((uid) => ({ user_id: uid, to: list.find((o) => o.user_id === uid)?.valid_until ?? r.default_valid_until })));
      await auditGroupMembers("Special programme end date changed (import)", group, r.changes);
    }
    return json({ ok: true, dry_run: false, counts, added, updated, created_groups: created, rows: out });
  }

  /* ---- hold / deactivate / ban / restore ---------------------------------
     profiles.account_status on its own was only a label — nothing stopped a
     held member signing in. The real lock is the auth-level ban
     (auth.users.banned_until): GoTrue refuses a new sign-in and refuses to
     refresh the session, so an existing session dies within the access-token
     lifetime (about an hour). Restoring lifts the ban.

       suspended   → "On hold": temporary, under review. Blocked from signing in.
       deactivated → account closed but kept. Blocked; can be restored any time.
       banned      → permanent removal of access for abuse. Blocked.
       active / pending → not blocked.

     Reason is mandatory for anything that blocks a person, and every change is
     audit-logged. Staff accounts and the caller's own account are refused. */
  if (action === "set_account_state") {
    const can =
      (await hasStaffPermission(user, "users.ban")) ||
      (await hasStaffPermission(user, "users.write")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — users.ban required" }, 403);

    const uid = body.user_id?.trim();
    const state = String(body.state ?? "");
    const reason = String(body.reason ?? "").trim();
    const STATES = ["active", "pending", "suspended", "deactivated", "banned"];
    if (!uid) return json({ error: "user_id required" }, 400);
    if (!STATES.includes(state)) return json({ error: `state must be one of ${STATES.join(", ")}` }, 400);
    const blocks = state === "suspended" || state === "deactivated" || state === "banned";
    if (blocks && !reason) return json({ error: "A reason is required" }, 400);
    if (blocks && uid === user.id) return json({ error: "You cannot restrict your own account" }, 400);

    const { data: before } = await sb.from("profiles").select("account_status, name").eq("id", uid).maybeSingle();
    if (!before) return json({ error: "No such member" }, 404);

    if (blocks) {
      const { data: staff } = await sb
        .from("platform_staff")
        .select("id")
        .eq("user_id", uid)
        .eq("status", "active")
        .maybeSingle();
      if (staff) {
        return json({ error: "This member is active platform staff. Remove their staff access first." }, 409);
      }
    }
    if (before.account_status === state) return json({ ok: true, state, unchanged: true });

    const { error: aErr } = await sb.auth.admin.updateUserById(uid, {
      ban_duration: blocks ? "876000h" : "none",
    });
    if (aErr) return json({ error: aErr.message || "Could not change sign-in access" }, 400);

    const { error: pErr } = await sb
      .from("profiles")
      .update({ account_status: state, updated_by_origin: "admin", updated_at: new Date().toISOString() })
      .eq("id", uid);
    if (pErr) {
      // Put sign-in back the way it was so the two never disagree.
      const wasBlocked = ["suspended", "deactivated", "banned"].includes(String(before.account_status));
      await sb.auth.admin.updateUserById(uid, { ban_duration: wasBlocked ? "876000h" : "none" });
      return json({ error: pErr.message }, 400);
    }

    const label: Record<string, string> = {
      active: "Account restored",
      pending: "Account set to pending",
      suspended: "Account put on hold",
      deactivated: "Account deactivated",
      banned: "Account banned",
    };
    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: label[state],
      subject_type: "user",
      subject_id: uid,
      reason: reason || null,
      meta: { from: before.account_status, to: state, signin_blocked: blocks },
    });
    return json({ ok: true, state });
  }

  if (action === "delete_user_profile") {
    const can =
      (await hasStaffPermission(user, "users.delete")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — users.delete required" }, 403);

    const targetId = body.user_id?.trim();
    if (!targetId) return json({ error: "user_id required" }, 400);
    if (targetId === user.id) return json({ error: "Cannot delete your own account from admin" }, 400);
    if (!String(body.reason ?? "").trim()) return json({ error: "A reason is required" }, 400);

    // Typed confirmation, checked here as well as in the UI: the address must
    // match the member being deleted, so a stale or wrong row id cannot erase
    // someone else.
    const { data: target } = await sb.from("profiles").select("email").eq("id", targetId).maybeSingle();
    if (!target) return json({ error: "No such member" }, 404);
    const typed = String(body.confirm_email ?? "").trim().toLowerCase();
    if (!typed || typed !== String(target.email ?? "").trim().toLowerCase()) {
      return json({ error: "Confirmation email does not match this member" }, 400);
    }

    const { data: staffRow } = await sb
      .from("platform_staff")
      .select("id")
      .eq("user_id", targetId)
      .eq("status", "active")
      .maybeSingle();
    if (staffRow) {
      return json({ error: "This member is active platform staff. Remove their staff access first." }, 409);
    }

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

  /* ---- staff notes on a member or a business ------------------------------
     Stored in admin_notes (service-role only). Every add / edit / pin / delete
     is also written to audit_logs against the subject, so it shows in that
     member's or business's Activity and in the platform-wide audit log. An edit
     keeps the previous text in the audit entry, and a delete keeps the deleted
     text, so nothing a note ever said is lost. */
  const noteSubject = (t: unknown): "user" | "business" | null => (t === "user" || t === "business" ? t : null);
  async function canNote(type: "user" | "business", write: boolean) {
    const perms =
      type === "business"
        ? write ? ["businesses.write"] : ["businesses.read", "businesses.write"]
        : write ? ["users.write"] : ["users.read", "users.write"];
    for (const p of [...perms, "admin.access"]) if (await hasStaffPermission(user, p)) return true;
    return false;
  }
  const clip = (s: string) => (s.length > 140 ? `${s.slice(0, 140)}…` : s);

  if (action === "notes_list") {
    const type = noteSubject(body.subject_type);
    const sid = String(body.subject_id ?? "").trim();
    if (!type || !sid) return json({ error: "subject_type and subject_id required" }, 400);
    if (!(await canNote(type, false))) return json({ error: "Forbidden" }, 403);
    const { data, error } = await sb
      .from("admin_notes")
      .select("id, body, pinned, edited, created_by, created_at, updated_by, updated_at")
      .eq("subject_type", type)
      .eq("subject_id", sid)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return json({ error: error.message }, 400);
    return json({ notes: await withActors(data ?? [], ["created_by", "updated_by"]) });
  }

  if (action === "note_add") {
    const type = noteSubject(body.subject_type);
    const sid = String(body.subject_id ?? "").trim();
    const text = String(body.text ?? "").trim();
    if (!type || !sid) return json({ error: "subject_type and subject_id required" }, 400);
    if (!text) return json({ error: "Write something first" }, 400);
    if (text.length > 4000) return json({ error: "A note can be at most 4000 characters" }, 400);
    if (!(await canNote(type, true))) return json({ error: "Forbidden — write access required" }, 403);
    const { data: exists } = await sb.from(type === "user" ? "profiles" : "businesses").select("id").eq("id", sid).maybeSingle();
    if (!exists) return json({ error: type === "user" ? "No such member" : "No such business" }, 404);

    const { data: row, error } = await sb
      .from("admin_notes")
      .insert({ subject_type: type, subject_id: sid, body: text, pinned: body.pinned === true, created_by: user.id })
      .select("id")
      .single();
    if (error) return json({ error: error.message }, 400);
    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: "Note added",
      subject_type: type,
      subject_id: sid,
      meta: { note_id: row.id, preview: clip(text) },
      new_value: { body: text },
    });
    return json({ ok: true, id: row.id });
  }

  if (action === "note_update" || action === "note_delete") {
    const nid = String(body.note_id ?? "").trim();
    if (!nid) return json({ error: "note_id required" }, 400);
    const { data: note } = await sb
      .from("admin_notes")
      .select("id, subject_type, subject_id, body, pinned")
      .eq("id", nid)
      .maybeSingle();
    if (!note) return json({ error: "No such note" }, 404);
    const type = noteSubject(note.subject_type)!;
    if (!(await canNote(type, true))) return json({ error: "Forbidden — write access required" }, 403);

    if (action === "note_delete") {
      const { error } = await sb.from("admin_notes").delete().eq("id", nid);
      if (error) return json({ error: error.message }, 400);
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Note deleted",
        subject_type: type,
        subject_id: note.subject_id,
        meta: { note_id: nid, preview: clip(note.body) },
        old_value: { body: note.body },
      });
      return json({ ok: true });
    }

    const patch: Record<string, unknown> = {};
    let edited = false;
    if (typeof body.text === "string") {
      const text = body.text.trim();
      if (!text) return json({ error: "A note cannot be empty — delete it instead" }, 400);
      if (text.length > 4000) return json({ error: "A note can be at most 4000 characters" }, 400);
      if (text !== note.body) {
        patch.body = text;
        patch.edited = true;
        edited = true;
      }
    }
    const pinChanged = typeof body.pinned === "boolean" && body.pinned !== note.pinned;
    if (pinChanged) patch.pinned = body.pinned;
    if (Object.keys(patch).length === 0) return json({ ok: true, unchanged: true });

    const { error } = await sb
      .from("admin_notes")
      .update({ ...patch, updated_by: user.id, updated_at: new Date().toISOString() })
      .eq("id", nid);
    if (error) return json({ error: error.message }, 400);

    if (edited) {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: "Note edited",
        subject_type: type,
        subject_id: note.subject_id,
        meta: { note_id: nid, preview: clip(String(patch.body)) },
        old_value: { body: note.body },
        new_value: { body: patch.body },
      });
    }
    if (pinChanged) {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: body.pinned ? "Note pinned" : "Note unpinned",
        subject_type: type,
        subject_id: note.subject_id,
        meta: { note_id: nid, preview: clip(note.body) },
      });
    }
    return json({ ok: true });
  }

  /* ---- business: activity, edit, hold / deactivate / delete ---------------- */
  const canBizWrite = async () =>
    (await hasStaffPermission(user, "businesses.write")) ||
    (await hasStaffPermission(user, "businesses.suspend")) ||
    (await hasStaffPermission(user, "admin.access"));

  if (action === "business_activity") {
    const bid = String(body.business_id ?? "").trim();
    if (!bid) return json({ error: "business_id required" }, 400);
    if (!(await canNote("business", false))) return json({ error: "Forbidden" }, 403);
    const { data } = await sb
      .from("audit_logs")
      .select("id, actor_id, action, subject_type, subject_id, reason, meta, old_value, new_value, created_at")
      .eq("subject_type", "business")
      .eq("subject_id", bid)
      .order("created_at", { ascending: false })
      .limit(100);
    return json({ activity: await withActors(data ?? []) });
  }

  if (action === "update_business_details") {
    if (!(await canBizWrite())) return json({ error: "Forbidden — businesses.write required" }, 403);
    const bid = String(body.business_id ?? "").trim();
    if (!bid) return json({ error: "business_id required" }, 400);
    const f = (body.fields ?? {}) as Record<string, unknown>;

    const COLS = "name, category, industry, business_type, city, district, blurb, phone, email, website, address, gstin, gst, msme, exporter, years";
    const { data: before } = await sb.from("businesses").select(COLS).eq("id", bid).maybeSingle();
    if (!before) return json({ error: "No such business" }, 404);

    const patch: Record<string, unknown> = {};
    const text = (k: string, max: number) => {
      if (!(k in f)) return;
      const v = String(f[k] ?? "").trim().slice(0, max);
      patch[k] = v === "" ? null : v;
    };
    if ("name" in f) {
      const name = String(f.name ?? "").trim().slice(0, 160);
      if (!name) return json({ error: "Business name cannot be empty" }, 400);
      patch.name = name;
    }
    text("category", 120); text("industry", 120); text("business_type", 120);
    text("city", 80); text("district", 80); text("blurb", 1000);
    text("phone", 32); text("website", 300); text("address", 300);
    if ("email" in f) {
      const e = String(f.email ?? "").trim().toLowerCase();
      if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return json({ error: "That email address is not valid" }, 400);
      patch.email = e || null;
    }
    if ("gstin" in f) {
      const g = String(f.gstin ?? "").trim().toUpperCase();
      if (g && !/^[0-9A-Z]{15}$/.test(g)) return json({ error: "GSTIN must be 15 letters and digits" }, 400);
      patch.gstin = g || null;
      patch.gst = !!g;
    }
    if ("msme" in f) patch.msme = f.msme === true;
    if ("exporter" in f) patch.exporter = f.exporter === true;
    if ("years" in f) {
      const y = Math.round(Number(f.years));
      if (!Number.isFinite(y) || y < 0 || y > 200) return json({ error: "Years must be between 0 and 200" }, 400);
      patch.years = y;
    }
    // Only record what actually changed.
    const changed = Object.keys(patch).filter(
      (k) => JSON.stringify(patch[k] ?? null) !== JSON.stringify((before as Record<string, unknown>)[k] ?? null),
    );
    if (changed.length === 0) return json({ ok: true, changed: [] });
    const real: Record<string, unknown> = {};
    const oldV: Record<string, unknown> = {};
    for (const k of changed) { real[k] = patch[k]; oldV[k] = (before as Record<string, unknown>)[k] ?? null; }

    const { error } = await sb.from("businesses").update({ ...real, updated_at: new Date().toISOString() }).eq("id", bid);
    if (error) return json({ error: error.message }, 400);
    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: "Business details edited (admin)",
      subject_type: "business",
      subject_id: bid,
      meta: { changed },
      old_value: oldV,
      new_value: real,
    });
    return json({ ok: true, changed });
  }

  /* draft / active → listed or being set up; suspended = "On hold";
     deactivated = closed but kept; deleted = soft delete. Anything that takes a
     business off the public directory needs a reason and clears `published`. */
  if (action === "set_business_state") {
    if (!(await canBizWrite())) return json({ error: "Forbidden — businesses.suspend required" }, 403);
    const bid = String(body.business_id ?? "").trim();
    const state = String(body.state ?? "");
    const reason = String(body.reason ?? "").trim();
    const STATES = ["draft", "active", "suspended", "deactivated", "deleted"];
    if (!bid) return json({ error: "business_id required" }, 400);
    if (!STATES.includes(state)) return json({ error: `state must be one of ${STATES.join(", ")}` }, 400);
    const hides = state === "suspended" || state === "deactivated" || state === "deleted";
    if (hides && !reason) return json({ error: "A reason is required" }, 400);

    const { data: before } = await sb.from("businesses").select("status, published, name").eq("id", bid).maybeSingle();
    if (!before) return json({ error: "No such business" }, 404);
    if (before.status === state) return json({ ok: true, state, unchanged: true });

    const patch: Record<string, unknown> = { status: state, updated_at: new Date().toISOString() };
    if (hides) patch.published = false;
    if (state === "active") patch.published = true;
    const { error } = await sb.from("businesses").update(patch).eq("id", bid);
    if (error) return json({ error: error.message }, 400);

    const label: Record<string, string> = {
      draft: "Business set to draft",
      active: "Business restored",
      suspended: "Business put on hold",
      deactivated: "Business deactivated",
      deleted: "Business deleted (soft)",
    };
    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: label[state],
      subject_type: "business",
      subject_id: bid,
      reason: reason || null,
      meta: { from: before.status, to: state, was_published: before.published },
    });
    return json({ ok: true, state });
  }

  if (action === "delete_business") {
    const can =
      (await hasStaffPermission(user, "businesses.write")) ||
      (await hasStaffPermission(user, "businesses.suspend")) ||
      (await hasStaffPermission(user, "admin.access"));
    if (!can) return json({ error: "Forbidden — businesses.write required" }, 403);

    const bid = body.business_id?.trim();
    if (!bid) return json({ error: "business_id required" }, 400);
    if (!String(body.reason ?? "").trim()) return json({ error: "A reason is required" }, 400);

    // Hard delete business only — never touches profiles / auth users
    const { data: before } = await sb
      .from("businesses")
      .select("id, name, owner_id")
      .eq("id", bid)
      .maybeSingle();
    if (!before) return json({ error: "No such business" }, 404);
    // Typed confirmation, checked here as well as in the UI.
    if (String(body.confirm_name ?? "").trim().toLowerCase() !== String(before.name ?? "").trim().toLowerCase()) {
      return json({ error: "Confirmation name does not match this business" }, 400);
    }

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
    const { data: activityRaw } = await sb
      .from("audit_logs")
      .select("id, actor_id, action, subject_type, subject_id, reason, meta, old_value, new_value, created_at")
      .or(`subject_id.eq.${uid},actor_id.eq.${uid}`)
      .order("created_at", { ascending: false })
      .limit(100);
    const activity = await withActors(activityRaw ?? []);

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

  /* ---- online enrolment payments (migration 0281) ------------------------
     Only the active gateway key lives in the DB. Secrets are function secrets;
     `configured` says whether each gateway's are present, as booleans only. */
  if (action === "payment_settings_get" || action === "payment_settings_set") {
    if (!(await hasStaffPermission(user, "finance.write"))) {
      return json({ error: "Forbidden — finance.write required" }, 403);
    }
    const flags = gatewayConfigured();
    if (action === "payment_settings_set") {
      const raw = (body as { active?: unknown }).active;
      const active = raw === null || raw === "" || raw === undefined ? null : String(raw);
      if (active !== null && !isGateway(active)) return json({ error: "Unknown gateway" }, 400);
      if (active !== null && !flags[active]) {
        return json({ error: `Set the ${active} secrets before switching it on` }, 400);
      }
      const { error } = await sb.from("payment_settings")
        .upsert({ id: true, active_gateway: active, updated_at: new Date().toISOString(), updated_by: user.id });
      if (error) return json({ error: error.message }, 500);
      try {
        await sb.from("audit_logs").insert({
          actor_id: user.id,
          action: active ? `Payment gateway set to ${active}` : "Online enrolment payments switched off",
          subject_type: "platform",
          subject_id: "payments",
          meta: { active_gateway: active },
        });
      } catch {
        /* audit optional */
      }
    }
    const { data } = await sb.from("payment_settings").select("active_gateway").eq("id", true).maybeSingle();
    return json({
      active: (data as { active_gateway?: string | null } | null)?.active_gateway ?? null,
      configured: flags,
      webhook_urls: gatewayWebhookUrls(),
    });
  }

  return json({ error: `Unknown action: ${action}` }, 400);
});
